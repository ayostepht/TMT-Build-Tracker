import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, runMigrations } from '#lib/server/db/index.ts';
import { member, organization, printers, user } from '#lib/server/db/schema.ts';
import { getPrinterSchedules } from '#lib/server/org-settings.ts';
import { subscribePrinterEvents } from '#lib/server/printers/bus.ts';
import { GET as LIST } from '../../+server.ts';
import { DELETE as DELETE_PRINTER } from '../+server.ts';
import { GET, PUT } from './+server.ts';

// Print planner 3a: a printer's schedule. Members read; editors and owners write; viewers 403;
// another workspace's printer 404; validated; pruned with the printer; never in the secrets.

const ev = (as: string | null, id: string, body?: unknown, org = 'org1') =>
	({
		request: new Request('http://x.test/api', {
			method: body === undefined ? 'GET' : 'PUT',
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: { 'content-type': 'application/json' }
		}),
		locals: { user: as ? { id: as } : null },
		params: { id },
		url: new URL(`http://x.test/api?org=${org}`)
	}) as never;
const code = async (p: Promise<Response> | Response) => (await p).status;
const SCHED = {
	tz: 'America/Chicago',
	windows: [
		{ days: [1, 2, 3, 4, 5], start: '07:00', end: '08:00' },
		{ days: [1, 2, 3, 4, 5], start: '18:00', end: '22:00' }
	],
	slots: 4,
	tpu: true,
	changeoverMin: 10
};

beforeAll(() => {
	vi.stubEnv('DATABASE_URL', join(mkdtempSync(join(tmpdir(), 'tmt-sched-')), 'tmt.db'));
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
	const rows: [string, string, string | null][] = [
		['pa', 'org1', 'elegoo-centauri-carbon'],
		['pb', 'org1', null],
		['px', 'org2', null]
	];
	for (const [id, org, catalogId] of rows)
		db.insert(printers)
			.values({
				id,
				organizationId: org,
				name: id,
				kind: 'manual',
				host: 'manual',
				catalogId
			})
			.run();
});

describe('printer schedule route', () => {
	it('anonymous 401, outsiders and other workspaces 404, viewers read but cannot write', async () => {
		expect(await code(GET(ev(null, 'pa')))).toBe(401);
		expect(await code(GET(ev('out', 'pa')))).toBe(404);
		expect(await code(PUT(ev('out', 'pa', { schedule: SCHED })))).toBe(404);
		expect(await code(PUT(ev('owner', 'px', { schedule: SCHED })))).toBe(404); // org2's printer
		expect(await code(GET(ev('owner', 'nope')))).toBe(404);
		expect(await code(PUT(ev('viewer', 'pa', { schedule: SCHED })))).toBe(403);
		expect(await code(GET(ev('viewer', 'pa')))).toBe(200);
		expect(getPrinterSchedules(getDb(), 'org1')).toEqual({});
	});
	it('editors and owners save, everyone in the workspace reads, and an event goes out', async () => {
		const seen: string[] = [];
		const off = subscribePrinterEvents('org1', (e) => seen.push(`${e.type}:${e.printerId}`));
		expect(await code(PUT(ev('editor', 'pa', { schedule: SCHED })))).toBe(200);
		expect(await code(PUT(ev('owner', 'pb', SCHED)))).toBe(200); // a bare schedule works too
		off();
		expect(seen).toEqual(['config:pa', 'config:pb']);
		const r = await (await GET(ev('viewer', 'pa'))).json();
		expect(r).toMatchObject({ schedule: SCHED, canEdit: false });
		expect(Object.keys(getPrinterSchedules(getDb(), 'org1')).sort()).toEqual(['pa', 'pb']);
	});
	it('refuses invalid schedules and keeps the old one', async () => {
		const bad = [
			{ ...SCHED, tz: 'Mars/Olympus' },
			{ ...SCHED, windows: [{ days: [], start: '07:00', end: '08:00' }] },
			{ ...SCHED, windows: [{ days: [1], start: '7am', end: '08:00' }] },
			{ ...SCHED, windows: [{ days: [1], start: '08:00', end: '08:00' }] },
			{ ...SCHED, windows: Array.from({ length: 15 }, () => SCHED.windows[0]) },
			{ ...SCHED, slots: 0 },
			'weekdays'
		];
		for (const b of bad) expect(await code(PUT(ev('owner', 'pa', { schedule: b })))).toBe(400);
		expect(getPrinterSchedules(getDb(), 'org1').pa).toEqual(SCHED);
	});
	it('a window past midnight is accepted; null or empty clears', async () => {
		const night = { tz: 'UTC', windows: [{ days: [5, 6], start: '22:00', end: '06:00' }] };
		expect(await code(PUT(ev('owner', 'pa', { schedule: night })))).toBe(200);
		expect(getPrinterSchedules(getDb(), 'org1').pa).toEqual(night);
		expect(await code(PUT(ev('editor', 'pa', { schedule: null })))).toBe(200);
		expect(getPrinterSchedules(getDb(), 'org1').pa).toBeUndefined();
		await PUT(ev('owner', 'pa', { schedule: SCHED }));
		expect(await code(PUT(ev('owner', 'pa', {})))).toBe(200);
		expect(getPrinterSchedules(getDb(), 'org1').pa).toBeUndefined();
	});
	it('rides on the printers list with catalog defaults, for viewers too', async () => {
		await PUT(ev('owner', 'pa', { schedule: SCHED }));
		const r = await (await LIST(ev('viewer', 'pa'))).json();
		const pa = r.printers.find((p: { id: string }) => p.id === 'pa');
		const pb = r.printers.find((p: { id: string }) => p.id === 'pb');
		expect(pa.planner.schedule).toEqual(SCHED);
		expect(pa.planner.defaults).toEqual({ bed: { x: 256, y: 256 }, slots: 1, tpuDefault: true });
		expect(pb.planner.defaults).toEqual({ bed: null, slots: 1, tpuDefault: null });
		expect(JSON.stringify(r)).not.toMatch(/secretEnc/);
	});
	it('is pruned when the printer is deleted', async () => {
		expect(getPrinterSchedules(getDb(), 'org1').pb).toBeDefined();
		const res = await DELETE_PRINTER(ev('owner', 'pb'));
		expect(res.status).toBeLessThan(300);
		expect(getPrinterSchedules(getDb(), 'org1').pb).toBeUndefined();
		expect(getPrinterSchedules(getDb(), 'org1').pa).toBeDefined();
	});
});
