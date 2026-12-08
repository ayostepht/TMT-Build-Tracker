/**
 * Print planner, Phase 3a: a printer's weekly "when can someone be here?" windows, expanded into absolute
 * intervals (docs/dev/plans/print-planner.md 3a, 3d). Pure ECMAScript (`Intl.DateTimeFormat` with the
 * stored IANA zone); no DB, Svelte or Node imports.
 *
 * Days are JS weekdays: 0 = Sunday ... 6 = Saturday. A window belongs to the day it STARTS on; an `end`
 * earlier than `start` (22:00 to 06:00) runs past midnight into the next day. `end` equal to `start` is
 * refused. Start is inclusive, end exclusive.
 */

export interface ScheduleWindow {
	/** Weekdays the window starts on, 0 = Sunday ... 6 = Saturday. */
	days: number[];
	/** 'HH:MM' local time in the schedule's zone. */
	start: string;
	/** 'HH:MM' local time; earlier than `start` means the next day. */
	end: string;
}

export interface PrinterSchedule {
	/** IANA zone, e.g. 'America/Chicago'. */
	tz: string;
	windows: ScheduleWindow[];
	/** Filament slots the printer has (default: the catalog's). */
	slots?: number;
	/** The printer may print TPU. */
	tpu?: boolean;
	/** Minutes between one print ending and the next starting (default 10). */
	changeoverMin?: number;
}

export const MAX_WINDOWS = 14;
export const DEFAULT_CHANGEOVER_MIN = 10;

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function minutesOf(hhmm: string): number | null {
	const m = HHMM.exec(hhmm);
	return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export function validZone(tz: unknown): tz is string {
	if (typeof tz !== 'string' || !tz.trim() || tz.length > 64) return false;
	try {
		new Intl.DateTimeFormat('en-US', { timeZone: tz });
		return true;
	} catch {
		return false;
	}
}

export type ScheduleCheck = { ok: true; schedule: PrinterSchedule } | { ok: false; error: string };

/** Check and normalise a schedule (days sorted and unique, unknown keys dropped). */
export function validateSchedule(input: unknown): ScheduleCheck {
	const bad = (error: string): ScheduleCheck => ({ ok: false, error });
	if (!input || typeof input !== 'object' || Array.isArray(input))
		return bad('The schedule must be an object.');
	const s = input as Record<string, unknown>;
	if (!validZone(s.tz))
		return bad('Time zone is not a known IANA zone (for example America/Chicago).');
	if (!Array.isArray(s.windows)) return bad('windows must be a list.');
	if (s.windows.length > MAX_WINDOWS) return bad(`At most ${MAX_WINDOWS} windows.`);
	const windows: ScheduleWindow[] = [];
	for (const [i, raw] of s.windows.entries()) {
		const n = i + 1;
		if (!raw || typeof raw !== 'object') return bad(`Window ${n} is not an object.`);
		const w = raw as Record<string, unknown>;
		if (!Array.isArray(w.days) || !w.days.length) return bad(`Window ${n}: pick at least one day.`);
		if (!w.days.every((d) => Number.isInteger(d) && (d as number) >= 0 && (d as number) <= 6))
			return bad(`Window ${n}: days are 0 (Sunday) to 6 (Saturday).`);
		const a = typeof w.start === 'string' ? minutesOf(w.start) : null;
		const b = typeof w.end === 'string' ? minutesOf(w.end) : null;
		if (a == null || b == null) return bad(`Window ${n}: times are HH:MM (00:00 to 23:59).`);
		if (a === b) return bad(`Window ${n}: start and end are the same time.`);
		windows.push({
			days: [...new Set(w.days as number[])].sort((x, y) => x - y),
			start: w.start as string,
			end: w.end as string
		});
	}
	const out: PrinterSchedule = { tz: s.tz, windows };
	if (s.slots != null) {
		if (!Number.isInteger(s.slots) || (s.slots as number) < 1 || (s.slots as number) > 16)
			return bad('slots must be a whole number from 1 to 16.');
		out.slots = s.slots as number;
	}
	if (s.tpu != null) {
		if (typeof s.tpu !== 'boolean') return bad('tpu must be true or false.');
		out.tpu = s.tpu;
	}
	if (s.changeoverMin != null) {
		if (
			typeof s.changeoverMin !== 'number' ||
			!Number.isFinite(s.changeoverMin) ||
			s.changeoverMin < 0 ||
			s.changeoverMin > 240
		)
			return bad('changeoverMin must be 0 to 240 minutes.');
		out.changeoverMin = s.changeoverMin;
	}
	return { ok: true, schedule: out };
}

// ---- zone arithmetic -------------------------------------------------------------------------------

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function numericFormat(tz: string): Intl.DateTimeFormat {
	let f = fmtCache.get(tz);
	if (!f) {
		f = new Intl.DateTimeFormat('en-US', {
			timeZone: tz,
			hourCycle: 'h23',
			year: 'numeric',
			month: 'numeric',
			day: 'numeric',
			hour: 'numeric',
			minute: 'numeric',
			second: 'numeric'
		});
		fmtCache.set(tz, f);
	}
	return f;
}

export interface ZonedParts {
	year: number;
	month: number; // 1..12
	day: number;
	hour: number;
	minute: number;
	second: number;
}

export function zonedParts(ms: number, tz: string): ZonedParts {
	const o: Record<string, number> = {};
	for (const p of numericFormat(tz).formatToParts(new Date(ms)))
		if (p.type !== 'literal') o[p.type] = Number(p.value);
	return {
		year: o.year,
		month: o.month,
		day: o.day,
		hour: o.hour % 24,
		minute: o.minute,
		second: o.second
	};
}

/** Offset of `tz` from UTC at `ms`, in ms (Chicago in winter: -6 h). */
function offsetAt(ms: number, tz: string): number {
	const p = zonedParts(ms, tz);
	const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
	return asUtc - Math.floor(ms / 1000) * 1000;
}

/**
 * The instant at which the wall clock of `tz` reads year-month-day hour:minute (`day` may overflow:
 * 32 means the next month). A time that does not exist (spring forward) lands an hour later; a time
 * that happens twice (fall back) takes the first.
 */
export function zonedToUtc(
	year: number,
	month: number,
	day: number,
	minuteOfDay: number,
	tz: string
): number {
	const guess = Date.UTC(year, month - 1, day, 0, minuteOfDay);
	const o1 = offsetAt(guess, tz);
	const t = guess - o1;
	const o2 = offsetAt(t, tz);
	if (o2 === o1) return t; // also the first of a time read twice (fall back)
	const t2 = guess - o2;
	// the offset changed in between: t2 is right when that wall time exists under the new offset;
	// otherwise it falls in the skipped hour (spring forward) and lands after the gap
	return offsetAt(t2, tz) === o2 ? t2 : t;
}

/**
 * Absolute `[start, end)` intervals (ms) when someone can be at the printer, clipped to
 * `[fromMs, toMs]`, sorted and merged (touching windows become one).
 */
export function attendedIntervals(
	schedule: Pick<PrinterSchedule, 'tz' | 'windows'>,
	fromMs: number,
	toMs: number
): [number, number][] {
	if (!(toMs > fromMs) || !schedule.windows.length) return [];
	const { tz } = schedule;
	const first = zonedParts(fromMs, tz);
	const last = zonedParts(toMs, tz);
	// calendar days from the day before `from` (a window may still be running) to the day of `to`
	const startDay = Date.UTC(first.year, first.month - 1, first.day) - 86400_000;
	const endDay = Date.UTC(last.year, last.month - 1, last.day);
	const raw: [number, number][] = [];
	for (let d = startDay; d <= endDay; d += 86400_000) {
		const cal = new Date(d);
		const y = cal.getUTCFullYear();
		const m = cal.getUTCMonth() + 1;
		const dom = cal.getUTCDate();
		const dow = cal.getUTCDay();
		for (const w of schedule.windows) {
			if (!w.days.includes(dow)) continue;
			const a = minutesOf(w.start);
			const b = minutesOf(w.end);
			if (a == null || b == null || a === b) continue;
			const s = zonedToUtc(y, m, dom, a, tz);
			const e = b > a ? zonedToUtc(y, m, dom, b, tz) : zonedToUtc(y, m, dom + 1, b, tz);
			const cs = Math.max(s, fromMs);
			const ce = Math.min(e, toMs);
			if (ce > cs) raw.push([cs, ce]);
		}
	}
	raw.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
	const out: [number, number][] = [];
	for (const iv of raw) {
		const prev = out[out.length - 1];
		if (prev && iv[0] <= prev[1]) prev[1] = Math.max(prev[1], iv[1]);
		else out.push([iv[0], iv[1]]);
	}
	return out;
}

/**
 * First attended instant at or after `t`: `t` itself inside an interval, or always when `attend` is empty
 * (no schedule = always attended). Infinity when `t` is past the last interval.
 */
export function firstAttended(attend: readonly (readonly [number, number])[], t: number): number {
	if (!attend.length) return t;
	for (const [s, e] of attend) {
		if (t < s) return s;
		if (t < e) return t;
	}
	return Infinity;
}

// ---- display helpers (used by the planner's one-line reasons) ---------------------------------------

/** 'HH:MM' on the wall clock of `tz`. */
export function clockIn(ms: number, tz: string): string {
	const p = zonedParts(ms, tz);
	return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

/** 'YYYY-M-D' of `ms` in `tz`, to compare calendar days. */
export function dayKeyIn(ms: number, tz: string): string {
	const p = zonedParts(ms, tz);
	return `${p.year}-${p.month}-${p.day}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export function weekdayIn(ms: number, tz: string): string {
	const p = zonedParts(ms, tz);
	return WEEKDAYS[new Date(Date.UTC(p.year, p.month - 1, p.day)).getUTCDay()];
}
