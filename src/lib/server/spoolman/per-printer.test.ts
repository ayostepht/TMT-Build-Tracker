import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { addRun, deleteRun, linkSpool, undoRun, updateRun } from '../builds/actions';
import { createBuild } from '../builds/create';
import { loadBuildView } from '../builds/view';
import { openDb, runMigrations, type Db } from '../db';
import { member, organization, printers, templates, user } from '../db/schema';
import { getDeductions, setOrgSettings, setPrinterKeptBy } from '../org-settings';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { SpoolmanClient } from './client';
import { syncRunDeduction } from './deduct';
import { startMockSpoolman, type MockSpoolman } from './mock-spoolman';

// Per-printer "who keeps Spoolman up to date": a run follows its printer's choice (by name),
// else the workspace's.

let mock: MockSpoolman;
beforeAll(async () => (mock = await startMockSpoolman()));
afterAll(() => mock.close());

let db: Db;
let buildId: string;
const factory = (u: string) => new SpoolmanClient(u);
const used = () => mock.spools.get(1)!.used_weight;
const run = (grams: number, printer: string | null) =>
	addRun(db, buildId, 'owner', {
		plateNumber: 1,
		date: '2026-11-03',
		result: 'Success',
		grams,
		printer
	}).runId;

beforeEach(() => {
	mock.reset();
	mock.addFilament({ name: 'Blue', vendor: { id: 1, name: 'V' }, material: 'PETG' });
	mock.addSpool({ filament_id: 1, used_weight: 100 });
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	db.insert(user).values({ id: 'owner', name: 'O', email: 'o@example.test' }).run();
	db.insert(organization).values({ id: 'org1', name: 'C', slug: 'c', createdAt: new Date() }).run();
	db.insert(member)
		.values({
			id: 'm',
			organizationId: 'org1',
			userId: 'owner',
			role: 'owner',
			createdAt: new Date()
		})
		.run();
	for (const [id, name] of [
		['pa', 'Printer A'],
		['pb', 'Printer B']
	])
		db.insert(printers)
			.values({ id, organizationId: 'org1', name, kind: 'moonraker', host: 'printer.example.test' })
			.run();
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	buildId = createBuild(
		db,
		{ organizationId: 'org1', templateId, designId: null, name: 'B' },
		'owner'
	);
	setOrgSettings(db, 'org1', { spoolmanUrl: mock.url, spoolmanKeptBy: 'app' });
	const role = loadBuildView(db, buildId, 'owner')!.parts.find(
		(p) => p.slug === 'handle-left'
	)!.role;
	linkSpool(db, buildId, 'owner', role, { spoolId: 1, spoolName: 'Blue' });
});

describe('deduction follows the run printer', () => {
	it('a run on an app printer deducts although the workspace says something else', async () => {
		setOrgSettings(db, 'org1', { spoolmanKeptBy: 'other' });
		setPrinterKeptBy(db, 'org1', 'pa', 'app');
		const id = run(40, 'Printer A');
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(140);
		expect(getDeductions(db, 'org1')[id]).toBeTruthy();
	});
	it('a run on a something-else printer does not deduct although the workspace says app', async () => {
		setPrinterKeptBy(db, 'org1', 'pb', 'other');
		const id = run(40, 'Printer B');
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(100);
		expect(getDeductions(db, 'org1')[id]).toBeUndefined();
	});
	it('no printer, an unknown printer name or "same as the workspace" follow the workspace', async () => {
		setPrinterKeptBy(db, 'org1', 'pb', 'other');
		for (const name of [null, 'Not a printer']) {
			const before = used();
			await syncRunDeduction(db, buildId, run(10, name), factory);
			expect(used()).toBe(before + 10);
		}
		const before = used();
		await syncRunDeduction(db, buildId, run(10, 'Printer A'), factory); // pa has no choice
		expect(used()).toBe(before + 10);
		setOrgSettings(db, 'org1', { spoolmanKeptBy: 'other' });
		const b2 = used();
		await syncRunDeduction(db, buildId, run(10, null), factory);
		expect(used()).toBe(b2);
	});

	it('flipping a printer after a deduction keeps the ledger; delete and undo still give back', async () => {
		setPrinterKeptBy(db, 'org1', 'pa', 'app');
		const id = run(40, 'Printer A');
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(140);
		setPrinterKeptBy(db, 'org1', 'pa', 'other');
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(140); // frozen
		updateRun(db, buildId, 'owner', id, { grams: 60 });
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(140); // an edit does not move a frozen run
		deleteRun(db, buildId, 'owner', id);
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(100);
		expect(getDeductions(db, 'org1')[id]).toBeUndefined();

		setPrinterKeptBy(db, 'org1', 'pa', 'app');
		const id2 = run(10, 'Printer A');
		await syncRunDeduction(db, buildId, id2, factory);
		setPrinterKeptBy(db, 'org1', 'pa', 'other');
		undoRun(db, buildId, 'owner', id2, { parts: [] });
		await syncRunDeduction(db, buildId, id2, factory);
		expect(used()).toBe(100);
	});

	it('moving a run to another printer freezes it, and moving it back tops it up to what it wants', async () => {
		setPrinterKeptBy(db, 'org1', 'pb', 'other');
		const id = run(40, 'Printer A'); // follows the workspace: app
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(140);
		updateRun(db, buildId, 'owner', id, { printer: 'Printer B', grams: 55 });
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(140); // frozen at what it had
		updateRun(db, buildId, 'owner', id, { printer: 'Printer A' });
		await syncRunDeduction(db, buildId, id, factory);
		expect(used()).toBe(155); // back to app: tops up to the 55 g it now has
	});
});

describe('Spare with per-printer choices (build view)', () => {
	it('subtracts only runs on app-kept printers that were not delivered yet', () => {
		setPrinterKeptBy(db, 'org1', 'pb', 'other');
		run(40, 'Printer A');
		run(30, 'Printer B');
		const v = loadBuildView(db, buildId, 'owner')!;
		expect(v.spoolman).toMatchObject({ keptBy: 'app', keptByPrinter: { 'Printer B': 'other' } });
		const sm = v.filaments.find(
			(f) => f.spoolman?.filamentId != null || f.spoolman?.spoolId
		)!.spoolman!;
		expect(sm.keptByMixed).toBe(true);
	});
});
