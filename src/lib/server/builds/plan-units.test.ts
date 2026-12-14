import { describe, expect, it } from 'vitest';
import {
	MAX_MEMO_ENTRIES,
	MAX_MEMO_PER_WORKSPACE,
	TtlMemo,
	planUnitsCacheSize,
	workspacePlanUnitsCached
} from './plan-units';
import { openDb, runMigrations } from '../db';
import { builds, organization, templates, user } from '../db/schema';
import { seedTemplates } from '../seed/run';
import { templateSeeds } from '../seed/index';

describe('TtlMemo', () => {
	it('returns a value within the ttl and not after, nor from the future', () => {
		const m = new TtlMemo<number>(100, 5);
		m.set('a', 1, 1000);
		expect(m.get('a', 1099)).toBe(1);
		expect(m.get('a', 1100)).toBeUndefined();
		expect(m.get('a', 999)).toBeUndefined();
	});
	it('evicts the oldest entries one by one and never clears everything', () => {
		const m = new TtlMemo<number>(10_000, 3);
		for (const [i, k] of ['a', 'b', 'c'].entries()) m.set(k, i, 1000 + i);
		m.set('d', 3, 1010);
		expect(m.size).toBe(3);
		expect(m.get('a', 1011)).toBeUndefined();
		expect(m.get('b', 1011)).toBe(1);
		expect(m.get('d', 1011)).toBe(3);
	});
	it('a refreshed key moves to the newest end', () => {
		const m = new TtlMemo<number>(10_000, 3);
		m.set('a', 1, 1000);
		m.set('b', 2, 1001);
		m.set('c', 3, 1002);
		m.set('a', 11, 1003); // refreshed: b is now the oldest
		m.set('d', 4, 1004);
		expect(m.get('b', 1005)).toBeUndefined();
		expect(m.get('a', 1005)).toBe(11);
		expect(m.get('c', 1005)).toBe(3);
	});
	it('drops expired entries first, keeping the live older ones', () => {
		const m = new TtlMemo<number>(100, 3);
		m.set('old', 1, 1000); // expired by 1200
		m.set('live1', 2, 1150);
		m.set('live2', 3, 1160);
		m.set('new', 4, 1200);
		expect(m.size).toBe(3);
		expect(m.get('old', 1200)).toBeUndefined();
		expect(m.get('live1', 1200)).toBe(2);
		expect(m.get('live2', 1200)).toBe(3);
	});
	it('clear(prefix) only drops matching keys', () => {
		const m = new TtlMemo<number>(1000, 5);
		m.set('o1:a', 1, 1);
		m.set('o2:a', 2, 1);
		m.clear('o1:');
		expect(m.size).toBe(1);
		m.clear();
		expect(m.size).toBe(0);
		expect(MAX_MEMO_ENTRIES).toBe(200);
	});
});

describe('TtlMemo per-workspace cap', () => {
	it('one workspace past its cap evicts only its own oldest entries', () => {
		const m = new TtlMemo<number>(10_000, 100, 3);
		m.set('o2\u0001a', 1, 1);
		m.set('o2\u0001b', 2, 1);
		for (let i = 0; i < 10; i++) m.set(`o1\u0001${i}`, i, 2 + i);
		expect(m.get('o2\u0001a', 20)).toBe(1);
		expect(m.get('o2\u0001b', 20)).toBe(2);
		expect(m.get('o1\u00019', 20)).toBe(9);
		expect(m.get('o1\u00018', 20)).toBe(8);
		expect(m.get('o1\u00017', 20)).toBe(7);
		expect(m.get('o1\u00016', 20)).toBeUndefined();
		expect(m.size).toBe(5);
	});

	it('re-setting a key in a full workspace keeps the others, and the global cap still holds', () => {
		const m = new TtlMemo<number>(10_000, 6, 3);
		for (const k of ['a', 'b', 'c']) m.set(`o1\u0001${k}`, 1, 1);
		m.set('o1\u0001a', 2, 2);
		expect(m.size).toBe(3);
		expect(m.get('o1\u0001b', 3)).toBe(1);
		for (let o = 2; o < 6; o++) for (const k of ['a', 'b', 'c']) m.set(`o${o}\u0001${k}`, 1, 3 + o);
		expect(m.size).toBeLessThanOrEqual(6);
		expect(m.get('o5\u0001c', 20)).toBe(1);
	});

	it('the shared memo is capped per workspace below the global cap', () => {
		expect(MAX_MEMO_PER_WORKSPACE).toBeLessThan(MAX_MEMO_ENTRIES);
	});
});

describe('workspacePlanUnitsCached key', () => {
	it('only a real build of the workspace becomes part of the key', () => {
		const db = openDb(':memory:');
		runMigrations(db);
		seedTemplates(db, templateSeeds);
		const templateId = db.select({ id: templates.id }).from(templates).get()!.id;
		db.insert(user).values({ id: 'u', name: 'u', email: 'u@example.test' }).run();
		for (const o of ['ka', 'kb'])
			db.insert(organization).values({ id: o, name: o, slug: o, createdAt: new Date() }).run();
		for (const [id, org] of [
			['bA', 'ka'],
			['bB', 'kb']
		])
			db.insert(builds)
				.values({ id, organizationId: org, templateId, name: id, createdBy: 'u' } as never)
				.run();
		const now = Date.now();
		const before = planUnitsCacheSize();
		workspacePlanUnitsCached(db, 'ka', 'u', null, now);
		expect(planUnitsCacheSize()).toBe(before + 1);
		// made-up and other-workspace ids share the no-exclude entry
		for (const x of ['nope', 'x'.repeat(40), 'bB']) workspacePlanUnitsCached(db, 'ka', 'u', x, now);
		expect(planUnitsCacheSize()).toBe(before + 1);
		// a real build of the workspace gets its own entry
		workspacePlanUnitsCached(db, 'ka', 'u', 'bA', now);
		expect(planUnitsCacheSize()).toBe(before + 2);
	});
});
