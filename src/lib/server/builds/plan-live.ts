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
import { planPrints } from '#lib/domain/planner.ts';
import type { Db } from '../db';
import { getMemberActor } from '../printers/system';
import { listPublic } from '../printers/store';
import { TtlMemo, PLAN_UNITS_TTL_MS, MAX_MEMO_ENTRIES, collectPlan } from './plan-units';

/** buildId -> plate number -> printer id. */
export type LivePlanned = Map<string, Map<number, string>>;

/** Created on first use: plan-units.ts and this file import each other. */
let cache: TtlMemo<LivePlanned> | null = null;
const memo = () => (cache ??= new TtlMemo<LivePlanned>(PLAN_UNITS_TTL_MS, MAX_MEMO_ENTRIES));
/** The plan loads every build's view, and a view asks for the plan: inside the computation it is pinned rows only. */
let computing = false;

export function clearLivePlan(orgId?: string): void {
	cache?.clear(orgId);
}

/** True while the live plan is being computed (`attachPlan` then uses saved pins only). */
export const livePlanBusy = (): boolean => computing;

/** Which printer the live plan puts each plate on, for every active build of the workspace. Empty without printers. */
export function livePlannedPrinters(db: Db, orgId: string, now: number = Date.now()): LivePlanned {
	const hit = memo().get(orgId, now);
	if (hit) return hit;
	const out: LivePlanned = new Map();
	if (computing) return out;
	computing = true;
	try {
		const actor = getMemberActor(db, orgId);
		if (actor && listPublic(db, orgId, false).some((p) => p.enabled)) {
			const minute = Math.floor(now / 60_000) * 60_000;
			const c = collectPlan(db, orgId, actor, null, minute);
			if (c.units.length) {
				const { stock, holds } = combineStock(c.stock, minute, 'UTC');
				const plan = planPrints(c.units, c.printers, { now: minute, stock, holds });
				const first = new Map<string, number>();
				for (const l of plan.lanes)
					for (const r of l.rows) {
						if (!r.buildId) continue;
						const k = `${r.buildId}\u0001${r.plate}`;
						if ((first.get(k) ?? Infinity) <= r.start) continue;
						first.set(k, r.start); // the plate's earliest run decides
						let m = out.get(r.buildId);
						if (!m) out.set(r.buildId, (m = new Map()));
						m.set(r.plate, l.printerId);
					}
			}
		}
	} catch {
		// A failing plan must not take every build view down: fall back to pins only for a moment.
		out.clear();
		console.error('[tmt] live plan failed; showing pinned plates only');
	} finally {
		computing = false;
	}
	memo().set(orgId, out, now);
	return out;
}
