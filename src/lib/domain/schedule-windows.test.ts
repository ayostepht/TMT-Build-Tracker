import { describe, expect, it } from 'vitest';
import {
	attendedIntervals,
	clockIn,
	firstAttended,
	validateSchedule,
	zonedToUtc,
	type PrinterSchedule
} from './schedule-windows.ts';

const H = 3600_000;
const ALL = [0, 1, 2, 3, 4, 5, 6];
const CHI = 'America/Chicago';
const sched = (windows: PrinterSchedule['windows'], tz = CHI): PrinterSchedule => ({ tz, windows });

describe('validateSchedule', () => {
	it('accepts a normal schedule and sorts days', () => {
		const r = validateSchedule({
			tz: CHI,
			windows: [{ days: [5, 1, 1, 3], start: '07:00', end: '08:00' }],
			slots: 4,
			tpu: true,
			changeoverMin: 15,
			junk: 1
		});
		expect(r).toEqual({
			ok: true,
			schedule: {
				tz: CHI,
				windows: [{ days: [1, 3, 5], start: '07:00', end: '08:00' }],
				slots: 4,
				tpu: true,
				changeoverMin: 15
			}
		});
	});
	it('allows an end past midnight', () => {
		expect(validateSchedule(sched([{ days: [1], start: '22:00', end: '06:00' }])).ok).toBe(true);
	});
	it.each([
		['bad zone', { tz: 'Mars/Base', windows: [] }],
		['no tz', { windows: [] }],
		['no days', { tz: CHI, windows: [{ days: [], start: '07:00', end: '08:00' }] }],
		['day 7', { tz: CHI, windows: [{ days: [7], start: '07:00', end: '08:00' }] }],
		['bad time', { tz: CHI, windows: [{ days: [1], start: '7:00', end: '08:00' }] }],
		['hour 24', { tz: CHI, windows: [{ days: [1], start: '07:00', end: '24:00' }] }],
		['start = end', { tz: CHI, windows: [{ days: [1], start: '07:00', end: '07:00' }] }],
		['bad slots', { tz: CHI, windows: [], slots: 0 }],
		['bad tpu', { tz: CHI, windows: [], tpu: 'yes' }],
		['bad changeover', { tz: CHI, windows: [], changeoverMin: -1 }],
		['not an object', 'x']
	])('refuses %s', (_n, input) => {
		expect(validateSchedule(input).ok).toBe(false);
	});
	it('refuses more than 14 windows', () => {
		const w = { days: [1], start: '07:00', end: '08:00' };
		expect(validateSchedule({ tz: CHI, windows: Array(14).fill(w) }).ok).toBe(true);
		expect(validateSchedule({ tz: CHI, windows: Array(15).fill(w) }).ok).toBe(false);
	});
});

describe('attendedIntervals', () => {
	it('expands a weekday window and clips to the range', () => {
		// 2026-12-07 is a Monday (UTC-6 in December)
		const s = sched([{ days: [1, 2], start: '07:00', end: '08:00' }]);
		const from = Date.UTC(2026, 11, 7, 0, 0);
		const iv = attendedIntervals(s, from, from + 3 * 86400_000);
		expect(iv).toEqual([
			[Date.UTC(2026, 11, 7, 13, 0), Date.UTC(2026, 11, 7, 14, 0)],
			[Date.UTC(2026, 11, 8, 13, 0), Date.UTC(2026, 11, 8, 14, 0)]
		]);
		const clipped = attendedIntervals(
			s,
			Date.UTC(2026, 11, 7, 13, 30),
			Date.UTC(2026, 11, 7, 13, 45)
		);
		expect(clipped).toEqual([[Date.UTC(2026, 11, 7, 13, 30), Date.UTC(2026, 11, 7, 13, 45)]]);
	});

	it('a window crossing midnight belongs to its start day and is still running at `from`', () => {
		const s = sched([{ days: [5], start: '22:00', end: '02:00' }]); // Friday night
		// Saturday 2026-12-12 00:30 Chicago = 06:30Z, mid-window
		const from = Date.UTC(2026, 11, 12, 6, 30);
		const iv = attendedIntervals(s, from, from + 86400_000);
		expect(iv).toEqual([[from, Date.UTC(2026, 11, 12, 8, 0)]]);
		// the Saturday-start day has no window
		expect(
			attendedIntervals(s, Date.UTC(2026, 11, 12, 9, 0), Date.UTC(2026, 11, 13, 5, 0))
		).toEqual([]);
	});

	it('merges touching and overlapping windows', () => {
		const s = sched([
			{ days: ALL, start: '07:00', end: '12:00' },
			{ days: ALL, start: '12:00', end: '14:00' }
		]);
		const from = Date.UTC(2026, 11, 7, 0, 0);
		const iv = attendedIntervals(s, from, from + 86400_000);
		expect(iv).toEqual([[Date.UTC(2026, 11, 7, 13, 0), Date.UTC(2026, 11, 7, 20, 0)]]);
	});

	it('DST ends (Chicago, first Sunday of November): the overnight window is an hour longer', () => {
		const s = sched([{ days: ALL, start: '18:00', end: '07:00' }]);
		// Sat 2026-10-31 12:00 CDT through Mon 2026-11-02 12:00 CST
		const from = Date.UTC(2026, 9, 31, 17, 0);
		const iv = attendedIntervals(s, from, Date.UTC(2026, 10, 2, 18, 0));
		// night of Oct 31 -> Nov 1: 18:00 CDT (23:00Z) to 07:00 CST (13:00Z): 14 h
		expect(iv[0]).toEqual([Date.UTC(2026, 9, 31, 23, 0), Date.UTC(2026, 10, 1, 13, 0)]);
		expect(iv[0][1] - iv[0][0]).toBe(14 * H);
		// night of Nov 1 -> Nov 2 is 13 h; it begins at 18:00 CST = 00:00Z
		expect(iv[1][1] - iv[1][0]).toBe(13 * H);
		expect(iv[1][0]).toBe(Date.UTC(2026, 10, 2, 0, 0));
		expect(clockIn(iv[0][1], CHI)).toBe('07:00');
	});

	it('DST starts (Chicago, second Sunday of March): the overnight window is an hour shorter', () => {
		const s = sched([{ days: ALL, start: '18:00', end: '07:00' }]);
		const from = Date.UTC(2026, 2, 7, 14, 0); // Sat 08:00 CST, after Friday night's window
		const iv = attendedIntervals(s, from, Date.UTC(2026, 2, 9, 12, 0));
		// Sat 18:00 CST (00:00Z Mar 8) to Sun 07:00 CDT (12:00Z): 12 h
		expect(iv[0][0]).toBe(Date.UTC(2026, 2, 8, 0, 0));
		expect(iv[0][1]).toBe(Date.UTC(2026, 2, 8, 12, 0));
		expect(iv[0][1] - iv[0][0]).toBe(12 * H);
		// a plain daytime window keeps its wall clock across the switch
		const day = sched([{ days: ALL, start: '09:00', end: '10:00' }]);
		const d = attendedIntervals(day, from, Date.UTC(2026, 2, 9, 12, 0));
		expect(d.map(([a]) => clockIn(a, CHI))).toEqual(['09:00', '09:00']);
	});

	it('works for a zone with a half-hour offset and no DST', () => {
		const s = sched([{ days: ALL, start: '09:00', end: '10:00' }], 'Asia/Kolkata');
		const from = Date.UTC(2026, 11, 7, 0, 0);
		expect(attendedIntervals(s, from, from + 86400_000)[0][0]).toBe(Date.UTC(2026, 11, 7, 3, 30));
	});

	it('returns [] for no windows or an empty range', () => {
		expect(attendedIntervals(sched([]), 0, 1e9)).toEqual([]);
		expect(attendedIntervals(sched([{ days: ALL, start: '07:00', end: '08:00' }]), 5, 5)).toEqual(
			[]
		);
	});
});

describe('zonedToUtc', () => {
	it('puts a skipped spring-forward time after the gap', () => {
		// 02:30 on 2026-03-08 does not exist in Chicago; 03:30 CDT = 08:30Z
		expect(zonedToUtc(2026, 3, 8, 150, CHI)).toBe(Date.UTC(2026, 2, 8, 8, 30));
	});
	it('takes the first of a time read twice', () => {
		// 01:30 on 2026-11-01 happens twice; first is CDT = 06:30Z
		expect(zonedToUtc(2026, 11, 1, 90, CHI)).toBe(Date.UTC(2026, 10, 1, 6, 30));
	});
});

describe('firstAttended', () => {
	const iv: [number, number][] = [
		[100, 200],
		[300, 400]
	];
	it('is the instant itself inside a window (end exclusive) or when there is no schedule', () => {
		expect(firstAttended(iv, 150)).toBe(150);
		expect(firstAttended(iv, 100)).toBe(100);
		expect(firstAttended(iv, 200)).toBe(300);
		expect(firstAttended([], 7)).toBe(7);
	});
	it('jumps to the next window, or Infinity past the last', () => {
		expect(firstAttended(iv, 50)).toBe(100);
		expect(firstAttended(iv, 250)).toBe(300);
		expect(firstAttended(iv, 400)).toBe(Infinity);
	});
});
