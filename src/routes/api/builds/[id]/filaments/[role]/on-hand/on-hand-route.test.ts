import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, runMigrations } from '#lib/server/db/index.ts';
import { member, organization, templates, user } from '#lib/server/db/schema.ts';
import { templateSeeds } from '#lib/server/seed/index.ts';
import { seedTemplates } from '#lib/server/seed/run.ts';
import { createBuild } from '#lib/server/builds/create.ts';
import { loadBuildView } from '#lib/server/builds/view.ts';
import { PUT } from './+server.ts';

// PUT /api/builds/[id]/filaments/[role]/on-hand: 401 signed out, 404 outsider or unknown color, 403 viewer,
// 400 bad body or a draft, 200 for editors and owners.

let buildId: string;
let draftId: string;
let role: string;

const ev = (as: string | null, params: Record<string, string>, body: unknown) =>
	({
		request: new Request('http://x.test/api', {
			method: 'PUT',
			body: JSON.stringify(body),
			headers: { 'content-type': 'application/json' }
		}),
		locals: { user: as ? { id: as } : null },
		params,
		url: new URL('http://x.test/api')
	}) as never;
const code = async (p: Promise<Response> | Response) => (await p).status;

beforeAll(() => {
	vi.stubEnv('DATABASE_URL', join(mkdtempSync(join(tmpdir(), 'tmt-onhand-')), 'tmt.db'));
	const db = getDb();
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	db.insert(organization).values({ id: 'org1', name: 'C', slug: 'c', createdAt: new Date() }).run();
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
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	buildId = createBuild(
		db,
		{ organizationId: 'org1', templateId, designId: null, name: 'B' },
		'owner'
	);
	draftId = createBuild(
		db,
		{ organizationId: 'org1', templateId, designId: null, name: 'D', kind: 'draft' },
		'owner'
	);
	role = loadBuildView(db, buildId, 'owner')!.filaments[0].key;
});

describe('on-hand route', () => {
	const p = () => ({ id: buildId, role });
	it('needs a signed-in member: 401 signed out, 404 outsider or unknown build/color', async () => {
		expect(await code(PUT(ev(null, p(), { notOnHand: true })))).toBe(401);
		expect(await code(PUT(ev('out', p(), { notOnHand: true })))).toBe(404);
		expect(await code(PUT(ev('owner', { id: 'nope', role }, { notOnHand: true })))).toBe(404);
		expect(await code(PUT(ev('owner', { id: buildId, role: 'nope' }, { notOnHand: true })))).toBe(
			404
		);
	});
	it('viewers get 403', async () => {
		expect(await code(PUT(ev('viewer', p(), { notOnHand: true })))).toBe(403);
	});
	it('bad bodies and drafts get 400', async () => {
		expect(await code(PUT(ev('editor', p(), {})))).toBe(400);
		expect(await code(PUT(ev('editor', p(), { notOnHand: true, backOn: '2026-13-40' })))).toBe(400);
		const dRole = loadBuildView(getDb(), draftId, 'owner')!.filaments[0].key;
		expect(await code(PUT(ev('owner', { id: draftId, role: dRole }, { notOnHand: true })))).toBe(
			400
		);
	});
	it('editors and owners get 200 and the view changes', async () => {
		expect(await code(PUT(ev('editor', p(), { notOnHand: true, backOn: '2099-01-01' })))).toBe(200);
		const f = loadBuildView(getDb(), buildId, 'owner')!.filaments[0];
		expect(f).toMatchObject({ notOnHand: true, backOn: '2099-01-01' });
		expect(await code(PUT(ev('owner', p(), { notOnHand: false })))).toBe(200);
		expect(loadBuildView(getDb(), buildId, 'owner')!.filaments[0]).toMatchObject({
			notOnHand: false,
			backOn: null
		});
	});
});
