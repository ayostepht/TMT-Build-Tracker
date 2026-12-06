/**
 * Snapmaker U1 camera wake over the Moonraker WebSocket: the one request this app ever sends to a
 * Moonraker printer that is not a read (maintainer, 2026-12-04). Stock firmware has no stream: after
 * a client sends `camera.start_monitor` the printer writes a fresh JPEG about once a second to
 * `/server/files/camera/monitor.jpg` for a limited time, so the hub keeps sending it while
 * somebody watches.
 *
 * Every write goes through `moonrakerWriteFrame`, which refuses any method that is not in
 * `MOONRAKER_WRITE_METHODS` and any parameters but the fixed ones (like `sdcpEnvelope` for
 * Elegoo). `printer.gcode.script`, `printer.print.*`, `camera.stop_monitor` and everything else
 * throw. Reads on this socket: none (replies to the wake only).
 *
 * `MonitorWaker` keeps a socket of its own (not the status adapter's: that one is closed when
 * "Monitor this printer" is off) with the status adapter's guards: address resolved and validated
 * per connect, handshake timeout, one-shot token when an API key is set, `MessageBudget`, message
 * size cap, `ws` `maxPayload`. Failures are quiet (false), never an exception, never loud:
 * a refused or failed wake backs off, and nothing here logs or surfaces a key, token or address.
 */
import { moonrakerProfile, SNAPMAKER_U1, defaultPorts } from '#lib/printers/moonraker-profile.ts';
import { isObj } from '#lib/domain/guards.ts';
import { shareLinkOf, SHARE_LINK_HOST_PLACEHOLDER } from '#lib/printers/share-link.ts';
import {
	guardedFetch,
	ipForUrl,
	isRedirect,
	MAX_REMOTE_MESSAGE_BYTES,
	readJsonCapped,
	resolveAllowed
} from '../outbound';
import { backoff, MessageBudget, type PrinterConfig } from '../types';
import { openSocket, type SocketLike } from '../ws-client';

/** The only Moonraker methods this app may send that change anything. */
export const MOONRAKER_WRITE_METHODS: readonly string[] = ['camera.start_monitor'];

export class MoonrakerCommandError extends Error {}

/** The exact parameters of the camera wake (`req_id` is the JSON-RPC id). */
const wakeParams = (id: number) => ({ domain: 'lan', interval: 0, req_id: id });

/** The one place a Moonraker write is built: throws unless the method and parameters are allowed. */
export function moonrakerWriteFrame(method: string, params: unknown, id: number): string {
	if (!MOONRAKER_WRITE_METHODS.includes(method))
		throw new MoonrakerCommandError(
			`Moonraker method ${String(method).slice(0, 40)} is not allowed`
		);
	if (!Number.isSafeInteger(id) || id < 1) throw new MoonrakerCommandError('Bad request id');
	if (
		method === 'camera.start_monitor' &&
		JSON.stringify(params) !== JSON.stringify(wakeParams(id))
	)
		throw new MoonrakerCommandError('Moonraker parameters are not allowed');
	return JSON.stringify({ jsonrpc: '2.0', method, params, id });
}

/** The camera-wake frame text for one request id. */
export const cameraWakeFrame = (id: number): string =>
	moonrakerWriteFrame('camera.start_monitor', wakeParams(id), id);

export interface WakerOptions {
	/** Wait for the socket to open (per port). */
	openTimeoutMs?: number;
	/** Wait for the printer's answer to the wake; no answer in time counts as sent. */
	replyTimeoutMs?: number;
	/** After an error reply ("Method not found"): no new attempt for this long. */
	refusedMs?: number;
	/** Failure backoff: base and ceiling. */
	failBaseMs?: number;
	failMaxMs?: number;
}

/** Wakes one U1's camera over a socket it keeps open until `close()`. */
export class MonitorWaker {
	private sock: SocketLike | null = null;
	private portAt = 0;
	private nextId = 1;
	private failures = 0;
	private notBefore = 0;
	private closed = false;
	private inflight: Promise<boolean> | null = null;
	private pending = new Map<number, (r: 'ok' | 'error' | 'dropped') => void>();
	/** Number of wake frames written (tests, diagnostics). */
	sent = 0;

	constructor(
		private cfg: PrinterConfig,
		private o: WakerOptions = {}
	) {}

	/** True when a wake was sent and not refused. Never throws. */
	wake(): Promise<boolean> {
		if (this.closed) return Promise.resolve(false);
		this.inflight ??= this.run()
			.catch(() => false)
			.finally(() => (this.inflight = null));
		return this.inflight;
	}

	close() {
		this.closed = true;
		this.drop();
	}

	private fail(refused = false): false {
		this.failures++;
		const wait = refused
			? (this.o.refusedMs ?? 60_000)
			: backoff(this.failures - 1, this.o.failBaseMs ?? 3000, this.o.failMaxMs ?? 60_000);
		this.notBefore = Date.now() + wait;
		return false;
	}

	private drop() {
		const s = this.sock;
		this.sock = null;
		if (s) {
			s.onopen = s.onmessage = s.onerror = s.onclose = null;
			try {
				s.close();
			} catch {
				/* ignore */
			}
		}
		for (const done of this.pending.values()) done('dropped');
		this.pending.clear();
	}

	private async run(): Promise<boolean> {
		const cfg = this.cfg;
		// Only a stock U1 on a LAN address: the profile is the permission (defence in depth: the
		// camera route checks it too).
		if (moonrakerProfile(cfg.kind, cfg.secrets) !== SNAPMAKER_U1) return false;
		if (shareLinkOf(cfg.secrets) || cfg.host === SHARE_LINK_HOST_PLACEHOLDER) return false;
		if (Date.now() < this.notBefore) return false;
		if (!this.sock || this.sock.readyState !== 1) {
			this.drop();
			if (!(await this.connect())) return this.fail();
		}
		const sock = this.sock;
		if (!sock || this.closed) return false;
		const id = this.nextId++;
		const reply = new Promise<'ok' | 'error' | 'dropped' | 'none'>((resolve) => {
			const t = setTimeout(() => {
				this.pending.delete(id);
				resolve('none');
			}, this.o.replyTimeoutMs ?? 3000);
			this.pending.set(id, (r) => {
				clearTimeout(t);
				this.pending.delete(id);
				resolve(r);
			});
		});
		try {
			sock.send(cameraWakeFrame(id));
		} catch {
			this.pending.delete(id);
			this.drop();
			return this.fail();
		}
		this.sent++;
		const r = await reply;
		if (r === 'dropped') return this.fail(); // socket went away: reconnect later, normal backoff
		if (r === 'error') {
			// "Method not found" or any error answer: this printer does not do it. Quiet, and not
			// again for a while; the picture then simply never appears (camera unavailable).
			this.drop();
			return this.fail(true);
		}
		this.failures = 0;
		return true;
	}

	/** Open the socket on the typed port, or each of the profile's ports in turn. */
	private async connect(): Promise<boolean> {
		const cfg = this.cfg;
		const ports = cfg.port ? [cfg.port] : [...defaultPorts(SNAPMAKER_U1)];
		for (let i = 0; i < ports.length; i++) {
			const at = (this.portAt + i) % ports.length;
			if (this.closed) return false;
			if (await this.connectPort(ports[at])) {
				this.portAt = at;
				return true;
			}
		}
		return false;
	}

	private async connectPort(port: number): Promise<boolean> {
		const cfg = this.cfg;
		let url: string;
		try {
			const t = await resolveAllowed(cfg.host); // public mode / non-local address: refused here
			let query = '';
			if (cfg.secrets.apiKey) {
				const r = await guardedFetch(`http://${ipForUrl(t.host)}:${port}/access/oneshot_token`, {
					headers: { 'X-Api-Key': cfg.secrets.apiKey },
					signal: AbortSignal.timeout(5000)
				});
				if (isRedirect(r.status) || !r.ok) return false;
				const j = (await readJsonCapped(r)) as { result?: unknown };
				if (typeof j.result === 'string' && j.result)
					query = `?token=${encodeURIComponent(j.result)}`;
			}
			url = `ws://${ipForUrl(t.ip)}:${port}/websocket${query}`;
		} catch {
			return false;
		}
		if (this.closed) return false;
		return new Promise<boolean>((resolve) => {
			let sock: SocketLike;
			try {
				sock = openSocket(url, { handshakeTimeoutMs: this.o.openTimeoutMs ?? 5000 });
			} catch {
				return resolve(false);
			}
			let settled = false;
			const budget = new MessageBudget();
			const timer = setTimeout(() => finish(false), (this.o.openTimeoutMs ?? 5000) + 500);
			const finish = (ok: boolean) => {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				if (ok) this.sock = sock;
				else {
					sock.onopen = sock.onmessage = sock.onerror = sock.onclose = null;
					try {
						sock.close();
					} catch {
						/* ignore */
					}
				}
				resolve(ok);
			};
			sock.onopen = () => finish(!this.closed);
			sock.onerror = () => {};
			sock.onclose = () => {
				if (!settled) return finish(false);
				if (this.sock === sock) this.drop(); // later: next wake reconnects
			};
			sock.onmessage = (ev) => {
				try {
					// Same limits as the status socket: nothing over the cap or past the per-second
					// budget is parsed; a peer that breaks them is dropped.
					const size = ev.bytes ?? (typeof ev.data === 'string' ? Buffer.byteLength(ev.data) : 0);
					if (
						typeof ev.data !== 'string' ||
						size > MAX_REMOTE_MESSAGE_BYTES ||
						!budget.take(size)
					) {
						if (this.sock === sock) this.drop();
						else finish(false);
						return;
					}
					const m: unknown = JSON.parse(ev.data);
					if (!isObj(m) || typeof m.id !== 'number') return;
					this.pending.get(m.id)?.(isObj(m.error) ? 'error' : 'ok');
				} catch {
					/* malformed frame: ignore */
				}
			};
		});
	}
}

/**
 * One wake for the settings "Test camera". The socket stays open for `holdMs` (the printer may tie
 * the picture to the connection; not confirmed) and is then closed, so the test can fetch a still.
 */
export async function wakeOnce(
	cfg: PrinterConfig,
	o: WakerOptions = {},
	holdMs = 8000
): Promise<boolean> {
	const w = new MonitorWaker(cfg, o);
	const ok = await w.wake();
	if (ok) setTimeout(() => w.close(), holdMs).unref?.();
	else w.close();
	return ok;
}
