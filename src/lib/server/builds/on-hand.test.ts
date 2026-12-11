import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { activity, member, organization, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { setFilamentOnHand } from './actions';
import { createBuild } from './create';
import { loadBuildView } from './view';
import { describeActivity } from '../../domain/activity';

// "Not on hand" on a colour slot: who may set it, what is stored, drafts, activity, and what the workspace
// plan hands the client.

let db: Db;
let templateId: string;
const orgId = 'org1';

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: orgId, name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	for (const u of ['owner', 'editor', 'viewer', 'out']) {
		db.insert(user)
			.values({ id: u, name: `User ${u}`, email: `${u}@example.test` })
			.run();
		if (u !== 'out')
			db.insert(member)
				.values({ id: `m-${u}`, organizationId: orgId, userId: u, role: u, createdAt: new Date() })
				.run();
	}
});

const mk = (kind: 'build' | 'draft' = 'build', name = 'B') =>
	createBuild(db, { organizationId: orgId, templateId, designId: null, name, kind }, 'owner');
const view = (id: string) => loadBuildView(db, id, 'owner')!;
const status = (fn: () => unknown) => {
	try {
		fn();
	} catch (e) {
		return (e as { status?: number }).status;
	}
	return 0;
};
/** 'YYYY-MM-DD' of `days` days from today (UTC). */
const day = (days: number) => new Date(Date.now() + days * 86400_000).toISOString().slice(0, 10);

describe('setFilamentOnHand', () => {
	it('marks and unmarks a color, with a date kept only while it is marked', () => {
		const id = mk();
		const key = view(id).filaments[0].key;
		expect(view(id).filaments[0]).toMatchObject({ notOnHand: false, backOn: null });
		setFilamentOnHand(db, id, 'editor', key, { notOnHand: true, backOn: day(3) });
		expect(view(id).filaments[0]).toMatchObject({ notOnHand: true, backOn: day(3) });
		setFilamentOnHand(db, id, 'owner', key, { notOnHand: true });
		expect(view(id).filaments[0]).toMatchObject({ notOnHand: true, backOn: null });
		setFilamentOnHand(db, id, 'owner', key, { notOnHand: true, backOn: day(3) });
		setFilamentOnHand(db, id, 'owner', key, { notOnHand: false, backOn: day(3) });
		expect(view(id).filaments[0]).toMatchObject({ notOnHand: false, backOn: null });
	});

	it('clears a date in the past; today and tomorrow stay', () => {
		const id = mk();
		const key = view(id).filaments[0].key;
		setFilamentOnHand(db, id, 'owner', key, { notOnHand: true, backOn: day(-5) });
		expect(view(id).filaments[0]).toMatchObject({ notOnHand: true, backOn: null });
		setFilamentOnHand(db, id, 'owner', key, { notOnHand: true, backOn: day(0) });
		expect(view(id).filaments[0].backOn).toBe(day(0));
	});

	it('refuses bad input with 400 and an unknown color with 404', () => {
		const id = mk();
		const key = view(id).filaments[0].key;
		const bad = (body: unknown) => status(() => setFilamentOnHand(db, id, 'owner', key, body));
		expect(bad(null)).toBe(400);
		expect(bad({})).toBe(400);
		expect(bad({ notOnHand: 'yes' })).toBe(400);
		expect(bad({ notOnHand: true, backOn: '2026-02-30' })).toBe(400);
		expect(bad({ notOnHand: true, backOn: 'tomorrow' })).toBe(400);
		expect(bad({ notOnHand: true, backOn: 20261212 })).toBe(400);
		expect(status(() => setFilamentOnHand(db, id, 'owner', 'nope', { notOnHand: true }))).toBe(404);
	});

	it('is for owners and editors; viewers 403, outsiders 404, drafts 400', () => {
		const id = mk();
		const key = view(id).filaments[0].key;
		expect(status(() => setFilamentOnHand(db, id, 'viewer', key, { notOnHand: true }))).toBe(403);
		expect(status(() => setFilamentOnHand(db, id, 'out', key, { notOnHand: true }))).toBe(404);
		expect(view(id).filaments[0].notOnHand).toBe(false);
		const draft = mk('draft');
		const dkey = view(draft).filaments[0].key;
		expect(status(() => setFilamentOnHand(db, draft, 'owner', dkey, { notOnHand: true }))).toBe(
			400
		);
		expect(view(draft).filaments[0].notOnHand).toBe(false);
	});

	it('writes an activity row that reads as a sentence', () => {
		const id = mk();
		const v = view(id);
		const key = v.filaments[0].key;
		setFilamentOnHand(db, id, 'editor', key, { notOnHand: true, backOn: day(3) });
		setFilamentOnHand(db, id, 'editor', key, { notOnHand: false });
		const rows = db
			.select()
			.from(activity)
			.where(eq(activity.buildId, id))
			.all()
			.filter((a) => a.kind === 'filament.on-hand');
		expect(rows).toHaveLength(2);
		expect(rows[0].payload).toMatchObject({ role: key, notOnHand: true, backOn: day(3) });
		expect(rows[1].payload).toMatchObject({ role: key, notOnHand: false });
		const text = describeActivity(
			{ kind: rows[1].kind, userName: 'Ed', payload: rows[1].payload } as never,
			v
		);
		expect(text).toContain('as on hand again');
	});
});
