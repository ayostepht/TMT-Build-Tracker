import { and, eq, inArray, sql } from 'drizzle-orm';
import { inputPrinters } from '#lib/components/plan-view.ts';
import { planInputs, stockEntries, type PlanJob, type StockEntry } from '#lib/domain/plan-input.ts';
import type { PlanUnit, PlannerPrinter } from '#lib/domain/planner.ts';
import type { Db } from '../db';
import { buildParts, builds, printRuns, printerJobs } from '../db/schema';
import { getPlannerBuildOrder } from '../org-settings';
import { listPublic } from '../printers/store';
import { buildRows, type BuildRow } from './list';
import { loadBuildView } from './view';
import { clearLivePlan } from './plan-live';

/**
 * One shared plan per workspace: what the plan of one build needs to know about the workspace's OTHER
 * active builds. The units are made here, with `planInputs` on each build's own view (one code path, no
 * printer-specific seconds on the client), and tagged with `buildId`, `buildName` and `priority` (0 = the
 * build that gets the printers first, counting the build being looked at).
 *
 * Filament: each unit carries the grams it needs by stock key (`UnitFilament`), and `stock` lists the
 * included builds' filament slots that those units use. The client combines them with its own build's
 * (`combineStock`): a stock key is shared between builds only when both slots are linked to the same
 * Spoolman filament; otherwise each build counts its own spools. "Not on hand" is read per slot, and a
 * hold on a shared Spoolman filament holds every build that uses it. The server cannot turn a 'back on'
 * date into a time (that is local midnight in the viewer's zone), so the entries keep the date.
 *
 * Caps, so one request stays small: at most MAX_PLAN_BUILDS other builds and MAX_PLAN_UNITS units in all,
 * and at most MAX_PLAN_SCAN builds are even looked at. Past a cap the LATER builds (lowest priority) are
 * left out whole, never part of one, and `truncated` says so: the plan then only knows the first builds
 * and prints of the others are not held back for.
 */
export const MAX_PLAN_BUILDS = 10;
export const MAX_PLAN_UNITS = 2000;
export const MAX_PLAN_SCAN = 25;

export interface PlanOrderEntry {
	id: string;
	name: string;
	/** The build the request is for. */
	self: boolean;
}

export interface WorkspacePlanUnits {
	units: PlanUnit[];
	/** The build the request is for: where it stands in the order (0 = first). */
	selfPriority: number;
	/** The builds in the plan, in priority order, the caller's build included. */
	order: PlanOrderEntry[];
	truncated: boolean;
	/** Filament slots of the included builds that their units use. */
	stock: StockEntry[];
}

/** When each build first printed anything (ms): its first run, linked job or started part. */
function firstStarted(db: Db, ids: string[]): Map<string, number> {
	const out = new Map<string, number>();
	if (!ids.length) return out;
	const note = (id: string | null, at: unknown) => {
		const n = Number(at);
		if (id && Number.isFinite(n) && n > 0) out.set(id, Math.min(out.get(id) ?? Infinity, n));
	};
	for (const r of db
		.select({ id: printRuns.buildId, at: sql<number>`min(${printRuns.createdAt})` })
		.from(printRuns)
		.where(inArray(printRuns.buildId, ids))
		.groupBy(printRuns.buildId)
		.all())
		note(r.id, r.at);
	for (const r of db
		.select({ id: printerJobs.buildId, at: sql<number>`min(${printerJobs.startedAt})` })
		.from(printerJobs)
		.where(inArray(printerJobs.buildId, ids))
		.groupBy(printerJobs.buildId)
		.all())
		note(r.id, r.at);
	for (const r of db
		.select({ id: buildParts.buildId, at: sql<number>`min(${buildParts.startedAt})` })
		.from(buildParts)
		.where(inArray(buildParts.buildId, ids))
		.groupBy(buildParts.buildId)
		.all())
		note(r.id, r.at);
	return out;
}

/**
 * Builds in priority order: the saved `planner.buildOrder` first, then the rest by the time their first
 * print started (builds that have not started follow), then by creation time, then id.
 */
export function orderBuilds(db: Db, orgId: string, rows: readonly BuildRow[]): BuildRow[] {
	const saved = getPlannerBuildOrder(db, orgId);
	const rank = new Map(saved.map((id, i) => [id, i]));
	const started = firstStarted(
		db,
		rows.map((r) => r.id)
	);
	return [...rows].sort((a, b) => {
		const ra = rank.get(a.id);
		const rb = rank.get(b.id);
		if (ra != null || rb != null) {
			if (ra == null) return 1;
			if (rb == null) return -1;
			return ra - rb;
		}
		return (
			(started.get(a.id) ?? Infinity) - (started.get(b.id) ?? Infinity) ||
			a.created - b.created ||
			(a.id < b.id ? -1 : 1)
		);
	});
}

/** Plan units of the workspace's other active builds. `excludeId` is the build whose plan this is. */
export function workspacePlanUnits(
	db: Db,
	orgId: string,
	userId: string,
	excludeId: string | null,
	now: number
): WorkspacePlanUnits {
	const { printers: _p, ...out } = collectPlan(db, orgId, userId, excludeId, now);
	void _p;
	return out;
}

/** `workspacePlanUnits` plus the planner's printers (busy until, schedule, preferences), for the live plan. */
export function collectPlan(
	db: Db,
	orgId: string,
	userId: string,
	excludeId: string | null,
	now: number
): WorkspacePlanUnits & { printers: PlannerPrinter[] } {
	// Active: not a draft (buildRows leaves drafts out), not finished. The caller's own build always counts.
	const rows = buildRows(db, [orgId]).filter((r) => !r.finished || r.id === excludeId);
	const printers = listPublic(db, orgId, false);
	const planPrinters = inputPrinters(printers, now);
	const sec = new Map(printers.map((p) => [p.id, p.status?.remainingSec]));

	const units: PlanUnit[] = [];
	const lanePrinters = new Map<string, PlannerPrinter>();
	const order: PlanOrderEntry[] = [];
	const stock: StockEntry[] = [];
	let selfPriority: number | null = null;
	let truncated = false;
	let scanned = 0;
	let others = 0;

	for (const row of orderBuilds(db, orgId, rows)) {
		if (row.id === excludeId) {
			selfPriority = order.length;
			order.push({ id: row.id, name: row.name, self: true });
			continue;
		}
		if (others >= MAX_PLAN_BUILDS || scanned >= MAX_PLAN_SCAN) {
			truncated = true;
			break;
		}
		scanned++;
		const view = loadBuildView(db, row.id, userId);
		if (!view) continue;
		const jobs: PlanJob[] = db
			.select({
				printerId: printerJobs.printerId,
				plate: printerJobs.plateNumber,
				slugs: printerJobs.partSlugs
			})
			.from(printerJobs)
			.where(
				and(eq(printerJobs.buildId, row.id), inArray(printerJobs.status, ['printing', 'paused']))
			)
			.all()
			.map((j) => {
				const rem = sec.get(j.printerId);
				return {
					printerId: j.printerId,
					plate: j.plate,
					slugs: j.slugs ?? undefined,
					remainingSec: typeof rem === 'number' && Number.isFinite(rem) ? rem : null
				};
			});
		const made = planInputs(view, planPrinters, { now, jobs });
		const mine = made.units;
		for (const p of made.printers) {
			const cur = lanePrinters.get(p.id);
			if (!cur) lanePrinters.set(p.id, { ...p });
			else if (p.busyUntil != null) cur.busyUntil = Math.max(cur.busyUntil ?? 0, p.busyUntil);
		}
		if (!mine.length) continue; // nothing left to print: not part of the plan
		if (units.length + mine.length > MAX_PLAN_UNITS) {
			truncated = true;
			break;
		}
		const priority = order.length;
		order.push({ id: row.id, name: view.build.name, self: false });
		others++;
		for (const u of mine)
			units.push({ ...u, buildId: row.id, buildName: view.build.name, priority });
		const used = new Set(mine.flatMap((u) => (u.filaments ?? []).map((f) => f.role)));
		stock.push(...stockEntries(view).filter((e) => used.has(e.role)));
	}
	// The caller's build was not reached (a cap cut the list short): it follows every build included.
	if (selfPriority == null && excludeId) {
		selfPriority = order.length;
		const self = rows.find((r) => r.id === excludeId);
		if (self) order.push({ id: self.id, name: self.name, self: true });
	}
	return {
		units,
		selfPriority: selfPriority ?? order.length,
		order,
		truncated,
		stock,
		printers: [...lanePrinters.values()]
	};
}

/** Most entries the plan-units memo holds. */
export const MAX_MEMO_ENTRIES = 200;
/**
 * Most entries one workspace holds: its builds each add a key (plus the no-exclude one), so a workspace
 * with many builds could otherwise push every other workspace out. 30 covers a large workspace's builds
 * while leaving room for several others under the global cap.
 */
export const MAX_MEMO_PER_WORKSPACE = 30;

function groupOf(key: string): string {
	const i = key.indexOf('\u0001');
	return i < 0 ? key : key.slice(0, i);
}

/**
 * A small bounded memo with a time to live. When it is full, a `set` first drops the expired entries and
 * then the OLDEST ones one by one (insertion order; setting a key again moves it to the newest end), so
 * one burst of keys never empties everybody else's entries. Keys are `<group>\u0001<rest>`; with a
 * `perGroup` limit, a group over its limit first drops its own oldest entries.
 */
export class TtlMemo<V> {
	private map = new Map<string, { at: number; value: V }>();
	constructor(
		private ttl: number,
		private max: number,
		private perGroup = Infinity
	) {}
	get size(): number {
		return this.map.size;
	}
	get(key: string, now: number): V | undefined {
		const hit = this.map.get(key);
		return hit && now - hit.at >= 0 && now - hit.at < this.ttl ? hit.value : undefined;
	}
	set(key: string, value: V, now: number): void {
		this.map.delete(key);
		const group = groupOf(key);
		const mine: string[] = [];
		for (const [k, v] of this.map) {
			if (now - v.at >= this.ttl || now < v.at) this.map.delete(k);
			else if (groupOf(k) === group) mine.push(k);
		}
		// Oldest first (insertion order): make room for the new entry inside the group's limit.
		for (const k of mine) {
			if (mine.length < this.perGroup) break;
			this.map.delete(k);
			mine.shift();
		}
		if (this.map.size >= this.max) {
			for (const [k, v] of this.map) if (now - v.at >= this.ttl || now < v.at) this.map.delete(k);
			for (const k of this.map.keys()) {
				if (this.map.size < this.max) break;
				this.map.delete(k);
			}
		}
		this.map.set(key, { at: now, value });
	}
	/** Drop every entry, or only the keys that start with `prefix`. */
	clear(prefix?: string): void {
		for (const k of [...this.map.keys()]) if (!prefix || k.startsWith(prefix)) this.map.delete(k);
	}
}

/**
 * A short memo of `workspacePlanUnits` per workspace and excluded build. One answer costs a parts query per
 * build plus up to 25 view loads and `planInputs` runs, and every open Plan view asks again on each printer
 * event, so answers are reused for PLAN_UNITS_TTL_MS. There is no hook from build mutations: a change to
 * another build shows up within the TTL (the client also refetches every few minutes). Saving the order
 * clears the workspace's entries at once. Access is checked by the route before it gets here, and every
 * member sees the same answer. The excluded build is part of the key only when it is a real build of the
 * workspace; anything else (made-up or another workspace's id) shares the no-exclude entry, so a member
 * cannot mint keys. The memo holds at most MAX_MEMO_ENTRIES, and one workspace at most MAX_MEMO_PER_WORKSPACE, and evicts the oldest (see `TtlMemo`).
 */
export const PLAN_UNITS_TTL_MS = 5000;
const memo = new TtlMemo<WorkspacePlanUnits>(
	PLAN_UNITS_TTL_MS,
	MAX_MEMO_ENTRIES,
	MAX_MEMO_PER_WORKSPACE
);

/** Test hook: how many entries the memo holds. */
export function planUnitsCacheSize(): number {
	return memo.size;
}

export function clearPlanUnitsCache(orgId?: string): void {
	memo.clear(orgId ? `${orgId}\u0001` : undefined);
	clearLivePlan(orgId);
}

export function workspacePlanUnitsCached(
	db: Db,
	orgId: string,
	userId: string,
	excludeId: string | null,
	now: number
): WorkspacePlanUnits {
	const exclude =
		excludeId &&
		db
			.select({ id: builds.id })
			.from(builds)
			.where(and(eq(builds.id, excludeId), eq(builds.organizationId, orgId)))
			.get()
			? excludeId
			: null;
	const key = `${orgId}\u0001${exclude ?? ''}`;
	const hit = memo.get(key, now);
	if (hit) return hit;
	const value = workspacePlanUnits(db, orgId, userId, exclude, now);
	memo.set(key, value, now);
	return value;
}
