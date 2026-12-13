import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, runMigrations } from '#lib/server/db/index.ts';
import { member, organization, printers, user } from '#lib/server/db/schema.ts';
import { getPrinterSchedules } from '#lib/server/org-settings.ts';
import { subscribePrinterEvents } from '#lib/server/printers/bus.ts';
import { PUT as SCHEDULE } from '../+server.ts';
import { PUT as OVERRIDE } from '../override/+server.ts';
import { PUT } from './+server.ts';

// Print planner, printer preferences: editors and owners write (viewers 403, outsiders and other workspaces
// 404), validated, and they live beside the hours without clobbering them (and the hours without them).

const ev = (as: string | null, id: string, body?: unknown) =>
	({
		request: new Request('http://x.test/api', {
			method: 'PUT',
			body: JSON.stringify(body),
			headers: { 'content-type': 'application/json' }
		}),
		locals: { user: as ? { id: as } : null },
		params: { id },
		url: new URL('http://x.test/api')
	}) as never;
const code = async (p: Promise<Response> | Response) => (await p).status;
const SCHED = {
	tz: 'America/Chicago',
	windows: [{ days: [1, 2, 3, 4, 5], start: '18:00', end: '22:00' }],
	slots: 4,
	tpu: true,
	changeoverMin: 5
};
const stored = (id: string) => getPrinterSchedules(getDb(), 'org1')[id];

beforeAll(() => {
	vi.stubEnv('DATABASE_URL', join(mkdtempSync(join(tmpdir(), 'tmt-prefs-')), 'tmt.db'));
	const db = getDb();
	runMigrations(db);
	for (const o of ['org1', 'org2'])
		db.insert(organization).values({ id: o, name: o, slug: o, createdAt: new Date() }).run();
	for (const id of ['owner', 'editor', 'viewer', 'out']) {
		db.insert(user)
			.values({ id, name: id, email: `${id}@example.test` })
			.run();
		if (id !== 'out')
			db.insert(member)
				.values({
					id: `m-${id}`,
					organizationId: 'org1',
					userId: id,
					role: id,
					createdAt: new Date()
				})
				.run();
	}
	for (const [id, org] of [
		['pa', 'org1'],
		['pb', 'org1'],
		['px', 'org2']
	])
		db.insert(printers)
			.values({ id, organizationId: org, name: id, kind: 'manual', host: 'manual' })
			.run();
});

describe('PUT /api/printers/[id]/schedule/prefer', () => {
	const body = { prefer: { materials: ['tpu'], roles: ['tire'] } };
	it('refuses anonymous (401), outsiders and other workspaces (404), viewers (403)', async () => {
		expect(await code(PUT(ev(null, 'pa', body)))).toBe(401);
		expect(await code(PUT(ev('out', 'pa', body)))).toBe(404);
		expect(await code(PUT(ev('owner', 'px', { ...body, tz: 'UTC' })))).toBe(404);
		expect(await code(PUT(ev('owner', 'nope', body)))).toBe(404);
		expect(await code(PUT(ev('viewer', 'pa', body)))).toBe(403);
		expect(getPrinterSchedules(getDb(), 'org1')).toEqual({});
	});
	it('validates: 400 for a bad body, a bad list, or no time zone for a printer with no schedule', async () => {
		for (const b of [null, {}, { prefer: 'TPU' }, { prefer: { colors: ['x'] }, tz: 'UTC' }, body])
			expect(await code(PUT(ev('owner', 'pa', b)))).toBe(400);
		expect(await code(PUT(ev('owner', 'pa', { ...body, tz: 'Not/AZone' })))).toBe(400);
		expect(getPrinterSchedules(getDb(), 'org1')).toEqual({});
	});
	it('a printer with no schedule gets an entry with no windows; the event goes out', async () => {
		const seen: string[] = [];
		const off = subscribePrinterEvents('org1', (e) => seen.push(`${e.type}:${e.printerId}`));
		const res = await PUT(ev('editor', 'pa', { ...body, tz: 'America/Chicago' }));
		off();
		expect(res.status).toBe(200);
		expect(seen).toEqual(['config:pa']);
		expect(await res.json()).toMatchObject({
			prefer: { materials: ['TPU'], roles: ['tire'] },
			schedule: { tz: 'America/Chicago', windows: [] }
		});
		expect(stored('pa')).toEqual({
			tz: 'America/Chicago',
			windows: [],
			prefer: { materials: ['TPU'], roles: ['tire'] }
		});
	});
	it('the hours, overrides and preferences do not clobber each other', async () => {
		// hours saved by the schedule sheet (no `prefer`, no `overrides`) keep the preferences
		expect(await code(SCHEDULE(ev('owner', 'pa', { schedule: SCHED })))).toBe(200);
		expect(stored('pa')).toMatchObject({ ...SCHED, prefer: { materials: ['TPU'] } });
		// a date override keeps them
		const day = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
		expect(await code(OVERRIDE(ev('owner', 'pa', { date: day, windows: [] })))).toBe(200);
		expect(stored('pa')!.overrides).toEqual([{ date: day, windows: [] }]);
		expect(stored('pa')!.prefer).toEqual({ materials: ['TPU'], roles: ['tire'] });
		// new preferences keep the hours and the overrides
		expect(await code(PUT(ev('owner', 'pa', { prefer: { colors: ['#FF0000'] } })))).toBe(200);
		expect(stored('pa')).toMatchObject({
			...SCHED,
			overrides: [{ date: day, windows: [] }],
			prefer: { colors: ['#ff0000'] }
		});
		// clearing the schedule keeps the preferences; sending `prefer` null removes them
		expect(await code(SCHEDULE(ev('owner', 'pa', { schedule: null })))).toBe(200);
		expect(stored('pa')).toEqual({
			tz: 'America/Chicago',
			windows: [],
			prefer: { colors: ['#ff0000'] }
		});
		expect(await code(PUT(ev('owner', 'pa', { prefer: null })))).toBe(200);
		expect(stored('pa')).toBeUndefined();
	});
	it('a schedule that names `prefer` replaces them, and an unknown printer is never written', async () => {
		expect(
			await code(
				SCHEDULE(ev('owner', 'pb', { schedule: { ...SCHED, prefer: { materials: ['PETG'] } } }))
			)
		).toBe(200);
		expect(stored('pb')!.prefer).toEqual({ materials: ['PETG'] });
		expect(
			await code(
				SCHEDULE(ev('owner', 'pb', { schedule: { ...SCHED, prefer: { materials: [1] } } }))
			)
		).toBe(400);
		expect(stored('pb')!.prefer).toEqual({ materials: ['PETG'] });
	});
	it('preferences are not in a schedule of another workspace (no entry for a foreign printer)', () => {
		expect(getPrinterSchedules(getDb(), 'org2')).toEqual({});
	});
});
