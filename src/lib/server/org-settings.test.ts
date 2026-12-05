import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, runMigrations, type Db } from './db';
import { organization, organizationSettings, printers, spoolmanCache } from './db/schema';
import {
	getDeductions,
	getKeptByPrinterName,
	getOrgSettings,
	ledgerRole,
	prelinkLedgerKey,
	setDeduction,
	setOrgSettings,
	setPrinterKeptBy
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
