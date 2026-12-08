/** Print planner, Phase 3a: a one-line, human summary of a printer's weekly windows. Pure. */
import type { PrinterSchedule } from './schedule-windows.ts';

export const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
/** Chip order for the editor: Monday first. */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function daysLabel(days: number[]): string {
	const set = [...new Set(days)].sort((a, b) => a - b);
	const key = set.join(',');
	if (key === '0,1,2,3,4,5,6') return 'Every day';
	if (key === '1,2,3,4,5') return 'Weekdays';
	if (key === '0,6') return 'Weekends';
	return DAY_ORDER.filter((d) => set.includes(d))
		.map((d) => DAY_SHORT[d])
		.join(', ');
}

/** "Weekdays 07:00–08:00, 18:00–22:00; Weekends 09:00–22:00"; '' when there are no windows. */
export function summarizeSchedule(s: Pick<PrinterSchedule, 'windows'> | null | undefined): string {
	if (!s?.windows.length) return '';
	const groups = new Map<string, { label: string; times: string[] }>();
	for (const w of s.windows) {
		const label = daysLabel(w.days);
		const g = groups.get(label) ?? { label, times: [] };
		g.times.push(`${w.start}–${w.end}`);
		groups.set(label, g);
	}
	return [...groups.values()].map((g) => `${g.label} ${g.times.join(', ')}`).join('; ');
}
