import { beforeEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { openDb, runMigrations, type Db } from '../db';
import { builds, member, organization, templates, user } from '../db/schema';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun, setPartStatus, skipParts, undoRun, updateBuild } from './actions';
import { markHandedOff } from './handoff';
import { createBuild } from './create';
import { loadBuildView } from './view';
import { onBuildEvents } from './test-helpers';
import { describeActivity } from '#lib/domain/activity.ts';

let db: Db;
let id: string;

beforeEach(() => {
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	db.insert(organization)
		.values({ id: 'org1', name: 'Chapter', slug: 'chapter', createdAt: new Date() })
		.run();
	db.insert(user).values({ id: 'owner', name: 'Owner', email: 'o@example.test' }).run();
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

const view = () => loadBuildView(db, id, 'owner')!;
const phase = () => db.select({ p: builds.phase }).from(builds).where(eq(builds.id, id)).get()!.p;
const printAll = () => {
	for (const p of view().parts) setPartStatus(db, id, 'owner', p.slug, { status: 'Printed' });
};
const lastActivity = () => view().activity[0];
/** All printed and handed off: a finished build. */
function finish() {
	printAll();
	markHandedOff(db, id, 'owner', { handedOffOn: '2026-11-03' });
	expect(phase()).toBe('done');
}

describe('a finished build reopens when something is left to print', () => {
	it('a part set back to To print flips done to printing, in the same activity row', () => {
		finish();
		const events = onBuildEvents(id);
		const slug = view().parts[0].slug;
		setPartStatus(db, id, 'owner', slug, { status: 'To print' });
		expect(phase()).toBe('printing');
		expect(view().build.phase).toBe('printing');
		const a = lastActivity();
		expect(a.kind).toBe('part.status');
		expect(a.payload).toMatchObject({ slug, to: 'To print', reopened: true });
		expect(describeActivity(a, view())).toMatch(/and the build moved back to the printing phase$/);
		expect(events.filter((e) => e.type === 'changed')).toHaveLength(1);
		// the handoff record is kept
		expect(view().handoff?.handedOffOn).toBe('2026-11-03');
	});

	it('a part set to Printing flips it too', () => {
		finish();
		setPartStatus(db, id, 'owner', view().parts[0].slug, { status: 'Printing' });
		expect(phase()).toBe('printing');
	});

	it('undo of a print log flips it', () => {
		const slug = view().parts[0].slug;
		for (const p of view().parts.slice(1))
			setPartStatus(db, id, 'owner', p.slug, { status: 'Printed' });
		const before = view().state[slug];
		const snap = {
			slug,
			status: before.status,
			startedAt: before.startedAt,
			printedOn: before.printedOn,
			runEstSeconds: before.runEstSeconds,
			comps: before.comps
		};
		const { runId } = addRun(db, id, 'owner', {
			plateNumber: null,
			partSlug: slug,
			date: '2026-01-01',
			result: 'Success',
			grams: 10,
			hours: 1,
			note: ''
		});
		markHandedOff(db, id, 'owner', {});
		expect(phase()).toBe('done');
		undoRun(db, id, 'owner', runId, { parts: [snap] });
		expect(phase()).toBe('printing');
		expect(lastActivity().payload).toMatchObject({ reopened: true });
	});

	it('un-skipping a part that is not printed flips it', () => {
		const slug = view().parts[0].slug;
		setPartStatus(db, id, 'owner', slug, { status: 'To print' });
		skipParts(db, id, 'owner', { slugs: [slug], skip: true });
		printAll();
		markHandedOff(db, id, 'owner', {});
		expect(phase()).toBe('done');
		skipParts(db, id, 'owner', { slugs: [slug], skip: false });
		expect(phase()).toBe('printing');
		expect(lastActivity().kind).toBe('part.restore');
	});

	it('a mutation that leaves nothing to print does not flip it', () => {
		finish();
		const n = view().activity.length;
		setPartStatus(db, id, 'owner', view().parts[0].slug, { status: 'Printed' });
		updateBuild(db, id, 'owner', { name: 'Renamed' });
		expect(phase()).toBe('done');
		expect(view().activity.some((a) => a.payload?.reopened)).toBe(false);
		expect(view().activity.length).toBeGreaterThan(n - 1);
	});
});

describe('the phase is not forced', () => {
	it('a handoff with parts left stays done', () => {
		setPartStatus(db, id, 'owner', view().parts[0].slug, { status: 'To print' });
		markHandedOff(db, id, 'owner', {});
		expect(phase()).toBe('done');
		expect(lastActivity().payload?.reopened).toBeUndefined();
	});

	it('setting the phase to done by hand with parts left stays done', () => {
		updateBuild(db, id, 'owner', { phase: 'done' });
		expect(phase()).toBe('done');
		expect(lastActivity().payload).not.toHaveProperty('reopened');
	});

	it('a part change on a done build with parts already left does not touch the phase', () => {
		updateBuild(db, id, 'owner', { phase: 'done' });
		setPartStatus(db, id, 'owner', view().parts[0].slug, { status: 'Printed' });
		expect(phase()).toBe('done');
	});

	it('other phases never move', () => {
		printAll();
		updateBuild(db, id, 'owner', { phase: 'assembly' });
		setPartStatus(db, id, 'owner', view().parts[0].slug, { status: 'To print' });
		expect(phase()).toBe('assembly');
	});

	it('setting the phase by hand on a finished build is respected', () => {
		finish();
		updateBuild(db, id, 'owner', { phase: 'assembly' });
		expect(phase()).toBe('assembly');
		expect(view().activity.some((a) => a.payload?.reopened)).toBe(false);
	});
});
