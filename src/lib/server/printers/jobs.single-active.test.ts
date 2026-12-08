/**
 * One printer, one live job. Only `processStatus` creates a live row and it is synchronous, so
 * two statuses cannot interleave; a database that already holds two (nothing in the schema
 * forbids it) is healed on the next status instead of showing two "now printing" jobs.
 */
import { and, eq, inArray } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { openDb, runMigrations } from '../db';
import { organization, printerJobs, user } from '../db/schema';
import { activeJob, processStatus } from './jobs';
import { createPrinter } from './store';

const T0 = new Date('2026-12-01T10:00:00Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);
const printing = (file: string, progress: number): PrinterStatus => ({
	state: 'printing',
	progress,
	fileName: file,
	elapsedSec: progress * 60
});

function setup() {
	const db = openDb(':memory:');
	runMigrations(db);
	db.insert(user).values({ id: 'u1', name: 'U', email: 'u@example.test' }).run();
	db.insert(organization).values({ id: 'o', name: 'O', slug: 'o', createdAt: new Date() }).run();
	const p = createPrinter(db, 'o', 'u1', {
		name: 'P',
		kind: 'octoprint',
		host: '10.0.0.5',
		secrets: { apiKey: 'k' }
	});
	const live = () =>
		db
			.select()
			.from(printerJobs)
			.where(
				and(eq(printerJobs.printerId, p.id), inArray(printerJobs.status, ['printing', 'paused']))
			)
			.all();
	return { db, id: p.id, live };
}

describe('one live job per printer', () => {
	it('repeated and back-to-back statuses never leave two live rows', () => {
		const { db, id, live } = setup();
		processStatus(db, id, printing('a.gcode', 5), at(0));
		processStatus(db, id, printing('a.gcode', 5), at(0));
		expect(live()).toHaveLength(1);
		// the file changes without an idle in between: the old job ends, the new one starts
		processStatus(db, id, printing('b.gcode', 1), at(1));
		expect(live().map((j) => j.fileName)).toEqual(['b.gcode']);
		expect(db.select().from(printerJobs).all()).toHaveLength(2);
	});

	it('heals rows doubled in an existing database: newest kept, the rest cancelled', () => {
		const { db, id, live } = setup();
		const mk = (fileName: string, min: number) =>
			db
				.insert(printerJobs)
				.values({ printerId: id, fileName, status: 'printing', progress: 40, startedAt: at(min) })
				.returning()
				.get();
		const old = mk('old.gcode', 0);
		const mid = mk('mid.gcode', 5);
		const cur = mk('cur.gcode', 10);
		expect(live()).toHaveLength(3);
		const r = processStatus(db, id, printing('cur.gcode', 50), at(20));
		expect(r.changed).toBe(true);
		expect(live().map((j) => j.id)).toEqual([cur.id]);
		for (const j of [old, mid]) {
			const row = db.select().from(printerJobs).where(eq(printerJobs.id, j.id)).get()!;
			expect(row.status).toBe('cancelled');
			expect(row.finishedAt).toEqual(at(20));
		}
		expect(activeJob(db, id)!.id).toBe(cur.id);
	});

	it('a doubled printer that went idle ends the newest and the rest', () => {
		const { db, id, live } = setup();
		for (const [f, m] of [
			['x.gcode', 0],
			['y.gcode', 5]
		] as const)
			db.insert(printerJobs)
				.values({ printerId: id, fileName: f, status: 'paused', progress: 99, startedAt: at(m) })
				.run();
		processStatus(db, id, { state: 'idle', progress: null }, at(30));
		expect(live()).toHaveLength(0);
	});
});
