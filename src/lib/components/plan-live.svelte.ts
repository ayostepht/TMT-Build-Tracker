/**
 * The live plan of one build, shared by the Print tab's Plan view and the "Next up" strip on its Parts
 * view so the two never disagree (print planner Phase 3c/3d): one printer store, one minute tick, one
 * `planStable` (its "keep what is shown" memory included). Create it once, in the component that owns
 * both views, during component initialisation (it registers effects).
 */
import { printerStoreFor } from '#lib/client/printer-store.svelte.ts';
import { planInputs } from '#lib/domain/plan-input.ts';
import type { PlanResult } from '#lib/domain/planner.ts';
import { getBuildCtx } from './build-context.svelte.ts';
import {
	inputPrinters,
	inZone,
	localZone,
	planChanges,
	planJobs,
	planStable,
	printerNow
} from './plan-view.ts';

export type PlanLive = ReturnType<typeof createPlanLive>;

/** `enabled` false (no plan offered for this build) keeps the printer store released and the plan idle. */
export function createPlanLive(enabled: () => boolean = () => true) {
	const ctx = getBuildCtx();
	const store = printerStoreFor(ctx, ctx.view.build.organizationId, ctx.view.build.id);
	$effect(() => (enabled() ? store.acquire() : undefined));

	// A minute tick re-plans; the planner clock is rounded to the minute so the view does not shimmer.
	let tick = $state(Math.floor(Date.now() / 60_000) * 60_000);
	$effect(() => {
		if (!enabled()) return;
		const t = setInterval(() => (tick = Math.floor(Date.now() / 60_000) * 60_000), 60_000);
		return () => clearInterval(t);
	});
	const tz = localZone();

	const inputs = $derived(
		planInputs(ctx.view, inputPrinters(store.printers, tick), {
			now: tick,
			jobs: planJobs(store.jobs, store.printers, ctx.id)
		})
	);
	const zoned = $derived(inZone(inputs.printers, tz));
	const jobs = $derived(planJobs(store.jobs, store.printers, ctx.id));
	// What is on screen, kept so a re-plan that is not clearly better leaves the order alone.
	let shown: PlanResult | null = null;
	const plan = $derived.by(() => {
		const r = planStable(inputs.units, zoned, { now: tick }, shown);
		shown = r;
		return r;
	});

	const cards = $derived(
		plan.lanes.map((lane) => {
			const pub = store.printers.find((p) => p.id === lane.printerId)!;
			const pl = inputs.printers.find((p) => p.id === lane.printerId)!;
			const state = printerNow(pub, pl, tick, jobs, tz);
			const first = lane.rows[0];
			return {
				lane,
				pub,
				pl,
				state,
				canStart: state.freeNow && !!first && first.start <= tick + 60_000
			};
		})
	);
	/** plate number -> name of the printer whose lane the plan starts with that plate. */
	const nextOn = $derived.by(() => {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- built and returned inside one $derived
		const m = new Map<number, string>();
		for (const c of cards) {
			const first = c.lane.rows[0];
			if (first && !m.has(first.plate)) m.set(first.plate, c.lane.name);
		}
		return m;
	});

	/** Accepted, unpinned plates the live plan now puts on another printer. */
	const changes = $derived(planChanges(plan, ctx.view));

	return {
		store,
		tz,
		get tick() {
			return tick;
		},
		get inputs() {
			return inputs;
		},
		get jobs() {
			return jobs;
		},
		get plan() {
			return plan;
		},
		get cards() {
			return cards;
		},
		get changes() {
			return changes;
		},
		get nextOn() {
			return nextOn;
		}
	};
}
