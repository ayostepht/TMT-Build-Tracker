import { beforeEach, describe, expect, it } from 'vitest';

import { openDb, runMigrations, type Db } from '../db';
import { organization } from '../db/schema';
import { buildEventGeneration } from '../events';
import { markCacheError, refreshFilament, refreshFilaments, writeCache } from './cache';
import type { FilamentWithSpools, SpoolmanClient } from './client';

const fil: FilamentWithSpools = {
	id: 7,
	name: 'Blue',
	spools: []
} as unknown as FilamentWithSpools;
const okClient = { getFilamentWithSpools: async () => fil } as unknown as SpoolmanClient;

describe('spoolman cache writes move the workspace generation', () => {
	let db: Db;
	beforeEach(() => {
		db = openDb(':memory:');
		runMigrations(db);
		db.insert(organization)
			.values({ id: 'org1', name: 'C', slug: 'c', createdAt: new Date() })
			.run();
	});

	it('writeCache and markCacheError', () => {
		const g0 = buildEventGeneration();
		writeCache(db, 'org1', fil);
		const g1 = buildEventGeneration();
		expect(g1).toBeGreaterThan(g0);
		markCacheError(db, 'org1', 7, 'down');
		expect(buildEventGeneration()).toBeGreaterThan(g1);
	});

	it('a stock refresh (single and several) moves it', async () => {
		const g0 = buildEventGeneration();
		await refreshFilament(db, 'org1', okClient, 7);
		const g1 = buildEventGeneration();
		expect(g1).toBeGreaterThan(g0);
		await refreshFilaments(db, 'org1', okClient, [7]);
		expect(buildEventGeneration()).toBeGreaterThan(g1);
	});

	it('a failed refresh of a cached filament moves it too', async () => {
		writeCache(db, 'org1', fil);
		const g0 = buildEventGeneration();
		const bad = {
			getFilamentWithSpools: async () => {
				throw new Error('x');
			}
		} as unknown as SpoolmanClient;
		await refreshFilament(db, 'org1', bad, 7);
		expect(buildEventGeneration()).toBeGreaterThan(g0);
	});
});
