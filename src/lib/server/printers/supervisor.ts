/**
 * Keeps one adapter connection per enabled printer, mirrors the latest status into the
 * `printers` row (throttled), pushes it to the team's SSE stream and feeds the job lifecycle.
 * One instance per process (`getSupervisor`); started from `startup()`.
 */
import { eq } from 'drizzle-orm';
import { safeErrorText } from '../api.ts';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { shareLinkFor } from '#lib/printers/share-link.ts';
import { isPublicMode } from '../config';
import type { Db } from '../db';
import { printers } from '../db/schema';
import { adapters as defaultAdapters } from './adapters';
import { emitPrinterEvent } from './bus';
import { processStatus } from './jobs';
import { PUBLIC_MODE_MESSAGE } from './outbound';
import { toConfig } from './store';
import { maskSecrets, type AdapterHandle, type ConnectFn } from './types';
import type { PrinterKind } from '#lib/printers/status.ts';

const WRITE_EVERY_MS = 10_000;

interface Conn {
	handle: AdapterHandle;
	unsub: () => void;
	lastWrite: number;
	lastKey: string;
	/** When this connection last delivered a non-offline status (ms). */
	lastSeenMs?: number;
}

export class Supervisor {
	private conns = new Map<string, Conn>();
	constructor(
		private db: Db,
		private adapters: Record<PrinterKind, ConnectFn> = defaultAdapters,
		private writeEveryMs = WRITE_EVERY_MS
	) {}

	/** Connect every enabled printer. */
	start(): void {
		for (const p of this.db.select().from(printers).where(eq(printers.enabled, true)).all())
			this.connect(p.id);
	}

	/** (Re)connect one printer after it was added or edited; disconnect when disabled or deleted. */
	refresh(printerId: string): void {
		this.disconnect(printerId);
		const row = this.db.select().from(printers).where(eq(printers.id, printerId)).get();
		if (row?.enabled) this.connect(printerId);
		// Other members' pages reload the printer (a stopped one drops its live values at once).
		if (row) emitPrinterEvent(row.organizationId, { type: 'config', printerId });
	}

	private connect(printerId: string): void {
		if (this.conns.has(printerId)) return;
		const row = this.db.select().from(printers).where(eq(printers.id, printerId)).get();
		if (!row) return;
		if (row.kind === 'manual') return; // not connected: nothing to dial, ever
		const cfg = toConfig(row);
		// Hosted site: only a printer on an OctoEverywhere link is ever connected.
		if (isPublicMode() && !shareLinkFor(cfg.kind, cfg.secrets)) return;
		let handle: AdapterHandle;
		try {
			handle = this.adapters[cfg.kind](cfg);
		} catch (e) {
			console.error('[tmt] printer connect failed', row.name, maskSecrets(safeErrorText(e)));
			return;
		}
		const conn: Conn = { handle, unsub: () => {}, lastWrite: 0, lastKey: '' };
		// Registered before subscribing: a handle replays its last status at once, and
		// `onStatus` only accepts the printer's current connection.
		this.conns.set(printerId, conn);
		try {
			conn.unsub = handle.status$((s) => this.onStatus(printerId, conn, s));
		} catch (e) {
			if (this.conns.get(printerId) === conn) this.conns.delete(printerId);
			try {
				handle.close();
			} catch {
				/* already failing */
			}
			console.error('[tmt] printer connect failed', row.name, maskSecrets(safeErrorText(e)));
			return;
		}
		// A status replayed while subscribing can have disconnected this printer (row gone)
		// while `unsub` was still the placeholder: release the real subscription now.
		if (this.conns.get(printerId) !== conn) conn.unsub();
	}

	/**
	 * Camera on (Elegoo SDCP) over the printer's existing connection. Null when there is no
	 * connection or the adapter has no such command (the caller may use a temporary socket).
	 */
	async enableCamera(printerId: string): Promise<boolean | null> {
		const fn = this.conns.get(printerId)?.handle.enableCamera;
		return fn ? fn() : null;
	}

	/** Drop a connection (printer deleted). */
	remove(printerId: string): void {
		this.disconnect(printerId);
	}

	private disconnect(printerId: string): void {
		const c = this.conns.get(printerId);
		if (!c) return;
		c.unsub();
		c.handle.close();
		this.conns.delete(printerId);
	}

	private onStatus(printerId: string, conn: Conn, s: PrinterStatus): void {
		// A status from a connection that was replaced or closed (type switch, edit, delete) is
		// dropped: it must not overwrite the row, feed the job lifecycle or reach open pages.
		if (this.conns.get(printerId) !== conn) return;
		try {
			const now = Date.now();
			const row = this.db
				.select({ org: printers.organizationId, seen: printers.lastSeenAt })
				.from(printers)
				.where(eq(printers.id, printerId))
				.get();
			if (!row) return this.disconnect(printerId);
			// When the printer was last seen before this status: this connection's own memory,
			// else the stored value (after a restart). Read before `lastSeenAt` is written below.
			const prevMs = conn.lastSeenMs ?? row.seen?.getTime();
			// The slicer's layer total arrives a moment after the file name: write when it does.
			const key = `${s.state}|${s.fileName ?? ''}|${s.totalLayers ?? ''}`;
			if (key !== conn.lastKey || now - conn.lastWrite >= this.writeEveryMs) {
				conn.lastKey = key;
				conn.lastWrite = now;
				const set: Partial<typeof printers.$inferInsert> = {
					lastStatus: s as unknown as Record<string, unknown>
				};
				if (s.state !== 'offline') set.lastSeenAt = new Date(now);
				this.db.update(printers).set(set).where(eq(printers.id, printerId)).run();
			}
			const jobsChanged =
				s.state !== 'offline' &&
				processStatus(
					this.db,
					printerId,
					s,
					new Date(now),
					prevMs != null ? new Date(prevMs) : null
				).changed;
			if (s.state !== 'offline') conn.lastSeenMs = now;
			// A job started, linked or finished: open pages reload their job list (the Now printing tile).
			if (jobsChanged) emitPrinterEvent(row.org, { type: 'job', printerId });
			emitPrinterEvent(row.org, {
				type: 'status',
				printerId,
				status: s,
				lastSeenAt: s.state !== 'offline' ? new Date(now).toISOString() : undefined
			});
		} catch (e) {
			console.error('[tmt] printer status error', maskSecrets(safeErrorText(e)));
		}
	}

	stop(): void {
		for (const id of [...this.conns.keys()]) this.disconnect(id);
	}

	get size(): number {
		return this.conns.size;
	}
}

const KEY = Symbol.for('tmt.printer-supervisor');
type G = typeof globalThis & { [KEY]?: Supervisor };
const g = globalThis as G;

export function startSupervisor(db: Db): Supervisor {
	if (!g[KEY]) {
		g[KEY] = new Supervisor(db);
		g[KEY].start();
	}
	return g[KEY];
}

/** The running supervisor, or null before startup. */
export function getSupervisor(): Supervisor | null {
	return g[KEY] ?? null;
}

/**
 * One-shot connection test: connect, wait for the first real status (or the timeout), then
 * disconnect. Never touches the database.
 */
export async function testConnection(
	cfg: import('./types').PrinterConfig,
	timeoutMs = 8000,
	adapters: Record<PrinterKind, ConnectFn> = defaultAdapters
): Promise<{ ok: boolean; status: PrinterStatus | null; message?: string }> {
	if (cfg.kind === 'manual')
		return {
			ok: false,
			status: null,
			message: 'This printer is not connected, so there is nothing to test.'
		};
	if (isPublicMode() && !shareLinkFor(cfg.kind, cfg.secrets))
		return { ok: false, status: null, message: PUBLIC_MODE_MESSAGE };
	return new Promise((resolve) => {
		let last: PrinterStatus | null = null;
		let handle: AdapterHandle | null = null;
		let finished = false;
		const done = (ok: boolean) => {
			if (finished) return;
			finished = true;
			clearTimeout(t);
			unsub();
			handle?.close();
			resolve({
				ok,
				status: last,
				message: ok
					? undefined
					: (last?.message ?? 'No answer from the printer. Check the address and that it is on.')
			});
		};
		let unsub = () => {};
		const t = setTimeout(() => done(false), timeoutMs);
		try {
			handle = adapters[cfg.kind](cfg);
		} catch {
			return done(false);
		}
		unsub = handle.status$((s) => {
			last = s;
			if (s.state === 'error') done(false);
			else if (s.state !== 'offline') done(true);
		});
		if (finished) unsub();
	});
}
