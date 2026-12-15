/** The live plan on the server: a plate's planned printer follows the plan; only pins are saved. */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb, runMigrations, type Db } from '../db';
import { buildPlatePlans, member, organization, printers, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { plateSig } from '#lib/domain/plate-sig.ts';
import { assignPlanned, setPartStatus } from './actions';
import { createBuild } from './create';
import { livePlannedPrinters } from './plan-live';
import { nextUpByPrinter } from '../../components/landing/next-up.ts';
import { clearPlanUnitsCache } from './plan-units';
import { loadBuildView } from './view';

process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-live-')), 'unused.db');
let db: Db;
let b = '';

const view = () => loadBuildView(db, b, 'owner')!;

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization).values({ id: 'org1', name: 'o', slug: 'o', createdAt: new Date() }).run();
	db.insert(user).values({ id: 'owner', name: 'o', email: 'o@example.test' }).run();
	db.insert(member)
		.values({
			id: 'm1',
			organizationId: 'org1',
			userId: 'owner',
			role: 'owner',
			createdAt: new Date()
		})
		.run();
	for (const [id, name] of [
		['p1', 'One'],
		['p2', 'Two']
	])
		db.insert(printers)
			.values({ id, organizationId: 'org1', name, kind: 'manual', host: 'manual' })
			.run();
	b = createBuild(db, { organizationId: 'org1', templateId, designId: null, name: 'B' }, 'owner');
	clearPlanUnitsCache();
});

describe('a failing live plan', () => {
	it('does not break the build view: pins only, and the next read works again', async () => {
		const planner = await import('#lib/domain/planner.ts');
		const spy = vi.spyOn(planner, 'planPrints').mockImplementation(() => {
			throw new Error('boom');
		});
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		expect(() => view()).not.toThrow();
		expect(view().plates.some((p) => p.plannedPrinterId)).toBe(false);
		expect(log).toHaveBeenCalled();
		spy.mockRestore();
		log.mockRestore();
		clearPlanUnitsCache();
		expect(view().plates.some((p) => p.plannedPrinterId)).toBe(true);
	});
});

describe('livePlannedPrinters and attachPlan', () => {
	it('an unpinned plate follows the live plan', () => {
		const v = view();
		const live = livePlannedPrinters(db, 'org1').get(b);
		expect(live?.size).toBeGreaterThan(0);
		const planned = v.plates.filter((p) => p.plannedPrinterId);
		expect(planned.length).toBeGreaterThan(0);
		for (const p of planned) {
			expect(p.plannedPinned).toBeFalsy();
			expect(['p1', 'p2']).toContain(p.plannedPrinterId);
			expect(live!.get(p.number)).toBe(p.plannedPrinterId);
		}
	});

	it('a pin wins over the live plan, and unpinning hands the plate back to it', () => {
		const n = view().plates[0].number;
		const other = livePlannedPrinters(db, 'org1').get(b)?.get(n) === 'p1' ? 'p2' : 'p1';
		assignPlanned(db, b, 'owner', { plates: [n], printerId: other });
		clearPlanUnitsCache('org1');
		const pinned = view().plates.find((p) => p.number === n)!;
		expect(pinned).toMatchObject({ plannedPrinterId: other, plannedPinned: true });
		assignPlanned(db, b, 'owner', { plates: [n], printerId: other, pinned: false });
		clearPlanUnitsCache('org1');
		const back = view().plates.find((p) => p.number === n)!;
		expect(back.plannedPinned).toBeFalsy();
		expect(back.plannedPrinterId).toBe(livePlannedPrinters(db, 'org1').get(b)?.get(n));
	});

	it('old saved UNPINNED rows are ignored on read and pruned by the next write', () => {
		const v = view();
		const [p0, p1] = v.plates;
		const live = livePlannedPrinters(db, 'org1').get(b)!;
		const wrong = (n: number) => (live.get(n) === 'p1' ? 'p2' : 'p1');
		for (const p of [p0, p1])
			db.insert(buildPlatePlans)
				.values({
					buildId: b,
					plateSig: plateSig(p),
					plateNumber: p.number,
					printerId: wrong(p.number),
					pinned: false
				})
				.run();
		clearPlanUnitsCache('org1');
		const after = view();
		for (const p of [p0, p1])
			expect(after.plates.find((x) => x.number === p.number)!.plannedPrinterId).toBe(
				live.get(p.number)
			);
		// the next write removes them (nothing writes an unpinned row any more)
		assignPlanned(db, b, 'owner', { plates: [p0.number], printerId: 'p1' });
		const rows = db.select().from(buildPlatePlans).all();
		expect(rows).toHaveLength(1);
		expect(rows[0].pinned).toBe(true);
	});

	it('no printers, no live plan; a draft has none', () => {
		db.delete(printers).run();
		clearPlanUnitsCache();
		expect(livePlannedPrinters(db, 'org1').size).toBe(0);
		expect(view().plates.every((p) => !p.plannedPrinterId)).toBe(true);
	});

	it("a plate waiting for a reprint is first in its printer's queue, and carries the plan rank", () => {
		const last = view().plates.at(-1)!;
		setPartStatus(db, b, 'owner', last.parts[0], { status: 'Reprint' });
		clearPlanUnitsCache('org1');
		const v = view();
		const pl = v.plates.find((p) => p.number === last.number)!;
		expect(pl.plannedPrinterId).toBeTruthy();
		expect(pl.plannedRank).toBe(0);
		expect(nextUpByPrinter(v).find((e) => e.printer === pl.plannedPrinterId)?.plate.number).toBe(
			last.number
		);
	});
});
