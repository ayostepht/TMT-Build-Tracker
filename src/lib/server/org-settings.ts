import { and, eq } from 'drizzle-orm';
import type { Db } from './db';
import { keptByPrinterName } from '#lib/domain/spoolman.ts';
import type { PrinterPrefs } from '#lib/domain/printer-prefs.ts';
import {
	MAX_OVERRIDES,
	overrideCutoff,
	validateSchedule,
	validateOverrideWindows,
	validDate,
	validZone,
	type OverrideWindow,
	type PrinterSchedule
} from '#lib/domain/schedule-windows.ts';
import { organizationSettings, printers } from './db/schema';

export interface OrgSettings {
	spoolmanUrl: string | null;
	spoolmanAutoDeduct: boolean;
	/** Log finished prints automatically (needs a plate link and slicer grams). */
	autoLogPrints: boolean;
	/**
	 * Who keeps Spoolman's weights up to date: 'app' = this app deducts logged grams (auto-deduct),
	 * 'other' = something else does (the app never writes weights; Spare follows this).
	 */
	spoolmanKeptBy: SpoolmanKeptBy;
	/**
	 * Per-printer override of `spoolmanKeptBy`, by printer id. A printer with no entry follows the
	 * workspace choice. Only 'app' and 'other' are stored.
	 */
	spoolmanKeptByPrinter: Record<string, SpoolmanKeptBy>;
}

export type SpoolmanKeptBy = 'app' | 'other';

/**
 * One ledger entry: [spoolId, grams, role]. Entries written before the role was added have two
 * elements and read as role unknown (use `ledgerRole`).
 */
export type DeductionEntry = [spoolId: number, grams: number, role?: string];

type Extra = {
	autoLogPrints?: boolean;
	spoolmanKeptBy?: SpoolmanKeptBy;
	spoolmanKeptByPrinter?: Record<string, unknown>;
	spoolmanDeductions?: Record<string, DeductionEntry[]>;
};

/** The role an entry was deducted for, or null for an old two-element entry. */
export function ledgerRole(e: DeductionEntry): string | null {
	return typeof e[2] === 'string' ? e[2] : null;
}

/**
 * Ledger key for the one-off "also subtract the grams logged before linking" deduction of a slot.
 * It lives in the same ledger as run deductions, so it is read, undone and given back the same way.
 */
export function prelinkLedgerKey(buildId: string, roleKey: string): string {
	return `prelink:${buildId}:${roleKey}`;
}

function normalizeKeptByPrinter(raw: unknown): Record<string, SpoolmanKeptBy> {
	const out: Record<string, SpoolmanKeptBy> = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
	for (const [id, v] of Object.entries(raw)) if (v === 'app' || v === 'other') out[id] = v;
	return out;
}

function normalizeEntries(raw: unknown): DeductionEntry[] {
	if (!Array.isArray(raw)) return [];
	const out: DeductionEntry[] = [];
	for (const e of raw) {
		if (!Array.isArray(e) || !Number.isFinite(e[0]) || !Number.isFinite(e[1])) continue;
		out.push(typeof e[2] === 'string' ? [e[0], e[1], e[2]] : [e[0], e[1]]);
	}
	return out;
}

export function getOrgSettings(db: Db, orgId: string): OrgSettings {
	const r = db
		.select()
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const extra = (r?.settings ?? {}) as Extra;
	return {
		spoolmanUrl: r?.spoolmanUrl ?? null,
		spoolmanAutoDeduct: r?.spoolmanAutoDeduct ?? false,
		autoLogPrints: extra.autoLogPrints === true,
		// Not chosen yet: a workspace with no Spoolman address starts as 'app'; one that already has an
		// address keeps what it had (auto-deduct on = 'app', off = 'other').
		spoolmanKeptBy:
			extra.spoolmanKeptBy ?? (r?.spoolmanUrl ? (r.spoolmanAutoDeduct ? 'app' : 'other') : 'app'),
		spoolmanKeptByPrinter: normalizeKeptByPrinter(extra.spoolmanKeptByPrinter)
	};
}

/**
 * Spoolman deduction ledger: run id (or `prelinkLedgerKey`) -> entries. Kept in the settings json.
 * Old two-element entries are returned as they are.
 */
export function getDeductions(db: Db, orgId: string): Record<string, DeductionEntry[]> {
	const r = db
		.select({ s: organizationSettings.settings })
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const raw = ((r?.s ?? {}) as Extra).spoolmanDeductions ?? {};
	const out: Record<string, DeductionEntry[]> = {};
	for (const [k, v] of Object.entries(raw)) {
		const entries = normalizeEntries(v);
		if (entries.length) out[k] = entries;
	}
	return out;
}

/**
 * Run `fn` in one write transaction (BEGIN IMMEDIATE: the write lock is taken first, so a read inside
 * it cannot be overtaken by another writer). Inside an open transaction it nests as a savepoint.
 */
function inTx<T>(db: Db, fn: (tx: Db) => T): T {
	return db.transaction((t) => fn(t as unknown as Db), { behavior: 'immediate' });
}

/** Read the settings row, let `mutate` change it, write it back: all in one transaction. */
function upsert(
	db: Db,
	orgId: string,
	mutate: (cur: Record<string, unknown>) => Partial<typeof organizationSettings.$inferInsert>
) {
	inTx(db, (tx) => upsertIn(tx, orgId, mutate));
}

function upsertIn(
	db: Db,
	orgId: string,
	mutate: (cur: Record<string, unknown>) => Partial<typeof organizationSettings.$inferInsert>
) {
	const cur = db
		.select()
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const settings = { ...((cur?.settings ?? {}) as Record<string, unknown>) };
	const set = mutate(settings);
	const row = { settings, updatedAt: new Date(), ...set };
	if (cur)
		db.update(organizationSettings)
			.set(row)
			.where(eq(organizationSettings.organizationId, orgId))
			.run();
	else
		db.insert(organizationSettings)
			.values({ organizationId: orgId, ...row })
			.run();
}

/**
 * Set or clear one printer's "kept up to date by" choice ('app' | 'other'; null = follow the
 * workspace). The caller checks the printer belongs to the workspace; clearing never needs it
 * (that is how a deleted printer's entry is pruned).
 */
export function setPrinterKeptBy(
	db: Db,
	orgId: string,
	printerId: string,
	value: SpoolmanKeptBy | null
): void {
	upsert(db, orgId, (settings) => {
		const all = normalizeKeptByPrinter(settings.spoolmanKeptByPrinter);
		if (value) all[printerId] = value;
		else delete all[printerId];
		settings.spoolmanKeptByPrinter = all;
		return {};
	});
}

/**
 * The per-printer choices as `keptByForRun` reads them: by printer name (a logged run stores the
 * name). Empty when no printer has its own choice. A name two printers share with different
 * choices is left out, so its runs follow the workspace.
 */
export function getKeptByPrinterName(
	db: Db,
	orgId: string,
	cfg: OrgSettings = getOrgSettings(db, orgId)
): Record<string, SpoolmanKeptBy> {
	if (!Object.keys(cfg.spoolmanKeptByPrinter).length) return {};
	const rows = db
		.select({ id: printers.id, name: printers.name })
		.from(printers)
		.where(eq(printers.organizationId, orgId))
		.all();
	return keptByPrinterName(rows, cfg.spoolmanKeptByPrinter);
}

export function setOrgSettings(db: Db, orgId: string, patch: Partial<OrgSettings>): void {
	inTx(db, (tx) => setOrgSettingsIn(tx, orgId, patch));
}

function setOrgSettingsIn(db: Db, orgId: string, patch: Partial<OrgSettings>): void {
	// First Spoolman address with no choice made yet: the workspace starts as "this app keeps it up
	// to date" (auto-deduct on).
	const cur = db
		.select()
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const firstAddress =
		!!patch.spoolmanUrl &&
		!cur?.spoolmanUrl &&
		((cur?.settings ?? {}) as Extra).spoolmanKeptBy === undefined &&
		patch.spoolmanKeptBy === undefined &&
		patch.spoolmanAutoDeduct === undefined;
	if (firstAddress) patch = { ...patch, spoolmanKeptBy: 'app' };
	upsert(db, orgId, (settings) => {
		const set: Partial<typeof organizationSettings.$inferInsert> = {};
		if (patch.spoolmanUrl !== undefined) set.spoolmanUrl = patch.spoolmanUrl;
		if (patch.spoolmanAutoDeduct !== undefined) set.spoolmanAutoDeduct = patch.spoolmanAutoDeduct;
		// "Kept up to date by" is the user-facing form of auto-deduct: keep the column in step so the
		// existing deduction code keeps working. An explicit spoolmanKeptBy wins over the boolean.
		if (patch.spoolmanKeptBy !== undefined) {
			settings.spoolmanKeptBy = patch.spoolmanKeptBy;
			set.spoolmanAutoDeduct = patch.spoolmanKeptBy === 'app';
		} else if (patch.spoolmanAutoDeduct !== undefined) {
			settings.spoolmanKeptBy = patch.spoolmanAutoDeduct ? 'app' : 'other';
		}
		if (patch.autoLogPrints !== undefined) settings.autoLogPrints = patch.autoLogPrints;
		return set;
	});
}

export function setDeduction(
	db: Db,
	orgId: string,
	runId: string,
	entries: DeductionEntry[] | null
): void {
	upsert(db, orgId, (settings) => {
		const all = { ...((settings.spoolmanDeductions as Record<string, DeductionEntry[]>) ?? {}) };
		if (entries && entries.length) all[runId] = entries;
		else delete all[runId];
		settings.spoolmanDeductions = all;
		return {};
	});
}

/** "Start on printer X": the plate the user said they are printing there. A suggestion the user confirms; cleared when a job attaches or ends. */
export interface ExpectedPlate {
	buildId: string;
	plate: number;
	/** The part(s) the next job covers (perPartRuns plates: one color per print). */
	partSlugs?: string[];
	/** Only these pieces (indexes into the part's `components`) of the single part in `partSlugs` are on the print. */
	comps?: number[];
	/** The unlinked job that was already running when it was sent, or the first job that started after. */
	jobId?: string;
	at: number;
}
export function getExpected(db: Db, orgId: string, printerId: string): ExpectedPlate | null {
	const r = db
		.select({ s: organizationSettings.settings })
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const all = ((r?.s ?? {}) as { expected?: Record<string, ExpectedPlate> }).expected ?? {};
	return all[printerId] ?? null;
}
export function setExpected(
	db: Db,
	orgId: string,
	printerId: string,
	e: ExpectedPlate | null
): void {
	upsert(db, orgId, (settings) => {
		const all = { ...((settings.expected as Record<string, ExpectedPlate>) ?? {}) };
		if (e) all[printerId] = e;
		else delete all[printerId];
		settings.expected = all;
		return {};
	});
}

/**
 * Print planner, Phase 3a: each printer's "when can someone be here?" schedule, stored in the settings
 * json as `planner.printers[printerId]`. Entries that no longer validate, or whose printer is not a
 * current printer of the workspace, are ignored on read.
 */
type PlannerSettings = { printers?: Record<string, unknown>; buildOrder?: unknown };

export function getPrinterSchedules(db: Db, orgId: string): Record<string, PrinterSchedule> {
	const r = db
		.select({ s: organizationSettings.settings })
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const raw = ((r?.s ?? {}) as { planner?: PlannerSettings }).planner?.printers;
	const out: Record<string, PrinterSchedule> = {};
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
	const entries = Object.entries(raw);
	if (!entries.length) return out;
	// Only printers that are still this workspace's: a deleted printer's entry is ignored (and a
	// printer id of another workspace never shows up here).
	const live = new Set(
		db
			.select({ id: printers.id })
			.from(printers)
			.where(eq(printers.organizationId, orgId))
			.all()
			.map((p) => p.id)
	);
	for (const [id, v] of entries) {
		if (!live.has(id)) continue;
		const c = validateSchedule(v);
		if (c.ok) out[id] = c.schedule;
	}
	return out;
}

/**
 * Set (a validated schedule) or clear (null) one printer's schedule. The caller checks the printer
 * belongs to the workspace and validates; clearing never needs the printer (that is how a deleted
 * printer's entry is pruned).
 */
export function setPrinterSchedule(
	db: Db,
	orgId: string,
	printerId: string,
	schedule: PrinterSchedule | null
): void {
	upsert(db, orgId, (settings) => {
		const planner = { ...((settings.planner as PlannerSettings | undefined) ?? {}) };
		const all = { ...(planner.printers ?? {}) };
		if (schedule) all[printerId] = schedule;
		else delete all[printerId];
		planner.printers = all;
		settings.planner = planner;
		return {};
	});
}

export type SaveScheduleResult =
	{ ok: true; schedule: PrinterSchedule | null } | { ok: false; notFound: true };

/**
 * Save (a validated schedule) or clear (null) one printer's schedule in ONE settings write. With
 * `keepOverrides` the saved date overrides replace `schedule.overrides` (the weekly-windows sheet sends
 * none; the caller leaves the flag off when the request names `overrides`, `[]` clearing them). A set
 * checks inside the transaction that the printer still exists in the workspace (`notFound` otherwise);
 * a clear never needs it. Returns what was stored.
 */
export function savePrinterSchedule(
	db: Db,
	orgId: string,
	printerId: string,
	schedule: PrinterSchedule | null,
	opts: { keepOverrides?: boolean; keepPrefer?: boolean } = {}
): SaveScheduleResult {
	return inTx(db, (tx): SaveScheduleResult => {
		let next = schedule;
		const saved =
			opts.keepOverrides || opts.keepPrefer ? getPrinterSchedules(tx, orgId)[printerId] : undefined;
		if (next) {
			if (!printerInOrg(tx, orgId, printerId)) return { ok: false, notFound: true };
			if (opts.keepOverrides && saved?.overrides?.length)
				next = { ...next, overrides: saved.overrides };
		}
		// Printer preferences belong to the printer, not to its hours: a save that does not name them keeps
		// them, even when it clears the schedule (the entry then holds only the preferences).
		if (opts.keepPrefer && saved?.prefer)
			next = next
				? { ...next, prefer: saved.prefer }
				: { tz: saved.tz, windows: [], prefer: saved.prefer };
		setPrinterSchedule(tx, orgId, printerId, next);
		return { ok: true, schedule: next };
	});
}

export type SavePrefsResult =
	| { ok: true; schedule: PrinterSchedule | null; prefer: PrinterPrefs | null }
	| { ok: false; notFound?: true; error: string };

/**
 * Set (validated preferences) or clear (null) one printer's soft preferences, inside one settings write, without
 * touching its windows, overrides, slots, TPU or changeover. A printer with no schedule gets an entry with no
 * windows (always attended) in `opts.tz` (a valid IANA zone, needed only then); an entry left with nothing in
 * it after a clear is removed. The printer must belong to the workspace.
 */
export function savePrinterPrefs(
	db: Db,
	orgId: string,
	printerId: string,
	prefs: PrinterPrefs | null,
	opts: { tz?: unknown; now?: number } = {}
): SavePrefsResult {
	return inTx(db, (tx): SavePrefsResult => {
		if (!printerInOrg(tx, orgId, printerId))
			return { ok: false, notFound: true, error: 'Not found' };
		const cur = getPrinterSchedules(tx, orgId)[printerId] ?? null;
		if (!cur && !prefs) return { ok: true, schedule: null, prefer: null };
		let tz: string;
		if (cur) tz = cur.tz;
		else if (validZone(opts.tz)) tz = opts.tz;
		else return { ok: false, error: 'This printer has no schedule yet: send its time zone (tz).' };
		const { prefer: _old, ...rest } = cur ?? { tz, windows: [] };
		void _old;
		const c = validateSchedule(prefs ? { ...rest, prefer: prefs } : rest, opts.now);
		if (!c.ok) return { ok: false, error: c.error };
		const s = c.schedule;
		const empty =
			!s.windows.length &&
			!s.overrides?.length &&
			s.slots == null &&
			s.tpu == null &&
			s.changeoverMin == null &&
			!s.prefer;
		setPrinterSchedule(tx, orgId, printerId, empty ? null : s);
		return { ok: true, schedule: empty ? null : s, prefer: s.prefer ?? null };
	});
}

function printerInOrg(db: Db, orgId: string, printerId: string): boolean {
	return !!db
		.select({ id: printers.id })
		.from(printers)
		.where(and(eq(printers.id, printerId), eq(printers.organizationId, orgId)))
		.get();
}

export type OverrideResult =
	{ ok: true; schedule: PrinterSchedule | null; changed: boolean } | { ok: false; error: string };

/**
 * Set (`windows` = a list; [] = away all day) or remove (`windows` = null) the override for one calendar
 * date on one printer's schedule, without touching the rest. The caller checks the printer belongs to the
 * workspace. A printer with no schedule gets one (no weekly windows, so always attended except on override
 * dates) from `opts.tz`; without `opts.tz` that is an error for a set and a no-op for a remove.
 * A date more than OVERRIDE_KEEP_DAYS in the past is refused (writes would prune it anyway).
 */
export function setScheduleOverride(
	db: Db,
	orgId: string,
	printerId: string,
	date: unknown,
	windows: unknown,
	opts: { tz?: unknown; now?: number } = {}
): OverrideResult {
	return inTx(db, (tx) => setScheduleOverrideIn(tx, orgId, printerId, date, windows, opts));
}

function setScheduleOverrideIn(
	db: Db,
	orgId: string,
	printerId: string,
	date: unknown,
	windows: unknown,
	opts: { tz?: unknown; now?: number }
): OverrideResult {
	const now = opts.now ?? Date.now();
	if (!validDate(date)) return { ok: false, error: 'date must be YYYY-MM-DD.' };
	let wins: OverrideWindow[] | null = null;
	if (windows !== null) {
		const w = validateOverrideWindows(windows);
		if (!w.ok) return { ok: false, error: w.error };
		wins = w.windows;
	}
	if (wins !== null && !printerInOrg(db, orgId, printerId))
		return { ok: false, error: 'Printer not found.' };
	const cur = getPrinterSchedules(db, orgId)[printerId] ?? null;
	if (!cur && wins === null) return { ok: true, schedule: null, changed: false };
	let tz: string;
	if (cur) tz = cur.tz;
	else if (validZone(opts.tz)) tz = opts.tz;
	else return { ok: false, error: 'This printer has no schedule yet: send its time zone (tz).' };
	if (wins && date < overrideCutoff(tz, now))
		return { ok: false, error: 'That date is too far in the past.' };
	const others = (cur?.overrides ?? []).filter((o) => o.date !== date);
	if (wins && others.length + 1 > MAX_OVERRIDES)
		return { ok: false, error: `At most ${MAX_OVERRIDES} date overrides.` };
	const next = validateSchedule(
		{
			...(cur ?? { tz, windows: [] }),
			overrides: wins ? [...others, { date, windows: wins }] : others
		},
		now
	);
	if (!next.ok) return { ok: false, error: next.error };
	const same = JSON.stringify(cur) === JSON.stringify(next.schedule);
	if (!same) setPrinterSchedule(db, orgId, printerId, next.schedule);
	return { ok: true, schedule: next.schedule, changed: !same };
}

/** Most build ids the saved plan order keeps. */
export const MAX_BUILD_ORDER = 200;

/**
 * Print planner, one shared plan per workspace: the builds' priority order, first = gets the printers
 * first, stored as `planner.buildOrder` (build ids). Builds not listed follow in the default order.
 */
export function getPlannerBuildOrder(db: Db, orgId: string): string[] {
	const r = db
		.select({ s: organizationSettings.settings })
		.from(organizationSettings)
		.where(eq(organizationSettings.organizationId, orgId))
		.get();
	const raw = ((r?.s ?? {}) as { planner?: PlannerSettings }).planner?.buildOrder;
	return Array.isArray(raw)
		? [...new Set(raw.filter((x): x is string => typeof x === 'string'))].slice(0, MAX_BUILD_ORDER)
		: [];
}

/** Replace the saved build order (the caller validates the ids); keeps `planner.printers`. */
export function setPlannerBuildOrder(db: Db, orgId: string, ids: string[]): void {
	upsert(db, orgId, (settings) => {
		const planner = { ...((settings.planner as PlannerSettings | undefined) ?? {}) };
		planner.buildOrder = [...new Set(ids)].slice(0, MAX_BUILD_ORDER);
		settings.planner = planner;
		return {};
	});
}

/**
 * Save a new build order, computed from the saved one inside the same transaction (so a concurrent
 * save is merged, not overwritten). `compute` gets the saved ids and may read the workspace's builds;
 * its result is de-duplicated and capped. Returns what was stored.
 */
export function updatePlannerBuildOrder(
	db: Db,
	orgId: string,
	compute: (saved: string[]) => string[]
): string[] {
	return inTx(db, (tx) => {
		const order = [...new Set(compute(getPlannerBuildOrder(tx, orgId)))].slice(0, MAX_BUILD_ORDER);
		setPlannerBuildOrder(tx, orgId, order);
		return order;
	});
}
