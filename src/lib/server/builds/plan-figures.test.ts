/** Print planner Phase 2: per-printer figures (`plan.time`, `plan.figures`), read by plate signature, workspace scoping. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildPlatePrinterFigures,
	printRuns,
	member,
	organization,
	printers,
	templates,
	user
} from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun, setPlanTime } from './actions';
import { writePrinterFigures } from './plan-figures';
import { remapRoleKey } from './role-keys';
import { mutateBuild } from './actions';
import { describeActivity } from '#lib/domain/activity.ts';
import { createBuild } from './create';
import { loadBuildView } from './view';

let db: Db;
let templateId: string;
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-plan-')), 'unused.db');

function addPrinter(id: string, org: string, name: string, kind = 'manual') {
	db.insert(printers)
		.values({ id, organizationId: org, name, kind, host: 'x', createdAt: new Date() })
		.run();
}

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	for (const [o, slug] of [
		['org1', 'one'],
		['org2', 'two']
	])
		db.insert(organization).values({ id: o, name: o, slug, createdAt: new Date() }).run();
	for (const [u, role] of [
		['owner', 'owner'],
		['viewer', 'viewer']
	]) {
		db.insert(user)
			.values({ id: u, name: u, email: `${u}@example.test`, createdAt: new Date() })
			.run();
		db.insert(member)
			.values({ id: `m-${u}`, organizationId: 'org1', userId: u, role, createdAt: new Date() })
			.run();
	}
	addPrinter('p1', 'org1', 'Garage Centauri');
	addPrinter('p2', 'org1', 'P1S', 'moonraker');
	addPrinter('px', 'org2', 'Other workspace');
});

const mk = () =>
	createBuild(db, { organizationId: 'org1', templateId, designId: null, name: 'B' }, 'owner');
const view = (id: string) => loadBuildView(db, id, 'owner')!;

describe('per-printer figures', () => {
	it('types, reads back by printer, updates and clears a time', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		setPlanTime(db, id, 'owner', n, { printerId: 'p2', seconds: 33840 });
		const f = () => view(id).plates.find((p) => p.number === n)!.printerFigures;
		expect(f()?.p2).toMatchObject({ estSeconds: 33840, source: 'user' });
		expect(f()?.p1).toBeUndefined();
		setPlanTime(db, id, 'owner', n, { printerId: 'p2', grams: 120 });
		expect(f()?.p2).toMatchObject({ estSeconds: 33840, grams: 120 });
		setPlanTime(db, id, 'owner', n, { printerId: 'p2', seconds: null, grams: null });
		expect(f()).toBeUndefined();
		const acts = db.select().from(activity).where(eq(activity.buildId, id)).all();
		expect(acts.filter((a) => a.kind === 'plan.time')).toHaveLength(3);
		expect(
			describeActivity(
				{ ...acts.find((a) => a.kind === 'plan.time')!, userName: 'Steph' } as never,
				{ plate: () => '', part: () => '' } as never
			)
		).toContain('plate ' + n + "'s time on P1S to 9h 24m");
	});
	it('writes nothing for an unchanged figure', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		setPlanTime(db, id, 'owner', n, { printerId: 'p1', seconds: 600 });
		const before = db.select().from(activity).where(eq(activity.buildId, id)).all().length;
		setPlanTime(db, id, 'owner', n, { printerId: 'p1', seconds: 600 });
		expect(db.select().from(activity).where(eq(activity.buildId, id)).all().length).toBe(before);
	});
	it('refuses a foreign printer (404), a viewer (403), bad numbers (400)', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		expect(() => setPlanTime(db, id, 'owner', n, { printerId: 'px', seconds: 60 })).toThrow(
			/Not found/
		);
		expect(() => setPlanTime(db, id, 'viewer', n, { printerId: 'p1', seconds: 60 })).toThrow(
			/cannot edit/
		);
		expect(() => setPlanTime(db, id, 'owner', n, { printerId: 'p1', seconds: 0 })).toThrow(
			/seconds/
		);
		expect(() => setPlanTime(db, id, 'owner', n, { printerId: 'p1', seconds: 1.5 })).toThrow(
			/seconds/
		);
		expect(() => setPlanTime(db, id, 'owner', n, { printerId: 'p1', seconds: 99 * 86400 })).toThrow(
			/seconds/
		);
		expect(() => setPlanTime(db, id, 'owner', n, { printerId: 'p1', grams: -1 })).toThrow(/grams/);
		expect(() => setPlanTime(db, id, 'owner', 9999, { printerId: 'p1', seconds: 60 })).toThrow(
			/Unknown plate/
		);
		expect(() => setPlanTime(db, id, 'owner', n, { seconds: 60 })).toThrow(/printerId/);
	});
	it('ignores figures of a printer from another workspace', () => {
		const id = mk();
		const v = view(id);
		const p = v.plates[0];
		db.insert(buildPlatePrinterFigures)
			.values({
				buildId: id,
				printerId: 'px',
				plateSig: 'x',
				plateNumber: p.number,
				estSeconds: 5,
				source: 'user'
			})
			.run();
		expect(view(id).plates.every((x) => !x.printerFigures)).toBe(true);
	});
	it('writePrinterFigures stores per plate, skips unknown plates and bad values, and 404s a foreign printer', () => {
		const id = mk();
		const nums = view(id).plates.map((p) => p.number);
		let payload: ReturnType<typeof writePrinterFigures> | null = null;
		mutateBuild(db, id, 'owner', (tx, v, now) => {
			payload = writePrinterFigures(
				tx,
				v,
				'p1',
				[
					{ plate: nums[0], estSeconds: 3600, grams: 50, filamentGrams: { primary: 50 } },
					{ plate: 99999, estSeconds: 10, grams: 1 },
					{ plate: nums[1], estSeconds: 0, grams: null }
				],
				'upload:u1',
				now,
				{ fileName: 'p1.3mf', unmatched: 1 }
			);
			return { kind: 'plan.figures', payload: { ...payload } };
		});
		expect(payload).toMatchObject({ printer: 'Garage Centauri', plates: 1, unmatched: 1 });
		const pl = view(id).plates;
		expect(pl[0].printerFigures?.p1).toMatchObject({
			estSeconds: 3600,
			source: 'file',
			fileName: 'p1.3mf',
			filamentGrams: { primary: 50 }
		});
		expect(pl[1].printerFigures).toBeUndefined();
		const a = db
			.select()
			.from(activity)
			.where(eq(activity.buildId, id))
			.all()
			.find((x) => x.kind === 'plan.figures')!;
		expect(
			describeActivity(
				{ ...a, userName: 'Steph' } as never,
				{ plate: () => '', part: () => '' } as never
			)
		).toBe('Steph added times for Garage Centauri from p1.3mf (1 plate)');
		expect(() =>
			mutateBuild(db, id, 'owner', (tx, v, now) => {
				writePrinterFigures(tx, v, 'px', [], 'upload:u1', now);
				return { kind: 'plan.figures', payload: {} };
			})
		).toThrow(/Not found/);
	});
	it('re-keys by-role grams when a slot is removed', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		mutateBuild(db, id, 'owner', (tx, v, now) => {
			writePrinterFigures(
				tx,
				v,
				'p1',
				[{ plate: n, estSeconds: 60, grams: 10, filamentGrams: { accent: 4, primary: 6 } }],
				'user',
				now
			);
			return { kind: 'plan.figures', payload: {} };
		});
		mutateBuild(db, id, 'owner', (tx) => {
			remapRoleKey(tx, id, 'accent', 'primary');
			return { kind: 'plan.figures', payload: {} };
		});
		expect(view(id).plates.find((p) => p.number === n)!.printerFigures!.p1.filamentGrams).toEqual({
			primary: 10
		});
	});
	it('stores the printer figure as est_seconds when a whole plate is logged on that printer', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		setPlanTime(db, id, 'owner', n, { printerId: 'p2', seconds: 7777 });
		addRun(db, id, 'owner', {
			plateNumber: n,
			date: '2026-12-01',
			result: 'Success',
			printer: 'p1s',
			grams: null,
			hours: null,
			note: ''
		});
		const run = db.select().from(printRuns).where(eq(printRuns.buildId, id)).all()[0];
		expect(run.estSeconds).toBe(7777);
	});
});
