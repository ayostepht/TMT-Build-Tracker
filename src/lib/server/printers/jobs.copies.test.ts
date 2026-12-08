/**
 * "How many tires in this print?" for a printer's job: the Tires (16 identical copies, alone on plate
 * 23) linked from the Overview with a COUNT the server resolves, changed while it runs, linked by file
 * name with nobody to ask, and logged with a count at the confirm step. Real named pieces (Harness and
 * Straps, plate 18) refuse a count. Also the `setPieces` printing action behind "Change…" on a part that
 * is printing without a job.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { ApiError } from '../access';
import { printerFromCatalog } from '#lib/printers/printer.ts';
import { catalogPrinter } from '#lib/printers/catalog.ts';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	builds,
	member,
	organization,
	printRuns,
	buildParts,
	templatePrintGeometry,
	printerJobs,
	printers,
	templates,
	user
} from '../db/schema';
import { createBuild } from '../builds/create';
import { addRun, printingAction } from '../builds/actions';
import { loadBuildView } from '../builds/view';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { describeActivity } from '#lib/domain/activity.ts';
import { copiesOnlyPart } from '#lib/domain/plate-pieces.ts';
import { confirmJobRuns, linkJob, processStatus, toJobView } from './jobs';
import { kitRunsBySlug } from '#lib/domain/copies-total.ts';
import { plateRunGrams } from '#lib/domain/printer-match.ts';
import { createPrinter } from './store';

const T = 'tires';
const H = 'harness';
let db: Db;
let buildId: string;
let printerId: string;
const T0 = new Date('2026-11-03T10:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const printing = (progress: number, elapsedSec: number): PrinterStatus => ({
	state: 'printing',
	progress,
	fileName: 'whatever.gcode',
	elapsedSec,
	remainingSec: 3000,
	layer: 10,
	totalLayers: 100
});
const jobs = () => db.select().from(printerJobs).all();
const view = () => loadBuildView(db, buildId, 'owner')!;
const runs = () => db.select().from(printRuns).where(eq(printRuns.buildId, buildId)).all();
const ticked = () =>
	Object.entries(view().state[T].comps)
		.filter(([, v]) => v)
		.map(([k]) => Number(k))
		.sort((a, b) => a - b);
const code = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		return (e as ApiError).status;
	}
	return 0;
};
/** The job is running and the printer's last status is stored (what a manual link reads). */
const startJob = (progress = 5, elapsed = 300) => {
	processStatus(db, printerId, printing(progress, elapsed), at(5));
	db.update(printers)
		.set({ lastStatus: printing(progress, elapsed) as never })
		.run();
	return jobs()[0].id;
};
const finish = (state: 'done' | 'failed', progress: number) =>
	processStatus(db, printerId, { state, progress, fileName: 'whatever.gcode', layer: 50 }, at(65));

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	db.insert(user).values({ id: 'owner', name: 'Olive', email: 'o@example.test' }).run();
	db.insert(user).values({ id: 'viewer', name: 'Vic', email: 'v@example.test' }).run();
	db.insert(organization)
		.values({ id: 'org1', name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	for (const [id, role] of [
		['owner', 'owner'],
		['viewer', 'viewer']
	])
		db.insert(member)
			.values({ id: `m-${id}`, organizationId: 'org1', userId: id, role, createdAt: new Date() })
			.run();
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	buildId = createBuild(
		db,
		{ organizationId: 'org1', templateId, designId: null, name: 'Columbus' },
		'owner'
	);
	db.update(builds)
		.set({ printer: printerFromCatalog(catalogPrinter('elegoo-centauri-carbon')!, 1) })
		.where(eq(builds.id, buildId))
		.run();
	printerId = createPrinter(db, 'org1', 'owner', {
		name: 'Shop Centauri',
		kind: 'elegoo-sdcp',
		host: '10.0.0.9',
		catalogId: 'elegoo-centauri-carbon'
	}).id;
});

const link = (jobId: string, count?: unknown, comps?: unknown, plate = 23) =>
	linkJob(db, jobId, 'org1', 'owner', buildId, plate, undefined, comps, count);
const st = () => view().state[T];
const jobComps = () => jobs()[0].comps;

describe('linking the tires with a count', () => {
	it('links the first N pieces still to print and marks just them Printing', () => {
		link(startJob(), 2);
		expect(jobs()[0]).toMatchObject({ buildId, plateNumber: 23, partSlugs: [T] });
		expect(jobComps()).toEqual([0, 1]);
		expect(st()).toMatchObject({ status: 'Printing', printingComps: [0, 1] });
		expect(toJobView(jobs()[0], 'Shop Centauri').comps).toEqual([0, 1]);
	});
	it('resolves against what is left now, never a list from the client', () => {
		// pieces 0 and 1 are done
		addRun(db, buildId, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps: [0, 1]
		});
		expect(ticked()).toEqual([0, 1]);
		link(startJob(), 3);
		expect(jobComps()).toEqual([2, 3, 4]);
	});
	it('a count of every piece left is the whole-part link (no list)', () => {
		link(startJob(), 16);
		expect(jobComps()).toBeNull();
		expect(st().status).toBe('Printing');
		expect(st().printingComps ?? null).toBeNull();
	});
	it('changing the count of a linked job updates the job and the part, up and down, and back to all', () => {
		const jobId = startJob();
		link(jobId, 2);
		link(jobId, 5);
		expect(jobComps()).toEqual([0, 1, 2, 3, 4]);
		expect(st().printingComps).toEqual([0, 1, 2, 3, 4]);
		link(jobId, 1);
		expect(jobComps()).toEqual([0]);
		expect(st().printingComps).toEqual([0]);
		// all of them again clears the list instead of inheriting the old one
		link(jobId, 16);
		expect(jobComps()).toBeNull();
		expect(st().printingComps ?? null).toBeNull();
		expect(st().status).toBe('Printing');
	});
	it('refuses a bad count and a count together with a list', () => {
		const jobId = startJob();
		for (const bad of [0, 17, -1, 2.5, '2', null, NaN, Infinity, {}, [2]]) {
			// null means "no count": a plain link, not an error; the rest are 400s
			if (bad === null) continue;
			expect(
				code(() => link(jobId, bad)),
				String(bad)
			).toBe(400);
		}
		expect(code(() => link(jobId, 2, [0, 1]))).toBe(400);
		expect(jobs()[0].buildId).toBeNull();
	});
	it('refuses a count for real named pieces and for a plate of several parts', () => {
		const jobId = startJob();
		expect(code(() => link(jobId, 2, undefined, 18))).toBe(400);
		expect(code(() => link(jobId, 1, undefined, 1))).toBe(400);
		expect(jobs()[0].buildId).toBeNull();
	});
	it('refuses a count once the job is logged', () => {
		const jobId = startJob();
		link(jobId, 2);
		finish('done', 100);
		confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Success' });
		expect(code(() => link(jobId, 3))).toBe(409);
	});
	it('a viewer-level request never gets here (editors only is the route; the job stays unlinked on a bad one)', () => {
		const jobId = startJob();
		expect(code(() => link(jobId, 99))).toBe(400);
		expect(jobs()[0].comps).toBeNull();
	});
});

describe('a job linked by file name (nobody to ask)', () => {
	const autoJob = () => {
		processStatus(db, printerId, { ...printing(5, 300), fileName: 'Plate 23 tires.gcode' }, at(5));
		db.update(printers)
			.set({ lastStatus: { ...printing(5, 300), fileName: 'Plate 23 tires.gcode' } as never })
			.run();
		return jobs()[0].id;
	};
	it('links the plate as all that are left, with no list, and the part is Printing', () => {
		autoJob();
		expect(jobs()[0]).toMatchObject({ plateNumber: 23, partSlugs: [T], comps: null });
		expect(st().status).toBe('Printing');
		expect(st().printingComps ?? null).toBeNull();
	});
	it('"Change…" afterwards relinks with a count', () => {
		const jobId = autoJob();
		link(jobId, 4);
		expect(jobComps()).toEqual([0, 1, 2, 3]);
		expect(st().printingComps).toEqual([0, 1, 2, 3]);
	});
	it('finishing asks for the count: the confirm step logs exactly that many and ticks them', () => {
		const jobId = autoJob();
		processStatus(
			db,
			printerId,
			{ state: 'done', progress: 100, fileName: 'Plate 23 tires.gcode', layer: 50 },
			at(65)
		);
		const { runIds } = confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Success', count: 3 });
		expect(runIds).toHaveLength(1);
		expect(runs()[0]).toMatchObject({
			plateNumber: 23,
			partSlug: T,
			comps: [0, 1, 2],
			result: 'Success'
		});
		expect(ticked()).toEqual([0, 1, 2]);
		expect(st().status).toBe('To print');
		expect(st().printingComps ?? null).toBeNull();
	});
	it('with no count the whole plate is logged: every piece left, stored explicitly', () => {
		const jobId = autoJob();
		processStatus(
			db,
			printerId,
			{ state: 'done', progress: 100, fileName: 'Plate 23 tires.gcode', layer: 50 },
			at(65)
		);
		confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Success' });
		expect(runs()[0].comps).toEqual(Array.from({ length: 16 }, (_, i) => i));
		expect(st().status).toBe('Printed');
	});
});

describe('the confirm step with a count', () => {
	const done = (count: number | undefined, extra: Record<string, unknown> = {}) => {
		const jobId = startJob();
		link(jobId, 4);
		finish('done', 100);
		return {
			jobId,
			run: () =>
				confirmJobRuns(db, jobId, 'org1', 'owner', {
					result: 'Success',
					...(count !== undefined ? { count } : {}),
					...extra
				})
		};
	};
	it('what the job holds is logged when no count is sent', () => {
		done(undefined).run();
		expect(runs()[0].comps).toEqual([0, 1, 2, 3]);
		expect(ticked()).toEqual([0, 1, 2, 3]);
	});
	it('a count replaces the job list and is resolved from what is left', () => {
		done(2).run();
		expect(runs()[0].comps).toEqual([0, 1]);
		expect(ticked()).toEqual([0, 1]);
		expect(st().status).toBe('To print');
	});
	it('a count of all that are left logs them all and prints the part', () => {
		done(16).run();
		expect(runs()[0].comps).toHaveLength(16);
		expect(st().status).toBe('Printed');
	});
	it('a failed print with a count logs Failed for those pieces and flags the part for a reprint', () => {
		const jobId = startJob();
		link(jobId, 4);
		finish('failed', 40);
		confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Failed', count: 3 });
		expect(runs()[0]).toMatchObject({ result: 'Failed', comps: [0, 1, 2] });
		expect(ticked()).toEqual([]);
	});
	it('refuses a bad count, and Partial with a count', () => {
		for (const bad of [0, 17, 1.5, '2']) {
			const { jobId } = done(undefined);
			expect(
				code(() => confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Success', count: bad })),
				String(bad)
			).toBe(400);
			db.delete(printRuns).run();
			db.delete(printerJobs).run();
		}
		const { jobId } = done(undefined);
		expect(
			code(() => confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Partial', count: 2 }))
		).toBe(400);
		expect(runs()).toHaveLength(0);
	});
	it('a count on a job of real named pieces is refused', () => {
		const jobId = startJob();
		linkJob(db, jobId, 'org1', 'owner', buildId, 18, [H], [0, 1]);
		finish('done', 100);
		expect(
			code(() => confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Success', count: 1 }))
		).toBe(400);
		expect(runs()).toHaveLength(0);
	});
});

describe('"Change…" on a part that is printing without a job (setPieces)', () => {
	const start = (comps?: number[]) =>
		printingAction(db, buildId, 'owner', {
			action: 'start',
			slugs: [T],
			...(comps ? { comps } : {})
		});
	const set = (count: unknown, slugs: string[] = [T]) =>
		printingAction(db, buildId, 'owner', { action: 'setPieces', slugs, count });
	it('changes the count of a printing part, and all of them clears the list', () => {
		start([0, 1]);
		set(5);
		expect(st().printingComps).toEqual([0, 1, 2, 3, 4]);
		set(16);
		expect(st().status).toBe('Printing');
		expect(st().printingComps ?? null).toBeNull();
		set(1);
		expect(st().printingComps).toEqual([0]);
	});
	it('also changes the list of the running job linked to the part', () => {
		const jobId = startJob();
		link(jobId, 2);
		set(6);
		expect(jobComps()).toEqual([0, 1, 2, 3, 4, 5]);
	});
	it('refuses a part that is not printing, bad counts, real pieces and several parts', () => {
		expect(code(() => set(2))).toBe(400);
		start([0, 1]);
		for (const bad of [0, 17, 2.5, '3', null, undefined])
			expect(
				code(() => set(bad)),
				String(bad)
			).toBe(400);
		expect(code(() => set(2, [T, H]))).toBe(400);
		printingAction(db, buildId, 'owner', { action: 'start', slugs: [H], comps: [0, 1] });
		expect(code(() => set(1, [H]))).toBe(400);
		expect(st().printingComps).toEqual([0, 1]);
	});
	it('is an activity with a sentence', () => {
		start([0, 1]);
		set(3);
		const a = db
			.select()
			.from(activity)
			.all()
			.find((x) => x.kind === 'printing.pieces')!;
		expect(a.payload).toMatchObject({ slugs: [T], count: 3, of: 16 });
		expect(
			describeActivity(
				view().activity.find((x) => x.kind === 'printing.pieces')!,
				view()
			)
		).toMatch(/changed the print to 3 of 16 pieces of Tires/);
	});
	it('a viewer cannot change it', () => {
		start([0, 1]);
		expect(
			code(() =>
				printingAction(db, buildId, 'viewer', { action: 'setPieces', slugs: [T], count: 2 })
			)
		).toBe(403);
	});
});

describe('copiesOnlyPart', () => {
	it('is the tires alone on their plate, with two or more left', () => {
		expect(copiesOnlyPart(view(), 23)).toMatchObject({ slug: T, of: 16, name: 'Tires' });
		expect(copiesOnlyPart(view(), 23)!.left).toHaveLength(16);
		// real named pieces, a plate of several parts, an unknown plate
		expect(copiesOnlyPart(view(), 18)).toBeNull();
		expect(copiesOnlyPart(view(), 1)).toBeNull();
		expect(copiesOnlyPart(view(), 999)).toBeNull();
	});
	it('is gone with one tire left or once the part is printed', () => {
		addRun(db, buildId, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps: Array.from({ length: 15 }, (_, i) => i)
		});
		expect(copiesOnlyPart(view(), 23)).toBeNull();
	});
});

describe('one print of the tires at a time', () => {
	/** A second printer with its own running job nobody linked. */
	const secondJob = () => {
		const p2 = createPrinter(db, 'org1', 'owner', {
			name: 'Second printer',
			kind: 'elegoo-sdcp',
			host: '10.0.0.10',
			catalogId: 'elegoo-centauri-carbon'
		}).id;
		return db
			.insert(printerJobs)
			.values({ printerId: p2, fileName: 'other.gcode', status: 'printing', startedAt: at(6) })
			.returning()
			.get().id;
	};
	it('a second job is refused with a 409 while the first is running, and its own count can change', () => {
		const a = startJob();
		link(a, 2);
		const b = secondJob();
		expect(code(() => link(b, 3))).toBe(409);
		expect(code(() => link(b))).toBe(409);
		expect(
			db
				.select()
				.from(printerJobs)
				.all()
				.find((j) => j.id === b)!.buildId
		).toBeNull();
		expect(() => link(a, 4)).not.toThrow();
		expect(jobComps()).toEqual([0, 1, 2, 3]);
	});
	it('stays refused while the first job is finished but not logged, and is free once it is logged', () => {
		const a = startJob();
		link(a, 2);
		finish('done', 100);
		const b = secondJob();
		expect(code(() => link(b, 3))).toBe(409);
		confirmJobRuns(db, a, 'org1', 'owner', { result: 'Success' });
		link(b, 3);
		const j = db
			.select()
			.from(printerJobs)
			.all()
			.find((x) => x.id === b)!;
		expect(j.comps).toEqual([2, 3, 4]);
	});
	it('a dismissed first job frees the plate too', () => {
		const a = startJob();
		link(a, 2);
		finish('failed', 40);
		db.update(printerJobs).set({ runId: 'dismissed' }).where(eq(printerJobs.id, a)).run();
		expect(() => link(secondJob(), 2)).not.toThrow();
	});
});

describe('grams of a counted job', () => {
	const full = () => plateRunGrams(view(), 23)!;
	it("2 of 16 logs the pieces' share, not the whole plate; typed grams win", () => {
		const a = startJob();
		link(a, 2);
		finish('done', 100);
		confirmJobRuns(db, a, 'org1', 'owner', { result: 'Success' });
		expect(runs()[0].grams).toBeCloseTo(full() / 8, 1);
		expect(runs()[0].grams!).toBeLessThan(full() / 4);
	});
	it('a count on the confirm step scales the same way, and typed grams win', () => {
		const a = startJob();
		link(a);
		finish('done', 100);
		confirmJobRuns(db, a, 'org1', 'owner', { result: 'Success', count: 4, grams: 77 });
		expect(runs()[0].grams).toBe(77);
	});
	it('a count without typed grams: 4 of 16 is a quarter of the plate', () => {
		const a = startJob();
		link(a);
		finish('done', 100);
		confirmJobRuns(db, a, 'org1', 'owner', { result: 'Success', count: 4 });
		expect(runs()[0].grams).toBeCloseTo(full() / 4, 1);
	});
	it('a job that took all 16 logs the whole plate', () => {
		const a = startJob();
		link(a);
		finish('done', 100);
		confirmJobRuns(db, a, 'org1', 'owner', { result: 'Success' });
		expect(runs()[0].grams).toBeCloseTo(full(), 1);
	});
	it('a hand log of 2 pieces (the no-printer path) stores the same share', () => {
		addRun(db, buildId, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps: [0, 1],
			grams: null
		});
		// the log sheet prefills grams by `pieceShare` of the plate; the server keeps what it is sent
		expect(runs()[0].grams).toBeNull();
	});
});

describe('the tire total shrinking under stored indexes', () => {
	it('loads the view and still mutates when a stored piece index is past the new total', () => {
		printingAction(db, buildId, 'owner', { action: 'start', slugs: [T], comps: [9, 10] });
		db.insert(printerJobs)
			.values({
				printerId,
				buildId,
				plateNumber: 23,
				partSlugs: [T],
				comps: [12],
				fileName: 'x.gcode',
				status: 'printing',
				startedAt: at(6)
			})
			.run();
		const row = db
			.select()
			.from(templatePrintGeometry)
			.all()
			.find((g) => g.slug === T)!;
		const fp = row.footprint as { pieces: { copies: number }[] };
		db.update(templatePrintGeometry)
			.set({
				footprint: { ...fp, pieces: [{ ...fp.pieces[0], copies: 8 }, ...fp.pieces.slice(1)] }
			})
			.where(eq(templatePrintGeometry.slug, T))
			.run();
		expect(view().parts.find((p) => p.slug === T)!.components).toHaveLength(8);
		expect(() => view()).not.toThrow();
		expect(() =>
			printingAction(db, buildId, 'owner', {
				action: 'setStart',
				slugs: [T],
				when: new Date().toISOString()
			})
		).not.toThrow();
		expect(() =>
			printingAction(db, buildId, 'owner', { action: 'stop', slugs: [T] })
		).not.toThrow();
		expect(db.select().from(buildParts).all().length).toBeGreaterThan(0);
	});
});

describe('kitRunsBySlug', () => {
	it('skips a malformed layout row instead of throwing', () => {
		const rows = [
			{ runs: 2, parts: [T] },
			{ runs: 3, parts: undefined as unknown as string[] },
			{ runs: 1, parts: null as unknown as string[] }
		];
		expect(kitRunsBySlug(rows).get(T)).toBe(2);
	});
});
