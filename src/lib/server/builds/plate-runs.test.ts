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
import type { BuildView } from '#lib/domain/types.ts';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildPlates,
	builds,
	member,
	organization,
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
			runs: 2,
			perPartRuns: false,
			estSeconds: 100000,
			slicerGrams: 450
		});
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
		expect(plate(id, 23).runs).toBe(2);
	});
});

describe('changing the number of prints', () => {
	it('re-splits a kit plate: same total time and grams, the run note gives way to the count', () => {
		const id = mk();
		expect(plate(id, 23)).toMatchObject({ runs: 2, runNote: 'Print twice' });
		const before = totals(view(id), 23);
		const events = onBuildEvents(id);
		setRuns(id, 23, 4);
		const p = plate(id, 23);
		expect(p.runs).toBe(4);
		expect(p.runNote).toBeNull();
		expect(p.estSeconds).toBe(Math.round((167796 * 2) / 4));
		const after = totals(view(id), 23);
		expect(after.seconds).toBeCloseTo(before.seconds, -1);
		expect(after.grams).toBeCloseTo(before.grams, 0);
		expect(after.unitGrams).toBeCloseTo(before.unitGrams, 0);
		expect(after.build).toBeCloseTo(before.build, -1);
		expect(events.at(-1)?.kind).toBe('plate.runs');
		// back to the kit's own count: the note returns
		setRuns(id, 23, 2);
		expect(plate(id, 23)).toMatchObject({ runs: 2, runNote: 'Print twice', estSeconds: 167796 });
	});

	it('re-splits an uploaded sliced plate: file time, file grams and grams by color', async () => {
		const id = mk();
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
			mapping: up.suggestions.mapping,
			filamentMap: { '1': 'tire' }
		});
		const before = totals(view(id), 1);
		expect(before).toMatchObject({ seconds: 200000, grams: 900 });
		setRuns(id, 1, 4);
		const p = plate(id, 1);
		expect(p).toMatchObject({ runs: 4, estSeconds: 50000, slicerGrams: 225 });
		expect(p.filamentGrams).toEqual({ tire: 225 });
		expect(totals(view(id), 1)).toMatchObject({ seconds: 200000, grams: 900, unitGrams: 900 });
		setRuns(id, 1, 1);
		expect(plate(id, 1)).toMatchObject({ runs: 1, estSeconds: 200000, slicerGrams: 900 });
	});

	it('re-splits typed grams and a manual time', () => {
		const id = mk();
		updatePlate(db, id, 'owner', 23, { slicerGrams: 400, manualEstSeconds: 90000 });
		const before = totals(view(id), 23);
		expect(before).toMatchObject({ seconds: 180000, grams: 800 });
		setRuns(id, 23, 8);
		const p = plate(id, 23);
		expect(p).toMatchObject({ runs: 8, slicerGrams: 100, estSeconds: 22500, estSource: 'manual' });
		expect(p.gramsSource).toBe('user');
		expect(totals(view(id), 23)).toMatchObject({ seconds: 180000, grams: 800, unitGrams: 800 });
	});

	it('moves a one-run plate to several prints', () => {
		const id = mk();
		const n = view(id).plates.find((p) => p.runs === 1 && !p.perPartRuns && p.estSeconds)!.number;
		const before = totals(view(id), n);
		setRuns(id, n, 4);
		expect(plate(id, n).runs).toBe(4);
		const after = totals(view(id), n);
		expect(after.seconds).toBeCloseTo(before.seconds, -1);
		expect(after.grams).toBeCloseTo(before.grams, 0);
	});

	it('writes one activity row with a sentence, and nothing when the number is the same', () => {
		const id = mk();
		const rows = () => db.select().from(activity).where(eq(activity.buildId, id)).all();
		const n0 = rows().length;
		setRuns(id, 23, 2);
		expect(rows()).toHaveLength(n0);
		setRuns(id, 23, 4);
		const a = rows().at(-1)!;
		expect(a).toMatchObject({ kind: 'plate.runs' });
		expect(a.payload).toMatchObject({ number: 23, from: 2, to: 4 });
		expect(
			describeActivity(
				{ id: 'x', userId: 'owner', userName: 'Owen', kind: a.kind, payload: a.payload, at: '' },
				view(id)
			)
		).toBe('Owen changed plate 23 to 4 prints (was 2)');
	});

	it('validates the number and the role', () => {
		const id = mk();
		for (const bad of [0, 21, 2.5, '3', null, -1])
			expect(() => setRuns(id, 23, bad as number)).toThrow(/whole number from 1 to 20/);
		expect(() => updatePlate(db, id, 'owner', 23, { runs: 3, slicerGrams: 5 })).toThrow(/own/);
		expect(() => setRuns(id, 23, 3, 'viewer')).toThrow(/cannot edit/);
		expect(() => setRuns(id, 99, 3)).toThrow(/Unknown plate/);
		expect(plate(id, 23).runs).toBe(2);
	});

	it('works on a draft', () => {
		const id = mk();
		db.update(builds).set({ kind: 'draft' }).where(eq(builds.id, id)).run();
		setRuns(id, 23, 4);
		expect(plate(id, 23).runs).toBe(4);
	});
});

describe('prints already logged', () => {
	it('count toward the new number: the floor is the successes logged', () => {
		const id = mk();
		log(id, 23);
		log(id, 23);
		expect(plate(id, 23).runs).toBe(2);
		expect(view(id).state.tires.status).toBe('Printed');
		expect(() => setRuns(id, 23, 1)).toThrow(/at least 2/);
		setRuns(id, 23, 2);
	});

	it('1 of 2 logged, down to 1: the part is Printed', () => {
		const id = mk();
		log(id, 23);
		expect(view(id).state.tires.status).toBe('Printing');
		setRuns(id, 23, 1);
		expect(view(id).state.tires).toMatchObject({ status: 'Printed', printedOn: '2026-03-01' });
	});

	it('1 of 2 logged, up to 4: still between prints', () => {
		const id = mk();
		log(id, 23);
		setRuns(id, 23, 4);
		expect(view(id).state.tires.status).toBe('Printing');
		const a = db.select().from(activity).where(eq(activity.buildId, id)).all().at(-1)!;
		expect(a.payload).toMatchObject({ from: 2, to: 4, recomputed: [] });
	});

	it('a Printed plate whose logs reached the old number goes back between prints when raised', () => {
		const id = mk();
		log(id, 23);
		log(id, 23);
		expect(view(id).state.tires.status).toBe('Printed');
		setRuns(id, 23, 4);
		expect(view(id).state.tires).toMatchObject({ status: 'Printing', printedOn: null });
		// and lowering again completes it from the logs
		setRuns(id, 23, 2);
		expect(view(id).state.tires.status).toBe('Printed');
	});

	it('never demotes a part marked Printed by hand', () => {
		const id = mk();
		setPartStatus(db, id, 'owner', 'tires', { status: 'Printed' });
		setRuns(id, 23, 4);
		expect(view(id).state.tires.status).toBe('Printed');
		log(id, 23); // one of 4 logged; the part stays Printed
		setRuns(id, 23, 3);
		expect(view(id).state.tires.status).toBe('Printed');
	});

	it('deleting a log lowers the floor again', () => {
		const id = mk();
		const { runId } = log(id, 23);
		log(id, 23);
		expect(() => setRuns(id, 23, 1)).toThrow(/at least 2/);
		deleteRun(db, id, 'owner', runId);
		setRuns(id, 23, 1);
		expect(plate(id, 23).runs).toBe(1);
	});
});

describe('plates whose number of prints is fixed', () => {
	it('refuses a plate printed in runs of its own (the rims)', () => {
		const id = mk('h2d');
		const rims = view(id).plates.find((p) => p.perPartRuns)!;
		expect(() => setRuns(id, rims.number, 3)).toThrow(/runs of its own/);
	});

	it('refuses an arranged plate', () => {
		const id = mk();
		db.update(buildPlates)
			.set({ source: 'arranged' })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
			.run();
		expect(() => setRuns(id, 23, 3)).toThrow(/arrange/);
	});

	it('refuses a plate that holds only some pieces of a part', () => {
		const id = mk();
		db.update(buildPlates)
			.set({ partPieces: { tires: [0, 1, 2] } })
			.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
			.run();
		expect(() => setRuns(id, 23, 3)).toThrow(/some pieces/);
	});

	it('refuses while a part is printing, but allows it between two prints', () => {
		const id = mk();
		log(id, 23);
		setRuns(id, 23, 3); // between prints: fine
		printingAction(db, id, 'owner', { action: 'start', slugs: ['tires'] });
		expect(view(id).state.tires.status).toBe('Printing');
		expect(() => setRuns(id, 23, 4)).toThrow(/printing now/);
		expect(plate(id, 23).runs).toBe(3);
	});

	it('refuses while a live printer job is linked to the plate', () => {
		const id = mk();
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
				plateNumber: 23,
				partSlugs: [],
				status: 'printing',
				fileName: 'x.gcode',
				startedAt: new Date()
			} as never)
			.run();
		expect(() => setRuns(id, 23, 4)).toThrow(/printer is printing/);
	});

	it('refuses a plate with logs for only some of its parts', () => {
		const id = mk();
		const p = view(id).plates.find((x) => x.parts.length >= 2 && x.runs === 1)!;
		log(id, p.number, { partSlugs: [p.parts[0]] });
		expect(() => setRuns(id, p.number, 2)).toThrow(/only some of its parts/);
	});
});
