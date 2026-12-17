/**
 * Print-job lifecycle driven by printer status: a printer starts a file -> a `printer_jobs`
 * row (linked to a build plate when the file name or the build's printer settings say which);
 * it finishes -> the job is closed and either logged automatically (team setting) or left
 * waiting for the user's "Confirm print log". All state lives in the database, so a restart
 * resumes the active job by file name (elapsed time starting over means a new run).
 */
import { and, desc, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import {
	fileMentionsBuild,
	matchPlate,
	pieceRunGrams,
	plateRunGrams
} from '#lib/domain/printer-match.ts';
import {
	betweenRuns,
	jobNeverStarted,
	pieceListError,
	piecesLeft,
	printingPieces,
	stopPrinting
} from '#lib/domain/actions.ts';
import { releaseUnstarted } from '#lib/domain/recompute.ts';
import { progressGrams } from '#lib/domain/logrun.ts';
import { defaultRunParts } from '#lib/domain/run-choice.ts';
import { copiesOnlyPart, platePieces, splitPlates } from '#lib/domain/plate-pieces.ts';
import { sanePrintSeconds, today } from '#lib/domain/format.ts';
import type { BuildView, PartPatch } from '#lib/domain/types.ts';
import type { PrinterExpectedView, PrinterJobView, PrinterStatus } from '#lib/printers/status.ts';
import { ApiError } from '../access';
import {
	addRun,
	addRunSystem,
	assertPiecePlate,
	mutateBuild,
	mutateBuildSystem,
	pieceList,
	syncPlateTime
} from '../builds/actions';
import { MAX_RUN_GRAMS, runGramsMessage } from '../builds/actions';
import { loadBuildView } from '../builds/view';
import type { Db } from '../db';
import { builds, printerJobs, printers } from '../db/schema';
import { emitBuildEvent } from '../events';
import { getExpected, getOrgSettings, setExpected } from '../org-settings';
import { syncRunDeduction } from '../spoolman/deduct';
import { emitPrinterEvent } from './bus';
import { getMemberActor } from './system';

type PrinterRow = typeof printers.$inferSelect;
type JobRow = typeof printerJobs.$inferSelect;

const RESTART_ELAPSED_SEC = 120;
export const DISMISSED = 'dismissed';

/** The highest progress seen: a final status that reads 0 (firmware resets it on cancel) never lowers it. */
function maxProgress(a: number | null | undefined, b: number | null | undefined): number | null {
	if (a == null) return b ?? null;
	if (b == null) return a;
	return Math.max(a, b);
}

export function activeJob(db: Db, printerId: string): JobRow | undefined {
	return db
		.select()
		.from(printerJobs)
		.where(
			and(eq(printerJobs.printerId, printerId), inArray(printerJobs.status, ['printing', 'paused']))
		)
		.orderBy(desc(printerJobs.startedAt), desc(printerJobs.id)) // ids are random: arbitrary but stable on a tie
		.limit(1)
		.get();
}

/**
 * One printer runs one job. Nothing in the schema stops a second live row, so the status
 * processing closes any extra one (as cancelled, like a job that vanished) and keeps the
 * newest, which `activeJob` returns. Synchronous, so no status can interleave with it.
 */
function closeExtraActive(db: Db, printer: PrinterRow, keep: JobRow, now: Date): boolean {
	const extra = db
		.select()
		.from(printerJobs)
		.where(
			and(
				eq(printerJobs.printerId, printer.id),
				inArray(printerJobs.status, ['printing', 'paused']),
				ne(printerJobs.id, keep.id)
			)
		)
		.all();
	// The status that closes an old job carries only that job's own progress: the current
	// status (layer, elapsed time, file) describes the newest job, not this one.
	for (const j of extra)
		finishJob(db, printer, j, 'cancelled', { state: 'idle', progress: j.progress }, now);
	return extra.length > 0;
}

function samePrinterBuild(view: BuildView, printer: PrinterRow): boolean {
	const bp = view.printer;
	if (!bp) return false;
	if (bp.catalogId && printer.catalogId && bp.catalogId === printer.catalogId) return true;
	return bp.name.trim().toLowerCase() === printer.name.trim().toLowerCase();
}

interface Candidate {
	view: BuildView;
	plate: number;
	/** Parts the user chose (an expectation or a manual link); otherwise the default rule applies. */
	partSlugs?: string[];
	/**
	 * Pieces of the single chosen part that are on this print ("Print some pieces…"); see `checkPieces`.
	 * `null`: explicitly every piece still to print (a count that took them all), never the list the
	 * part already carries.
	 */
	comps?: number[] | null;
}

/**
 * "How many tires in this print?": a count the server turns into the first `count` pieces still to print
 * of a plate's copies part (`copiesOnlyPart`: the tires alone on a plate). Never trusts the client's view
 * of what is left. Null when the count is every piece left (a whole-part print); 400 for a count that is
 * not a whole number from 1 to the pieces left, and for a plate that is not a copies plate.
 */
export function resolveCount(
	view: BuildView,
	plateNumber: number,
	slugs: readonly string[] | undefined,
	count: unknown
): number[] | null {
	const c = copiesOnlyPart(view, plateNumber);
	if (!c || (slugs && (slugs.length !== 1 || slugs[0] !== c.slug)))
		throw new ApiError(400, 'A number of pieces only applies to a plate of identical copies');
	if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > c.left.length)
		throw new ApiError(400, `The number must be a whole number from 1 to ${c.left.length}`);
	return count === c.left.length ? null : c.left.slice(0, count);
}

/**
 * Validate a client-sent piece list for one part of a plate ("Print some pieces…"), with the rules of
 * a piece start (`pieceList`, `assertPiecePlate`: distinct indexes in range, unticked, fewer than all,
 * a plate that prints once). Needs exactly one chosen part. Returns undefined when none was sent, and
 * also when the list is every piece still to print (that is a whole-part print, as in the start action).
 */
export function checkPieces(
	view: BuildView,
	plateNumber: number,
	slugs: string[] | undefined,
	raw: unknown
): number[] | undefined {
	if (raw === undefined || raw === null) return undefined;
	if (!slugs || slugs.length !== 1) throw new ApiError(400, 'Pieces belong to a single part');
	const slug = slugs[0];
	if (view.state[slug]?.status === 'Printed')
		throw new ApiError(400, 'That part is already printed');
	assertPiecePlate(view, slug, plateNumber);
	const comps = pieceList(raw, view, slug, 'start');
	return comps.length === piecesLeft(view, slug).length ? undefined : comps;
}

/**
 * The piece list of a job (or expectation) when it still fits its single part: distinct indexes within
 * the part's current pieces (a kit or template update may have changed them), fewer than all. Otherwise
 * null: the job is then handled as a plain whole-part one, never failing on a stale list.
 */
export function fittingComps(
	view: BuildView,
	slugs: readonly string[] | null | undefined,
	comps: readonly number[] | null | undefined
): number[] | null {
	if (!comps?.length || slugs?.length !== 1) return null;
	return pieceListError(view, slugs[0], comps, 'log') ? null : [...comps];
}

/**
 * The pieces of `slug` that plate `plateNumber` still has to print when the part is split over plates
 * (`platePieces`): the plate's own pieces that are not ticked. Null when the part is not split there or
 * the plate has nothing left (then the job is handled as before). `printer_jobs.comps` holds one part's
 * pieces, so this is what a single-part job on such a plate carries; on a plate that also holds other
 * parts the job has no list, and `linkPatches` / the run log (`expandPlateRun`) apply the plate's
 * pieces to the split part and the whole part to the others.
 */
export function plateLeftPieces(
	view: BuildView,
	plateNumber: number,
	slug: string
): number[] | null {
	const mine = platePieces(view, plateNumber, slug);
	if (!mine) return null;
	const left = mine.filter((i) => !view.state[slug]?.comps?.[String(i)]);
	return left.length ? left : null;
}

/**
 * First version: two plates of one split part never print at the same time. A message when linking or
 * expecting `plateNumber` for one of `slugs` would put a second plate of a split part on a printer: another
 * plate's pieces are Printing, or another live job (not `jobId`) is linked to another plate of the part.
 * Null when fine. Same wording as the plate start in `printingAction`.
 */
export function splitPlateBusy(
	db: Db,
	view: BuildView,
	plateNumber: number,
	slugs: readonly string[],
	jobId?: string
): string | null {
	const live = db
		.select()
		.from(printerJobs)
		.where(
			and(
				eq(printerJobs.buildId, view.build.id),
				inArray(printerJobs.status, ['printing', 'paused'])
			)
		)
		.all()
		.filter((j) => j.id !== jobId && j.plateNumber != null && j.plateNumber !== plateNumber);
	for (const slug of slugs) {
		const mine = platePieces(view, plateNumber, slug);
		if (!mine) continue;
		const name = view.parts.find((p) => p.slug === slug)?.name ?? slug;
		let where: number | null = null;
		const st = view.state[slug];
		const on =
			st?.status === 'Printing' && !betweenRuns(view, slug) ? printingPieces(view, slug) : null;
		if (on && !on.some((i) => mine.includes(i))) {
			// A piece list that is not this plate's: another plate is on a printer. (A job being moved
			// from that plate to this one is released by its own relink, so it is not blocked here.)
			const owner = splitPlates(view, slug).find((p) =>
				platePieces(view, p, slug)!.some((i) => on.includes(i))
			);
			const own = jobId
				? db.select().from(printerJobs).where(eq(printerJobs.id, jobId)).get()
				: undefined;
			const ownMove =
				own?.buildId === view.build.id &&
				own.plateNumber === owner?.number &&
				(own.partSlugs ?? []).includes(slug);
			if (!ownMove) where = owner?.number ?? -1;
		}
		if (where === null) {
			const j = live.find(
				(x) => (x.partSlugs ?? []).includes(slug) && platePieces(view, x.plateNumber!, slug)
			);
			if (j) where = j.plateNumber;
		}
		if (where !== null)
			return `${name} is already printing${where > 0 ? ` (plate ${where})` : ''}. Finish or take that print off the printer before starting plate ${plateNumber}.`;
	}
	return null;
}

/**
 * Validate a client-sent part list for a plate: a non-empty list of active parts on that plate.
 * Returns undefined when none was sent.
 */
export function checkPartSlugs(
	view: BuildView,
	plateNumber: number,
	raw: unknown
): string[] | undefined {
	if (raw === undefined || raw === null) return undefined;
	const plate = view.plates.find((p) => p.number === plateNumber);
	if (
		!Array.isArray(raw) ||
		!raw.length ||
		raw.length > 100 ||
		!raw.every((x) => typeof x === 'string')
	)
		throw new ApiError(400, 'partSlugs must be a non-empty list of part slugs');
	const slugs = [...new Set(raw as string[])];
	if (!plate || !slugs.every((s) => plate.parts.includes(s) && view.state[s]))
		throw new ApiError(400, 'partSlugs must be active parts on that plate');
	return slugs;
}

/**
 * Find the build plate a printer file belongs to, or null when it is not clear. Only the file name
 * decides: a job is never linked by guessing (a "Start on <printer>" click is a suggestion the user
 * confirms, see `pendingExpected`).
 */
export function findPlateForFile(db: Db, printer: PrinterRow, fileName: string): Candidate | null {
	const actor = getMemberActor(db, printer.organizationId);
	if (!actor) return null;
	const rows = db
		.select({ id: builds.id, phase: builds.phase })
		.from(builds)
		.where(
			and(
				eq(builds.organizationId, printer.organizationId),
				ne(builds.phase, 'done'),
				eq(builds.kind, 'build')
			)
		)
		.all();
	const views = rows.map((r) => loadBuildView(db, r.id, actor)).filter((v): v is BuildView => !!v);

	let hits: Candidate[] = [];
	for (const v of views) {
		const n = matchPlate(fileName, v.plates);
		if (n !== null) hits.push({ view: v, plate: n });
	}
	const printingOn = (c: Candidate) =>
		((v) =>
			v.plates
				.find((p) => p.number === c.plate)
				?.parts.some((s) => v.state[s]?.status === 'Printing'))(c.view);
	if (hits.length > 1) {
		const named = hits.filter((c) => fileMentionsBuild(fileName, c.view.build.name));
		if (named.length) hits = named;
	}
	if (hits.length > 1) {
		const mine = hits.filter((c) => samePrinterBuild(c.view, printer));
		if (mine.length) hits = mine;
	}
	if (hits.length > 1) {
		// Planner: a plate planned for this printer wins (`plannedPrinterId` is a pin or the live plan's
		// choice); a pinned plate beats a merely planned one. Only narrows file-name matches.
		const plannedHere = (c: Candidate) =>
			c.view.plates.find((p) => p.number === c.plate)?.plannedPrinterId === printer.id;
		const pinnedHere = (c: Candidate) =>
			plannedHere(c) && !!c.view.plates.find((p) => p.number === c.plate)?.plannedPinned;
		const planned = hits.some(pinnedHere) ? hits.filter(pinnedHere) : hits.filter(plannedHere);
		if (planned.length) hits = planned;
	}
	if (hits.length > 1) {
		const pr = hits.filter(printingOn);
		if (pr.length) hits = pr;
	}
	return hits.length === 1 ? hits[0] : null;
}

/**
 * Patches for linking a live job to parts. The job's own start and estimate win, except for parts
 * whose Printing state belongs to another job that is still running (`heldByOther`): those keep
 * theirs. A part that is Printing from an ended, unlogged job or from a manual start is taken over.
 */
function linkPatches(
	view: BuildView,
	slugs: string[],
	startedAt: Date,
	estSeconds: number | null,
	heldByOther: ReadonlySet<string> = new Set(),
	comps: readonly number[] | null = null,
	plateNumber: number | null = null
): PartPatch[] {
	const iso = startedAt.toISOString();
	const out: PartPatch[] = [];
	// The piece list follows the job: only a single part carries one.
	const only = slugs.length === 1 && comps?.length ? [...comps] : null;
	for (const slug of slugs) {
		const st = view.state[slug];
		if (!st) continue;
		// A part split over plates carries this plate's unticked pieces (also next to other parts).
		const want = only ?? (plateNumber != null ? plateLeftPieces(view, plateNumber, slug) : null);
		const p: PartPatch = { slug };
		const have = st.printingComps?.length ? st.printingComps : null;
		if (st.status !== 'Printing') {
			p.status = 'Printing';
			p.startedAt = iso;
			if (estSeconds) p.runEstSeconds = estSeconds;
			if (want) p.printingComps = want;
		} else if (heldByOther.has(slug)) {
			if (!st.startedAt) p.startedAt = iso;
			if (estSeconds && !st.runEstSeconds) p.runEstSeconds = estSeconds;
		} else {
			if (st.startedAt !== iso) p.startedAt = iso;
			if (estSeconds && st.runEstSeconds !== estSeconds) p.runEstSeconds = estSeconds;
			if (JSON.stringify(have) !== JSON.stringify(want)) p.printingComps = want;
		}
		if (Object.keys(p).length > 1) out.push(p);
	}
	return out;
}

/** Parts of a build that another running job (not `jobId`) is linked to. */
function heldByOtherJobs(tx: Db, buildId: string, jobId: string): Set<string> {
	const rows = tx
		.select({ partSlugs: printerJobs.partSlugs })
		.from(printerJobs)
		.where(
			and(
				eq(printerJobs.buildId, buildId),
				ne(printerJobs.id, jobId),
				inArray(printerJobs.status, ['printing', 'paused'])
			)
		)
		.all();
	return new Set(rows.flatMap((r) => r.partSlugs ?? []));
}

/** An automatic (file name) link never takes a plate of a split part while another plate of it is on a printer. */
function autoBusy(db: Db, c: Candidate, jobId: string): boolean {
	const plate = c.view.plates.find((p) => p.number === c.plate);
	return (
		!!plate &&
		(!!splitPlateBusy(db, c.view, c.plate, plate.parts, jobId) ||
			!!copiesBusy(db, c.view, c.plate, jobId))
	);
}

/**
 * One print of a plate of copies (the tires) at a time: the part keeps ONE list of pieces on the printer
 * (`printing_comps`), so a second job on a second printer could not be told apart from the first and
 * both logs would count the same pieces. A message when another job of the build (running, or finished and
 * not logged yet) is already linked to the plate's copies part; null when fine. `jobId` is the job being
 * linked (changing its own count is fine).
 */
export function copiesBusy(
	db: Db,
	view: BuildView,
	plateNumber: number,
	jobId: string
): string | null {
	const plate = view.plates.find((p) => p.number === plateNumber);
	const slug = plate?.parts.length === 1 ? plate.parts[0] : null;
	const part = slug ? view.parts.find((p) => p.slug === slug) : null;
	if (!slug || !part?.copies) return null;
	const other = db
		.select({ job: printerJobs, name: printers.name })
		.from(printerJobs)
		.innerJoin(printers, eq(printers.id, printerJobs.printerId))
		.where(and(eq(printerJobs.buildId, view.build.id), ne(printerJobs.id, jobId)))
		.all()
		.find(
			(r) =>
				(r.job.partSlugs ?? []).includes(slug) &&
				(r.job.status === 'printing' || r.job.status === 'paused' || !r.job.runId)
		);
	if (!other) return null;
	return `${part.name} are already on ${other.name} (plate ${other.job.plateNumber}). Only one print of them can be tracked at a time: log or dismiss that print first.`;
}

/**
 * Grams a job should be logged with: the pieces' share by count when the job covers some pieces (its own
 * list), or all that are left of a plate of copies, else the plate's own figure (`plateRunGrams`).
 */
function jobRunGrams(
	view: BuildView,
	job: Pick<JobRow, 'plateNumber' | 'partSlugs' | 'comps'>
): number | null {
	if (job.plateNumber == null) return null;
	const plate = view.plates.find((p) => p.number === job.plateNumber);
	const slug =
		job.partSlugs?.length === 1
			? job.partSlugs[0]
			: plate?.parts.length === 1
				? plate.parts[0]
				: null;
	const part = slug ? view.parts.find((p) => p.slug === slug) : null;
	let pieces = fittingComps(view, job.partSlugs, job.comps);
	if (!pieces && slug && part?.copies && plate?.parts.length === 1) pieces = piecesLeft(view, slug);
	if (pieces?.length && slug) return pieceRunGrams(view, job.plateNumber, slug, pieces);
	return plateRunGrams(view, job.plateNumber, job.partSlugs ?? undefined);
}

/** Attach a job to a plate: parts go to Printing with the job's start time. */
function attach(
	db: Db,
	printer: PrinterRow,
	job: JobRow,
	c: Candidate,
	status: PrinterStatus,
	auto: boolean,
	userId?: string
) {
	setExpected(db, printer.organizationId, printer.id, null);
	const plate = c.view.plates.find((p) => p.number === c.plate)!;
	const printingNow = plate.parts.filter((s) => c.view.state[s]?.status === 'Printing');
	const slugs = c.partSlugs?.length
		? c.partSlugs
		: (defaultRunParts(c.view, c.plate) ??
			(printingNow.length ? printingNow : plate.parts.filter((s) => c.view.state[s])));
	// Changing the parts of a job that is already linked: the dropped ones stop printing.
	// Pieces: the chosen ones, or the list a single Printing part already carries (a piece print
	// marked first, then linked by hand without saying so).
	const only = slugs.length === 1 ? c.view.state[slugs[0]] : undefined;
	// A single part split over plates: the job is that plate's still unticked pieces.
	const plateDefault = slugs.length === 1 ? plateLeftPieces(c.view, c.plate, slugs[0]) : null;
	const comps = fittingComps(
		c.view,
		slugs,
		c.comps === null
			? null
			: c.comps?.length
				? c.comps
				: plateDefault
					? plateDefault
					: only?.status === 'Printing' && only.printingComps?.length
						? only.printingComps
						: null
	);
	// The printer's run time is the plate's own time unless the job is a hand-picked part of the plate.
	const wholePlate =
		!comps ||
		(!!plateDefault &&
			JSON.stringify([...comps].sort((a, b) => a - b)) === JSON.stringify(plateDefault));
	const dropped =
		job.buildId === c.view.build.id && job.plateNumber === c.plate
			? (job.partSlugs ?? []).filter((s) => !slugs.includes(s))
			: [];
	const started = job.startedAt ?? new Date();
	const est = sanePrintSeconds(status.elapsedSec, status.remainingSec);
	const payload = {
		printer: printer.name,
		printerId: printer.id,
		jobId: job.id,
		plateNumber: c.plate,
		fileName: job.fileName,
		auto
	};
	const body = (tx: Db, view: BuildView) => {
		tx.update(printerJobs)
			.set({ buildId: c.view.build.id, plateNumber: c.plate, partSlugs: slugs, comps })
			.where(eq(printerJobs.id, job.id))
			.run();
		const live = job.status === 'printing' || job.status === 'paused';
		const patches = live
			? linkPatches(
					view,
					slugs,
					started,
					est,
					heldByOtherJobs(tx, c.view.build.id, job.id),
					comps,
					c.plate
				)
			: [];
		// the run time the printer reported is the plate's time too (never over a typed one)
		// (a piece print's time is that of some pieces, never the plate's; a split plate's is its own)
		if (live && est && wholePlate && patches.some((p) => p.runEstSeconds === est))
			syncPlateTime(tx, c.view.build.id, view, slugs, est, 'printer');
		return {
			kind: auto ? 'printer.job.start' : 'printer.job.link',
			payload,
			patches:
				job.status === 'printing' || job.status === 'paused'
					? [...stopPrinting(view, dropped), ...patches]
					: []
		};
	};
	if (userId) mutateBuild(db, c.view.build.id, userId, (tx, view) => body(tx, view));
	else {
		const actor = getMemberActor(db, printer.organizationId);
		if (actor)
			mutateBuildSystem(db, c.view.build.id, actor, printer.name, (tx, view) => body(tx, view));
	}
}

const EXPECTED_MAX_AGE_MS = 12 * 3600_000;

/** A new unlinked job: a fresh suggestion sent before it started becomes about this job; stale ones go. */
function bindExpected(db: Db, printer: PrinterRow, job: JobRow) {
	const exp = getExpected(db, printer.organizationId, printer.id);
	if (!exp) return;
	if (exp.jobId || Date.now() - exp.at >= EXPECTED_MAX_AGE_MS)
		setExpected(db, printer.organizationId, printer.id, null);
	else setExpected(db, printer.organizationId, printer.id, { ...exp, jobId: job.id });
}

/**
 * "Start on <printer>": remember which plate the user says is printing there. With an unlinked
 * job already running it is about that job; otherwise about the next one that starts.
 */
export function expectOnPrinterJob(
	db: Db,
	printerId: string,
	e: { buildId: string; plate: number; partSlugs?: string[]; comps?: number[] }
): void {
	const printer = db.select().from(printers).where(eq(printers.id, printerId)).get();
	if (!printer) throw new ApiError(404, 'Not found');
	const j = activeJob(db, printerId);
	const ev = loadBuildView(db, e.buildId, getMemberActor(db, printer.organizationId) ?? '');
	if (ev) {
		const plate = ev.plates.find((p) => p.number === e.plate);
		const busy = plate
			? splitPlateBusy(db, ev, e.plate, e.partSlugs?.length ? e.partSlugs : plate.parts, j?.id)
			: null;
		if (busy) throw new ApiError(409, busy);
	}
	setExpected(db, printer.organizationId, printerId, {
		buildId: e.buildId,
		plate: e.plate,
		...(e.partSlugs ? { partSlugs: e.partSlugs } : {}),
		...(e.comps?.length ? { comps: e.comps } : {}),
		...(j && !j.buildId ? { jobId: j.id } : {}),
		at: Date.now()
	});
	emitPrinterEvent(printer.organizationId, { type: 'job', printerId });
}

/** Suggestions for a build (or, without `buildId`, for every build of the team): its plate was sent to a printer that now runs an unlinked job. */
export function pendingExpected(db: Db, orgId: string, buildId?: string): PrinterExpectedView[] {
	const out: PrinterExpectedView[] = [];
	for (const p of db.select().from(printers).where(eq(printers.organizationId, orgId)).all()) {
		const exp = getExpected(db, orgId, p.id);
		if (!exp || (buildId && exp.buildId !== buildId) || !exp.jobId) continue;
		if (Date.now() - exp.at >= EXPECTED_MAX_AGE_MS) continue;
		const j = activeJob(db, p.id);
		if (!j || j.id !== exp.jobId || j.buildId) continue;
		out.push({
			printerId: p.id,
			printerName: p.name,
			buildId: exp.buildId,
			plateNumber: exp.plate,
			partSlugs: exp.partSlugs ?? null,
			comps: exp.comps ?? null,
			jobId: j.id,
			at: exp.at
		});
	}
	return out;
}

function createJob(db: Db, printer: PrinterRow, s: PrinterStatus, now: Date): JobRow {
	const startedAt = s.elapsedSec != null ? new Date(now.getTime() - s.elapsedSec * 1000) : now;
	const job = db
		.insert(printerJobs)
		.values({
			printerId: printer.id,
			fileName: s.fileName ?? '',
			status: s.state === 'paused' ? 'paused' : 'printing',
			progress: s.progress,
			startedAt
		})
		.returning()
		.get();
	const c = findPlateForFile(db, printer, job.fileName);
	if (c && !autoBusy(db, c, job.id)) attach(db, printer, job, c, s, true);
	else bindExpected(db, printer, job);
	return db.select().from(printerJobs).where(eq(printerJobs.id, job.id)).get()!;
}

function finishJob(
	db: Db,
	printer: PrinterRow,
	job: JobRow,
	result: 'done' | 'failed' | 'cancelled' | 'unseen',
	s: PrinterStatus,
	now: Date
) {
	const elapsed =
		s.elapsedSec ??
		(job.startedAt ? Math.max(0, (now.getTime() - job.startedAt.getTime()) / 1000) : null);
	db.update(printerJobs)
		.set({
			status: result,
			finishedAt: now,
			progress: result === 'done' ? 100 : maxProgress(s.progress, job.progress)
		})
		.where(eq(printerJobs.id, job.id))
		.run();
	// A suggestion is about one job: it ends with it.
	if (getExpected(db, printer.organizationId, printer.id)?.jobId === job.id)
		setExpected(db, printer.organizationId, printer.id, null);
	if (!job.buildId || job.plateNumber == null) return;
	const actor = getMemberActor(db, printer.organizationId);
	if (!actor) return;
	const view = loadBuildView(db, job.buildId, actor);
	if (!view) return;
	// Cancelled or failed before anything printed: nothing to log, whatever the auto-log setting.
	// (An unseen end is no proof of that: the maker is asked what happened.)
	if (result !== 'done' && result !== 'unseen') {
		const progress = maxProgress(s.progress, job.progress);
		if (jobNeverStarted({ progress, layer: s.layer, elapsedSec: elapsed })) {
			db.update(printerJobs).set({ runId: DISMISSED }).where(eq(printerJobs.id, job.id)).run();
			releaseParts(db, printer, job, undefined, 'printer.job.unstarted', result);
			return;
		}
	}
	const grams = jobRunGrams(view, job);
	const settings = getOrgSettings(db, printer.organizationId);
	const auto = settings.autoLogPrints && result === 'done';
	const payload = {
		printer: printer.name,
		printerId: printer.id,
		jobId: job.id,
		plateNumber: job.plateNumber,
		fileName: job.fileName,
		result,
		auto,
		grams: auto ? grams : null
	};

	if (auto) {
		const runId = addRunSystem(
			db,
			job.buildId,
			actor,
			printer.name,
			runBody(view, job, 'Success', grams, elapsed, printer.name, now)
		);
		db.update(printerJobs).set({ runId }).where(eq(printerJobs.id, job.id)).run();
		void syncRunDeduction(db, job.buildId, runId);
	}
	mutateBuildSystem(db, job.buildId, actor, printer.name, () => ({
		kind: 'printer.job.done',
		payload
	}));
}

function runBody(
	view: BuildView,
	job: Pick<JobRow, 'plateNumber' | 'partSlugs' | 'comps'>,
	result: 'Success' | 'Failed' | 'Partial',
	grams: number | null,
	elapsedSec: number | null,
	printerName: string,
	now: Date,
	note?: string
) {
	const plate = view.plates.find((p) => p.number === job.plateNumber);
	// Some pieces of one part: a run of that part with `comps` (never split, never Partial).
	const pieces = fittingComps(view, job.partSlugs, job.comps);
	// A perPartRuns plate counts runs per part: one part is logged as `partSlug`.
	const single =
		pieces || (plate?.perPartRuns && job.partSlugs?.length === 1) ? job.partSlugs![0] : null;
	const subset =
		!single && job.partSlugs && plate && job.partSlugs.length < plate.parts.length
			? job.partSlugs
			: null;
	return {
		plateNumber: job.plateNumber,
		partSlug: single,
		partSlugs: subset,
		...(pieces ? { comps: pieces } : {}),
		date: today(now),
		result,
		grams,
		hours: elapsedSec != null ? Math.round((elapsedSec / 3600) * 10) / 10 : null,
		printer: printerName,
		note: note ?? `Logged automatically from ${printerName}`
	};
}

export interface ProcessResult {
	changed: boolean;
}

/**
 * An open job that was stamped when its printer's monitoring was stopped (`updatePrinter`
 * sets `finishedAt` on open jobs then; no live job has one otherwise). Whatever happened
 * to the print since is unknown.
 */
function monitoringWasStopped(job: JobRow): boolean {
	return job.finishedAt != null && (job.status === 'printing' || job.status === 'paused');
}

/**
 * How long a printer may go unseen before a print that is gone on its return reads "End not
 * seen" instead of "Cancelled". A maker who cancels at the printer while the app watches is
 * seen again within seconds; a server restart or a printer off the network takes longer.
 */
export const UNSEEN_GAP_MS = 10 * 60_000;

/**
 * Feed one status of a printer into the job lifecycle. Idempotent for repeated identical
 * statuses. `lastSeenBefore` is when the printer last reported a status before this one (the
 * supervisor reads it before it writes `lastSeenAt`); a gap of `UNSEEN_GAP_MS` or more means
 * the app was not watching, so an open job that is gone ends as `unseen`, not `cancelled`.
 */
export function processStatus(
	db: Db,
	printerId: string,
	s: PrinterStatus,
	now = new Date(),
	lastSeenBefore: Date | null = null
): ProcessResult {
	const printer = db.select().from(printers).where(eq(printers.id, printerId)).get();
	if (!printer) return { changed: false };
	let active = activeJob(db, printerId);
	let changed = false;
	const unwatched =
		lastSeenBefore != null && now.getTime() - lastSeenBefore.getTime() >= UNSEEN_GAP_MS;
	const endNotSeen = (job: JobRow) => unwatched || monitoringWasStopped(job);
	if (active && closeExtraActive(db, printer, active, now)) changed = true;
	const running = (s.state === 'printing' || s.state === 'paused') && !!s.fileName;

	if (running) {
		if (active) {
			// Same file continuing. Elapsed print time does not move while paused, so wall-clock
			// arithmetic would split a paused job; a restart shows as elapsed time starting over.
			const restarted =
				s.elapsedSec != null && s.elapsedSec < RESTART_ELAPSED_SEC && (active.progress ?? 0) >= 10;
			const same = active.fileName === s.fileName && !restarted;
			if (!same) {
				finishJob(
					db,
					printer,
					active,
					endNotSeen(active) ? 'unseen' : 'cancelled',
					{ ...s, progress: active.progress },
					now
				);
				active = undefined;
				changed = true;
			}
		}
		if (!active) {
			createJob(db, printer, s, now);
			changed = true;
		} else {
			const status = s.state === 'paused' ? 'paused' : 'printing';
			// Stored progress only goes up while the job is live (a poll that dips to 0 changes nothing).
			const best = maxProgress(s.progress, active.progress);
			const moved = best != null && Math.abs(best - (active.progress ?? -10)) >= 1;
			// Still printing after a stop: the print was only unwatched, nothing was missed.
			const wasStopped = monitoringWasStopped(active);
			if (status !== active.status || moved || wasStopped) {
				db.update(printerJobs)
					.set({ status, progress: best, ...(wasStopped ? { finishedAt: null } : {}) })
					.where(eq(printerJobs.id, active.id))
					.run();
				changed = true;
			}
			// Retry the plate link every ~10% while unlinked (plates may have been marked Printing since).
			if (
				!active.buildId &&
				s.progress != null &&
				Math.floor(s.progress / 10) !== Math.floor((active.progress ?? 0) / 10)
			) {
				const c = findPlateForFile(db, printer, active.fileName);
				if (c && !autoBusy(db, c, active.id)) {
					attach(db, printer, active, c, s, true);
					changed = true;
				}
			}
		}
	} else if (
		active &&
		(s.state === 'done' || s.state === 'failed' || s.state === 'error' || s.state === 'idle')
	) {
		const result =
			s.state === 'done'
				? 'done'
				: s.state === 'idle'
					? (active.progress ?? 0) >= 98
						? 'done'
						: endNotSeen(active)
							? 'unseen'
							: 'cancelled'
					: s.cancelled
						? 'cancelled'
						: 'failed';
		finishJob(
			db,
			printer,
			active,
			result,
			s.state === 'idle' ? { ...s, progress: active.progress } : s,
			now
		);
		changed = true;
	}
	if (changed) {
		emitPrinterEvent(printer.organizationId, { type: 'job', printerId });
		const j = activeJob(db, printerId);
		if (j?.buildId)
			emitBuildEvent(j.buildId, {
				type: 'changed',
				kind: 'printer.job.progress',
				by: printer.name,
				at: now.toISOString()
			});
	}
	return { changed };
}

// ---- API-facing operations

export function toJobView(j: JobRow, printerName: string): PrinterJobView {
	return {
		id: j.id,
		printerId: j.printerId,
		printerName,
		buildId: j.buildId,
		plateNumber: j.plateNumber,
		partSlugs: j.partSlugs ?? null,
		comps: j.comps?.length ? j.comps : null,
		fileName: j.fileName,
		status: j.status as PrinterJobView['status'],
		progress: j.progress,
		startedAt: j.startedAt ? j.startedAt.toISOString() : null,
		// A live job's stamp only marks "monitoring stopped": it has not finished.
		finishedAt: j.finishedAt && !monitoringWasStopped(j) ? j.finishedAt.toISOString() : null,
		runId: j.runId,
		pendingConfirm:
			!!j.buildId &&
			j.plateNumber != null &&
			!j.runId &&
			(j.status === 'done' ||
				j.status === 'failed' ||
				j.status === 'cancelled' ||
				j.status === 'unseen')
	};
}

/**
 * Jobs for a build's page: its own active jobs, finished ones still waiting for a print log,
 * and the team's active jobs nobody has linked to a plate yet (so they can be linked here).
 */
export function buildJobs(db: Db, buildId: string, orgId: string): PrinterJobView[] {
	const active = inArray(printerJobs.status, ['printing', 'paused']);
	const rows = db
		.select({ job: printerJobs, name: printers.name })
		.from(printerJobs)
		.innerJoin(printers, eq(printers.id, printerJobs.printerId))
		.where(
			or(
				and(eq(printerJobs.buildId, buildId), or(active, isNull(printerJobs.runId))),
				// An unlinked print on a printer nobody monitors is not offered for linking.
				and(
					isNull(printerJobs.buildId),
					active,
					eq(printers.organizationId, orgId),
					eq(printers.enabled, true)
				)
			)
		)
		.orderBy(desc(printerJobs.startedAt))
		.limit(30)
		.all();
	return rows
		.map((r) => toJobView(r.job, r.name))
		.filter((j) => j.status === 'printing' || j.status === 'paused' || j.pendingConfirm);
}

/**
 * The team's job history for the Printers page: the most recent jobs linked to a plate, plus
 * unlinked ones (a running one is offered for linking; the rest sit behind "Other prints on
 * this printer"). The client splits them with `splitTeamJobs`; nothing is deleted.
 */
export function teamJobs(db: Db, orgId: string, limit = 15, otherLimit = 30): PrinterJobView[] {
	const rows = (linked: boolean, n: number) =>
		db
			.select({ job: printerJobs, name: printers.name })
			.from(printerJobs)
			.innerJoin(printers, eq(printers.id, printerJobs.printerId))
			.where(
				and(
					eq(printers.organizationId, orgId),
					linked ? isNotNull(printerJobs.buildId) : isNull(printerJobs.buildId)
				)
			)
			.orderBy(desc(printerJobs.startedAt))
			.limit(n)
			.all()
			.map((r) => toJobView(r.job, r.name));
	return [...rows(true, limit), ...rows(false, otherLimit)].sort((a, b) =>
		(b.startedAt ?? '').localeCompare(a.startedAt ?? '')
	);
}

export function getJobForOrg(
	db: Db,
	jobId: string,
	orgId: string
): { job: JobRow; printer: PrinterRow } {
	const r = db
		.select({ job: printerJobs, printer: printers })
		.from(printerJobs)
		.innerJoin(printers, eq(printers.id, printerJobs.printerId))
		.where(and(eq(printerJobs.id, jobId), eq(printers.organizationId, orgId)))
		.get();
	if (!r) throw new ApiError(404, 'Not found');
	return r;
}

/** Manually link a job to a plate of a build in the same team (editor+). */
export function linkJob(
	db: Db,
	jobId: string,
	orgId: string,
	userId: string,
	buildId: string,
	plateNumber: number,
	partSlugs?: unknown,
	comps?: unknown,
	count?: unknown
): void {
	const { job, printer } = getJobForOrg(db, jobId, orgId);
	// A job whose print is logged keeps its pieces (change the log instead).
	if (count !== undefined && count !== null && job.runId)
		throw new ApiError(409, 'This print is already logged');
	const b = db
		.select({ org: builds.organizationId })
		.from(builds)
		.where(eq(builds.id, buildId))
		.get();
	if (!b || b.org !== orgId) throw new ApiError(404, 'Build not found');
	const view = loadBuildView(db, buildId, userId);
	if (!view) throw new ApiError(404, 'Build not found');
	if (view.build.kind === 'draft')
		throw new ApiError(400, 'Drafts cannot be linked to print jobs.');
	if (!view.plates.some((p) => p.number === plateNumber)) throw new ApiError(400, 'Unknown plate');
	const chosen = checkPartSlugs(view, plateNumber, partSlugs);
	// An expectation made before a kit or template update may carry a list that no longer fits the part:
	// confirming it links the part without pieces. A list the client typed is still validated strictly.
	const exp = getExpected(db, printer.organizationId, printer.id);
	const stale =
		Array.isArray(comps) &&
		JSON.stringify(comps) === JSON.stringify(exp?.comps) &&
		!fittingComps(view, chosen, comps);
	const hasCount = count !== undefined && count !== null;
	if (hasCount && comps !== undefined && comps !== null)
		throw new ApiError(400, 'Send either comps or count, not both');
	// A count is resolved here against the plate as it is now (null: all that are left).
	const pieces = hasCount
		? resolveCount(view, plateNumber, chosen, count)
		: stale
			? undefined
			: checkPieces(view, plateNumber, chosen, comps);
	const busy =
		splitPlateBusy(
			db,
			view,
			plateNumber,
			chosen ?? view.plates.find((p) => p.number === plateNumber)!.parts,
			jobId
		) ?? copiesBusy(db, view, plateNumber, jobId);
	if (busy) throw new ApiError(409, busy);
	const status = (printer.lastStatus ?? {
		state: 'printing',
		progress: job.progress
	}) as unknown as PrinterStatus;
	attach(
		db,
		printer,
		job,
		{ view, plate: plateNumber, partSlugs: chosen, comps: pieces },
		status,
		false,
		userId
	);
	emitPrinterEvent(orgId, { type: 'job', printerId: printer.id });
}

export function unlinkJob(db: Db, jobId: string, orgId: string): void {
	const { job, printer } = getJobForOrg(db, jobId, orgId);
	db.update(printerJobs)
		.set({ buildId: null, plateNumber: null, partSlugs: null, comps: null })
		.where(eq(printerJobs.id, jobId))
		.run();
	if (job.buildId)
		emitBuildEvent(job.buildId, {
			type: 'changed',
			kind: 'printer.job.unlink',
			by: null,
			at: new Date().toISOString()
		});
	emitPrinterEvent(orgId, { type: 'job', printerId: printer.id });
}

/**
 * A job ended and nothing was logged for it: its parts that are still Printing (and that no other
 * active job covers) go back to their status from before the print.
 */
function releaseParts(
	db: Db,
	printer: PrinterRow,
	job: JobRow,
	userId?: string,
	kind = 'printer.job.release',
	result?: string
) {
	if (!job.buildId || !job.partSlugs?.length) return;
	const buildId = job.buildId;
	const others = db
		.select()
		.from(printerJobs)
		.where(
			and(
				eq(printerJobs.buildId, buildId),
				ne(printerJobs.id, job.id),
				inArray(printerJobs.status, ['printing', 'paused'])
			)
		)
		.all();
	const held = new Set(others.flatMap((o) => o.partSlugs ?? []));
	const slugs = job.partSlugs.filter((s) => !held.has(s));
	const body = (_tx: Db, view: BuildView) => ({
		kind,
		payload: {
			printer: printer.name,
			printerId: printer.id,
			jobId: job.id,
			plateNumber: job.plateNumber,
			fileName: job.fileName,
			...(result ? { result } : {})
		},
		patches: releaseUnstarted(view, slugs)
	});
	if (userId) mutateBuild(db, buildId, userId, body);
	else {
		const actor = getMemberActor(db, printer.organizationId);
		if (actor) mutateBuildSystem(db, buildId, actor, printer.name, body);
	}
}

/** "Confirm print log": the user accepts or adjusts what a finished job should be logged as. */
export function confirmJob(
	db: Db,
	jobId: string,
	orgId: string,
	userId: string,
	body: unknown
): string {
	return confirmJobRuns(db, jobId, orgId, userId, body).runId;
}

/**
 * Like `confirmJob`, but also returns every run created: a Partial with `split` (which parts
 * printed OK, and the grams of each half) makes two, and `printer_jobs.run_id` points at the kept one.
 */
export function confirmJobRuns(
	db: Db,
	jobId: string,
	orgId: string,
	userId: string,
	body: unknown
): { runId: string; runIds: string[] } {
	const { job, printer } = getJobForOrg(db, jobId, orgId);
	if (!job.buildId || job.plateNumber == null)
		throw new ApiError(400, 'Link the job to a plate first');
	if (job.status === 'printing' || job.status === 'paused')
		throw new ApiError(409, 'The print is not finished yet');
	if (job.runId && job.runId !== DISMISSED) throw new ApiError(409, 'This print is already logged');
	const o = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
	const finished = job.status === 'done';
	const result =
		o.result === 'Failed' || o.result === 'Partial' || o.result === 'Success'
			? o.result
			: finished
				? 'Success'
				: 'Failed';
	const view = loadBuildView(db, job.buildId, userId);
	if (!view) throw new ApiError(404, 'Not found');
	// "How many tires in this print?" at the log: the first `count` pieces still to print of the plate's
	// copies part (resolved here, never from the client's list), "all that are left" stored explicitly.
	const counted = o.count !== undefined && o.count !== null;
	const countedSlug = counted ? copiesOnlyPart(view, job.plateNumber)?.slug : undefined;
	const countedComps =
		counted && countedSlug
			? (resolveCount(view, job.plateNumber, job.partSlugs ?? undefined, o.count) ??
				copiesOnlyPart(view, job.plateNumber)!.left)
			: null;
	if (counted && !countedComps)
		throw new ApiError(400, 'A number of pieces only applies to a plate of identical copies');
	const jb: JobRow = countedComps
		? { ...job, partSlugs: [countedSlug!], comps: countedComps }
		: job;
	// A print of some pieces logs Success or Failed, never a split (the run is of exactly those pieces).
	if (
		fittingComps(view, jb.partSlugs, jb.comps) &&
		(result === 'Partial' || (o.split !== undefined && o.split !== null))
	)
		throw new ApiError(400, 'Log Success or Failed for a print of some pieces');
	let split: { keptSlugs: string[]; keptGrams: number | null; lostGrams: number | null } | null =
		null;
	if (o.split !== undefined && o.split !== null) {
		const sp = o.split as Record<string, unknown>;
		if (typeof sp !== 'object' || Array.isArray(sp))
			throw new ApiError(400, 'split must be an object');
		if (result !== 'Partial') throw new ApiError(400, 'Per-part results belong to a Partial print');
		const kept = sp.keptSlugs;
		if (
			!Array.isArray(kept) ||
			kept.length > 200 ||
			kept.some((x) => typeof x !== 'string' || !Object.hasOwn(view.state, x))
		)
			throw new ApiError(400, 'keptSlugs must list parts of this build');
		const g = (v: unknown, name: string) => {
			if (v === undefined || v === null) return null;
			if (typeof v !== 'number' || !Number.isFinite(v) || v < 0)
				throw new ApiError(400, `${name} must be a number, 0 or more`);
			if (v > MAX_RUN_GRAMS) throw new ApiError(400, runGramsMessage(name));
			return v;
		};
		split = {
			keptSlugs: kept as string[],
			keptGrams: g(sp.keptGrams, 'keptGrams'),
			lostGrams: g(sp.lostGrams, 'lostGrams')
		};
	}
	// An unseen end has no known duration (finishedAt is when monitoring resumed): only what
	// the client sends is used.
	const elapsed =
		job.status !== 'unseen' && job.startedAt && job.finishedAt
			? (job.finishedAt.getTime() - job.startedAt.getTime()) / 1000
			: null;
	const base = runBody(
		view,
		jb,
		result,
		finished ? jobRunGrams(view, jb) : progressGrams(jobRunGrams(view, jb), job.progress),
		elapsed,
		printer.name,
		new Date(),
		`From ${printer.name}`
	);
	const merged = {
		...base,
		...(o.grams !== undefined && !split ? { grams: o.grams } : {}),
		...(o.hours !== undefined ? { hours: o.hours } : {}),
		...(typeof o.note === 'string' ? { note: o.note } : {}),
		...(typeof o.date === 'string' ? { date: o.date } : {}),
		...(split ? { split } : {})
	};
	const { runId, runIds } = addRun(db, job.buildId, userId, merged);
	db.update(printerJobs).set({ runId }).where(eq(printerJobs.id, jobId)).run();
	emitPrinterEvent(orgId, { type: 'job', printerId: printer.id });
	return { runId, runIds };
}

export function dismissJob(db: Db, jobId: string, orgId: string, userId?: string): void {
	const { job, printer } = getJobForOrg(db, jobId, orgId);
	if (job.status === 'printing' || job.status === 'paused')
		throw new ApiError(409, 'The print is still running');
	const unlogged = !job.runId;
	db.update(printerJobs).set({ runId: DISMISSED }).where(eq(printerJobs.id, jobId)).run();
	if (unlogged) releaseParts(db, printer, job, userId);
	if (job.buildId)
		emitBuildEvent(job.buildId, {
			type: 'changed',
			kind: 'printer.job.dismiss',
			by: null,
			at: new Date().toISOString()
		});
	emitPrinterEvent(orgId, { type: 'job', printerId: printer.id });
}
