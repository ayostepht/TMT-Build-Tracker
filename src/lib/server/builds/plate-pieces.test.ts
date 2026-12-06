/**
 * A part split over two plates (Harness and Straps: 9 pieces, 4 on plate 18, 5 on plate 90): each plate
 * is started, logged and undone on its own pieces; the part is Printed when its last piece is ticked.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { ApiError } from '../access';
import { openDb, runMigrations, type Db } from '../db';
import { activity, buildPlates, member, organization, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun, deleteRun, printingAction, undoRun } from './actions';
import { setPartPieces } from './part-pieces';
import { createBuild } from './create';
import { loadBuildView } from './view';
import { describeActivity } from '../../domain/activity';
import { snapshotParts } from '../../domain/logrun';
import { platePartProgress, platePieces } from '../../domain/plate-pieces';
import { plateGrams, unitLeft, units } from '../../domain/accounting';

let db: Db;
let templateId: string;
const orgId = 'org1';
const H = 'harness';
const A = [0, 1, 2, 3];
const B = [4, 5, 6, 7, 8];

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	for (const u of ['owner', 'viewer']) {
		db.insert(user)
			.values({ id: u, name: `User ${u}`, email: `${u}@example.test` })
			.run();
		db.insert(member)
			.values({ id: `m-${u}`, organizationId: orgId, userId: u, role: u, createdAt: new Date() })
			.run();
	}
});

/** A build whose plate 18 holds the harness, plus a second plate 90 holding it too. */
function mkSplit(assign = true) {
	const id = createBuild(
		db,
		{ organizationId: orgId, templateId, designId: null, name: 'B', kind: 'build' },
		'owner'
	);
	const row = db
		.select()
		.from(buildPlates)
		.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 18)))
		.get()!;
	const { id: _id, ...rest } = row as typeof row & { id?: unknown };
	void _id;
	db.insert(buildPlates)
		.values({ ...rest, number: 90, name: 'Second plate' } as typeof row)
		.run();
	if (assign) save(id, { 18: A, 90: B });
	return id;
}
const save = (id: string, assignment: Record<number, number[]> | null) =>
	setPartPieces(db, id, 'owner', { slug: H, assignment });
const view = (id: string) => loadBuildView(db, id, 'owner')!;
const status = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		return (e as ApiError).status;
	}
	return 0;
};
const ticked = (id: string) =>
	Object.entries(view(id).state[H].comps)
		.filter(([, v]) => v)
		.map(([k]) => Number(k))
		.sort((a, b) => a - b);
const startPlate = (id: string, plateNumber: number) =>
	printingAction(db, id, 'owner', { action: 'start', slugs: [H], plateNumber });
const logPlate = (id: string, plateNumber: number, result = 'Success') =>
	addRun(db, id, 'owner', {
		plateNumber,
		date: '2026-01-02',
		result,
		hours: 1,
		grams: 40,
		note: ''
	});

describe('assigning pieces to plates', () => {
	it('stores the assignment, writes an activity row and reads back per plate', () => {
		const id = mkSplit();
		const v = view(id);
		expect(platePieces(v, 18, H)).toEqual(A);
		expect(platePieces(v, 90, H)).toEqual(B);
		const row = db.select().from(activity).where(eq(activity.buildId, id)).all().pop()!;
		expect(row.kind).toBe('plate.pieces');
		expect(
			describeActivity({ ...row, at: row.at.toISOString(), userName: 'Ann' } as never, v)
		).toMatch(/plate 18 has 4 pieces.*plate 90 has 5 pieces/);
	});
	it('refuses an incomplete or doubled assignment, a viewer, a non-holding plate and a printing part', () => {
		const id = mkSplit(false);
		expect(status(() => save(id, { 18: A, 90: [4, 5] }))).toBe(400);
		expect(status(() => save(id, { 18: A, 90: [3, 4, 5, 6, 7, 8] }))).toBe(400);
		expect(status(() => save(id, { 18: A }))).toBe(400);
		expect(status(() => save(id, { 18: A, 77: B }))).toBe(400);
		expect(
			status(() => setPartPieces(db, id, 'viewer', { slug: H, assignment: { 18: A, 90: B } }))
		).toBe(403);
		save(id, { 18: A, 90: B });
		startPlate(id, 18);
		expect(status(() => save(id, null))).toBe(400);
	});
	it('can be cleared back to the whole part on every plate', () => {
		const id = mkSplit();
		save(id, null);
		expect(platePieces(view(id), 18, H)).toBeNull();
		expect(platePartProgress(view(id), 18, H)).toBeNull();
	});
});

describe('a plate of a split part', () => {
	it('starts as a piece print of its own pieces and refuses the other plate meanwhile', () => {
		const id = mkSplit();
		startPlate(id, 18);
		expect(view(id).state[H].printingComps).toEqual(A);
		expect(platePartProgress(view(id), 18, H)?.status).toBe('Printing');
		expect(platePartProgress(view(id), 90, H)?.status).toBe('To print');
		expect(status(() => startPlate(id, 90))).toBe(400);
	});
	it('Success on one plate prints that plate only; the second completes the part', () => {
		const id = mkSplit();
		startPlate(id, 18);
		logPlate(id, 18);
		let v = view(id);
		expect(ticked(id)).toEqual(A);
		expect(v.state[H].status).toBe('To print');
		expect(platePartProgress(v, 18, H)).toMatchObject({ status: 'Printed', done: 4, of: 4 });
		expect(platePartProgress(v, 90, H)).toMatchObject({ status: 'To print', done: 0, of: 5 });
		expect(v.runs.at(-1)).toMatchObject({ plateNumber: 18, partSlug: H, comps: A });
		startPlate(id, 90);
		logPlate(id, 90);
		v = view(id);
		expect(v.state[H].status).toBe('Printed');
		expect(ticked(id)).toEqual([...A, ...B]);
	});
	it('logs without a prior start too, and Failed flags only that plate', () => {
		const id = mkSplit();
		logPlate(id, 90, 'Failed');
		const v = view(id);
		expect(v.state[H].status).toBe('Reprint');
		expect(platePartProgress(v, 90, H)?.status).toBe('Reprint');
		expect(platePartProgress(v, 18, H)?.status).toBe('To print');
	});
	it('undo frees only that plate pieces (with the snapshot from before the log)', () => {
		const id = mkSplit();
		startPlate(id, 18);
		logPlate(id, 18);
		const before = snapshotParts(view(id), [H]);
		const { runId, runIds } = logPlate(id, 90);
		expect(view(id).state[H].status).toBe('Printed');
		undoRun(db, id, 'owner', runId, { parts: before, runIds });
		expect(ticked(id)).toEqual(A);
		expect(view(id).state[H].status).toBe('To print');
	});
	it('deleting a plate log recomputes from the run history', () => {
		const id = mkSplit();
		logPlate(id, 18);
		const second = logPlate(id, 90);
		deleteRun(db, id, 'owner', second.runId);
		expect(ticked(id)).toEqual(A);
		expect(view(id).state[H].status).toBe('To print');
	});
	it('an old whole-part log on a build without pieces replays unchanged', () => {
		const id = mkSplit(false);
		logPlate(id, 18);
		expect(view(id).state[H].status).toBe('Printed');
		expect(view(id).runs.at(-1)?.comps ?? null).toBeNull();
		// assigning later does not rewrite that log: the part stays Printed, and a recompute keeps it
		save(id, { 18: A, 90: B });
		const other = logPlate(id, 90, 'Failed');
		deleteRun(db, id, 'owner', other.runId);
		expect(view(id).state[H].status).toBe('Printed');
	});
});

describe('shares of a split part', () => {
	it('each plate takes its piece share of the part grams, and a done plate has nothing left', () => {
		const id = mkSplit();
		const v = view(id);
		const whole = plateGrams(
			v,
			v.plates.find((p) => p.number === 18)!
		);
		const second = plateGrams(
			v,
			v.plates.find((p) => p.number === 90)!
		);
		expect(whole.total).toBeGreaterThan(0);
		expect(whole.total / (whole.total + second.total)).toBeCloseTo(4 / 9, 5);
		startPlate(id, 18);
		logPlate(id, 18);
		const v2 = view(id);
		const u18 = units(v2).find((u) => u.plate === 18)!;
		const u90 = units(v2).find((u) => u.plate === 90)!;
		expect(unitLeft(v2, u18)).toBe(0);
		expect(unitLeft(v2, u90)).toBeCloseTo(
			plateGrams(
				v2,
				v2.plates.find((p) => p.number === 90)!
			).perRun,
			5
		);
	});
});
