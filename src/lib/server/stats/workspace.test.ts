import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { ApiError } from '../access';
import { openDb, runMigrations, type Db } from '../db';
import { buildStatsSummary, workspaceStats } from '#lib/domain/stats.ts';
import {
	buildHandoff,
	builds,
	member,
	organization,
	printRuns,
	templates,
	user
} from '../db/schema';
import { loadBuildView } from '../builds/view';
import { createBuild } from '../builds/create';
import { templateSeeds } from '../seed';
import { seedTemplates } from '../seed/run';
import { addRun, deleteBuild, setPartStatus } from '../builds/actions';
import { emitBuildEvent, noteWorkspaceChange } from '../events';
import {
	clearWorkspaceStatsCache,
	loadWorkspaceStats,
	STATS_CACHE_MAX,
	STATS_TTL_MS
} from './workspace';

// Wraps the real loadBuildView so a test can count how often the stats load a build.
vi.mock('../builds/view', async (importOriginal) => {
	const real = await importOriginal<typeof import('../builds/view')>();
	return { ...real, loadBuildView: vi.fn(real.loadBuildView) };
});

let db: Db;
let templateId: string;
const NOW = new Date(2026, 10, 15, 12);

function addOrg(id: string) {
	db.insert(organization)
		.values({ id, name: `Chapter ${id}`, slug: id, createdAt: new Date() })
		.run();
}
function addMember(orgId: string, userId: string, role: string) {
	db.insert(member)
		.values({
			id: `m-${orgId}-${userId}`,
			organizationId: orgId,
			userId,
			role,
			createdAt: new Date()
		})
		.run();
}
// `createdAt` is a SQL default (the real clock), and the stats window ends at NOW: a build created
// "today" would drop out of it once the real date passes NOW. Stamp builds a few days before NOW.
const CREATED = new Date(2026, 10, 5, 12);
const mk = (orgId: string, name: string, kind: 'build' | 'draft' = 'build') => {
	const id = createBuild(
		db,
		{ organizationId: orgId, templateId, designId: null, name, kind },
		'owner'
	);
	db.update(builds).set({ createdAt: CREATED }).where(eq(builds.id, id)).run();
	return id;
};
function addRuns(buildId: string, n: number, over: Partial<typeof printRuns.$inferInsert> = {}) {
	db.insert(printRuns)
		.values(
			Array.from({ length: n }, (_, i) => ({
				buildId,
				plateNumber: (i % 20) + 1,
				date: `2026-11-${String((i % 14) + 1).padStart(2, '0')}`,
				result: i % 10 === 0 ? 'Failed' : 'Success',
				grams: 50,
				hours: 4,
				printer: i % 2 ? 'CC1' : 'CC2',
				...over
			}))
		)
		.run();
}

beforeEach(() => {
	clearWorkspaceStatsCache();
	db = openDb(':memory:');
	runMigrations(db);
	seedTemplates(db, templateSeeds);
	templateId = db.select({ id: templates.id }).from(templates).get()!.id;
	addOrg('org1');
	addOrg('org2');
	for (const u of ['owner', 'editor', 'viewer', 'outsider']) {
		db.insert(user)
			.values({ id: u, name: `User ${u}`, email: `${u}@example.test` })
			.run();
	}
	addMember('org1', 'owner', 'owner');
	addMember('org1', 'editor', 'editor');
	addMember('org1', 'viewer', 'viewer');
	addMember('org2', 'outsider', 'owner');
});

describe('loadWorkspaceStats', () => {
	it('every member role sees the workspace builds; an outsider gets a 404', () => {
		const a = mk('org1', 'Build A');
		addRuns(a, 5);
		for (const u of ['owner', 'editor', 'viewer']) {
			const w = loadWorkspaceStats(db, 'org1', u, { now: NOW });
			expect(w.builds.map((b) => b.name)).toEqual(['Build A']);
			expect(w.kpis.hours.total).toBe(20);
		}
		expect(() => loadWorkspaceStats(db, 'org1', 'outsider', { now: NOW })).toThrowError(
			expect.objectContaining({ status: 404 })
		);
		expect(() => loadWorkspaceStats(db, 'org1', 'outsider', { now: NOW })).toThrow(ApiError);
		// another workspace's builds never show up
		expect(loadWorkspaceStats(db, 'org2', 'outsider', { now: NOW }).builds).toEqual([]);
		expect(() => loadWorkspaceStats(db, 'nope', 'owner', { now: NOW })).toThrow(ApiError);
	});

	it('leaves Studio drafts out', () => {
		const draft = mk('org1', 'A draft', 'draft');
		addRuns(draft, 3);
		mk('org1', 'Real build');
		const w = loadWorkspaceStats(db, 'org1', 'viewer', { months: 6, now: NOW });
		expect(w.builds.map((b) => b.name)).toEqual(['Real build']);
		expect(w.kpis.hours.total).toBe(0);
	});

	it('counts a build as finished once it has a handoff date', () => {
		const a = mk('org1', 'Done one');
		addRuns(a, 4);
		db.insert(buildHandoff).values({ buildId: a, handedOffOn: '2026-11-10' }).run();
		mk('org1', 'Still going');
		const w = loadWorkspaceStats(db, 'org1', 'owner', { now: NOW });
		expect(w.kpis.builds).toEqual({ total: 2, finished: 1, inProgress: 1 });
		expect(w.kpis.perChair).toMatchObject({ builds: 1, hours: 16 });
	});

	it('returns nothing personal', () => {
		const a = mk('org1', 'Build A');
		addRuns(a, 3, { userId: 'editor', note: 'secret note' });
		const json = JSON.stringify(loadWorkspaceStats(db, 'org1', 'owner', { now: NOW }));
		for (const s of ['User editor', 'editor@example', 'secret note']) expect(json).not.toContain(s);
	});

	it('clamps months to 1-24 and defaults to 6', () => {
		const m = (months: unknown) =>
			loadWorkspaceStats(db, 'org1', 'owner', { months, now: NOW }).months;
		expect(m(undefined)).toBe(6);
		expect(m('abc')).toBe(6);
		expect(m(0)).toBe(1);
		expect(m('-5')).toBe(1);
		expect(m('12')).toBe(12);
		expect(m(1000)).toBe(24);
	});

	it('only counts runs inside the window', () => {
		const a = mk('org1', 'Build A');
		addRuns(a, 2, { date: '2026-11-01' });
		addRuns(a, 2, { date: '2025-01-01' });
		expect(loadWorkspaceStats(db, 'org1', 'owner', { months: 1, now: NOW }).kpis.hours.total).toBe(
			8
		);
		expect(loadWorkspaceStats(db, 'org1', 'owner', { months: 24, now: NOW }).kpis.hours.total).toBe(
			16
		);
	});

	// Algorithmic guards, not wall-clock limits: counters for the load, a generous relative bound for the
	// reduction. The explicit timeout is only a backstop for a slow runner.
	it('handles 50 builds with 500 runs each', { timeout: 60_000 }, () => {
		db.transaction(() => {
			for (let i = 0; i < 50; i++) addRuns(mk('org1', `Build ${i}`), 500);
		});
		const load = vi.mocked(loadBuildView);

		// The whole call: one loadBuildView per build, never more.
		clearWorkspaceStatsCache();
		load.mockClear();
		const t1 = performance.now();
		const full = loadWorkspaceStats(db, 'org1', 'viewer', { now: NOW });
		const fullMs = performance.now() - t1;
		expect(load).toHaveBeenCalledTimes(50);

		// A repeated call is served from the memo: no build is loaded again.
		load.mockClear();
		const t2 = performance.now();
		const again = loadWorkspaceStats(db, 'org1', 'viewer', { now: NOW });
		const warmMs = performance.now() - t2;
		expect(load).not.toHaveBeenCalled();
		expect(again).toEqual(full);

		expect(full.builds).toHaveLength(50);
		expect(full.kpis.hours.total).toBe(50 * 500 * 4);
		expect(full.kpis.builds).toMatchObject({ total: 50, inProgress: 50 });
		const perBuild = new Set(full.builds.map((b) => b.name));
		expect(perBuild.size).toBe(50);

		// The reduction (the part this module owns) grows about linearly with the builds: 4x the
		// builds must not cost anywhere near 16x (quadratic). Best of several repetitions sheds noise.
		const views = db
			.select({ id: builds.id })
			.from(builds)
			.all()
			.map((b) => loadBuildView(db, b.id, 'viewer')!);
		const summaries = views.map(buildStatsSummary);
		const best = (list: typeof summaries) => {
			let min = Infinity;
			for (let r = 0; r < 7; r++) {
				const t = performance.now();
				workspaceStats(list, { now: NOW });
				min = Math.min(min, performance.now() - t);
			}
			return min;
		};
		const small = summaries.slice(0, 12);
		const smallMs = best(small);
		const bigMs = best(summaries);
		const ratio = bigMs / Math.max(smallMs, 0.05);
		console.log(
			`workspace stats, 50 builds x 500 runs: reduce 12 builds ${smallMs.toFixed(1)} ms, 50 builds ${bigMs.toFixed(1)} ms (x${ratio.toFixed(1)} for x4.2), full ${Math.round(fullMs)} ms, repeated ${warmMs.toFixed(1)} ms`
		);
		// Linear would be about 4.2; the bound allows 4x slack for noise and still fails a quadratic reduction (about 17).
		expect(ratio).toBeLessThan(17);
	});
});

describe('workspace stats cache', () => {
	afterEach(() => vi.useRealTimers());
	const hours = (u = 'owner') => loadWorkspaceStats(db, 'org1', u, { now: NOW }).kpis.hours.total;

	it('a repeated load reuses the summaries; a direct write with no event shows after the TTL', () => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date(2026, 10, 15, 12));
		const a = mk('org1', 'Build A');
		addRuns(a, 1);
		expect(hours()).toBe(4);
		addRuns(a, 1); // a writer that emits nothing
		expect(hours()).toBe(4); // served from the cache
		vi.setSystemTime(Date.now() + STATS_TTL_MS + 1);
		expect(hours()).toBe(8);
	});

	const count = () => loadWorkspaceStats(db, 'org1', 'owner', { now: NOW }).kpis.builds.total;

	it('a new build shows at once, without waiting for the TTL', () => {
		mk('org1', 'Build A');
		expect(count()).toBe(1);
		// the stats window ends at NOW; a build created on the real clock would fall outside it
		const id = createBuild(
			db,
			{ organizationId: 'org1', templateId, designId: null, name: 'B' },
			'owner'
		);
		db.update(builds).set({ createdAt: CREATED }).where(eq(builds.id, id)).run();
		expect(count()).toBe(2);
	});

	it('a deleted build shows at once, without waiting for the TTL', () => {
		const a = mk('org1', 'Build A');
		mk('org1', 'Build B');
		expect(count()).toBe(2);
		deleteBuild(db, a, 'owner');
		expect(count()).toBe(1);
	});

	it('noteWorkspaceChange drops the cache for a direct write', () => {
		const a = mk('org1', 'Build A');
		addRuns(a, 1);
		expect(hours()).toBe(4);
		addRuns(a, 1);
		expect(hours()).toBe(4);
		noteWorkspaceChange();
		expect(hours()).toBe(8);
	});

	it('a change through addRun / setPartStatus shows on the next load', () => {
		const a = mk('org1', 'Build A');
		expect(hours()).toBe(0);
		const view = loadBuildView(db, a, 'owner')!;
		const plate = view.plates[0];
		addRun(db, a, 'owner', {
			plateNumber: plate.number,
			date: '2026-11-10',
			result: 'Success',
			hours: 3,
			grams: 10
		});
		expect(hours()).toBe(3);
		const printed = () =>
			loadWorkspaceStats(db, 'org1', 'owner', { now: NOW }).builds[0].partsPrinted;
		const before = printed();
		setPartStatus(db, a, 'owner', view.parts[0].slug, {
			status: 'Printed',
			printedOn: '2026-11-11'
		});
		expect(printed()).toBe(before + 1);
	});

	it('any build event drops the entries', () => {
		const a = mk('org1', 'Build A');
		addRuns(a, 1);
		expect(hours()).toBe(4);
		addRuns(a, 1);
		expect(hours()).toBe(4);
		emitBuildEvent(a, { type: 'changed', kind: 'test', by: null, at: '' });
		expect(hours()).toBe(8);
	});

	it('a non-member is refused with a warm cache, and another workspace gets nothing', () => {
		addRuns(mk('org1', 'Build A'), 2);
		expect(hours('owner')).toBe(8);
		expect(hours('viewer')).toBe(8); // warm for owner, own entry for viewer
		expect(() => hours('outsider')).toThrowError(expect.objectContaining({ status: 404 }));
		expect(loadWorkspaceStats(db, 'org2', 'outsider', { now: NOW }).builds).toEqual([]);
		// the owner of org1 is not a member of org2 even though org1 is warm
		expect(() => loadWorkspaceStats(db, 'org2', 'owner', { now: NOW })).toThrow(ApiError);
	});

	it('entries are per user and per database', () => {
		addRuns(mk('org1', 'Build A'), 1);
		hours('owner');
		hours('viewer');
		addRuns(db.select({ id: builds.id }).from(builds).get()!.id, 1);
		clearWorkspaceStatsCache('org1');
		expect(hours('viewer')).toBe(8);
		// a second database with the same ids never sees the first one's entries
		const other = openDb(':memory:');
		runMigrations(other);
		other
			.insert(organization)
			.values({ id: 'org1', name: 'X', slug: 'org1', createdAt: new Date() })
			.run();
		other.insert(user).values({ id: 'owner', name: 'o', email: 'o2@example.test' }).run();
		other
			.insert(member)
			.values({
				id: 'm',
				organizationId: 'org1',
				userId: 'owner',
				role: 'owner',
				createdAt: new Date()
			})
			.run();
		expect(loadWorkspaceStats(other, 'org1', 'owner', { now: NOW }).builds).toEqual([]);
	});

	it('stays bounded', () => {
		addRuns(mk('org1', 'Build A'), 1);
		for (let i = 0; i < STATS_CACHE_MAX + 20; i++) {
			const id = `u${i}`;
			db.insert(user)
				.values({ id, name: id, email: `${id}@example.test` })
				.run();
			addMember('org1', id, 'viewer');
			loadWorkspaceStats(db, 'org1', id, { now: NOW });
		}
		expect(hours('owner')).toBe(4);
	});
});
