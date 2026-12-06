import { ApiError, requireMember, requireOwner } from '#lib/server/access.ts';
import { readJson, requireUserId, respond } from '#lib/server/api.ts';
import { getDb } from '#lib/server/db/index.ts';
import { getOrgSettings, setOrgSettings, setPrinterKeptBy } from '#lib/server/org-settings.ts';
import { listPrinters } from '#lib/server/printers/store.ts';
import { assertOutboundAllowed, hostBlockReason } from '#lib/server/printers/outbound.ts';
import { normalizeSpoolmanUrl, SpoolmanError } from '#lib/server/spoolman/client.ts';
import type { RequestHandler } from './$types';

/** Team integration settings: Spoolman address, who keeps it up to date, auto-log finished prints. Owners change them. */
export const GET: RequestHandler = (event) =>
	respond(() => {
		const db = getDb();
		const org = event.url.searchParams.get('org');
		if (!org) throw new ApiError(400, 'org is required');
		const role = requireMember(db, org, requireUserId(event));
		const settings = getOrgSettings(db, org);
		// A saved address that can no longer be used (hosted site, or not a local address) is shown as such.
		let blocked: string | null = null;
		if (settings.spoolmanUrl) {
			try {
				blocked = hostBlockReason(new URL(settings.spoolmanUrl).hostname);
			} catch {
				blocked = null;
			}
		}
		return { settings, canEdit: role === 'owner', blocked };
	});

export const PUT: RequestHandler = (event) =>
	respond(async () => {
		const db = getDb();
		const userId = requireUserId(event);
		const body = (await readJson(event)) as Record<string, unknown>;
		const org = typeof body?.organizationId === 'string' ? body.organizationId : '';
		if (!org) throw new ApiError(400, 'organizationId is required');
		requireOwner(db, org, userId);
		const patch: Parameters<typeof setOrgSettings>[2] = {};
		if (body.spoolmanUrl !== undefined) {
			if (body.spoolmanUrl === null || body.spoolmanUrl === '') patch.spoolmanUrl = null;
			else if (typeof body.spoolmanUrl !== 'string')
				throw new ApiError(400, 'spoolmanUrl must be text');
			else {
				assertOutboundAllowed(); // hosted site: no Spoolman address is saved (403)
				try {
					patch.spoolmanUrl = normalizeSpoolmanUrl(body.spoolmanUrl);
					const why = hostBlockReason(new URL(patch.spoolmanUrl).hostname);
					if (why) throw new ApiError(400, why);
				} catch (e) {
					if (e instanceof ApiError) throw e;
					throw new ApiError(400, e instanceof SpoolmanError ? e.message : 'Invalid address');
				}
			}
		}
		for (const k of ['spoolmanAutoDeduct', 'autoLogPrints'] as const) {
			if (body[k] === undefined) continue;
			if (typeof body[k] !== 'boolean') throw new ApiError(400, `${k} must be true or false`);
			patch[k] = body[k] as boolean;
		}
		if (body.spoolmanKeptBy !== undefined) {
			if (body.spoolmanKeptBy !== 'app' && body.spoolmanKeptBy !== 'other')
				throw new ApiError(400, "spoolmanKeptBy must be 'app' or 'other'");
			patch.spoolmanKeptBy = body.spoolmanKeptBy;
		}
		// Per-printer choice: { printerId: 'app' | 'other' | null } (null or 'default' = same as the workspace).
		const perPrinter: [string, 'app' | 'other' | null][] = [];
		if (body.spoolmanKeptByPrinter !== undefined) {
			const m = body.spoolmanKeptByPrinter;
			if (!m || typeof m !== 'object' || Array.isArray(m))
				throw new ApiError(400, 'spoolmanKeptByPrinter must be an object of printer id to choice');
			const ids = new Set(listPrinters(db, org).map((p) => p.id));
			for (const [id, v] of Object.entries(m)) {
				if (!ids.has(id)) throw new ApiError(400, 'Unknown printer');
				if (v === null || v === 'default') perPrinter.push([id, null]);
				else if (v === 'app' || v === 'other') perPrinter.push([id, v]);
				else throw new ApiError(400, "A printer's choice must be 'app', 'other' or null");
			}
			if (perPrinter.some(([, v]) => v)) assertOutboundAllowed(); // hosted site: no Spoolman (403)
		}
		setOrgSettings(db, org, patch);
		for (const [id, v] of perPrinter) setPrinterKeptBy(db, org, id, v);
		return { settings: getOrgSettings(db, org) };
	});
