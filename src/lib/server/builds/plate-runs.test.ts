/**
 * "Number of prints for this plate" (`updatePlate` with `runs`): totals stay, per-print figures
 * re-split, logged prints count, part statuses replay, refusals. Also pins what an upload does with
 * a plate named "... (PRINT X2)" in both modes.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { describeActivity } from '#lib/domain/activity.ts';
import { plateGrams, timeStats, units, estTotal } from '#lib/domain/accounting.ts';
import { piecesLeft } from '#lib/domain/actions.ts';
import type { BuildView } from '#lib/domain/types.ts';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildPlates,
	builds,
	buildParts,
	member,
	organization,
	printRuns,
	printerJobs,
	printers,
	templates,
	user
} from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { makeProjectThreeMf } from '../threemf/fixtures';
import { parseThreeMfBytes } from '../threemf';
import { addRun, deleteRun, setPartStatus, updatePlate, printingAction } from './actions';
import { createBuild } from './create';
import { applyUpload, createUpload } from './plates';
import { onBuildEvents } from './test-helpers';
import { loadBuildView } from './view';

let db: Db;
let templateId: string;
const orgId = 'org1';
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-plate-runs-')), 'unused.db');

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	for (const [u, role] of [
		['owner', 'owner'],
		['viewer', 'viewer']
	]) {
		db.insert(user)
			.values({ id: u, name: `User ${u}`, email: `${u}@example.test`, createdAt: new Date() })
			.run();
		db.insert(member)
			.values({ id: `m-${u}`, organizationId: orgId, userId: u, role, createdAt: new Date() })
			.run();
	}
});

const mk = (plateLayout?: string) =>
	createBuild(
		db,
		{ organizationId: orgId, templateId, designId: null, name: 'B', plateLayout },
		'owner'
	);
const view = (id: string) => loadBuildView(db, id, 'owner')!;
const plate = (id: string, n: number) => view(id).plates.find((p) => p.number === n)!;
const setRuns = (id: string, n: number, runs: number, user = 'owner') =>
	updatePlate(db, id, user, n, { runs });
const log = (id: string, n: number, over: Record<string, unknown> = {}) =>
	addRun(db, id, 'owner', { date: '2026-03-01', result: 'Success', plateNumber: n, ...over });

/** What the plate costs in all: time, grams (plate and unit accounting). */
function totals(v: BuildView, n: number) {
	const p = v.plates.find((x) => x.number === n)!;
	const unit = units(v).find((u) => u.plate === n)!;
	return {
		seconds: (p.estSeconds ?? 0) * p.runs,
		grams: plateGrams(v, p).total,
		unitGrams: estTotal(v, unit),
		build: timeStats(v).totalSec
	};
}

describe('what an upload does with "(PRINT X2)" in a plate name', () => {
	async function upload(id: string) {
		const bytes = makeProjectThreeMf({
			sliced: true,
			filamentTypes: ['TPU'],
			plates: [
				{
					name: 'TPU 95A - TIRES (PRINT X2)',
					prediction: 100000,
					weight: 450,
					filaments: { 1: 450 },
					objects: [{ name: '3DTMT P TIRE REV A.STEP' }]
				}
			]
		});
		const parsed = await parseThreeMfBytes(bytes);
		return createUpload(
			db,
			id,
			'owner',
			{ name: 'tires.3mf', size: bytes.length },
			parsed,
			view(id)
		);
	}

	it('"Use these plates" keeps two runs on the one-part plate', async () => {
		const id = mk();
		const up = await upload(id);
		expect(Object.values(up.suggestions.mapping)).toContain('tires');
		applyUpload(db, id, 'owner', up.uploadId, {
			mapping: up.suggestions.mapping,
			filamentMap: { '1': 'tire' }
		});
		expect(plate(id, 1)).toMatchObject({
			name: 'TPU 95A - TIRES (PRINT X2)',
			parts: ['tires'],
			// the tires are N copies: one run holding all of them, totals kept (2 x 100000 s, 2 x 450 g)
			runs: 1,
			perPartRuns: false,
			estSeconds: 200000,
			slicerGrams: 900
		});
		expect(view(id).parts.find((p) => p.slug === 'tires')!.copies).toBe(16);
	});

	it('"Keep my plates" leaves the kit plate and its runs alone', async () => {
		const id = mk();
		const before = plate(id, 23);
		const up = await upload(id);
		applyUpload(db, id, 'owner', up.uploadId, {
			mode: 'template',
			mapping: up.suggestions.mapping,
			filamentMap: { '1': 'tire' }
		});
		expect(plate(id, 23)).toMatchObject({ runs: before.runs, parts: ['tires'] });
	});
});

const H = 'handle-left';
/** The kit has no two-run plate left that is not the tires (those are copies, see below): make plate 1 one. */
function twoRuns(): string {
	const id = mk();
	db.update(buildPlates)
		.set({ runs: 2, estSeconds: 100000 })
		.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
		.run();
	return id;
}

describe('changing the number of prints', () => {
	it('re-splits a plate: same total time and grams', () => {
		const id = twoRuns();
		expect(plate(id, 1)).toMatchObject({ runs: 2, estSeconds: 100000 });
		const before = totals(view(id), 1);
		const events = onBuildEvents(id);
		setRuns(id, 1, 4);
		const p = plate(id, 1);
		expect(p.runs).toBe(4);
		expect(p.estSeconds).toBe(50000);
		const after = totals(view(id), 1);
		expect(after.seconds).toBeCloseTo(before.seconds, -1);
		expect(after.grams).toBeCloseTo(before.grams, 0);
		expect(after.unitGrams).toBeCloseTo(before.unitGrams, 0);
		expect(after.build).toBeCloseTo(before.build, -1);
		expect(events.at(-1)?.kind).toBe('plate.runs');
		// back to the kit's own count: the note returns
		setRuns(id, 1, 2);
		expect(plate(id, 1)).toMatchObject({ runs: 2, estSeconds: 100000 });
	});

	it('re-splits an uploaded sliced plate: file time, file grams and grams by color', async () => {
		const id = twoRuns();
		const bytes = makeProjectThreeMf({
			sliced: true,
			filamentTypes: ['TPU'],
			plates: [
				{
					name: 'TIRES (PRINT X2)',
					prediction: 100000,
					weight: 450,
					filaments: { 1: 450 },
					objects: [{ name: '3DTMT P TIRE REV A.STEP' }]
				}
			]
		});
		const parsed = await parseThreeMfBytes(bytes);
		const up = createUpload(
			db,
			id,
			'owner',
			{ name: 't.3mf', size: bytes.length },
			parsed,
			view(id)
		);
		applyUpload(db, id, 'owner', up.uploadId, {
			mapping: { [Object.keys(up.suggestions.mapping)[0]]: H },
			filamentMap: { '1': 'primary' }
		});
		const before = totals(view(id), 1);
		expect(before).toMatchObject({ seconds: 200000, grams: 900 });
		setRuns(id, 1, 4);
		const p = plate(id, 1);
		expect(p).toMatchObject({ runs: 4, estSeconds: 50000, slicerGrams: 225 });
		expect(p.filamentGrams).toEqual({ primary: 225 });
		expect(totals(view(id), 1)).toMatchObject({ seconds: 200000, grams: 900, unitGrams: 900 });
		setRuns(id, 1, 1);
		expect(plate(id, 1)).toMatchObject({ runs: 1, estSeconds: 200000, slicerGrams: 900 });
	});

	it('re-splits typed grams and a manual time', () => {
		const id = twoRuns();
		updatePlate(db, id, 'owner', 1, { slicerGrams: 400, manualEstSeconds: 90000 });
		const before = totals(view(id), 1);
		expect(before).toMatchObject({ seconds: 180000, grams: 800 });
		setRuns(id, 1, 8);
		const p = plate(id, 1);
		expect(p).toMatchObject({ runs: 8, slicerGrams: 100, estSeconds: 22500, estSource: 'manual' });
		expect(p.gramsSource).toBe('user');
		expect(totals(view(id), 1)).toMatchObject({ seconds: 180000, grams: 800, unitGrams: 800 });
	});

	it('moves a one-run plate to several prints', () => {
		const id = twoRuns();
		const n = view(id).plates.find((p) => p.runs === 1 && !p.perPartRuns && p.estSeconds)!.number;
		const before = totals(view(id), n);
		setRuns(id, n, 4);
		expect(plate(id, n).runs).toBe(4);
		const after = totals(view(id), n);
		expect(after.seconds).toBeCloseTo(before.seconds, -1);
		expect(after.grams).toBeCloseTo(before.grams, 0);
	});

	it('writes one activity row with a sentence, and nothing when the number is the same', () => {
		const id = twoRuns();
		const rows = () => db.select().from(activity).where(eq(activity.buildId, id)).all();
		const n0 = rows().length;
		setRuns(id, 1, 2);
		expect(rows()).toHaveLength(n0);
		setRuns(id, 1, 4);
		const a = rows().at(-1)!;
		expect(a).toMatchObject({ kind: 'plate.runs' });
		expect(a.payload).toMatchObject({ number: 1, from: 2, to: 4 });
		expect(
			describeActivity(
				{ id: 'x', userId: 'owner', userName: 'Owen', kind: a.kind, payload: a.payload, at: '' },
				view(id)
			)
		).toBe('Owen changed plate 1 to 4 prints (was 2)');
	});

	it('validates the number and the role', () => {
		const id = twoRuns();
		for (const bad of [0, 21, 2.5, '3', null, -1])
			expect(() => setRuns(id, 1, bad as number)).toThrow(/whole number from 1 to 20/);
		expect(() => updatePlate(db, id, 'owner', 1, { runs: 3, slicerGrams: 5 })).toThrow(/own/);
		expect(() => setRuns(id, 1, 3, 'viewer')).toThrow(/cannot edit/);
		expect(() => setRuns(id, 99, 3)).toThrow(/Unknown plate/);
		expect(plate(id, 1).runs).toBe(2);
	});

	it('works on a draft', () => {
		const id = twoRuns();
		db.update(builds).set({ kind: 'draft' }).where(eq(builds.id, id)).run();
		setRuns(id, 1, 4);
		expect(plate(id, 1).runs).toBe(4);
	});
});

describe('prints already logged', () => {
	it('count toward the new number: the floor is the successes logged', () => {
		const id = twoRuns();
		log(id, 1);
		log(id, 1);
		expect(plate(id, 1).runs).toBe(2);
		expect(view(id).state[H].status).toBe('Printed');
		expect(() => setRuns(id, 1, 1)).toThrow(/at least 2/);
		setRuns(id, 1, 2);
	});

	it('1 of 2 logged, down to 1: the part is Printed', () => {
		const id = twoRuns();
		log(id, 1);
		expect(view(id).state[H].status).toBe('Printing');
		setRuns(id, 1, 1);
		expect(view(id).state[H]).toMatchObject({ status: 'Printed', printedOn: '2026-03-01' });
	});

	it('1 of 2 logged, up to 4: still between prints', () => {
		const id = twoRuns();
		log(id, 1);
		setRuns(id, 1, 4);
		expect(view(id).state[H].status).toBe('Printing');
		const a = db.select().from(activity).where(eq(activity.buildId, id)).all().at(-1)!;
		expect(a.payload).toMatchObject({ from: 2, to: 4, recomputed: [] });
	});

	it('a Printed plate whose logs reached the old number goes back between prints when raised', () => {
		const id = twoRuns();
		log(id, 1);
		log(id, 1);
		expect(view(id).state[H].status).toBe('Printed');
		setRuns(id, 1, 4);
		expect(view(id).state[H]).toMatchObject({ status: 'Printing', printedOn: null });
		// and lowering again completes it from the logs
		setRuns(id, 1, 2);
		expect(view(id).state[H].status).toBe('Printed');
	});

	it('never demotes a part marked Printed by hand', () => {
		const id = twoRuns();
		setPartStatus(db, id, 'owner', H, { status: 'Printed' });
		setRuns(id, 1, 4);
		expect(view(id).state[H].status).toBe('Printed');
		log(id, 1); // one of 4 logged; the part stays Printed
		setRuns(id, 1, 3);
		expect(view(id).state[H].status).toBe('Printed');
	});

	it('deleting a log lowers the floor again', () => {
		const id = twoRuns();
		const { runId } = log(id, 1);
		log(id, 1);
		expect(() => setRuns(id, 1, 1)).toThrow(/at least 2/);
		deleteRun(db, id, 'owner', runId);
		setRuns(id, 1, 1);
		expect(plate(id, 1).runs).toBe(1);
	});
});

describe('plates whose number of prints is fixed', () => {
	it('refuses a plate printed in runs of its own (the rims)', () => {
		const id = mk('h2d');
		const rims = view(id).plates.find((p) => p.perPartRuns)!;
		expect(() => setRuns(id, rims.number, 3)).toThrow(/runs of its own/);
	});

	it('refuses an arranged plate', () => {
		const id = twoRuns();
		db.update(buildPlates)
			.set({ source: 'arranged' })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
			.run();
		expect(() => setRuns(id, 1, 3)).toThrow(/arrange/);
	});

	it('refuses a plate that holds only some pieces of a part', () => {
		const id = twoRuns();
		db.update(buildPlates)
			.set({ partPieces: { [H]: [0, 1, 2] } })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
			.run();
		expect(() => setRuns(id, 1, 3)).toThrow(/some pieces/);
	});

	it('refuses while a part is printing, but allows it between two prints', () => {
		const id = twoRuns();
		log(id, 1);
		setRuns(id, 1, 3); // between prints: fine
		printingAction(db, id, 'owner', { action: 'start', slugs: [H] });
		expect(view(id).state[H].status).toBe('Printing');
		expect(() => setRuns(id, 1, 4)).toThrow(/printing now/);
		expect(plate(id, 1).runs).toBe(3);
	});

	it('refuses while a live printer job is linked to the plate', () => {
		const id = twoRuns();
		db.insert(printers)
			.values({
				id: 'pr1',
				organizationId: orgId,
				name: 'P',
				kind: 'elegoo',
				host: '192.0.2.1',
				enabled: true
			} as never)
			.run();
		db.insert(printerJobs)
			.values({
				id: 'j1',
				printerId: 'pr1',
				buildId: id,
				plateNumber: 1,
				partSlugs: [],
				status: 'printing',
				fileName: 'x.gcode',
				startedAt: new Date()
			} as never)
			.run();
		expect(() => setRuns(id, 1, 4)).toThrow(/printer is printing/);
	});

	it('refuses a plate with logs for only some of its parts', () => {
		const id = twoRuns();
		const p = view(id).plates.find((x) => x.parts.length >= 2 && x.runs === 1)!;
		log(id, p.number, { partSlugs: [p.parts[0]] });
		expect(() => setRuns(id, p.number, 2)).toThrow(/only some of its parts/);
	});
});

describe('identical copies (the tires): any number per print', () => {
	const T = 'tires';
	const pieces = (id: string, comps: number[], over: Record<string, unknown> = {}) =>
		addRun(db, id, 'owner', {
			date: '2026-03-01',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps,
			...over
		});

	it('gives the tires 16 generated pieces and reads their two-run plate as one run with the same totals', () => {
		const id = mk();
		const raw = db
			.select()
			.from(buildPlates)
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
			.get()!;
		expect(raw.runs).toBe(2);
		const v = view(id);
		const part = v.parts.find((p) => p.slug === T)!;
		expect(part.copies).toBe(16);
		expect(part.components).toHaveLength(16);
		expect(part.components[0].name).toBe('Copy 1 of 16');
		expect(plate(id, 23)).toMatchObject({ runs: 1, runNote: null, estSeconds: 167796 * 2 });
		expect(timeStats(v).totalSec).toBeGreaterThanOrEqual(167796 * 2);
		// other parts keep no pieces
		expect(v.parts.find((p) => p.slug === 'handle-left')!.copies).toBeUndefined();
	});

	it('two, then six, then the rest: Printed at 16, a share of the plate total each time', () => {
		const id = mk();
		printingAction(db, id, 'owner', { action: 'start', slugs: [T], comps: [0, 1] });
		expect(view(id).state[T]).toMatchObject({ status: 'Printing', printingComps: [0, 1] });
		pieces(id, [0, 1]);
		let st = view(id).state[T];
		expect(st.status).toBe('To print');
		expect(Object.values(st.comps).filter(Boolean)).toHaveLength(2);
		pieces(id, [2, 3, 4, 5, 6, 7]);
		expect(view(id).state[T].status).toBe('To print');
		pieces(id, [8, 9, 10, 11, 12, 13, 14, 15]);
		st = view(id).state[T];
		expect(st.status).toBe('Printed');
		expect(Object.values(st.comps).filter(Boolean)).toHaveLength(16);
	});

	it('a whole-plate log needs no run count: one success completes the part', () => {
		const id = mk();
		log(id, 23);
		expect(view(id).state[T].status).toBe('Printed');
	});

	it('the number of prints of that plate is fixed, the pieces decide', () => {
		const id = mk();
		expect(() => setRuns(id, 23, 4)).toThrow(/pieces on this plate decide/);
	});
});

describe('limits of a re-split', () => {
	it('refuses a count that would push a per-print figure past the typed limits', () => {
		const id = mk();
		db.update(buildPlates)
			.set({ runs: 20, slicerGrams: 20000, estSeconds: 100000 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
			.run();
		expect(() => setRuns(id, 1, 1)).toThrow(/pass 20000 g/);
		db.update(buildPlates)
			.set({ slicerGrams: 10, estSeconds: 1_500_000 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
			.run();
		expect(() => setRuns(id, 1, 10)).toThrow(/30 days/);
		expect(plate(id, 1).runs).toBe(20);
		setRuns(id, 1, 20); // same count: nothing to refuse
		db.update(buildPlates)
			.set({ estSeconds: 100000 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 1)))
			.run();
		setRuns(id, 1, 10); // within the limits
		expect(plate(id, 1).runs).toBe(10);
	});
});

describe('old whole-plate logs of the tires plate (stored as two runs) read as pieces', () => {
	const T = 'tires';
	/** An old log: a whole-plate row without pieces, as written before the tires had any. */
	const old = (id: string, date: string, result = 'Success') =>
		db
			.insert(printRuns)
			.values({
				buildId: id,
				plateNumber: 23,
				partSlug: null,
				partSlugs: null,
				comps: null,
				date,
				result,
				grams: 450,
				hours: 40,
				userId: 'owner',
				note: ''
			} as never)
			.returning({ id: printRuns.id })
			.get().id;
	const setStored = (id: string, status: string, printedOn: string | null = null) =>
		db
			.update(buildParts)
			.set({ status, printedOn } as never)
			.where(and(eq(buildParts.buildId, id), eq(buildParts.partSlug, T)))
			.run();
	const ticked = (id: string) =>
		Object.entries(view(id).state[T].comps)
			.filter(([, on]) => on)
			.map(([i]) => Number(i));

	it('one old Success is 8 of 16: To print, 8 left, the rest of the plate still to print', () => {
		const id = mk();
		const leftBefore = timeStats(view(id)).leftSec;
		old(id, '2026-03-01');
		setStored(id, 'Printing'); // what the old code stored between the two prints
		const v = view(id);
		expect(v.runs[0]).toMatchObject({ partSlug: T, legacyOf: 2, comps: [0, 1, 2, 3, 4, 5, 6, 7] });
		expect(v.state[T].status).toBe('To print');
		expect(ticked(id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(piecesLeft(v, T)).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
		// half of the plate's 2 x 167796 s is done
		expect(leftBefore - timeStats(v).leftSec).toBeCloseTo(167796, -2);
		// the stored row was not rewritten
		const row = db.select().from(printRuns).where(eq(printRuns.buildId, id)).get()!;
		expect(row.comps).toBeNull();
		expect(row.partSlug).toBeNull();
	});

	it('two old Successes complete the part', () => {
		const id = mk();
		old(id, '2026-03-01');
		old(id, '2026-03-02');
		setStored(id, 'Printed', '2026-03-02');
		expect(view(id).state[T].status).toBe('Printed');
		expect(ticked(id)).toHaveLength(16);
	});

	it('an old Success, then a new 2-piece print: 10 of 16', () => {
		const id = mk();
		old(id, '2026-03-01');
		setStored(id, 'Printing');
		addRun(db, id, 'owner', {
			date: '2026-03-05',
			result: 'Success',
			plateNumber: 23,
			partSlug: T,
			comps: [8, 9]
		});
		expect(ticked(id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
		expect(view(id).state[T].status).toBe('To print');
	});

	it('deleting the old run frees its 8, and the second old run is re-read as the first share', () => {
		const id = mk();
		const first = old(id, '2026-03-01');
		old(id, '2026-03-02');
		setStored(id, 'Printed', '2026-03-02');
		deleteRun(db, id, 'owner', first);
		expect(view(id).state[T].status).toBe('To print');
		expect(ticked(id)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
		expect(piecesLeft(view(id), T)).toHaveLength(8);
	});

	it('a new whole-plate log names its pieces: all that are left', () => {
		const id = mk();
		old(id, '2026-03-01');
		setStored(id, 'Printing');
		log(id, 23);
		const rows = db.select().from(printRuns).where(eq(printRuns.buildId, id)).all();
		const fresh = rows.find((r) => r.comps)!;
		expect(fresh.partSlug).toBe(T);
		expect(fresh.comps).toEqual([8, 9, 10, 11, 12, 13, 14, 15]);
		expect(view(id).state[T].status).toBe('Printed');
		expect(ticked(id)).toHaveLength(16);
	});

	it('a first new log on a fresh tires plate means all 16, stored explicitly', () => {
		const id = mk();
		log(id, 23);
		const row = db.select().from(printRuns).where(eq(printRuns.buildId, id)).get()!;
		expect(row.comps).toHaveLength(16);
		expect(view(id).state[T].status).toBe('Printed');
	});

	it('splits 16 over 3 prints as 5, 5 and 6', () => {
		const id = mk();
		db.update(buildPlates)
			.set({ runs: 3 })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
			.run();
		old(id, '2026-03-01');
		old(id, '2026-03-02');
		old(id, '2026-03-03');
		const sizes = view(id).runs.map((r) => r.comps?.length);
		expect(sizes).toEqual([5, 5, 6]);
	});

	it('a plate stored as one run keeps an old log as all the pieces', () => {
		const id = mk('h2d');
		const n = view(id).plates.find((p) => p.parts.includes(T))!.number;
		db.insert(printRuns)
			.values({
				buildId: id,
				plateNumber: n,
				date: '2026-03-01',
				result: 'Success',
				userId: 'owner',
				note: ''
			} as never)
			.run();
		expect(view(id).runs[0].legacyOf).toBeUndefined();
	});
});
