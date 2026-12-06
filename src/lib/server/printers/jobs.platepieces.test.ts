/**
 * Printer jobs on plates of a part split over two plates (`build_plates.part_pieces`): Harness and Straps
 * has 4 pieces on plate 18 and 5 on plate 90. A job on one plate carries, marks and logs only that
 * plate's pieces; a second plate of the part is refused while the first is on a printer.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../access';
import { printerFromCatalog } from '#lib/printers/printer.ts';
import { catalogPrinter } from '#lib/printers/catalog.ts';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildPlates,
	builds,
	member,
	organization,
	printRuns,
	printerJobs,
	printers,
	templates,
	user
} from '../db/schema';
import { createBuild } from '../builds/create';
import { setPartPieces } from '../builds/part-pieces';
import { printingAction } from '../builds/actions';
import { loadBuildView } from '../builds/view';
import { getExpected } from '../org-settings';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { confirmJobRuns, expectOnPrinterJob, linkJob, processStatus } from './jobs';
import { createPrinter } from './store';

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
	Object.entries(view().state[H].comps)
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

const A = [0, 1, 2, 3];
const B = [4, 5, 6, 7, 8];
let printer2: string;

beforeEach(() => {
	const row = db
		.select()
		.from(buildPlates)
		.where(and(eq(buildPlates.buildId, buildId), eq(buildPlates.number, 18)))
		.get()!;
	const { id: _id, ...rest } = row as typeof row & { id?: unknown };
	void _id;
	db.insert(buildPlates)
		.values({ ...rest, number: 90, name: 'Second plate' } as typeof row)
		.run();
	setPartPieces(db, buildId, 'owner', { slug: H, assignment: { 18: A, 90: B } });
	printer2 = createPrinter(db, 'org1', 'owner', {
		name: 'Second Centauri',
		kind: 'elegoo-sdcp',
		host: '10.0.0.10',
		catalogId: 'elegoo-centauri-carbon'
	}).id;
});

const linkTo = (jobId: string, plate: number, comps?: unknown) =>
	linkJob(db, jobId, 'org1', 'owner', buildId, plate, [H], comps);
const run2 = (state: PrinterStatus) => {
	processStatus(db, printer2, state, at(6));
	db.update(printers)
		.set({ lastStatus: state as never })
		.where(eq(printers.id, printer2))
		.run();
	return jobs().find((j) => j.printerId === printer2)!.id;
};

describe('a job on one plate of a split part', () => {
	it('links with that plate pieces by default, marks only them and logs only them', () => {
		const jobId = startJob();
		linkTo(jobId, 18);
		expect(jobs()[0].comps).toEqual(A);
		expect(view().state[H]).toMatchObject({ status: 'Printing', printingComps: A });
		// the plate's own time, not a piece print's
		const plate = db
			.select()
			.from(buildPlates)
			.where(and(eq(buildPlates.buildId, buildId), eq(buildPlates.number, 18)))
			.get()!;
		expect(plate.manualEstSeconds).toBeGreaterThan(0);
		finish('done', 100);
		confirmJobRuns(db, jobId, 'org1', 'owner', {});
		expect(ticked()).toEqual(A);
		expect(view().state[H].status).not.toBe('Printed');
		expect(runs()[0]).toMatchObject({ plateNumber: 18, partSlug: H });
		expect(runs()[0].comps).toEqual(A);
	});
	it('the second plate then completes the part', () => {
		const j1 = startJob();
		linkTo(j1, 18);
		finish('done', 100);
		confirmJobRuns(db, j1, 'org1', 'owner', {});
		processStatus(db, printerId, { state: 'idle', progress: 0 }, at(70));
		processStatus(db, printerId, { ...printing(5, 300), fileName: 'plate2.gcode' }, at(80));
		const j2 = jobs().find((j) => j.fileName === 'plate2.gcode')!.id;
		db.update(printers)
			.set({ lastStatus: printing(5, 300) as never })
			.run();
		linkTo(j2, 90);
		expect(jobs().find((j) => j.id === j2)!.comps).toEqual(B);
		expect(view().state[H].printingComps).toEqual(B);
		processStatus(
			db,
			printerId,
			{ state: 'done', progress: 100, fileName: 'plate2.gcode', layer: 50 },
			at(140)
		);
		confirmJobRuns(db, j2, 'org1', 'owner', {});
		expect(ticked()).toEqual([...A, ...B]);
		expect(view().state[H].status).toBe('Printed');
	});
	it('an explicit list from the client is kept; the same list as the plate default links the same', () => {
		linkTo(startJob(), 90, B);
		expect(jobs()[0].comps).toEqual(B);
	});
	it('a Failed job reprints only that plate', () => {
		const jobId = startJob();
		linkTo(jobId, 18);
		finish('failed', 60);
		confirmJobRuns(db, jobId, 'org1', 'owner', { result: 'Failed' });
		expect(ticked()).toEqual([]);
		expect(runs()[0].comps).toEqual(A);
	});
	it('a plate that also holds other parts: the split part gets its pieces, the others stay whole', () => {
		const other = Object.keys(view().state).find((s) => s !== H)!;
		db.update(buildPlates)
			.set({ parts: [H, other] })
			.where(and(eq(buildPlates.buildId, buildId), eq(buildPlates.number, 18)))
			.run();
		const jobId = startJob();
		linkJob(db, jobId, 'org1', 'owner', buildId, 18, [H, other]);
		expect(jobs()[0].comps).toBeNull();
		expect(view().state[H].printingComps).toEqual(A);
		expect(view().state[other].printingComps ?? null).toBeNull();
		finish('done', 100);
		confirmJobRuns(db, jobId, 'org1', 'owner', {});
		expect(ticked()).toEqual(A);
		expect(view().state[other].status).toBe('Printed');
	});
	it('an automatic link by file name carries the plate pieces too', () => {
		db.update(buildPlates)
			.set({ name: 'Harness Plate Alpha' })
			.where(and(eq(buildPlates.buildId, buildId), eq(buildPlates.number, 18)))
			.run();
		processStatus(
			db,
			printerId,
			{ ...printing(5, 300), fileName: 'Harness Plate Alpha.gcode' },
			at(5)
		);
		{
			expect(jobs()[0].plateNumber).toBe(18);
			expect(jobs()[0].comps).toEqual(A);
		}
	});
});

describe('the second plate of a split part while the first is on a printer', () => {
	it('refuses linking a second live job to the other plate', () => {
		linkTo(startJob(), 18);
		const j2 = run2(printing(5, 300));
		expect(code(() => linkTo(j2, 90))).toBe(409);
		expect(view().state[H].printingComps).toEqual(A);
	});
	it('refuses the expectation for the other plate, naming the plate', () => {
		linkTo(startJob(), 18);
		run2(printing(5, 300));
		let msg = '';
		try {
			expectOnPrinterJob(db, printer2, { buildId, plate: 90, partSlugs: [H], comps: B });
		} catch (e) {
			msg = (e as ApiError).message;
		}
		expect(msg).toMatch(/already printing \(plate 18\)/);
		expect(getExpected(db, 'org1', printer2)).toBeNull();
	});
	it('a skipped automatic link writes no activity row, however often it is retried', () => {
		linkTo(startJob(), 18);
		db.update(buildPlates)
			.set({ name: 'Harness Plate Beta' })
			.where(and(eq(buildPlates.buildId, buildId), eq(buildPlates.number, 90)))
			.run();
		const count = () =>
			db.select().from(activity).where(eq(activity.buildId, buildId)).all().length;
		const before = count();
		const file = { ...printing(5, 300), fileName: 'Harness Plate Beta.gcode' };
		processStatus(db, printer2, file, at(6));
		// a progress step retries the link (every 10%)
		processStatus(db, printer2, { ...file, progress: 15 }, at(7));
		processStatus(db, printer2, { ...file, progress: 25 }, at(8));
		expect(count()).toBe(before);
		expect(jobs().find((j) => j.printerId === printer2)!.buildId).toBeNull();
	});
	it('relinking the same job from one plate to the other is not blocked by itself', () => {
		const jobId = startJob();
		linkTo(jobId, 18);
		linkTo(jobId, 90);
		expect(jobs()[0]).toMatchObject({ plateNumber: 90, comps: B });
		expect(view().state[H].printingComps).toEqual(B);
	});
	it('the expectation of the plate that is printing is accepted', () => {
		startJob();
		printingAction(db, buildId, 'owner', { action: 'start', slugs: [H], plateNumber: 18 });
		expectOnPrinterJob(db, printerId, { buildId, plate: 18, partSlugs: [H], comps: A });
		expect(getExpected(db, 'org1', printerId)).toMatchObject({ comps: A });
	});
});

describe('a build without partPieces', () => {
	it('links a whole-part job with no comps', () => {
		setPartPieces(db, buildId, 'owner', { slug: H, assignment: null });
		linkTo(startJob(), 18);
		expect(jobs()[0].comps).toBeNull();
		expect(view().state[H].printingComps ?? null).toBeNull();
		const j2 = run2(printing(5, 300));
		linkTo(j2, 90);
		expect(jobs().find((j) => j.id === j2)!.buildId).toBe(buildId);
	});
});
