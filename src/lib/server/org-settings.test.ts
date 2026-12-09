import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDb, runMigrations, type Db } from './db';
import { organization, organizationSettings, printers, spoolmanCache } from './db/schema';
import {
	getDeductions,
	getKeptByPrinterName,
	getOrgSettings,
	ledgerRole,
	prelinkLedgerKey,
	setDeduction,
	getPlannerBuildOrder,
	getPrinterSchedules,
	setPlannerBuildOrder,
	setOrgSettings,
	setPrinterKeptBy,
	setPrinterSchedule,
	setScheduleOverride
} from './org-settings';
import { eq } from 'drizzle-orm';

let db: Db;
beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	db.insert(organization).values({ id: 'org1', name: 'T', slug: 't', createdAt: new Date() }).run();
});

describe('spoolmanKeptBy', () => {
	it('a workspace that never chose defaults to this app', () => {
		expect(getOrgSettings(db, 'org1').spoolmanKeptBy).toBe('app');
	});
	it('saving the first address with no choice starts as this app, auto-deduct on', () => {
		setOrgSettings(db, 'org1', { spoolmanUrl: 'http://sm.test:7912' });
		expect(getOrgSettings(db, 'org1')).toMatchObject({
			spoolmanKeptBy: 'app',
			spoolmanAutoDeduct: true
		});
		// changing the address later does not reset a choice
		setOrgSettings(db, 'org1', { spoolmanKeptBy: 'other' });
		setOrgSettings(db, 'org1', { spoolmanUrl: 'http://other.test:7912' });
		expect(getOrgSettings(db, 'org1').spoolmanKeptBy).toBe('other');
	});
	it('an existing address with auto-deduct off stays something else', () => {
		db.insert(organizationSettings)
			.values({
				organizationId: 'org1',
				spoolmanUrl: 'http://sm.test:7912',
				spoolmanAutoDeduct: false,
				settings: {}
			})
			.run();
		expect(getOrgSettings(db, 'org1').spoolmanKeptBy).toBe('other');
		setOrgSettings(db, 'org1', { spoolmanUrl: 'http://sm2.test:7912' });
		expect(getOrgSettings(db, 'org1')).toMatchObject({
			spoolmanKeptBy: 'other',
			spoolmanAutoDeduct: false
		});
	});
	it('an explicit auto-deduct choice with the first address is respected', () => {
		setOrgSettings(db, 'org1', { spoolmanUrl: 'http://sm.test:7912', spoolmanAutoDeduct: false });
		expect(getOrgSettings(db, 'org1').spoolmanKeptBy).toBe('other');
	});
	it('follows an old row that has auto-deduct on and no choice stored', () => {
		db.insert(organizationSettings)
			.values({ organizationId: 'org1', spoolmanAutoDeduct: true, settings: {} })
			.run();
		expect(getOrgSettings(db, 'org1').spoolmanKeptBy).toBe('app');
	});
	it('keeps the auto-deduct column in step', () => {
		setOrgSettings(db, 'org1', { spoolmanKeptBy: 'app' });
		expect(getOrgSettings(db, 'org1')).toMatchObject({
			spoolmanKeptBy: 'app',
			spoolmanAutoDeduct: true
		});
		setOrgSettings(db, 'org1', { spoolmanKeptBy: 'other' });
		expect(getOrgSettings(db, 'org1').spoolmanAutoDeduct).toBe(false);
	});
});

describe('deduction ledger', () => {
	it('reads old two-element entries and new role entries', () => {
		db.insert(organizationSettings)
			.values({
				organizationId: 'org1',
				settings: { spoolmanDeductions: { r1: [[1, 40]], r2: [[2, 5, 'primary']], bad: [['x']] } }
			})
			.run();
		const l = getDeductions(db, 'org1');
		expect(l.r1).toEqual([[1, 40]]);
		expect(ledgerRole(l.r1[0])).toBeNull();
		expect(l.r2).toEqual([[2, 5, 'primary']]);
		expect(ledgerRole(l.r2[0])).toBe('primary');
		expect(l.bad).toBeUndefined();
	});
	it('records and removes a pre-link one-off', () => {
		const k = prelinkLedgerKey('b1', 'primary');
		setDeduction(db, 'org1', k, [[3, 120, 'primary']]);
		expect(getDeductions(db, 'org1')[k]).toEqual([[3, 120, 'primary']]);
		setDeduction(db, 'org1', k, null);
		expect(getDeductions(db, 'org1')[k]).toBeUndefined();
	});
});

describe('spoolman_cache', () => {
	it('is keyed per workspace and filament and cascades with the org', () => {
		const row = (org: string, id: number) => ({
			organizationId: org,
			spoolmanFilamentId: id,
			data: { name: 'x' },
			fetchedAt: new Date(),
			error: null
		});
		db.insert(spoolmanCache).values(row('org1', 7)).run();
		expect(() => db.insert(spoolmanCache).values(row('org1', 7)).run()).toThrow();
		expect(
			db.select().from(spoolmanCache).where(eq(spoolmanCache.organizationId, 'org1')).all()
		).toHaveLength(1);
	});
});

describe('spoolmanKeptByPrinter', () => {
	const addPrinter = (id: string, name: string) =>
		db
			.insert(printers)
			.values({ id, organizationId: 'org1', name, kind: 'moonraker', host: 'printer.example.test' })
			.run();
	it('starts empty and is set, cleared and left alone by workspace changes', () => {
		expect(getOrgSettings(db, 'org1').spoolmanKeptByPrinter).toEqual({});
		setPrinterKeptBy(db, 'org1', 'p1', 'other');
		setPrinterKeptBy(db, 'org1', 'p2', 'app');
		setOrgSettings(db, 'org1', { spoolmanKeptBy: 'app' });
		expect(getOrgSettings(db, 'org1').spoolmanKeptByPrinter).toEqual({ p1: 'other', p2: 'app' });
		setPrinterKeptBy(db, 'org1', 'p1', null);
		expect(getOrgSettings(db, 'org1').spoolmanKeptByPrinter).toEqual({ p2: 'app' });
	});
	it('ignores junk in the stored json', () => {
		db.insert(organizationSettings)
			.values({
				organizationId: 'org1',
				settings: { spoolmanKeptByPrinter: { a: 'app', b: 'maybe', c: 3 } }
			})
			.run();
		expect(getOrgSettings(db, 'org1').spoolmanKeptByPrinter).toEqual({ a: 'app' });
	});
	it('maps to printer names, skipping printers that no longer exist', () => {
		addPrinter('p1', 'Printer A');
		addPrinter('p2', 'Printer B');
		setPrinterKeptBy(db, 'org1', 'p1', 'other');
		setPrinterKeptBy(db, 'org1', 'gone', 'app');
		expect(getKeptByPrinterName(db, 'org1')).toEqual({ 'Printer A': 'other' });
	});
});

describe('setScheduleOverride', () => {
	const NOW = Date.UTC(2026, 11, 8, 18, 0);
	// Reads (getPrinterSchedules -> validateSchedule) prune against the real clock, so pin Date too.
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(NOW);
	});
	afterEach(() => {
		vi.useRealTimers();
	});
	const base = { tz: 'America/Chicago', windows: [{ days: [1], start: '07:00', end: '08:00' }] };
	it('sets, replaces and removes one date, leaving the weekly windows', () => {
		setPrinterSchedule(db, 'org1', 'p1', base);
		const set = (date: string, w: unknown) =>
			setScheduleOverride(db, 'org1', 'p1', date, w, { now: NOW });
		expect(set('2026-12-12', [])).toMatchObject({ ok: true, changed: true });
		expect(set('2026-12-10', [{ start: '10:00', end: '12:00' }])).toMatchObject({ ok: true });
		expect(getPrinterSchedules(db, 'org1').p1.overrides?.map((o) => o.date)).toEqual([
			'2026-12-10',
			'2026-12-12'
		]);
		expect(set('2026-12-12', [{ start: '09:00', end: '10:00' }])).toMatchObject({ changed: true });
		expect(set('2026-12-12', [{ start: '09:00', end: '10:00' }])).toMatchObject({ changed: false });
		expect(getPrinterSchedules(db, 'org1').p1.windows).toEqual(base.windows);
		set('2026-12-10', null);
		set('2026-12-12', null);
		expect(getPrinterSchedules(db, 'org1').p1).toEqual(base);
		expect(set('2026-12-12', null)).toMatchObject({ ok: true, changed: false });
	});
	it('refuses bad input and dates too far back, and keeps the 120 cap', () => {
		setPrinterSchedule(db, 'org1', 'p1', base);
		const set = (date: unknown, w: unknown) =>
			setScheduleOverride(db, 'org1', 'p1', date, w, { now: NOW });
		expect(set('2026-12-1', [])).toMatchObject({ ok: false });
		expect(set('2026-12-12', undefined)).toMatchObject({ ok: false });
		expect(set('2026-12-12', [{ start: '08:00', end: '08:00' }])).toMatchObject({ ok: false });
		expect(set('2026-11-30', [])).toMatchObject({ ok: false });
		expect(set('2026-12-01', [])).toMatchObject({ ok: true });
		for (let i = 0; i < 119; i++)
			set(new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10), []);
		expect(getPrinterSchedules(db, 'org1').p1.overrides).toHaveLength(120);
		expect(set('2028-01-01', [])).toMatchObject({ ok: false });
		expect(set('2027-01-01', [])).toMatchObject({ ok: true, changed: false }); // replace, not add
	});
	it('a printer without a schedule needs a zone to get one; removing does nothing', () => {
		const run = (w: unknown, tz?: string) =>
			setScheduleOverride(db, 'org1', 'p2', '2026-12-12', w, { tz, now: NOW });
		expect(run([])).toMatchObject({ ok: false });
		expect(run([], 'Mars/Olympus')).toMatchObject({ ok: false });
		expect(run(null)).toEqual({ ok: true, schedule: null, changed: false });
		expect(getPrinterSchedules(db, 'org1').p2).toBeUndefined();
		expect(run([], 'UTC')).toMatchObject({ ok: true, changed: true });
		expect(getPrinterSchedules(db, 'org1').p2).toEqual({
			tz: 'UTC',
			windows: [],
			overrides: [{ date: '2026-12-12', windows: [] }]
		});
	});
	it('old overrides are pruned when the schedule is read', () => {
		setPrinterSchedule(db, 'org1', 'p1', {
			...base,
			overrides: [{ date: '2000-01-01', windows: [] }]
		});
		expect(getPrinterSchedules(db, 'org1').p1.overrides).toBeUndefined();
	});
});

describe('planner build order', () => {
	it('is empty until saved, de-duplicated, and kept next to the printer schedules', () => {
		expect(getPlannerBuildOrder(db, 'org1')).toEqual([]);
		const base = { tz: 'UTC', windows: [{ days: [1], start: '07:00', end: '08:00' }] };
		setPrinterSchedule(db, 'org1', 'p1', base);
		setPlannerBuildOrder(db, 'org1', ['b2', 'b1', 'b2']);
		expect(getPlannerBuildOrder(db, 'org1')).toEqual(['b2', 'b1']);
		expect(getPrinterSchedules(db, 'org1').p1).toBeTruthy();
		// a later schedule write does not drop the order
		setPrinterSchedule(db, 'org1', 'p1', null);
		expect(getPlannerBuildOrder(db, 'org1')).toEqual(['b2', 'b1']);
	});
	it('ignores anything that is not a list of strings', () => {
		db.insert(organizationSettings)
			.values({ organizationId: 'org1', settings: { planner: { buildOrder: 'x' } } })
			.run();
		expect(getPlannerBuildOrder(db, 'org1')).toEqual([]);
	});
});
