/**
 * Print planner, Phase 2: per-printer figures (docs/dev/plans/print-planner.md 3, 4.1-4.3). Rows of
 * `build_plate_printer_figures` are keyed by printer and plate signature (`plateSig`), read by signature
 * with the plate number as tie-break, and only for printers of the build's own workspace.
 * `setPlateTime` (typed, `plan.time`) and `writePrinterFigures` (from an upload, `plan.figures`) are the
 * two writers; both run inside `mutateBuild` and never touch plates, so no started-build guard applies.
 */
import { and, eq } from 'drizzle-orm';
import { plateSig } from '#lib/domain/plate-sig.ts';
import type { BuildView, Plate, PlatePrinterFigure } from '#lib/domain/types.ts';
import { ApiError } from '../access';
import type { Db } from '../db';
import { buildPlatePrinterFigures, printers } from '../db/schema';
import { matchPlanRows } from './plan';

/** Longest slice we believe (the `fileSeconds` rule): 1 second to 30 days. */
export const MAX_FIGURE_SECONDS = 30 * 86400;
export const MAX_FIGURE_GRAMS = 100000;
export const MAX_FIGURE_PLATES = 500;

type FigRow = typeof buildPlatePrinterFigures.$inferSelect;

function ownFigureRows(db: Db, buildId: string, organizationId: string): FigRow[] {
	return db
		.select({ f: buildPlatePrinterFigures })
		.from(buildPlatePrinterFigures)
		.innerJoin(printers, eq(printers.id, buildPlatePrinterFigures.printerId))
		.where(
			and(
				eq(buildPlatePrinterFigures.buildId, buildId),
				eq(printers.organizationId, organizationId)
			)
		)
		.all()
		.map((r) => r.f);
}

const toFigure = (r: FigRow): PlatePrinterFigure => ({
	estSeconds: r.estSeconds ?? null,
	grams: r.grams ?? null,
	filamentGrams: r.filamentGrams ?? {},
	source: r.source === 'user' ? 'user' : 'file',
	fileName: r.fileName ?? null
});

/** Fills `printerFigures` on the view's plates (called by `loadBuildView`). Own-workspace printers only. */
export function attachFigures(
	db: Db,
	buildId: string,
	organizationId: string,
	plates: Plate[]
): void {
	if (!plates.length) return;
	const rows = ownFigureRows(db, buildId, organizationId);
	if (!rows.length) return;
	const byPrinter = new Map<string, FigRow[]>();
	for (const r of rows) byPrinter.set(r.printerId, [...(byPrinter.get(r.printerId) ?? []), r]);
	const byNumber = new Map(plates.map((p) => [p.number, p]));
	for (const [printerId, list] of byPrinter)
		for (const [n, row] of matchPlanRows(plates, list)) {
			const plate = byNumber.get(n)!;
			(plate.printerFigures ??= {})[printerId] = toFigure(row);
		}
}

/** The printer's name when it belongs to the build's workspace, else 404 (never leaks a foreign name). */
export function ownPrinterName(tx: Db, view: BuildView, printerId: unknown): string {
	if (typeof printerId !== 'string' || !printerId) throw new ApiError(400, 'printerId is required');
	const p = tx
		.select({ name: printers.name })
		.from(printers)
		.where(and(eq(printers.id, printerId), eq(printers.organizationId, view.build.organizationId)))
		.get();
	if (!p) throw new ApiError(404, 'Not found');
	return p.name;
}

/** Drops stored rows of this printer that match no current plate, then returns the rest keyed by plate number. */
function currentRows(tx: Db, view: BuildView, printerId: string): Map<number, FigRow> {
	const rows = tx
		.select()
		.from(buildPlatePrinterFigures)
		.where(
			and(
				eq(buildPlatePrinterFigures.buildId, view.build.id),
				eq(buildPlatePrinterFigures.printerId, printerId)
			)
		)
		.all();
	const matched = matchPlanRows(view.plates, rows);
	const keep = new Set(matched.values());
	for (const r of rows)
		if (!keep.has(r))
			tx.delete(buildPlatePrinterFigures)
				.where(
					and(
						eq(buildPlatePrinterFigures.buildId, r.buildId),
						eq(buildPlatePrinterFigures.printerId, r.printerId),
						eq(buildPlatePrinterFigures.plateSig, r.plateSig),
						eq(buildPlatePrinterFigures.plateNumber, r.plateNumber)
					)
				)
				.run();
	return matched;
}

function deleteRow(tx: Db, r: FigRow): void {
	tx.delete(buildPlatePrinterFigures)
		.where(
			and(
				eq(buildPlatePrinterFigures.buildId, r.buildId),
				eq(buildPlatePrinterFigures.printerId, r.printerId),
				eq(buildPlatePrinterFigures.plateSig, r.plateSig),
				eq(buildPlatePrinterFigures.plateNumber, r.plateNumber)
			)
		)
		.run();
}

/** A figure to store for one plate of the build. */
export interface FigureInput {
	plate: number;
	estSeconds: number | null;
	grams: number | null;
	filamentGrams?: Record<string, number>;
	fileName?: string | null;
}

const okSeconds = (v: number | null): v is number =>
	v !== null && Number.isFinite(v) && v >= 1 && v <= MAX_FIGURE_SECONDS;
const okGrams = (v: number | null): v is number =>
	v !== null && Number.isFinite(v) && v >= 0 && v <= MAX_FIGURE_GRAMS;

function writeRow(
	tx: Db,
	view: BuildView,
	plate: Plate,
	printerId: string,
	f: { estSeconds: number | null; grams: number | null; filamentGrams: Record<string, number> },
	source: string,
	fileName: string | null,
	now: Date
): void {
	const prev = currentRows(tx, view, printerId).get(plate.number);
	if (prev) deleteRow(tx, prev);
	tx.insert(buildPlatePrinterFigures)
		.values({
			buildId: view.build.id,
			printerId,
			plateSig: plateSig(plate),
			plateNumber: plate.number,
			estSeconds: f.estSeconds,
			grams: f.grams,
			filamentGrams: f.filamentGrams,
			source,
			fileName,
			updatedAt: now
		})
		.run();
}

/**
 * Stores figures for one printer (the upload mode 'printer' of `applyUpload` calls this), replacing the
 * printer's earlier figure of each plate named. Out-of-range seconds/grams are dropped to null; a figure
 * with neither is skipped. `source` is `upload:<build_uploads.id>`. Returns the `plan.figures` payload
 * `{ fileName, printer, printerId, plates (count), unmatched }`. Throws 404 for a foreign printer.
 */
export function writePrinterFigures(
	tx: Db,
	view: BuildView,
	printerId: string,
	figures: FigureInput[],
	source: string,
	now: Date = new Date(),
	opts: { fileName?: string | null; unmatched?: number } = {}
): {
	fileName: string | null;
	printer: string;
	printerId: string;
	plates: number;
	unmatched: number;
} {
	const printer = ownPrinterName(tx, view, printerId);
	if (figures.length > MAX_FIGURE_PLATES) throw new ApiError(400, 'Too many plates');
	const byNumber = new Map(view.plates.map((p) => [p.number, p]));
	let written = 0;
	for (const f of figures) {
		const plate = byNumber.get(f.plate);
		if (!plate) continue;
		const estSeconds = okSeconds(f.estSeconds) ? Math.round(f.estSeconds) : null;
		const grams = okGrams(f.grams) ? f.grams : null;
		if (estSeconds === null && grams === null) continue;
		const fg: Record<string, number> = {};
		for (const [k, v] of Object.entries(f.filamentGrams ?? {})) if (okGrams(v) && v > 0) fg[k] = v;
		writeRow(
			tx,
			view,
			plate,
			printerId,
			{ estSeconds, grams, filamentGrams: fg },
			source,
			f.fileName ?? opts.fileName ?? null,
			now
		);
		written++;
	}
	return {
		fileName: opts.fileName ?? null,
		printer,
		printerId,
		plates: written,
		unmatched: opts.unmatched ?? 0
	};
}

/**
 * `plan.time`: a typed time (and optionally grams) of one plate on one printer; `seconds: null` clears the
 * printer's figure for that plate. Returns the activity payload, or null when nothing changes.
 */
export function setPlateTime(
	tx: Db,
	view: BuildView,
	now: Date,
	plateNumber: number,
	body: unknown
): {
	plate: number;
	printer: string;
	printerId: string;
	seconds: number | null;
	grams?: number | null;
} | null {
	const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
	const plate = view.plates.find((p) => p.number === plateNumber);
	if (!plate) throw new ApiError(404, 'Unknown plate');
	if (b.seconds === undefined && b.grams === undefined)
		throw new ApiError(400, 'Send seconds or grams');
	if (b.seconds !== undefined && b.seconds !== null) {
		if (typeof b.seconds !== 'number' || !Number.isInteger(b.seconds) || !okSeconds(b.seconds))
			throw new ApiError(400, 'seconds must be a whole number from 1 second to 30 days, or null');
	}
	if (b.grams !== undefined && b.grams !== null) {
		if (typeof b.grams !== 'number' || !okGrams(b.grams))
			throw new ApiError(400, `grams must be a number from 0 to ${MAX_FIGURE_GRAMS}, or null`);
	}
	const printer = ownPrinterName(tx, view, b.printerId);
	const printerId = b.printerId as string;
	const prev = currentRows(tx, view, printerId).get(plateNumber);
	const seconds =
		b.seconds === undefined ? (prev?.estSeconds ?? null) : (b.seconds as number | null);
	const grams = b.grams === undefined ? (prev?.grams ?? null) : (b.grams as number | null);
	if (prev && (prev.estSeconds ?? null) === seconds && (prev.grams ?? null) === grams) return null;
	if (!prev && seconds === null && grams === null) return null;
	if (seconds === null && grams === null) {
		if (prev) deleteRow(tx, prev);
	} else {
		writeRow(
			tx,
			view,
			plate,
			printerId,
			{
				estSeconds: seconds,
				grams,
				// Typed seconds alone keep the file's by-role grams; changed total grams drop them.
				filamentGrams: prev && (prev.grams ?? null) === grams ? (prev.filamentGrams ?? {}) : {}
			},
			'user',
			prev?.fileName ?? null,
			now
		);
	}
	return {
		plate: plateNumber,
		printer,
		printerId,
		seconds,
		...(b.grams !== undefined ? { grams } : {})
	};
}

/** The stored figure (own workspace) of one plate on one printer, by name match; used at log time. */
export function figureSecondsFor(
	view: BuildView,
	plateNumber: number,
	printerName: string | null
): number | null {
	if (!printerName) return null;
	const want = printerName.trim().toLowerCase();
	const p = view.planPrinters?.find((x) => x.name.trim().toLowerCase() === want);
	if (!p) return null;
	return (
		view.plates.find((x) => x.number === plateNumber)?.printerFigures?.[p.id]?.estSeconds ?? null
	);
}
