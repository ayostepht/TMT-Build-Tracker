/**
 * The landing's "Next up" rule (no domain rule existed): the lowest-numbered plate that still has a
 * part To print or Reprint, skipping plates with a part on the printer. Pure.
 *
 * With a `printerId` (print planner, Phase 1) plates planned for that printer come first; when none of
 * them has anything left the rule falls back to the default, so a printer with no plan still gets a
 * suggestion. Without a `printerId` the planned printer is ignored.
 */
import type { BuildView, Plate } from '#lib/domain/types.ts';

function ready(view: BuildView, plate: Plate): boolean {
	const states = plate.parts.map((s) => view.state[s]?.status).filter(Boolean);
	if (states.includes('Printing')) return false;
	return states.some((s) => s === 'To print' || s === 'Reprint');
}

export function nextUpPlate(view: BuildView, printerId?: string | null): Plate | null {
	const sorted = [...view.plates].sort((a, b) => a.number - b.number);
	if (printerId) {
		const planned = sorted.find((p) => p.plannedPrinterId === printerId && ready(view, p));
		if (planned) return planned;
	}
	return sorted.find((p) => ready(view, p)) ?? null;
}
