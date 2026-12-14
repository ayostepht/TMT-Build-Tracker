/** Print planner Phase 1: `plan.assign`, plan rows read by plate signature, workspace scoping. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import {
	activity,
	buildPlatePlans,
	member,
	organization,
	printers,
	templates,
	user
} from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { assignPlanned } from './actions';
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

describe('plan.assign', () => {
	it('lists the workspace printers (manual too) and no one else', () => {
		const v = view(mk());
		expect(v.planPrinters?.map((p) => p.name)).toEqual(['Garage Centauri', 'P1S']);
		expect(v.planPrinters?.find((p) => p.id === 'p1')?.manual).toBe(true);
	});

	it('assigns, reads back, re-assigns and clears', () => {
		const id = mk();
		const first = view(id).plates[0].number;
		assignPlanned(db, id, 'owner', { plates: [first], printerId: 'p1' });
		expect(view(id).plates.find((p) => p.number === first)?.plannedPrinterId).toBe('p1');
		assignPlanned(db, id, 'owner', { plates: [first], printerId: 'p2' });
		expect(view(id).plates.find((p) => p.number === first)?.plannedPrinterId).toBe('p2');
		assignPlanned(db, id, 'owner', { plates: [first], printerId: null });
		// no saved pin any more (the plate still shows where the live plan puts it)
		expect(db.select().from(buildPlatePlans).all()).toHaveLength(0);
		const kinds = db
			.select({ k: activity.kind })
			.from(activity)
			.where(eq(activity.buildId, id))
			.all();
		expect(kinds.filter((k) => k.k === 'plan.assign')).toHaveLength(3);
	});

	it('writes nothing for an unchanged assignment', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		assignPlanned(db, id, 'owner', { plates: [n], printerId: 'p1' });
		const before = db.select().from(activity).where(eq(activity.buildId, id)).all().length;
		assignPlanned(db, id, 'owner', { plates: [n], printerId: 'p1' });
		expect(db.select().from(activity).where(eq(activity.buildId, id)).all().length).toBe(before);
	});

	it('refuses a foreign printer with 404, a viewer with 403, bad input with 400', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		expect(() => assignPlanned(db, id, 'owner', { plates: [n], printerId: 'px' })).toThrow(
			/Not found/
		);
		expect(() => assignPlanned(db, id, 'viewer', { plates: [n], printerId: 'p1' })).toThrow(
			/cannot edit/
		);
		expect(() => assignPlanned(db, id, 'owner', { plates: [9999], printerId: 'p1' })).toThrow(
			/Unknown plate/
		);
		expect(() => assignPlanned(db, id, 'owner', { plates: [], printerId: 'p1' })).toThrow();
		expect(() =>
			assignPlanned(db, id, 'owner', {
				plates: Array.from({ length: 101 }, (_, i) => i + 1),
				printerId: 'p1'
			})
		).toThrow(/At most 100/);
	});

	it('ignores a plan row of a printer from another workspace and a row matching no plate', () => {
		const id = mk();
		const n = view(id).plates[0].number;
		assignPlanned(db, id, 'owner', { plates: [n], printerId: 'p1' });
		db.insert(buildPlatePlans)
			.values({ buildId: id, plateSig: 'nope', plateNumber: 1, printerId: 'px' })
			.run();
		const planned = view(id).plates;
		expect(planned.find((p) => p.number === n)?.plannedPrinterId).toBe('p1');
		expect(planned.some((p) => p.plannedPrinterId === 'px')).toBe(false);
		// the next write prunes both stale rows
		assignPlanned(db, id, 'owner', { plates: [n], printerId: 'p2' });
		expect(db.select().from(buildPlatePlans).all()).toHaveLength(1);
	});
});
