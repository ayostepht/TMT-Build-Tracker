/**
 * Saving Settings → Build details sends every field. Only fields that really change are recorded:
 * empty to empty logs nothing, and a save that changes nothing writes no activity row and emits no event.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { activity, builds, member, organization, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { subscribeBuildEvents } from '../events';
import { updateBuild } from './actions';
import { createBuild } from './create';

let db: Db;
let id: string;

process.env.DATABASE_URL = join(mkdtempSync(join(tmpdir(), 'tmt-updbuild-')), 'unused.db');

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: 'org1', name: 'Team', slug: 'team', createdAt: new Date() })
		.run();
	db.insert(user)
		.values({ id: 'owner', name: 'Owen', email: 'owner@example.test', createdAt: new Date() })
		.run();
	db.insert(member)
		.values({
			id: 'm1',
			organizationId: 'org1',
			userId: 'owner',
			role: 'owner',
			createdAt: new Date()
		})
		.run();
	id = createBuild(db, { organizationId: 'org1', templateId, designId: null, name: 'B' }, 'owner');
});

const rows = () =>
	db
		.select()
		.from(activity)
		.where(eq(activity.buildId, id))
		.all()
		.filter((r) => r.kind === 'build.update');
const phase = () => db.select({ p: builds.phase }).from(builds).where(eq(builds.id, id)).get()!.p;
const form = (over: Record<string, unknown> = {}) => ({
	name: 'B',
	recipient: null,
	hospital: null,
	deliveryDate: null,
	phase: phase(),
	...over
});

describe('updateBuild records only real changes', () => {
	it('a save of already-empty fields writes no row and emits no event', () => {
		const events: unknown[] = [];
		const off = subscribeBuildEvents(id, (e) => events.push(e));
		updateBuild(db, id, 'owner', form());
		off();
		expect(rows()).toHaveLength(0);
		expect(events).toHaveLength(0);
	});

	it('logs only the fields that changed', () => {
		updateBuild(db, id, 'owner', form({ recipient: 'Sam' }));
		updateBuild(db, id, 'owner', form({ recipient: 'Sam', hospital: 'General' }));
		const payloads = rows().map((r) => r.payload);
		expect(payloads).toHaveLength(2);
		expect(payloads[1]).toEqual({ hospital: 'General' });
		updateBuild(db, id, 'owner', form({ recipient: 'Sam', hospital: 'General' }));
		expect(rows()).toHaveLength(2);
	});

	it('clearing a set field is still logged', () => {
		updateBuild(db, id, 'owner', form({ recipient: 'Sam' }));
		updateBuild(db, id, 'owner', form());
		expect(rows().map((r) => r.payload)).toEqual([{ recipient: 'Sam' }, { recipient: null }]);
	});
});
