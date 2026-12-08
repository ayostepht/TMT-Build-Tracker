import { afterEach, describe, expect, it } from 'vitest';
import { closeDb, getDb, resetClosedDbForTests } from './index';

describe('closeDb', () => {
	const prev = process.env.DATABASE_URL;
	afterEach(() => {
		closeDb();
		resetClosedDbForTests();
		if (prev === undefined) delete process.env.DATABASE_URL;
		else process.env.DATABASE_URL = prev;
	});

	it('makes getDb throw instead of silently reopening, until explicitly reset', () => {
		process.env.DATABASE_URL = ':memory:';
		expect(getDb()).toBe(getDb());
		closeDb();
		expect(() => getDb()).toThrow(/closed/);
		resetClosedDbForTests();
		expect(() => getDb()).not.toThrow();
	});

	it('is safe to call when the database was never opened, and twice', () => {
		closeDb();
		expect(() => closeDb()).not.toThrow();
	});
});
