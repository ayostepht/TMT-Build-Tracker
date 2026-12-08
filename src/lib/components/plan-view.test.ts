import { describe, expect, it } from 'vitest';
import type { PlanUnit, PlannerPrinter } from '#lib/domain/planner.ts';
import { planPrints } from '#lib/domain/planner.ts';
import type { PrinterPublic } from '#lib/printers/status.ts';
import { makeView } from '#lib/domain/fixtures.ts';
import {
	acceptAssignments,
	inputPrinters,
	planChanges,
	inZone,
	clockLabel,
	planJobs,
	planStable,
	printerNow,
	whenLabel
} from './plan-view.ts';

const NOW = Date.UTC(2026, 11, 7, 18, 0);
const H = 3600;

const unit = (
	plate: number,
	secs: Record<string, number>,
	extra: Partial<PlanUnit> = {}
): PlanUnit => ({
	key: `${plate}:1`,
	plate,
	label: `Plate ${plate}`,
	secondsOn: Object.fromEntries(
		Object.entries(secs).map(([id, seconds]) => [id, { seconds, source: 'plate', approx: false }])
	),
	ineligible: {},
	mutex: [`plate:${plate}`],
	order: plate * 10000 + 1,
	...extra
});
const printer = (id: string, extra: Partial<PlannerPrinter> = {}): PlannerPrinter => ({
	id,
	name: id.toUpperCase(),
	busyUntil: null,
	attend: [],
	changeoverSec: 600,
	...extra
});

describe('planStable (hysteresis)', () => {
	const units = [unit(1, { a: 4 * H, b: 4 * H }), unit(2, { a: 4 * H, b: 4 * H })];

	it('without a previous plan it is the plain plan', () => {
		const opts = { now: NOW };
		expect(planStable(units, [printer('a'), printer('b')], opts, null)).toEqual(
			planPrints(units, [printer('a'), printer('b')], opts)
		);
	});

	it('keeps the order already shown when a fresh plan is not 5 minutes better', () => {
		const ps = [printer('a'), printer('b')];
		const first = planPrints(units, ps, { now: NOW });
		// the tick: plate 1 would now go to b, finishing 2 minutes sooner there, but a is what was shown
		const shown = {
			...first,
			lanes: first.lanes.map((l) => ({ ...l }))
		};
		const swapped = [unit(1, { a: 4 * H, b: 4 * H - 120 }), unit(2, { a: 4 * H - 120, b: 4 * H })];
		const fresh = planPrints(swapped, ps, { now: NOW });
		const stable = planStable(swapped, ps, { now: NOW }, shown);
		const ids = (r: typeof fresh) => r.lanes.map((l) => l.rows.map((x) => x.unitKey).join());
		expect(ids(stable)).toEqual(ids(shown));
		expect(ids(fresh)).not.toEqual(ids(shown));
	});

	it('takes the fresh plan when it is clearly better', () => {
		const ps = [printer('a'), printer('b')];
		const shown = planPrints([unit(1, { a: 4 * H }), unit(2, { a: 4 * H })], ps, { now: NOW });
		// both printers can now take both plates: finishing 4 h sooner on two printers
		const stable = planStable(units, ps, { now: NOW }, shown);
		expect(stable.projectedFinish).toBe(planPrints(units, ps, { now: NOW }).projectedFinish);
		expect(stable.lanes.every((l) => l.rows.length === 1)).toBe(true);
	});

	it('falls back to the fresh plan when the old printer can no longer print the unit', () => {
		const ps = [printer('a'), printer('b')];
		const shown = planPrints([unit(1, { a: 4 * H })], ps, { now: NOW });
		const now = [unit(1, { b: 4 * H })];
		const stable = planStable(now, ps, { now: NOW }, shown);
		expect(stable.lanes.find((l) => l.printerId === 'b')!.rows).toHaveLength(1);
		expect(stable.unplaced).toHaveLength(0);
	});
});

const pub = (over: Partial<PrinterPublic> & { id: string }): PrinterPublic =>
	({
		organizationId: 'o',
		name: over.id,
		kind: 'moonraker',
		host: 'x',
		port: null,
		catalogId: null,
		enabled: true,
		cameraEnabled: true,
		cameraUrl: null,
		lastSeenAt: null,
		status: null,
		secretsSet: [],
		identifiers: {},
		connection: 'lan',
		blocked: null,
		planner: { schedule: null, defaults: { bed: { x: 256, y: 256 }, slots: 4, tpuDefault: true } },
		...over
	}) as PrinterPublic;

describe('plan view inputs', () => {
	it('skips disabled printers and takes the catalog defaults', () => {
		const out = inputPrinters([pub({ id: 'a' }), pub({ id: 'b', enabled: false })], NOW);
		expect(out.map((p) => p.id)).toEqual(['a']);
		expect(out[0]).toMatchObject({
			bed: { bedX: 256, bedY: 256 },
			slots: 4,
			tpu: true,
			busyUntil: null
		});
	});
	it('holds a printing printer for its time left, or half an hour when it does not say', () => {
		const a = pub({ id: 'a', status: { state: 'printing', progress: 5, remainingSec: 3600 } });
		const b = pub({ id: 'b', status: { state: 'printing', progress: 5 } });
		const out = inputPrinters([a, b], NOW);
		expect(out[0].busyUntil).toBe(NOW + 3600_000);
		expect(out[1].busyUntil).toBe(NOW + 30 * 60_000);
	});
	it("gives this build's running jobs the printer's time left", () => {
		const a = pub({ id: 'a', status: { state: 'printing', progress: 5, remainingSec: 900 } });
		const job = (buildId: string) =>
			({ printerId: 'a', buildId, plateNumber: 3, status: 'printing', partSlugs: null }) as never;
		expect(planJobs([job('B'), job('other')], [a], 'B')).toEqual([
			{ printerId: 'a', plate: 3, slugs: undefined, remainingSec: 900 }
		]);
	});
});

describe('printerNow', () => {
	const pl = (extra: Partial<PlannerPrinter> = {}) => printer('a', extra);
	it('says free now, printing with the end time, away windows and not connected', () => {
		const tz = 'UTC';
		expect(
			printerNow(pub({ id: 'a', status: { state: 'idle', progress: null } }), pl(), NOW, [], tz)
		).toMatchObject({
			text: 'Free now',
			freeNow: true
		});
		const busy = printerNow(
			pub({ id: 'a', status: { state: 'printing', progress: 10 } }),
			pl({ busyUntil: Date.UTC(2026, 11, 8, 3, 10) }),
			NOW,
			[{ printerId: 'a', plate: 6, remainingSec: 1 }],
			tz
		);
		expect(busy.text).toBe('Printing Plate 6 · done 03:10');
		expect(busy.freeNow).toBe(false);
		const away = printerNow(
			pub({ id: 'a', status: { state: 'idle', progress: null } }),
			pl({ attend: [[NOW + 12 * H * 1000, NOW + 14 * H * 1000]] }),
			NOW,
			[],
			tz
		);
		expect(away.freeNow).toBe(false);
		expect(away.text).toMatch(/^Free from Tue 06:00$/);
		expect(printerNow(pub({ id: 'a', status: null }), pl(), NOW, [], tz)).toMatchObject({
			text: 'Not connected',
			notConnected: true,
			freeNow: false
		});
		// a manual printer is free and carries the quiet "not connected" tag
		expect(printerNow(pub({ id: 'a', connection: 'manual' }), pl(), NOW, [], tz)).toMatchObject({
			text: 'Free now',
			freeNow: true,
			notConnected: true
		});
	});
	it('words times by day', () => {
		expect(whenLabel(NOW + H * 1000, NOW, 'UTC')).toBe('Today 19:00');
		expect(whenLabel(NOW + 14 * H * 1000, NOW, 'UTC')).toBe('Tue 08:00');
		expect(whenLabel(NOW + 5 * 86400_000, NOW, 'UTC')).toBe('Sat 18:00');
		expect(whenLabel(NOW + 8 * 86400_000, NOW, 'UTC')).toBe('Tue 15 Dec 18:00');
	});
});

describe('acceptAssignments', () => {
	it('is one printer per plate, skipping pinned and already planned plates', () => {
		const view = makeView();
		const p = view.plates.slice(0, 3).map((x) => x.number);
		const plan = planPrints(
			p.map((n) => unit(n, { a: H, b: H })),
			[printer('a'), printer('b')],
			{ now: NOW }
		);
		const all = acceptAssignments(plan, view);
		expect(all.map((x) => x.plate)).toEqual(p);
		const withPlans = {
			...view,
			plates: view.plates.map((pl) =>
				pl.number === p[0]
					? { ...pl, plannedPinned: true, plannedPrinterId: 'b' }
					: pl.number === p[1]
						? { ...pl, plannedPrinterId: all[1].printerId }
						: pl
			)
		};
		expect(acceptAssignments(plan, withPlans).map((x) => x.plate)).toEqual([p[2]]);
	});
});

describe('row times and reasons agree', () => {
	it('a schedule in another zone: the reason names the same end the row shows, in the viewer zone', () => {
		const viewer = 'Asia/Tokyo';
		// evening window 18:00-22:00 Chicago time (UTC-6 in December): 00:00-04:00 UTC
		const day = Date.UTC(2026, 11, 8);
		const attend: [number, number][] = [
			[day, day + 4 * H * 1000],
			[day + 24 * H * 1000, day + 28 * H * 1000]
		];
		const sched = printer('a', {
			attend,
			tz: 'America/Chicago',
			changeoverSec: 600
		});
		const now = day;
		const plan = planPrints([unit(1, { a: 2 * H })], inZone([sched], viewer), { now });
		const row = plan.lanes[0].rows[0];
		expect(row.reason).toContain(`done ${clockLabel(row.end, viewer)}`);
		// and not the schedule zone's clock
		expect(clockLabel(row.end, viewer)).not.toBe(clockLabel(row.end, 'America/Chicago'));
		// the row's done text (without changeover) is that same instant
		expect(whenLabel(row.end, now, viewer)).toContain(clockLabel(row.end, viewer));
		expect(row.freeAt - row.end).toBe(600_000);
	});
});

describe('planChanges', () => {
	const view = makeView();
	const p = view.plates.slice(0, 3).map((x) => x.number);
	const plan = planPrints(
		p.map((n) => unit(n, { a: H, b: H })),
		[printer('a'), printer('b')],
		{ now: NOW }
	);
	const target = new Map(plan.lanes.flatMap((l) => l.rows.map((r) => [r.plate, l.printerId])));
	const other = (n: number) => (target.get(n) === 'a' ? 'b' : 'a');
	const planned = (over: Record<number, object>) => ({
		...view,
		plates: view.plates.map((pl) => (over[pl.number] ? { ...pl, ...over[pl.number] } : pl))
	});

	it('lists unpinned accepted plates the plan now puts elsewhere, by printer only', () => {
		const v = planned({
			[p[0]]: { plannedPrinterId: other(p[0]) },
			[p[1]]: { plannedPrinterId: target.get(p[1]) }
		});
		const c = planChanges(plan, v);
		expect(c.map((x) => x.plate)).toEqual([p[0]]);
		expect(c[0]).toMatchObject({ fromId: other(p[0]), toId: target.get(p[0]) });
	});
	it('ignores pinned plates, plates nobody accepted and printed or printing plates', () => {
		const v = planned({
			[p[0]]: { plannedPrinterId: other(p[0]), plannedPinned: true },
			[p[2]]: { plannedPrinterId: null }
		});
		expect(planChanges(plan, v)).toEqual([]);
		const slug = view.plates.find((x) => x.number === p[1])!.parts[0];
		const busy = planned({ [p[1]]: { plannedPrinterId: other(p[1]) } });
		busy.state = { ...busy.state, [slug]: { ...busy.state[slug], status: 'Printing' } };
		expect(planChanges(plan, busy)).toEqual([]);
	});
});
