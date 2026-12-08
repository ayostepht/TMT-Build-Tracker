/**
 * Print planner, Phase 3b: which plate goes on which printer and when (docs/dev/plans/print-planner.md 3d).
 * Pure and deterministic for a fixed `now`: an event-driven greedy "minimum idle, then longest first".
 * It knows nothing about BuildView; `plan-input.ts` turns a build and its printers into these inputs.
 *
 * Several builds in one plan (one shared plan per workspace): units of other builds carry `buildId`,
 * `buildName` and `priority` (0 = first). Among the candidates at a start instant the highest-priority
 * build's unit wins, unless a lower-priority unit wastes more than `GAP_FILL_MS` less idle time (the night
 * slot nothing of the first build fits goes to the second build's long plate). A lower-priority unit is
 * also held back when it would keep a higher-priority unit waiting on a mutex group. Mutex groups and unit
 * keys are per build. Units with no `buildId` (the build being looked at) behave exactly as in a plan of
 * one build.
 *
 * The printer type here is `PlannerPrinter` (not `PlanPrinter`): `types.ts` already exports a
 * `PlanPrinter` for the workspace printer list of the view.
 */
import { clockIn, dayKeyIn, firstAttended, weekdayIn } from './schedule-windows.ts';

export interface PlanSeconds {
	seconds: number;
	source: string;
	approx: boolean;
}

export interface PlanUnit {
	/** `${plate}:${run}`, or `${plate}:${slug}:${run}` on a perPartRuns plate. */
	key: string;
	plate: number;
	label: string;
	/** Seconds on each ELIGIBLE printer, by printer id. */
	secondsOn: Record<string, PlanSeconds>;
	/** printerId -> why the unit cannot go there ("bed 256 x 256 is smaller than the plate's 350 x 320"). */
	ineligible: Record<string, string>;
	/** Caveats on eligible printers, by printer id ("bed size unknown, check it fits"). Shown, never blocking. */
	caveats?: Record<string, string>;
	/** Units sharing a group never overlap in time: 'plate:7', 'copies:tires', 'split:harness-straps'. */
	mutex: string[];
	/** The planner may not move this: the printer it must go to. */
	pinned?: string;
	/** Earliest start (ms): the same plate is on a printer until then. */
	notBefore?: number;
	/** Sort key: plate number, then run. */
	order: number;
	/** Another build of the workspace (absent = the build the plan is for). Its keys and mutexes are its own. */
	buildId?: string;
	buildName?: string;
	/** Build priority, 0 = first (default 0). */
	priority?: number;
}

/** A unit's identity across builds: unit keys only repeat between builds. */
export const unitUid = (u: { key?: string; unitKey?: string; buildId?: string }): string =>
	`${u.buildId ? `${u.buildId}\u0001` : ''}${u.key ?? u.unitKey}`;

export interface PlannerPrinter {
	id: string;
	name: string;
	/** A live job (or a manual Printing part) holds the printer until then (ms), null when idle. */
	busyUntil: number | null;
	/** Absolute attended `[start, end)` intervals (ms), sorted; [] = no schedule = always attended. */
	attend: [number, number][];
	changeoverSec: number;
	/** IANA zone for the clock times in reasons (the schedule's; default: the machine's). */
	tz?: string;
}

export interface PlanRow {
	unitKey: string;
	plate: number;
	label: string;
	printerId: string;
	/** Print start and end (ms); the changeover that follows is not part of the row. */
	start: number;
	end: number;
	/** The printer's `end` plus changeover: when it can take the next print. */
	freeAt: number;
	/** One line for the UI. */
	reason: string;
	approx: boolean;
	/** Set on rows of another build. */
	buildId?: string;
	buildName?: string;
}

export interface PlanLane {
	printerId: string;
	name: string;
	rows: PlanRow[];
}

export interface PlanMiss {
	unitKey: string;
	plate: number;
	label: string;
	reason: string;
	buildId?: string;
	buildName?: string;
}

export interface PlanResult {
	/** One lane per input printer, in input order, rows in time order. */
	lanes: PlanLane[];
	/** No printer can print it, or its pin cannot be honoured. */
	unplaced: PlanMiss[];
	/** Would start after the horizon. */
	beyondHorizon: PlanMiss[];
	/** The latest end of any placed row or busy printer; null when there is nothing to print or wait for. */
	projectedFinish: number | null;
	/** Every unit was placed. */
	complete: boolean;
}

export const DEFAULT_HORIZON_MS = 14 * 86400_000;

/**
 * A lower-priority build's unit takes a slot from a higher-priority one only when it wastes this much
 * less idle time (the "gap-fill" of a shared plan).
 */
export const GAP_FILL_MS = 60 * 60_000;

interface Placed {
	start: number;
	end: number;
}

const BIG = 1e15;

export function planPrints(
	units: readonly PlanUnit[],
	printers: readonly PlannerPrinter[],
	opts: { now: number; horizonMs?: number }
): PlanResult {
	const { now } = opts;
	const horizonEnd = now + (opts.horizonMs ?? DEFAULT_HORIZON_MS);
	const lanes: PlanLane[] = printers.map((p) => ({ printerId: p.id, name: p.name, rows: [] }));
	const lane = new Map(lanes.map((l) => [l.printerId, l]));
	const byId = new Map(printers.map((p) => [p.id, p]));
	const idx = new Map(printers.map((p, i) => [p.id, i]));
	const unplaced: PlanMiss[] = [];
	const beyond: PlanMiss[] = [];
	const miss = (u: PlanUnit, reason: string): PlanMiss => ({
		unitKey: u.key,
		plate: u.plate,
		label: u.label,
		reason,
		...(u.buildId ? { buildId: u.buildId, buildName: u.buildName } : {})
	});

	// Units that can never be placed: no eligible printer, or the pin cannot be honoured.
	const todo: PlanUnit[] = [];
	const uidOf = unitUid;
	const prio = (u: PlanUnit) => u.priority ?? 0;
	for (const u of [...units].sort(
		(a, b) => prio(a) - prio(b) || a.order - b.order || (uidOf(a) < uidOf(b) ? -1 : 1)
	)) {
		const eligible = Object.keys(u.secondsOn).filter((id) => byId.has(id));
		if (u.pinned) {
			if (!byId.has(u.pinned))
				unplaced.push(miss(u, 'Pinned to a printer that is no longer in the workspace.'));
			else if (!u.secondsOn[u.pinned])
				unplaced.push(
					miss(
						u,
						`Pinned to ${byId.get(u.pinned)!.name}, which cannot print it: ${u.ineligible[u.pinned] ?? 'no time known'}.`
					)
				);
			else todo.push(u);
		} else if (!eligible.length) unplaced.push(miss(u, noPrinterReason(u, printers)));
		else todo.push(u);
	}

	const freeAt = new Map(printers.map((p) => [p.id, Math.max(now, p.busyUntil ?? now)]));
	const retired = new Set<string>();
	const groups = new Map<string, Placed[]>();
	const left = new Set(todo.map(uidOf));
	/** Mutex groups are per build. */
	const groupKey = (u: PlanUnit, g: string) => (u.buildId ? `${u.buildId}\u0001${g}` : g);
	const eligibleOn = (u: PlanUnit, id: string) =>
		!!u.secondsOn[id] && (!u.pinned || u.pinned === id);
	let projected: number | null = null;
	for (const p of printers)
		if (p.busyUntil != null && p.busyUntil > now) projected = Math.max(projected ?? 0, p.busyUntil);

	/** First start >= t at which `u` (seconds `sec`) overlaps nothing in its mutex groups, snapped to attended time. */
	const mutexFreeStart = (u: PlanUnit, p: PlannerPrinter, t: number, sec: number): number => {
		let s = Math.max(t, u.notBefore ?? 0);
		for (let guard = 0; guard < 500; guard++) {
			s = firstAttended(p.attend, s);
			if (!Number.isFinite(s)) return Infinity;
			let moved = false;
			for (const g of u.mutex)
				for (const o of groups.get(groupKey(u, g)) ?? [])
					if (s < o.end && s + sec * 1000 > o.start) {
						s = o.end;
						moved = true;
					}
			if (!moved) return s;
		}
		return Infinity;
	};

	// A printer that would rather leave its units to a printer that finishes them sooner sits out until
	// something is placed (earliest-finish rule: a plate is not parked on a slow printer just because it is free).
	const sitOut = new Set<string>();
	let allowDefer = true;

	/** Another printer (not retired, within the horizon) could finish `u` at least 5 minutes before `finish`. */
	const finishesSoonerElsewhere = (u: PlanUnit, p: PlannerPrinter, finish: number): boolean =>
		printers.some((q) => {
			if (q.id === p.id || retired.has(q.id) || !eligibleOn(u, q.id)) return false;
			const secQ = u.secondsOn[q.id].seconds;
			const sQ = mutexFreeStart(u, q, freeAt.get(q.id)!, secQ);
			return sQ < horizonEnd && sQ + secQ * 1000 + 300_000 <= finish;
		});

	for (let guard = 0; guard < 20000 && left.size; guard++) {
		// the live printer with the earliest next start that still has something it could print
		let best: { p: PlannerPrinter; start: number } | null = null;
		for (const p of printers) {
			if (retired.has(p.id) || sitOut.has(p.id)) continue;
			if (!todo.some((u) => left.has(uidOf(u)) && eligibleOn(u, p.id))) continue;
			const start = firstAttended(p.attend, freeAt.get(p.id)!);
			if (!Number.isFinite(start) || start >= horizonEnd) {
				retired.add(p.id);
				continue;
			}
			if (
				!best ||
				start < best.start ||
				(start === best.start && idx.get(p.id)! < idx.get(best.p.id)!)
			)
				best = { p, start };
		}
		if (!best) {
			if (!sitOut.size) break;
			sitOut.clear();
			allowDefer = false;
			continue;
		}
		const { p, start } = best;

		const cands = todo.filter((u) => left.has(uidOf(u)) && eligibleOn(u, p.id));
		const open: { u: PlanUnit; sec: number; score: number }[] = [];
		let nextFree = Infinity;
		let deferred = false;
		/** Release times of units that wait on a mutex group, by build priority (for the hold-back below). */
		const waiting: { prio: number; at: number }[] = [];
		for (const u of cands) {
			const sec = u.secondsOn[p.id].seconds;
			const s = mutexFreeStart(u, p, start, sec);
			if (s === start) {
				if (allowDefer && finishesSoonerElsewhere(u, p, start + sec * 1000)) {
					deferred = true;
					continue;
				}
				const end = start + sec * 1000 + p.changeoverSec * 1000;
				const next = firstAttended(p.attend, end);
				const idle = Number.isFinite(next) ? next - end : BIG;
				const fastest = Math.min(
					...Object.entries(u.secondsOn)
						.filter(([id]) => byId.has(id) && eligibleOn(u, id))
						.map(([, v]) => v.seconds)
				);
				open.push({ u, sec, score: idle + (sec - fastest) * 1000 });
			} else {
				nextFree = Math.min(nextFree, s);
				waiting.push({ prio: prio(u), at: s });
			}
		}
		// A lower-priority unit is not started when it would keep a higher-priority unit (waiting on a mutex
		// group) from starting here when it frees up.
		if (waiting.length && open.length) {
			const kept = open.filter(
				(o) =>
					!waiting.some(
						(w) =>
							w.prio < prio(o.u) &&
							w.at - start <= GAP_FILL_MS &&
							start + (o.sec + p.changeoverSec) * 1000 > w.at
					)
			);
			open.length = 0;
			open.push(...kept);
		}
		if (!open.length && deferred) {
			sitOut.add(p.id);
			continue;
		}
		if (!open.length) {
			// every candidate waits on a mutex group (or a busy plate): this printer waits for the earliest release
			if (!Number.isFinite(nextFree)) retired.add(p.id);
			else freeAt.set(p.id, nextFree);
			continue;
		}
		open.sort(
			(a, b) =>
				a.score - b.score ||
				b.sec - a.sec ||
				Number(b.u.pinned === p.id) - Number(a.u.pinned === p.id) ||
				a.u.plate - b.u.plate ||
				a.u.order - b.u.order ||
				(uidOf(a.u) < uidOf(b.u) ? -1 : 1)
		);
		// Highest-priority build first; a later build's best unit takes the slot only when it wastes
		// more than GAP_FILL_MS less idle time than what is chosen so far.
		let chosen = open[0];
		if (open.some((o) => prio(o.u) !== prio(open[0].u))) {
			const tiers = [...new Set(open.map((o) => prio(o.u)))].sort((a, b) => a - b);
			chosen = open.find((o) => prio(o.u) === tiers[0])!;
			for (const t of tiers.slice(1)) {
				const best = open.find((o) => prio(o.u) === t)!;
				if (chosen.score - best.score > GAP_FILL_MS) chosen = best;
			}
		}
		const { u, sec } = chosen;
		const end = start + sec * 1000;
		const free = end + p.changeoverSec * 1000;
		lane.get(p.id)!.rows.push({
			unitKey: u.key,
			plate: u.plate,
			label: u.label,
			printerId: p.id,
			start,
			end,
			freeAt: free,
			reason: reasonFor(u, p, printers, end, free, now),
			approx: u.secondsOn[p.id].approx,
			...(u.buildId ? { buildId: u.buildId, buildName: u.buildName } : {})
		});
		for (const g of u.mutex) {
			const gk = groupKey(u, g);
			if (!groups.has(gk)) groups.set(gk, []);
			groups.get(gk)!.push({ start, end });
		}
		freeAt.set(p.id, free);
		left.delete(uidOf(u));
		sitOut.clear();
		allowDefer = true;
		projected = Math.max(projected ?? 0, end);
	}

	for (const u of todo)
		if (left.has(uidOf(u))) beyond.push(miss(u, 'Starts after the planning horizon.'));
	const days = Math.round((opts.horizonMs ?? DEFAULT_HORIZON_MS) / 86400_000);
	for (const b of beyond) b.reason = `Would start more than ${days} days from now.`;

	return {
		lanes,
		unplaced,
		beyondHorizon: beyond,
		projectedFinish: projected,
		complete: !unplaced.length && !beyond.length
	};
}

function noPrinterReason(u: PlanUnit, printers: readonly PlannerPrinter[]): string {
	if (!printers.length) return 'No printers to plan on.';
	const why = printers.map((p) => u.ineligible[p.id]).filter(Boolean);
	if (!why.length) return 'No printer can print it.';
	if (printers.length === 1) return `${printers[0].name}: ${why[0]}.`;
	return `No printer can print it. ${printers.map((p) => `${p.name}: ${u.ineligible[p.id] ?? 'no time known'}`).join('; ')}.`;
}

function duration(sec: number): string {
	const m = Math.round(sec / 60);
	if (m < 60) return `${m} min`;
	return `${(sec / 3600).toFixed(1)} h`;
}

/** The one line shown beside a placed row. */
function reasonFor(
	u: PlanUnit,
	p: PlannerPrinter,
	printers: readonly PlannerPrinter[],
	end: number,
	free: number,
	now: number
): string {
	const tz = p.tz ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
	const done = clockIn(end, tz);
	let fit: string;
	if (!p.attend.length) {
		fit = `back to back: done ${done}`;
	} else {
		const next = firstAttended(p.attend, free);
		const attendedEnd = firstAttended(p.attend, end) === end;
		if (attendedEnd) {
			const h = Number(clockIn(end, tz).slice(0, 2));
			const part = h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
			const sameDay = dayKeyIn(end, tz) === dayKeyIn(now, tz);
			fit = `fits ${sameDay ? `this ${part}` : `${weekdayIn(end, tz)} ${part}`}: done ${done}`;
		} else if (Number.isFinite(next)) {
			const idleH = (next - free) / 3600_000;
			const back = clockIn(next, tz);
			fit =
				idleH <= 2
					? `fills the night: ends ${done}, you're back at ${back}`
					: `waits for you: ends ${done}, you're back at ${back} (${idleH.toFixed(1)} h idle)`;
		} else fit = `ends ${done}, no attended time left in the plan`;
	}
	const bits: string[] = [];
	if (u.pinned === p.id) bits.push(`pinned to ${p.name}`);
	bits.push(fit);
	const mine = u.secondsOn[p.id].seconds;
	const others = Object.entries(u.secondsOn)
		.filter(([id]) => id !== p.id && byIdHas(printers, id) && (!u.pinned || u.pinned === p.id))
		.sort((a, b) => a[1].seconds - b[1].seconds);
	if (others.length && !u.pinned) {
		const [oid, o] = others[0];
		const diff = o.seconds - mine;
		if (diff >= 300 && diff >= 0.1 * o.seconds) {
			const other = printers.find((x) => x.id === oid)!;
			bits.push(`${p.name} is ${duration(diff)} faster than ${other.name}`);
		}
	}
	if (u.caveats?.[p.id]) bits.push(u.caveats[p.id]);
	return bits.join(' · ');
}

const byIdHas = (printers: readonly PlannerPrinter[], id: string) =>
	printers.some((p) => p.id === id);
