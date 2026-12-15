/**
 * Print planner: the LIVE plan on the server. A plate's planned printer is not saved any more (no "Accept
 * plan"): it follows the plan, which `planPrints` makes from the workspace's builds, printers (hours,
 * preferences, what is printing now) and filament, exactly as the client's live Plan view does. Only a pin
 * (`build_plate_plans.pinned`, a plain pin or a manual move) is stored, and a pin wins.
 *
 * `livePlannedPrinters` is the plate -> printer map of that plan, cached like the plan units (5 s, cleared by
 * `clearPlanUnitsCache` on every plan mutation) and used by `attachPlan`, so every reader of
 * `Plate.plannedPrinterId` (the chip, the printer filter, Next up, job matching) follows the live plan.
 *
 * The client keeps planning live for the Plan screen with its fresher printer progress, so for a moment
 * (up to the cache time, or a printer event the server has not seen) the two can disagree on a plate that is
 * not pinned; the Plan screen is always right about itself.
 */
import { combineStock } from '#lib/domain/plan-input.ts';
import { planPrints, plannedRanks } from '#lib/domain/planner.ts';
import type { Db } from '../db';
import { getMemberActor } from '../printers/system';
import { listPublic } from '../printers/store';
import { TtlMemo, PLAN_UNITS_TTL_MS, MAX_MEMO_ENTRIES, collectPlan } from './plan-units';

/** buildId -> plate number -> printer id. */
export type LivePlanned = Map<string, Map<number, string>>;
/** buildId -> plate number -> position among its printer's rows (0 = next): what "Next up" reads. */
export type LiveRanks = Map<string, Map<number, number>>;
interface LiveResult {
	printers: LivePlanned;
	ranks: LiveRanks;
}

/** Created on first use: plan-units.ts and this file import each other. */
let cache: TtlMemo<LiveResult> | null = null;
const memo = () => (cache ??= new TtlMemo<LiveResult>(PLAN_UNITS_TTL_MS, MAX_MEMO_ENTRIES));
/** The plan loads every build's view, and a view asks for the plan: inside the computation it is pinned rows only. */
let computing = false;

export function clearLivePlan(orgId?: string): void {
	cache?.clear(orgId);
}

/** True while the live plan is being computed (`attachPlan` then uses saved pins only). */
export const livePlanBusy = (): boolean => computing;

/** Which printer the live plan puts each plate on, for every active build of the workspace. Empty without printers. */
export function livePlannedPrinters(db: Db, orgId: string, now: number = Date.now()): LivePlanned {
	return livePlan(db, orgId, now).printers;
}

/** Where the live plan puts each plate in its printer's queue (0 = next), for every active build of the workspace. */
export function livePlannedRanks(db: Db, orgId: string, now: number = Date.now()): LiveRanks {
	return livePlan(db, orgId, now).ranks;
}

function livePlan(db: Db, orgId: string, now: number): LiveResult {
	const hit = memo().get(orgId, now);
	if (hit) return hit;
	const out: LivePlanned = new Map();
	const ranks: LiveRanks = new Map();
	if (computing) return { printers: out, ranks };
	computing = true;
	try {
		const actor = getMemberActor(db, orgId);
		if (actor && listPublic(db, orgId, false).some((p) => p.enabled)) {
			const minute = Math.floor(now / 60_000) * 60_000;
			const c = collectPlan(db, orgId, actor, null, minute);
			if (c.units.length) {
				const { stock, holds } = combineStock(c.stock, minute, 'UTC');
				const plan = planPrints(c.units, c.printers, { now: minute, stock, holds });
				for (const r of plannedRanks(plan)) {
					if (!r.buildId) continue;
					let m = out.get(r.buildId);
					if (!m) out.set(r.buildId, (m = new Map()));
					m.set(r.plate, r.printerId);
					let k = ranks.get(r.buildId);
					if (!k) ranks.set(r.buildId, (k = new Map()));
					k.set(r.plate, r.rank);
				}
			}
		}
	} catch {
		// A failing plan must not take every build view down: fall back to pins only for a moment.
		out.clear();
		ranks.clear();
		console.error('[tmt] live plan failed; showing pinned plates only');
	} finally {
		computing = false;
	}
	const res = { printers: out, ranks };
	memo().set(orgId, res, now);
	return res;
}
