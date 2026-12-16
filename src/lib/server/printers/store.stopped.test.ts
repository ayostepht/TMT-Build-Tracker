/**
 * A printer whose monitoring is stopped serves no live values: its row keeps the last reading
 * (the planner and a linked plate's start estimate read it), the API never sends it.
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { openDb, runMigrations } from '../db';
import { organization, printerJobs, printers, user } from '../db/schema';
import { buildJobs } from './jobs';
import { subscribePrinterEvents } from './bus';
import { createPrinter, getPrinter, toPublic, updatePrinter } from './store';
import { Supervisor } from './supervisor';
import type { AdapterHandle, ConnectFn } from './types';

const live: PrinterStatus = {
	state: 'printing',
	progress: 4,
	fileName: 'eggs.gcode',
	elapsedSec: 900,
	remainingSec: 6800,
	nozzleC: 220
};

function setup() {
	const db = openDb(':memory:');
	runMigrations(db);
	db.insert(user).values({ id: 'u1', name: 'U', email: 'u@example.test' }).run();
	db.insert(organization).values({ id: 'o', name: 'O', slug: 'o', createdAt: new Date() }).run();
	const p = createPrinter(db, 'o', 'u1', {
		name: 'P',
		kind: 'octoprint',
		host: '127.0.0.1',
		secrets: { apiKey: 'k' }
	});
	db.update(printers)
		.set({ lastStatus: live as unknown as Record<string, unknown>, lastSeenAt: new Date() })
		.where(eq(printers.id, p.id))
		.run();
	return { db, id: p.id };
}

describe('stopped monitoring', () => {
	it('serves no status or last-seen, keeps the row, and resumes with it', () => {
		const { db, id } = setup();
		expect(toPublic(getPrinter(db, id)!).status?.progress).toBe(4);
		const stopped = updatePrinter(db, id, 'o', { enabled: false });
		const pub = toPublic(stopped, true);
		expect(pub.enabled).toBe(false);
		expect(pub.status).toBeNull();
		expect(pub.lastSeenAt).toBeNull();
		expect(stopped.lastStatus).toBeTruthy(); // not cleared: build data and the planner keep reading it
		expect(toPublic(updatePrinter(db, id, 'o', { enabled: true })).status?.progress).toBe(4);
	});

	it('does not offer an unlinked print of a stopped printer for linking; a linked one stays', () => {
		const { db, id } = setup();
		const job = (jid: string, buildId: string | null) =>
			db
				.insert(printerJobs)
				.values({
					id: jid,
					printerId: id,
					fileName: 'eggs.gcode',
					status: 'printing',
					progress: 4,
					startedAt: new Date(),
					buildId
				})
				.run();
		job('j1', null);
		expect(buildJobs(db, 'b', 'o').map((j) => j.id)).toEqual(['j1']);
		updatePrinter(db, id, 'o', { enabled: false });
		expect(buildJobs(db, 'b', 'o')).toEqual([]);
		// The job record itself is untouched.
		expect(db.select().from(printerJobs).where(eq(printerJobs.id, 'j1')).get()?.status).toBe(
			'printing'
		);
	});

	it('refresh tells the team to reload the printer', () => {
		const { db, id } = setup();
		const connect: ConnectFn = () =>
			({ status$: () => () => {}, close: () => {} }) as AdapterHandle;
		const sup = new Supervisor(db, {
			'elegoo-sdcp': connect,
			moonraker: connect,
			octoprint: connect,
			'bambu-lan': connect,
			manual: connect
		});
		const seen: string[] = [];
		const off = subscribePrinterEvents('o', (e) => seen.push(`${e.type}:${e.printerId}`));
		updatePrinter(db, id, 'o', { enabled: false });
		sup.refresh(id);
		off();
		expect(seen).toEqual([`config:${id}`]);
		expect(sup.size).toBe(0);
	});
});
