/**
 * A status from a connection that is no longer the printer's current one (type switch, edit,
 * delete) is dropped: it must not write `last_status`, feed the job lifecycle or reach the bus.
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { openDb, runMigrations } from '../db';
import { organization, printerJobs, printers, user } from '../db/schema';
import { subscribePrinterEvents } from './bus';
import { createPrinter, updatePrinter } from './store';
import { Supervisor } from './supervisor';
import type { AdapterHandle, ConnectFn, StatusCallback } from './types';

const st = (file: string): PrinterStatus => ({
	state: 'printing',
	progress: 10,
	fileName: file,
	elapsedSec: 60
});

/** A handle that ignores unsub and close, like a buggy adapter with a callback still queued. */
function fakeAdapter() {
	const handles: { cb: StatusCallback | null; replay?: PrinterStatus; closed: boolean }[] = [];
	const connect: ConnectFn = () => {
		const h = { cb: null as StatusCallback | null, replay: undefined, closed: false };
		handles.push(h);
		const handle: AdapterHandle = {
			status$: (cb) => {
				h.cb = cb; // never cleared by unsub
				if (h.replay) cb(h.replay);
				return () => {};
			},
			close: () => {
				h.closed = true;
			}
		};
		return handle;
	};
	return { handles, connect };
}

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
	const a = fakeAdapter();
	const sup = new Supervisor(db, {
		'elegoo-sdcp': a.connect,
		moonraker: a.connect,
		octoprint: a.connect,
		'bambu-lan': a.connect,
		manual: a.connect
	});
	return { db, id: p.id, a, sup };
}

describe('Supervisor drops statuses of a replaced connection', () => {
	it('a late status after refresh changes nothing; the new connection still works', () => {
		const { db, id, a, sup } = setup();
		const events: string[] = [];
		const off = subscribePrinterEvents('o', (e) => events.push(e.type));
		sup.refresh(id);
		const [oldH] = a.handles;
		oldH.cb!(st('one.gcode'));
		expect(db.select().from(printerJobs).all()).toHaveLength(1);

		// type switch: row committed, then the supervisor refreshed (as the route does)
		updatePrinter(db, id, 'o', {
			kind: 'moonraker',
			host: '10.0.0.5',
			port: null,
			secrets: { profile: 'centauri-carbon-cosmos' }
		});
		sup.refresh(id);
		expect(oldH.closed).toBe(true);
		events.length = 0;
		oldH.cb!(st('stale.gcode'));
		const row = db.select().from(printers).where(eq(printers.id, id)).get()!;
		expect(row.lastStatus).toBeNull();
		expect(row.lastSeenAt).toBeNull();
		expect(
			db
				.select()
				.from(printerJobs)
				.all()
				.map((j) => j.fileName)
		).toEqual(['one.gcode']);
		expect(events).toEqual([]);

		a.handles[1].cb!(st('two.gcode'));
		expect(db.select().from(printers).where(eq(printers.id, id)).get()!.lastStatus).toMatchObject({
			fileName: 'two.gcode'
		});
		expect(events).toContain('status');
		off();
		sup.stop();
	});

	it('a handle that replays its last status while subscribing is still accepted', () => {
		const { db, id, a, sup } = setup();
		const orig = a.connect;
		const replay = st('replay.gcode');
		const connect: ConnectFn = (c) => {
			const h = orig(c);
			a.handles[a.handles.length - 1].replay = replay;
			return h;
		};
		const sup2 = new Supervisor(db, {
			'elegoo-sdcp': connect,
			moonraker: connect,
			octoprint: connect,
			'bambu-lan': connect,
			manual: connect
		});
		sup2.refresh(id);
		expect(db.select().from(printers).where(eq(printers.id, id)).get()!.lastStatus).toMatchObject({
			fileName: 'replay.gcode'
		});
		sup2.stop();
		sup.stop();
	});

	it('a status after the printer was removed is dropped', () => {
		const { db, id, a, sup } = setup();
		sup.refresh(id);
		sup.remove(id);
		a.handles[0].cb!(st('late.gcode'));
		expect(db.select().from(printerJobs).all()).toHaveLength(0);
	});

	it('a handle whose status$ throws is closed and not kept', () => {
		const { db, id } = setup();
		let closed = 0;
		const connect: ConnectFn = () => ({
			status$: () => {
				throw new Error('boom');
			},
			close: () => {
				closed++;
			}
		});
		const sup = new Supervisor(db, {
			'elegoo-sdcp': connect,
			moonraker: connect,
			octoprint: connect,
			'bambu-lan': connect,
			manual: connect
		});
		expect(() => sup.refresh(id)).not.toThrow();
		expect(sup.size).toBe(0);
		expect(closed).toBe(1);
	});

	it('a replay that disconnects the printer while subscribing still releases the subscription', () => {
		const { db, id } = setup();
		let unsubs = 0;
		let closes = 0;
		const connect: ConnectFn = () => ({
			status$: (cb) => {
				db.delete(printers).where(eq(printers.id, id)).run(); // the row vanishes before the replay
				cb(st('x.gcode'));
				return () => {
					unsubs++;
				};
			},
			close: () => {
				closes++;
			}
		});
		const sup = new Supervisor(db, {
			'elegoo-sdcp': connect,
			moonraker: connect,
			octoprint: connect,
			'bambu-lan': connect,
			manual: connect
		});
		sup.refresh(id);
		expect(sup.size).toBe(0);
		expect(closes).toBe(1);
		expect(unsubs).toBe(1);
	});
});

describe('Supervisor tells the job lifecycle when the printer was last seen', () => {
	const idle: PrinterStatus = { state: 'idle', progress: null };

	it('after a restart only the stored lastSeenAt is known: a long gap reads "unseen"', () => {
		const { db, id, a, sup } = setup();
		sup.refresh(id);
		a.handles[0].cb!(st('one.gcode'));
		// A server restart: a new supervisor, an empty memory, an old stored time.
		sup.stop();
		db.update(printers)
			.set({ lastSeenAt: new Date(Date.now() - 60 * 60_000) })
			.where(eq(printers.id, id))
			.run();
		const a2 = fakeAdapter();
		const sup2 = new Supervisor(db, {
			'elegoo-sdcp': a2.connect,
			moonraker: a2.connect,
			octoprint: a2.connect,
			'bambu-lan': a2.connect,
			manual: a2.connect
		});
		sup2.refresh(id);
		a2.handles[0].cb!(idle);
		expect(db.select().from(printerJobs).get()!.status).toBe('unseen');
		sup2.stop();
	});

	it('a printer seen a moment ago that goes idle is "cancelled" (the write does not reset the gap)', () => {
		const { db, id, a, sup } = setup();
		sup.refresh(id);
		a.handles[0].cb!(st('one.gcode'));
		a.handles[0].cb!(idle);
		expect(db.select().from(printerJobs).get()!.status).toBe('cancelled');
		sup.stop();
	});
});
