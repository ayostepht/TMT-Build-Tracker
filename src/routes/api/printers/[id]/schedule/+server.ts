import { ApiError, requireEditor, requireMember } from '#lib/server/access.ts';
import { readJson, requireUserId, respond } from '#lib/server/api.ts';
import { getDb } from '#lib/server/db/index.ts';
import { clearPlanUnitsCache } from '#lib/server/builds/plan-units.ts';
import { validateSchedule, type PrinterSchedule } from '#lib/domain/schedule-windows.ts';
import { getPrinterSchedules, savePrinterSchedule } from '#lib/server/org-settings.ts';
import { emitPrinterEvent } from '#lib/server/printers/bus.ts';
import { getPrinter } from '#lib/server/printers/store.ts';
import type { RequestHandler } from './$types';

/**
 * Print planner: one printer's "when can someone be here?" schedule (a workspace setting, never a
 * printer command). Members read; editors and owners write; a printer of another workspace is a 404.
 */
function printerOrg(id: string): string {
	const p = getPrinter(getDb(), id);
	if (!p) throw new ApiError(404, 'Not found');
	return p.organizationId;
}

export const GET: RequestHandler = (event) =>
	respond(() => {
		const db = getDb();
		const userId = requireUserId(event);
		const org = printerOrg(event.params.id);
		const role = requireMember(db, org, userId);
		return {
			schedule: getPrinterSchedules(db, org)[event.params.id] ?? null,
			canEdit: role !== 'viewer'
		};
	});

export const PUT: RequestHandler = (event) =>
	respond(async () => {
		const db = getDb();
		const userId = requireUserId(event);
		const org = printerOrg(event.params.id);
		requireEditor(db, org, userId); // 404 for non-members, 403 for viewers
		const body = (await readJson(event)) as { schedule?: unknown } | null;
		const raw = body && typeof body === 'object' && 'schedule' in body ? body.schedule : body;
		let schedule: PrinterSchedule | null = null;
		// null, {} or no windows and no properties clears; anything else must validate.
		const empty =
			raw == null ||
			(typeof raw === 'object' && !Array.isArray(raw) && Object.keys(raw).length === 0);
		if (!empty) {
			const c = validateSchedule(raw);
			if (!c.ok) throw new ApiError(400, c.error);
			schedule = c.schedule;
		}
		// A save that does not mention `overrides` (the weekly-windows sheet) keeps the saved date
		// overrides; send `overrides: []` to clear them. The merge happens inside the one settings write.
		const keepOverrides = !(typeof raw === 'object' && raw && 'overrides' in raw);
		// ...and so does one that does not mention `prefer` (the preferences have their own route).
		const keepPrefer = !(typeof raw === 'object' && raw && 'prefer' in raw);
		const saved = savePrinterSchedule(db, org, event.params.id, schedule, {
			keepOverrides,
			keepPrefer
		});
		if (!saved.ok) throw new ApiError(404, 'Not found');
		clearPlanUnitsCache(org);
		emitPrinterEvent(org, { type: 'config', printerId: event.params.id });
		return { schedule: saved.schedule };
	});
