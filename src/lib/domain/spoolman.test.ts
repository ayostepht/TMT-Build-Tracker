import { describe, expect, it } from 'vitest';
import { filamentStats, linkedRunGrams } from './accounting.ts';
import { makeView, run } from './fixtures.ts';
import {
	dayOf,
	haveGramsOf,
	isDeductibleRun,
	isPreLinkRun,
	keptByForRun,
	keptByPrinterName,
	readSpoolmanStock,
	runCountsForDeduction
} from './spoolman.ts';
import type { BuildView, RoleSpoolman } from './types.ts';

const LINK = Date.parse('2026-03-10T12:00:00Z');

describe('pre-link rule', () => {
	it('is never pre-link without a link time', () => {
		expect(isPreLinkRun({ date: '2000-01-01', createdAt: 1 }, null)).toBe(false);
		expect(isPreLinkRun({ date: '2000-01-01' }, undefined)).toBe(false);
	});
	it('a run created before the link is pre-link, one created after is not', () => {
		expect(isPreLinkRun({ date: '2026-03-10', createdAt: LINK - 1 }, LINK)).toBe(true);
		expect(isPreLinkRun({ date: '2026-03-10', createdAt: LINK + 1 }, LINK)).toBe(false);
	});
	it('a run dated before the link day is pre-link even when logged after it', () => {
		expect(dayOf(LINK)).toBe('2026-03-10');
		expect(isPreLinkRun({ date: '2026-03-09', createdAt: LINK + 5000 }, LINK)).toBe(true);
	});
	it('without a creation time, the link day counts as after the link', () => {
		expect(isPreLinkRun({ date: '2026-03-10' }, LINK)).toBe(false);
		expect(isPreLinkRun({ date: '2026-03-09' }, LINK)).toBe(true);
	});
	it('deducts only runs with grams, not old Partial rows, and not pre-link ones (also on edit)', () => {
		const post = { date: '2026-03-11', result: 'Success' as const, grams: 10 };
		expect(runCountsForDeduction(post, LINK)).toBe(true);
		expect(runCountsForDeduction({ ...post, grams: null }, LINK)).toBe(false);
		expect(runCountsForDeduction({ ...post, result: 'Partial' }, LINK)).toBe(false);
		expect(isDeductibleRun({ result: 'Failed', grams: 3 })).toBe(true);
		// an edit that changes grams or result of a pre-link run still deducts nothing
		expect(runCountsForDeduction({ ...post, date: '2026-03-01', grams: 99 }, LINK)).toBe(false);
		expect(runCountsForDeduction({ ...post, createdAt: LINK - 10 }, LINK)).toBe(false);
	});
});

describe('cached stock', () => {
	const data = {
		weight: 1000,
		spools: [
			{ id: 1, remaining_weight: 400, initial_weight: 1000 },
			{ id: 2, remaining_weight: 900, initial_weight: 1000 },
			{ id: 3, remaining_weight: 50, archived: true }
		]
	};
	it('sums the open spools, or reads the linked one', () => {
		const row = { fetchedAt: 5, error: null };
		expect(readSpoolmanStock(data, row, null)).toMatchObject({
			remainingG: 1300,
			initialG: 2000,
			stale: false
		});
		// the total never depends on which spool is current; the current one is read separately
		expect(readSpoolmanStock(data, row, 1)).toMatchObject({
			remainingG: 1300,
			currentSpoolRemainingG: 400
		});
		expect(readSpoolmanStock(data, row, 3)).toMatchObject({
			remainingG: 1300,
			currentSpoolRemainingG: 50
		});
		expect(readSpoolmanStock(data, row, 99).currentSpoolRemainingG).toBeNull();
		expect(readSpoolmanStock(data, row, null).currentSpoolRemainingG).toBeNull();
		// every spool archived: nothing on hand
		expect(
			readSpoolmanStock({ spools: [{ id: 3, remaining_weight: 50, archived: true }] }, row, 3)
				.remainingG
		).toBe(0);
	});
	it('flags an error as stale and survives junk', () => {
		expect(readSpoolmanStock(data, { fetchedAt: 5, error: 'down' }, null).stale).toBe(true);
		expect(readSpoolmanStock('x', { fetchedAt: 5, error: null }, null).remainingG).toBeNull();
		expect(
			readSpoolmanStock({ spools: 3 }, { fetchedAt: 5, error: null }, null).remainingG
		).toBeNull();
	});
});

const sm = (over: Partial<RoleSpoolman> = {}): RoleSpoolman => ({
	filamentId: 7,
	filamentName: null,
	spoolName: null,
	spoolId: null,
	linkedAt: LINK,
	keptBy: 'app',
	sharedWith: 0,
	stock: {
		remainingG: 600,
		currentSpoolRemainingG: 600,
		initialG: 1000,
		fetchedAt: 1,
		stale: false,
		error: null
	},
	deductedG: 0,
	prelinkDeductedG: 0,
	preLinkLoggedG: 0,
	...over
});

describe('haveGramsOf', () => {
	const base = { appStockG: 2000, usedG: 500, postLinkUsedG: 100 };
	it('unlinked: the app stock minus everything logged', () => {
		expect(haveGramsOf(base)).toEqual({ haveGrams: 2000, usedGrams: 500, source: 'app' });
		// a spool-only legacy link is not a filament link
		expect(haveGramsOf({ ...base, spoolman: sm({ filamentId: null }) }).source).toBe('app');
	});
	it('linked, kept by other: Spoolman remaining, nothing subtracted', () => {
		expect(haveGramsOf({ ...base, spoolman: sm({ keptBy: 'other' }) })).toEqual({
			haveGrams: 600,
			usedGrams: 0,
			source: 'spoolman'
		});
	});
	it('linked, kept by app: pre-link grams are never subtracted, only undelivered post-link ones', () => {
		expect(haveGramsOf({ ...base, spoolman: sm({ deductedG: 100 }) }).usedGrams).toBe(0);
		expect(haveGramsOf({ ...base, spoolman: sm({ deductedG: 60 }) }).usedGrams).toBe(40);
		// more deducted than logged after the link (e.g. old entries): never negative
		expect(haveGramsOf({ ...base, spoolman: sm({ deductedG: 250 }) }).usedGrams).toBe(0);
		// the one-off pre-link deduction is in Spoolman's weight already and changes nothing here
		expect(
			haveGramsOf({ ...base, spoolman: sm({ deductedG: 100, prelinkDeductedG: 400 }) })
		).toEqual({ haveGrams: 600, usedGrams: 0, source: 'spoolman' });
	});
	it('linked but never fetched is unknown', () => {
		expect(haveGramsOf({ ...base, spoolman: sm({ stock: null }) }).source).toBe('unknown');
	});
});

describe('filamentStats while linked', () => {
	function build(spoolman?: RoleSpoolman): BuildView {
		const v = makeView();
		const plate = v.plates.find((p) => !p.perPartRuns && p.parts.length)!;
		const role = v.parts.find((p) => p.slug === plate.parts[0])!.role;
		v.runs = [
			run({ plateNumber: plate.number, date: '2026-03-01', grams: 100 }),
			run({ plateNumber: plate.number, date: '2026-03-12', grams: 50 })
		];
		v.filaments = v.filaments.map((f) => (f.key === role ? { ...f, spoolman } : f));
		(v as BuildView & { _role: string })._role = role;
		return v;
	}
	const role = (v: BuildView) => (v as BuildView & { _role: string })._role;
	const stat = (v: BuildView) => filamentStats(v).find((s) => s.role === role(v))!;

	it('splits logged grams around the link', () => {
		const v = build(sm());
		expect(linkedRunGrams(v, role(v), LINK)).toEqual({ preG: 100, postG: 50 });
		expect(linkedRunGrams(v, role(v), null)).toEqual({ preG: 0, postG: 150 });
	});
	it('unlinked stats are unchanged: spare = stock - used - need', () => {
		const s = stat(build());
		expect(s.haveSource).toBe('app');
		expect(s.spareG).toBeCloseTo(s.haveGrams - s.used - s.need);
		expect(s.usedForSpare).toBe(s.used);
	});
	it('kept by app: spare is Spoolman remaining less need less undelivered post-link grams', () => {
		const s = stat(build(sm({ deductedG: 50 })));
		expect(s.haveSource).toBe('spoolman');
		expect(s.haveGrams).toBe(600);
		expect(s.spareG).toBeCloseTo(600 - s.need);
		const pending = stat(build(sm({ deductedG: 0 })));
		expect(pending.spareG).toBeCloseTo(600 - 50 - pending.need);
	});
	it('kept by other: pre- and post-link prints are not subtracted again', () => {
		const s = stat(build(sm({ keptBy: 'other' })));
		expect(s.spareG).toBeCloseTo(600 - s.need);
	});
	it('does not call a linked slot short when Spoolman was never fetched', () => {
		const s = stat(build(sm({ stock: null })));
		expect(s.haveSource).toBe('unknown');
		expect(s.short).toBe(false);
	});
});

describe('keptByForRun', () => {
	const by = { 'Printer A': 'app', 'Printer B': 'other' } as const;
	it('a printer with its own choice wins over the workspace', () => {
		expect(keptByForRun({ printer: 'Printer A' }, { workspace: 'other', byPrinterName: by })).toBe(
			'app'
		);
		expect(keptByForRun({ printer: ' Printer B ' }, { workspace: 'app', byPrinterName: by })).toBe(
			'other'
		);
	});
	it('no printer, an unknown name or no overrides follow the workspace', () => {
		for (const printer of [null, '', '  ', 'Printer C', 'printer a', 'toString'])
			expect(keptByForRun({ printer }, { workspace: 'app', byPrinterName: by })).toBe('app');
		expect(keptByForRun({ printer: 'Printer A' }, { workspace: 'other' })).toBe('other');
		expect(keptByForRun({ printer: 'Printer A' }, { workspace: 'other', byPrinterName: {} })).toBe(
			'other'
		);
	});
});

describe('keptByPrinterName', () => {
	it('maps by trimmed name and drops printers with no choice', () => {
		expect(
			keptByPrinterName(
				[
					{ id: 'a', name: 'Printer A ' },
					{ id: 'b', name: 'Printer B' }
				],
				{ a: 'app' }
			)
		).toEqual({ 'Printer A': 'app' });
	});
	it('two printers sharing a name that disagree fall back to the workspace', () => {
		const ps = [
			{ id: 'a', name: 'Same' },
			{ id: 'b', name: 'Same' }
		];
		expect(keptByPrinterName(ps, { a: 'app', b: 'other' })).toEqual({});
		expect(keptByPrinterName(ps, { a: 'app' })).toEqual({});
		expect(keptByPrinterName(ps, { a: 'app', b: 'app' })).toEqual({ Same: 'app' });
	});
});

describe('Spare with per-printer choices', () => {
	const mixedView = (workspace: 'app' | 'other', byPrinter?: Record<string, 'app' | 'other'>) => {
		const v = makeView();
		const plate = v.plates.find((p) => !p.perPartRuns && p.parts.length)!;
		const key = v.parts.find((p) => p.slug === plate.parts[0])!.role;
		v.runs = [
			run({ plateNumber: plate.number, date: '2026-03-12', grams: 50, printer: 'Printer A' }),
			run({ plateNumber: plate.number, date: '2026-03-13', grams: 30, printer: 'Printer B' }),
			run({ plateNumber: plate.number, date: '2026-03-14', grams: 20, printer: null })
		];
		v.spoolman = {
			configured: true,
			keptBy: workspace,
			...(byPrinter ? { keptByPrinter: byPrinter } : {})
		};
		v.filaments = v.filaments.map((f) =>
			f.key === key ? { ...f, spoolman: sm({ keptBy: workspace }) } : f
		);
		return { v, key };
	};
	const used = (v: BuildView, key: string) =>
		filamentStats(v).find((s) => s.role === key)!.usedForSpare;

	it('without overrides the numbers are the workspace-wide ones', () => {
		const a = mixedView('app');
		expect(used(a.v, a.key)).toBe(100);
		const o = mixedView('other');
		expect(used(o.v, o.key)).toBe(0);
	});
	it('workspace app, one printer on something else: its runs are not subtracted', () => {
		const m = mixedView('app', { 'Printer B': 'other' });
		expect(used(m.v, m.key)).toBe(70);
	});
	it('workspace other, one printer on this app: only its runs are subtracted', () => {
		const m = mixedView('other', { 'Printer A': 'app' });
		expect(used(m.v, m.key)).toBe(50);
	});
	it('what the ledger already delivered is taken off the pending grams', () => {
		const m = mixedView('other', { 'Printer A': 'app' });
		m.v.filaments = m.v.filaments.map((f) =>
			f.key === m.key ? { ...f, spoolman: sm({ keptBy: 'other', deductedG: 50 }) } : f
		);
		expect(used(m.v, m.key)).toBe(0);
	});
});
