import { describe, expect, it } from 'vitest';
import { daysLabel, summarizeSchedule } from './schedule-summary.ts';

describe('schedule summary', () => {
	it('names common day sets', () => {
		expect(daysLabel([1, 2, 3, 4, 5])).toBe('Weekdays');
		expect(daysLabel([6, 0])).toBe('Weekends');
		expect(daysLabel([0, 1, 2, 3, 4, 5, 6])).toBe('Every day');
		expect(daysLabel([0, 3, 1])).toBe('Mon, Wed, Sun');
	});
	it('joins windows of the same days and separates the rest', () => {
		expect(
			summarizeSchedule({
				windows: [
					{ days: [1, 2, 3, 4, 5], start: '07:00', end: '08:00' },
					{ days: [6, 0], start: '09:00', end: '22:00' },
					{ days: [1, 2, 3, 4, 5], start: '18:00', end: '22:00' }
				]
			})
		).toBe('Weekdays 07:00–08:00, 18:00–22:00; Weekends 09:00–22:00');
		expect(summarizeSchedule({ windows: [] })).toBe('');
		expect(summarizeSchedule(null)).toBe('');
	});
});
