import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, runMigrations } from '#lib/server/db/index.ts';
import { member, organization, printers, user } from '#lib/server/db/schema.ts';
import { getOrgSettings, setOrgSettings } from '#lib/server/org-settings.ts';
import { DELETE as DELETE_PRINTER } from '../printers/[id]/+server.ts';
import { GET, PUT } from './+server.ts';

// The per-printer Spoolman choice: owner only, validated, pruned when the printer goes away.

const ev = (as: string | null, body?: unknown, params: Record<string, string> = {}) =>
	({
		request: new Request('http://x.test/api', {
			method: body === undefined ? 'GET' : 'PUT',
			body: body === undefined ? undefined : JSON.stringify(body),
			headers: { 'content-type': 'application/json' }
		}),
		locals: { user: as ? { id: as } : null },
		params,
		url: new URL('http://x.test/api?org=org1')
	}) as never;
const code = async (p: Promise<Response> | Response) => (await p).status;
const put = (as: string | null, m: unknown) =>
	PUT(ev(as, { organizationId: 'org1', spoolmanKeptByPrinter: m }));

beforeAll(() => {
	vi.stubEnv('DATABASE_URL', join(mkdtempSync(join(tmpdir(), 'tmt-kept-')), 'tmt.db'));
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
			.values({
				id,
				organizationId: org,
				name: id,
				kind: 'moonraker',
				host: 'printer.example.test'
			})
			.run();
	setOrgSettings(db, 'org1', { spoolmanUrl: 'http://spoolman.example.test:7912' });
});

describe('per-printer Spoolman choice', () => {
	it('only owners change it; outsiders get 404, anonymous 401', async () => {
		expect(await code(put(null, { pa: 'other' }))).toBe(401);
		expect(await code(put('out', { pa: 'other' }))).toBe(404);
		for (const as of ['editor', 'viewer']) expect(await code(put(as, { pa: 'other' }))).toBe(403);
		expect(getOrgSettings(getDb(), 'org1').spoolmanKeptByPrinter).toEqual({});
	});
	it('validates the printer and the value', async () => {
		expect(await code(put('owner', { px: 'other' }))).toBe(400); // another workspace's printer
		expect(await code(put('owner', { nope: 'other' }))).toBe(400);
		expect(await code(put('owner', { pa: 'sometimes' }))).toBe(400);
		expect(await code(put('owner', ['pa']))).toBe(400);
		expect(await code(put('owner', 'pa'))).toBe(400);
		expect(getOrgSettings(getDb(), 'org1').spoolmanKeptByPrinter).toEqual({});
	});
	it('saves, merges and clears; members read it back', async () => {
		expect(await code(put('owner', { pa: 'other' }))).toBe(200);
		expect(await code(put('owner', { pb: 'app' }))).toBe(200);
		let r = await (await GET(ev('viewer'))).json();
		expect(r.settings.spoolmanKeptByPrinter).toEqual({ pa: 'other', pb: 'app' });
		expect(r.canEdit).toBe(false);
		expect(await code(put('owner', { pa: null }))).toBe(200);
		expect(await code(put('owner', { pb: 'default' }))).toBe(200);
		r = await (await GET(ev('owner'))).json();
		expect(r.settings.spoolmanKeptByPrinter).toEqual({});
	});
	it('a choice is dropped when its printer is deleted', async () => {
		await put('owner', { pa: 'other' });
		expect(await code(DELETE_PRINTER(ev('owner', undefined, { id: 'pa' })))).toBeLessThan(300);
		expect(getOrgSettings(getDb(), 'org1').spoolmanKeptByPrinter).toEqual({});
	});
});
