/**
 * Print planner, Phase 1: the printer a plate is planned for (docs/dev/plans/print-planner.md 4.1-4.3).
 * Rows in `build_plate_plans` are keyed by a plate signature (`plateSig`), so a re-arrange that yields
 * the same plate keeps its plan. A row that matches no current plate is ignored on read and pruned on
 * the next write. Only printers of the build's own workspace are ever read or written.
 */
import { and, eq } from 'drizzle-orm';
import { plateSig } from '#lib/domain/plate-sig.ts';
import type { BuildView, Plate, PlanPrinter } from '#lib/domain/types.ts';
import { ApiError } from '../access';
import { livePlanBusy, livePlannedPrinters, livePlannedRanks } from './plan-live';
import type { Db } from '../db';
import { buildPlatePlans, printers } from '../db/schema';

export const MAX_PLAN_PLATES = 100;

/** The workspace's printers, manual ones included, by name. */
export function workspacePrinters(db: Db, organizationId: string): PlanPrinter[] {
	return db
		.select({
			id: printers.id,
			name: printers.name,
			catalogId: printers.catalogId,
			kind: printers.kind
		})
		.from(printers)
		.where(eq(printers.organizationId, organizationId))
		.all()
		.map((p) => ({ id: p.id, name: p.name, catalogId: p.catalogId, manual: p.kind === 'manual' }))
		.sort((a, b) => a.name.localeCompare(b.name));
}

export interface PinAfter {
	buildId: string;
	unitKey: string;
}
export type PlanRow = {
	plateSig: string;
	plateNumber: number;
	printerId: string;
	pinned: boolean;
	/** Manual move (see planner.ts, "Manual moves"): order among the hand-pinned plates of the printer. */
	pinPos: number | null;
	/** Manual move: the unit this plate prints after; null = next. */
	pinAfter: PinAfter | null;
};
type SigRow = { plateSig: string; plateNumber: number };

/**
 * Which stored row belongs to which current plate: the row with the plate's own number wins, then
 * leftover rows of the same signature in number order. Returns plate number -> row.
 */
export function matchPlanRows<R extends SigRow = PlanRow>(
	plates: Pick<Plate, 'number' | 'parts' | 'runs' | 'perPartRuns' | 'partPieces'>[],
	rows: R[]
): Map<number, R> {
	const out = new Map<number, R>();
	const used = new Set<R>();
	const sigOf = new Map(plates.map((p) => [p.number, plateSig(p)]));
	for (const p of plates) {
		const row = rows.find((r) => r.plateSig === sigOf.get(p.number) && r.plateNumber === p.number);
		if (row) {
			out.set(p.number, row);
			used.add(row);
		}
	}
	const sorted = [...plates].sort((a, b) => a.number - b.number);
	for (const p of sorted) {
		if (out.has(p.number)) continue;
		const row = rows
			.filter((r) => !used.has(r) && r.plateSig === sigOf.get(p.number))
			.sort((a, b) => a.plateNumber - b.plateNumber)[0];
		if (row) {
			out.set(p.number, row);
			used.add(row);
		}
	}
	return out;
}

/** The stored `pin_after` JSON, or null when absent or not what we wrote. */
export function parsePinAfter(raw: string | null | undefined): PinAfter | null {
	if (!raw) return null;
	try {
		const o = JSON.parse(raw) as { b?: unknown; k?: unknown };
		return typeof o.b === 'string' && typeof o.k === 'string' && o.b && o.k
			? { buildId: o.b, unitKey: o.k }
			: null;
	} catch {
		return null;
	}
}
export const stringifyPinAfter = (a: PinAfter | null): string | null =>
	a ? JSON.stringify({ b: a.buildId, k: a.unitKey }) : null;

export function ownRows(db: Db, buildId: string, organizationId: string): PlanRow[] {
	return db
		.select({
			plateSig: buildPlatePlans.plateSig,
			plateNumber: buildPlatePlans.plateNumber,
			printerId: buildPlatePlans.printerId,
			pinned: buildPlatePlans.pinned,
			pinPos: buildPlatePlans.pinPos,
			pinAfter: buildPlatePlans.pinAfter
		})
		.from(buildPlatePlans)
		.innerJoin(printers, eq(printers.id, buildPlatePlans.printerId))
		.where(and(eq(buildPlatePlans.buildId, buildId), eq(printers.organizationId, organizationId)))
		.all()
		.map((r) => ({ ...r, pinAfter: parsePinAfter(r.pinAfter) }));
}

/** Replace all of a build's plan rows (the plan table is small: one row per plate). */
export function writeRows(
	tx: Db,
	buildId: string,
	rows: PlanRow[],
	userId: string,
	now: Date
): void {
	tx.delete(buildPlatePlans).where(eq(buildPlatePlans.buildId, buildId)).run();
	for (const r of rows.filter((x) => x.pinned))
		tx.insert(buildPlatePlans)
			.values({
				buildId,
				plateSig: r.plateSig,
				plateNumber: r.plateNumber,
				printerId: r.printerId,
				pinned: r.pinned,
				pinPos: r.pinned ? r.pinPos : null,
				pinAfter: r.pinned && r.pinPos != null ? stringifyPinAfter(r.pinAfter) : null,
				updatedBy: userId,
				updatedAt: now
			})
			.run();
}

/**
 * Fills `plannedPrinterId` / `plannedPinned` on the view's plates (called by `loadBuildView`). A pinned saved
 * row (plain pin or manual move) gives its printer; every other plate gets the printer the live plan puts it on
 * (`livePlannedPrinters`). Saved UNPINNED rows (written by the retired "Accept plan") are ignored.
 */
export function attachPlan(db: Db, buildId: string, organizationId: string, plates: Plate[]): void {
	if (!plates.length) return;
	const rows = ownRows(db, buildId, organizationId).filter((r) => r.pinned);
	const matched = rows.length ? matchPlanRows(plates, rows) : new Map<number, PlanRow>();
	const live = livePlanBusy() ? null : livePlannedPrinters(db, organizationId).get(buildId);
	const ranks = livePlanBusy() ? null : livePlannedRanks(db, organizationId).get(buildId);
	for (const p of plates) {
		const row = matched.get(p.number);
		if (row) {
			p.plannedPrinterId = row.printerId;
			p.plannedPinned = true;
			// a pin and the live plan agree on the printer (the plan plans around pins): then the plan's place counts
			const rank = live?.get(p.number) === row.printerId ? ranks?.get(p.number) : undefined;
			if (rank != null) p.plannedRank = rank;
			if (row.pinPos != null) {
				p.plannedPinPos = row.pinPos;
				p.plannedPinAfter = row.pinAfter;
			}
		} else {
			const id = live?.get(p.number);
			if (id) p.plannedPrinterId = id;
			const rank = ranks?.get(p.number);
			if (id && rank != null) p.plannedRank = rank;
		}
	}
}

/**
 * `plan.assign`: pin plates to a workspace printer (`printerId` set, `pinned` absent or true) or take the pin off
 * (`printerId: null`, or `pinned: false`). A plate's printer is otherwise the live plan's choice and is not
 * saved, so only pins are written. A plain pin fixes the printer only and drops a manual place (see `plan-moves.ts`
 * for moves). Runs inside `mutateBuild`; prunes rows that match no current plate and any old unpinned row.
 * Returns the activity payload, or null when nothing changes.
 */
export function assignPlan(
	tx: Db,
	view: BuildView,
	userId: string,
	now: Date,
	body: unknown
): {
	plates: number[];
	printer: string | null;
	printerId: string | null;
	cleared: boolean;
	pinned: boolean;
} | null {
	const b = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
	if (!Array.isArray(b.plates) || b.plates.length === 0)
		throw new ApiError(400, 'plates must be a non-empty array');
	if (b.plates.length > MAX_PLAN_PLATES)
		throw new ApiError(400, `At most ${MAX_PLAN_PLATES} plates at once`);
	const have = new Set(view.plates.map((p) => p.number));
	for (const n of b.plates)
		if (typeof n !== 'number' || !Number.isInteger(n) || !have.has(n))
			throw new ApiError(400, 'Unknown plate');
	const numbers = [...new Set(b.plates as number[])].sort((a, c) => a - c);
	if (b.printerId !== null && typeof b.printerId !== 'string')
		throw new ApiError(400, 'printerId must be text or null');
	if (b.pinned !== undefined && typeof b.pinned !== 'boolean')
		throw new ApiError(400, 'pinned must be true or false');
	let printerName: string | null = null;
	if (typeof b.printerId === 'string') {
		const p = tx
			.select({ id: printers.id, name: printers.name })
			.from(printers)
			.where(
				and(eq(printers.id, b.printerId), eq(printers.organizationId, view.build.organizationId))
			)
			.get();
		if (!p) throw new ApiError(404, 'Not found');
		printerName = p.name;
	}
	const printerId = (b.printerId as string | null) ?? null;
	const pin = !!printerId && b.pinned !== false;

	const rows = ownRows(tx, view.build.id, view.build.organizationId);
	const matched = matchPlanRows(view.plates, rows);
	const touched = new Set(numbers);
	// Keep the pinned rows of untouched plates; drop everything else (touched plates, unpinned and unmatched rows).
	const next: PlanRow[] = [];
	for (const p of view.plates) {
		const row = matched.get(p.number);
		if (row?.pinned && !touched.has(p.number)) next.push({ ...row, plateNumber: p.number });
	}
	if (pin)
		for (const n of numbers) {
			const plate = view.plates.find((p) => p.number === n)!;
			const cur = matched.get(n);
			// pinning what is already pinned there keeps a manual place
			if (cur?.pinned && cur.printerId === printerId) next.push({ ...cur, plateNumber: n });
			else
				next.push({
					plateSig: plateSig(plate),
					plateNumber: n,
					printerId: printerId!,
					pinned: true,
					pinPos: null,
					pinAfter: null
				});
		}
	// Nothing to change? (old unpinned rows count as a change: they are pruned)
	const same =
		rows.length === next.length &&
		rows.every((r) => r.pinned) &&
		next.every((n) => {
			const r = matched.get(n.plateNumber);
			return r && r.printerId === n.printerId && r.pinPos === n.pinPos;
		}) &&
		matched.size === rows.length;
	if (same) return null;

	writeRows(tx, view.build.id, next, userId, now);
	return {
		plates: numbers,
		printer: printerName,
		printerId,
		cleared: !pin,
		pinned: pin
	};
}
