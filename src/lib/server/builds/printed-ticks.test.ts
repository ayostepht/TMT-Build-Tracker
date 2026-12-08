/**
 * A part that is Printed shows all its pieces ticked, by every path that ends there (status badge, part log,
 * plate log), and goes back to its hand ticks when put back to To print; a plate that prints twice ticks
 * each run's half. Tires: the geometry holds 8, the kit total (and the pieces) are 16.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { buildPlates, member, organization, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun, deleteRun, setPartStatus, updatePart } from './actions';
import { createBuild } from './create';
import { loadBuildView } from './view';

let db: Db;
let id: string;
const T = 'tires';
process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-printed-ticks-')), 'unused.db');

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	const tid = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization).values({ id: 'o', name: 'T', slug: 't', createdAt: new Date() }).run();
	db.insert(user).values({ id: 'u', name: 'U', email: 'u@e.test', createdAt: new Date() }).run();
	db.insert(member)
		.values({ id: 'm', organizationId: 'o', userId: 'u', role: 'owner', createdAt: new Date() })
		.run();
	id = createBuild(db, { organizationId: 'o', templateId: tid, designId: null, name: 'B' }, 'u');
});

const view = () => loadBuildView(db, id, 'u')!;
const ticked = () =>
	Object.entries(view().state[T].comps)
		.filter(([, on]) => on)
		.map(([i]) => Number(i));
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, i) => a + i);
const printTwice = () =>
	db
		.update(buildPlates)
		.set({ runs: 2, source: 'arranged' })
		.where(and(eq(buildPlates.buildId, id), eq(buildPlates.number, 23)))
		.run();

describe('the tires (16 pieces)', () => {
	it('start with 16 pieces to tick', () => {
		expect(view().parts.find((p) => p.slug === T)!.components).toHaveLength(16);
	});

	it('the status badge ticks all 16, and To print takes the inherited ticks off again', () => {
		updatePart(db, id, 'u', T, { comp: { index: 2, on: true } });
		setPartStatus(db, id, 'u', T, { status: 'Printed' });
		expect(ticked()).toEqual(range(0, 16));
		setPartStatus(db, id, 'u', T, { status: 'To print' });
		expect(ticked()).toEqual([2]);
	});

	it('a part log (no plate) ticks all 16', () => {
		addRun(db, id, 'u', { date: '2026-03-01', result: 'Success', partSlug: T });
		expect(view().state[T].status).toBe('Printed');
		expect(ticked()).toEqual(range(0, 16));
	});

	it('a plate log ticks all 16 (and the log may be deleted)', () => {
		addRun(db, id, 'u', { date: '2026-03-01', result: 'Success', plateNumber: 23 });
		expect(ticked()).toEqual(range(0, 16));
		const rid = view().runs[0].id;
		deleteRun(db, id, 'u', rid);
		expect(view().state[T].status).toBe('To print');
		expect(ticked()).toEqual([]);
	});

	it('a plate that prints twice: 8/16 after run 1, 16/16 after both, run 1 again after deleting run 2', () => {
		printTwice();
		addRun(db, id, 'u', { date: '2026-03-01', result: 'Success', plateNumber: 23 });
		expect(ticked()).toEqual(range(0, 8));
		addRun(db, id, 'u', { date: '2026-03-02', result: 'Success', plateNumber: 23 });
		expect(view().state[T].status).toBe('Printed');
		expect(ticked()).toEqual(range(0, 16));
		const second = view().runs.find((r) => r.date === '2026-03-02')!;
		deleteRun(db, id, 'u', second.id);
		expect(ticked()).toEqual(range(0, 8));
		const first = view().runs[0];
		deleteRun(db, id, 'u', first.id);
		expect(ticked()).toEqual([]);
	});
});

describe('another multi-piece part (harness, 9 pieces)', () => {
	it('the badge ticks all pieces too', () => {
		setPartStatus(db, id, 'u', 'harness', { status: 'Printed' });
		const s = view().state.harness.comps;
		expect(Object.values(s).filter(Boolean)).toHaveLength(9);
	});
});
