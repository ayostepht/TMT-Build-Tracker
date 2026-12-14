/**
 * Camera hub: one upstream connection per printer, fanned out to every browser. Opened on the
 * first viewer or snapshot request, keeps the latest JPEG frame, closed `lingerMs` after the last
 * one leaves. Read-only: only HTTP GETs to URLs that passed the same-host guard, sent through
 * `guardedFetch` (validated local address, pinned; redirects are failures). Nothing here logs
 * URLs or response bodies.
 */
import { checkCameraUrl } from '#lib/printers/camera-url.ts';
import type { CameraSource } from './camera-source';
import { boundaryOf, cleanJpeg, MAX_FRAME_BYTES, MjpegParser } from './mjpeg';
import { guardedFetch, isRedirect, OutboundError, REDIRECT_MESSAGE } from './outbound';
import { backoff, maskSecrets } from './types';
import { onShutdown } from '../shutdown';

export interface Frame {
	data: Buffer;
	at: number;
	seq: number;
}

export interface HubOptions {
	connectTimeoutMs: number;
	stallTimeoutMs: number;
	lingerMs: number;
	/** Interval between fetches for plain image/jpeg cameras (shared by all viewers). */
	pollMs: number;
	maxFrameBytes: number;
	backoffBaseMs: number;
	backoffMaxMs: number;
	fetchFn: typeof fetch;
	/** Camera-on: wait between reconnect tries and for how long in total after sending it. */
	enableRetryMs: number;
	enableWaitMs: number;
	/** At most one camera-on per printer within this window. */
	enableThrottleMs: number;
}

export const DEFAULT_HUB_OPTIONS: HubOptions = {
	connectTimeoutMs: 5000,
	stallTimeoutMs: 15000,
	lingerMs: 30000,
	pollMs: 1000,
	maxFrameBytes: MAX_FRAME_BYTES,
	backoffBaseMs: 1000,
	backoffMaxMs: 30000,
	enableRetryMs: 1000,
	enableWaitMs: 5000,
	enableThrottleMs: 30000,
	fetchFn: (...a) => guardedFetch(...a)
};

export class CameraError extends Error {
	/** HTTP status the camera answered (non-2xx), when that is what failed. */
	status?: number;
	/** The stream stalled or stopped producing frames. */
	stalled?: boolean;
	constructor(message: string, extra: { status?: number; stalled?: boolean } = {}) {
		super(maskSecrets(message));
		this.status = extra.status;
		this.stalled = extra.stalled;
	}
}

/** Sends the camera-on command for one printer (throttled by the hub); true when it was sent. */
export type CameraEnabler = () => Promise<boolean>;

/**
 * A camera that goes to sleep unless it is asked again (Snapmaker U1): `send` is repeated every
 * `everyMs` while the session is open, `dispose` runs when the session closes.
 */
export interface CameraKeepAlive {
	send: () => Promise<boolean>;
	everyMs: number;
	dispose?: () => void;
}

const needsEnable = (e: unknown): e is CameraError =>
	e instanceof CameraError && (e.status !== undefined || e.stalled === true);

export type SessionStatus = 'idle' | 'connecting' | 'live' | 'error';

const sleep = (ms: number, signal: AbortSignal) =>
	new Promise<void>((resolve) => {
		const t = setTimeout(done, ms);
		signal.addEventListener('abort', done, { once: true });
		function done() {
			clearTimeout(t);
			signal.removeEventListener('abort', done);
			resolve();
		}
	});

/**
 * GET one camera URL with a connect timeout. The URL must pass the same-host check, and the
 * default `fetchFn` (`guardedFetch`) only connects to a validated local address. A redirect is
 * never followed: it is a failure, whoever it points at.
 */
export async function openUpstream(
	url: string,
	host: string,
	signal: AbortSignal,
	o: Pick<HubOptions, 'connectTimeoutMs' | 'fetchFn'>,
	allowShareLink = false,
	headers: Record<string, string> = {}
): Promise<Response> {
	const c = checkCameraUrl(url, host);
	if (!c.ok) throw new CameraError('Camera redirected away from the printer');
	const ctl = new AbortController(); // connect timeout only; the caller's signal governs the body
	const timer = setTimeout(() => ctl.abort(), o.connectTimeoutMs);
	let res: Response;
	try {
		res = await o.fetchFn(c.url, {
			method: 'GET',
			redirect: 'manual',
			signal: AbortSignal.any([signal, ctl.signal]),
			headers: { accept: 'multipart/x-mixed-replace, image/jpeg, */*', ...headers },
			// Only a source built from an Elegoo OctoEverywhere link may reach a share host.
			...(allowShareLink ? { allowShareLink: true } : {})
		} as RequestInit);
	} catch (e) {
		if (e instanceof OutboundError) throw new CameraError(e.message);
		throw new CameraError(signal.aborted ? 'Closed' : 'Could not reach the camera');
	} finally {
		clearTimeout(timer);
	}
	if (isRedirect(res.status)) {
		await res.body?.cancel().catch(() => {});
		throw new CameraError(REDIRECT_MESSAGE);
	}
	if (!res.ok) {
		await res.body?.cancel().catch(() => {});
		throw new CameraError(`Camera answered ${res.status}`, { status: res.status });
	}
	return res;
}

/** Read a whole (small) body, at most `max` bytes. */
async function readCapped(res: Response, max: number, timeoutMs: number): Promise<Buffer> {
	const reader = res.body?.getReader();
	if (!reader) throw new CameraError('Camera sent no data');
	const parts: Buffer[] = [];
	let n = 0;
	let timedOut = false;
	const timer = setTimeout(() => {
		timedOut = true;
		void reader.cancel().catch(() => {});
	}, timeoutMs);
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			n += value.length;
			if (n > max) {
				await reader.cancel().catch(() => {});
				throw new CameraError('Camera frame too large');
			}
			parts.push(Buffer.from(value));
		}
	} finally {
		clearTimeout(timer);
	}
	if (timedOut) throw new CameraError('Camera stalled');
	return Buffer.concat(parts);
}

const NOT_A_STILL = 'The camera did not send a JPEG image';
const isMultipart = (ct: string | null) => !!ct && /multipart\/x-mixed-replace/i.test(ct);

/**
 * Fetch one frame straight from a source (no hub): used by the settings "Test" button.
 * Tries each URL in order.
 */
async function grabOnce(source: CameraSource, opts: Partial<HubOptions>): Promise<Buffer> {
	const o = { ...DEFAULT_HUB_OPTIONS, ...opts };
	let last: unknown = new CameraError('No camera');
	for (const url of source.urls) {
		const ctl = new AbortController();
		const kill = setTimeout(() => ctl.abort(), o.connectTimeoutMs + o.stallTimeoutMs);
		try {
			const res = await openUpstream(
				url,
				source.host,
				ctl.signal,
				o,
				source.shareLink,
				source.headers
			);
			const ct = res.headers.get('content-type');
			if (source.stills && isMultipart(ct)) throw new CameraError(NOT_A_STILL);
			if (isMultipart(ct)) {
				const b = boundaryOf(ct);
				if (!b) throw new CameraError('Camera stream has no boundary');
				const parser = new MjpegParser(b, o.maxFrameBytes);
				const reader = res.body!.getReader();
				for (;;) {
					const { done, value } = await reader.read();
					if (done) throw new CameraError('Camera stream ended');
					const frames = parser.push(value);
					if (parser.error) throw new CameraError(parser.error);
					if (frames.length) return frames[0];
				}
			}
			const jpg = cleanJpeg(await readCapped(res, o.maxFrameBytes, o.stallTimeoutMs));
			if (!jpg) throw new CameraError('The camera did not send a JPEG image');
			return jpg;
		} catch (e) {
			last = e;
		} finally {
			clearTimeout(kill);
			ctl.abort();
		}
	}
	throw last instanceof CameraError ? last : new CameraError('Could not reach the camera');
}

/**
 * `grabOnce` for the settings "Test" button. With an `enable` function (Elegoo) the camera is
 * switched on first, and a non-2xx answer (camera not ready) is retried once a second for up to
 * `enableWaitMs`.
 */
export async function grabFrame(
	source: CameraSource,
	opts: Partial<HubOptions> = {},
	enable?: CameraEnabler
): Promise<Buffer> {
	const o = { ...DEFAULT_HUB_OPTIONS, ...opts };
	if (!enable) return grabOnce(source, opts);
	await enable().catch(() => false);
	const tries = Math.max(1, Math.round(o.enableWaitMs / o.enableRetryMs));
	let last: unknown;
	for (let i = 0; i <= tries; i++) {
		if (i > 0) await new Promise((r) => setTimeout(r, o.enableRetryMs));
		try {
			return await grabOnce(source, opts);
		} catch (e) {
			last = e;
			if (!needsEnable(e)) throw e;
		}
	}
	throw last;
}

/** One printer's shared upstream connection. */
export class CameraSession {
	status: SessionStatus = 'idle';
	lastError: string | null = null;
	latest: Frame | null = null;
	private refs = 0;
	private seq = 0;
	private frameCbs = new Set<(f: Frame) => void>();
	private stateCbs = new Set<() => void>();
	private linger: ReturnType<typeof setTimeout> | undefined;
	private abort: AbortController | null = null;
	/** Number of upstream connections opened so far (tests, diagnostics). */
	connects = 0;

	constructor(
		private resolver: () => Promise<CameraSource | null>,
		private opts: HubOptions,
		private onClosed: () => void = () => {},
		private enabler?: CameraEnabler,
		private keepAliveMs = 0,
		private dispose: () => void = () => {}
	) {}

	/** Count a viewer; the upstream connection opens with the first one. Returns release. */
	retain(): () => void {
		this.refs++;
		clearTimeout(this.linger);
		if (!this.abort) this.start();
		let released = false;
		return () => {
			if (released) return;
			released = true;
			this.refs--;
			if (this.refs === 0) {
				clearTimeout(this.linger);
				this.linger = setTimeout(() => this.close(), this.opts.lingerMs);
			}
		};
	}

	get viewers() {
		return this.refs;
	}

	/** Retain plus a frame callback; returns stop. */
	watch(onFrame: (f: Frame) => void, onState?: () => void): () => void {
		const release = this.retain();
		this.frameCbs.add(onFrame);
		if (onState) this.stateCbs.add(onState);
		return () => {
			this.frameCbs.delete(onFrame);
			if (onState) this.stateCbs.delete(onState);
			release();
		};
	}

	/**
	 * Resolve with a frame no older than `maxAgeMs`, waiting up to `waitMs` for one. An aborted
	 * `signal` ends the wait early and rejects with the signal's reason.
	 */
	frame(maxAgeMs: number, waitMs: number, signal?: AbortSignal): Promise<Frame> {
		if (signal?.aborted) return Promise.reject(signal.reason);
		const fresh = this.latest && Date.now() - this.latest.at <= maxAgeMs ? this.latest : null;
		if (fresh) return Promise.resolve(fresh);
		if (this.status === 'error')
			return Promise.reject(new CameraError(this.lastError ?? 'Camera unavailable'));
		return new Promise((resolve, reject) => {
			const fin = () => {
				clearTimeout(t);
				this.frameCbs.delete(onFrame);
				this.stateCbs.delete(onState);
				signal?.removeEventListener('abort', onAbort);
			};
			const onAbort = () => (fin(), reject(signal!.reason));
			const onFrame = (f: Frame) => (fin(), resolve(f));
			const onState = () => {
				if (this.status === 'error' || this.status === 'idle') {
					fin();
					reject(new CameraError(this.lastError ?? 'Camera unavailable'));
				}
			};
			const t = setTimeout(() => (fin(), reject(new CameraError('Camera timed out'))), waitMs);
			this.frameCbs.add(onFrame);
			this.stateCbs.add(onState);
			signal?.addEventListener('abort', onAbort, { once: true });
		});
	}

	/** A snapshot: counts as a viewer while it waits, so the connection lingers afterwards. */
	async snapshot(): Promise<Frame> {
		const release = this.retain();
		try {
			return await this.frame(3000, this.opts.connectTimeoutMs + 5000);
		} finally {
			release();
		}
	}

	close() {
		clearTimeout(this.linger);
		this.abort?.abort();
		this.abort = null;
		try {
			this.dispose();
		} catch {
			/* ignore */
		}
		this.setStatus('idle');
		this.latest = null;
		this.onClosed();
	}

	private setStatus(s: SessionStatus, err?: string) {
		this.status = s;
		if (err !== undefined) this.lastError = err;
		for (const cb of [...this.stateCbs]) cb();
	}

	private publish(data: Buffer) {
		const f: Frame = { data, at: Date.now(), seq: ++this.seq };
		this.latest = f;
		this.status = 'live';
		this.lastError = null;
		for (const cb of [...this.frameCbs]) {
			try {
				cb(f);
			} catch {
				/* a viewer bug must not kill the stream */
			}
		}
	}

	private start() {
		const ctl = new AbortController();
		this.abort = ctl;
		// A camera that sleeps unless asked again: repeat camera-on while the upstream is open.
		if (this.enabler && this.keepAliveMs > 0) {
			const enable = this.enabler;
			const t = setInterval(() => void enable().catch(() => false), this.keepAliveMs);
			ctl.signal.addEventListener('abort', () => clearInterval(t), { once: true });
		}
		void this.loop(ctl.signal);
	}

	private async loop(signal: AbortSignal) {
		let attempt = 0;
		let first = true;
		while (!signal.aborted) {
			this.setStatus('connecting');
			let got = false;
			try {
				const src = await this.resolver();
				if (signal.aborted) return;
				if (!src) throw new CameraError('No camera for this printer');
				// Elegoo: a new session starts with camera-on (a no-op within the throttle window).
				if (this.enabler && first) await this.enabler().catch(() => false);
				first = false;
				if (signal.aborted) return;
				got = await this.connectEnabling(src, signal);
			} catch (e) {
				if (signal.aborted) return;
				this.setStatus('error', e instanceof CameraError ? e.message : 'Camera unavailable');
			}
			if (signal.aborted) return;
			if (got) attempt = 0;
			if (this.status !== 'error') this.setStatus('error', 'Camera stream ended');
			await sleep(backoff(attempt++, this.opts.backoffBaseMs, this.opts.backoffMaxMs), signal);
		}
	}

	/**
	 * `consumeAny`, plus camera-on for Elegoo: when the camera answers non-2xx ("camera not
	 * ready") or an open stream stalls, send camera-on (throttled by the hub) and reconnect once a
	 * second for up to `enableWaitMs` before giving up to the normal backoff.
	 */
	private async connectEnabling(src: CameraSource, signal: AbortSignal): Promise<boolean> {
		try {
			return await this.consumeAny(src, signal);
		} catch (e) {
			if (signal.aborted || !this.enabler || !needsEnable(e)) throw e;
			let last: unknown = e;
			await this.enabler().catch(() => false);
			const tries = Math.max(1, Math.round(this.opts.enableWaitMs / this.opts.enableRetryMs));
			for (let i = 0; i < tries; i++) {
				await sleep(this.opts.enableRetryMs, signal);
				if (signal.aborted) throw last;
				try {
					return await this.consumeAny(src, signal);
				} catch (e2) {
					if (signal.aborted || !needsEnable(e2)) throw e2;
					last = e2;
				}
			}
			throw last;
		}
	}

	/** Try the source's URLs in order; true when frames flowed before it ended. */
	private async consumeAny(src: CameraSource, signal: AbortSignal): Promise<boolean> {
		let last: unknown;
		for (const url of src.urls) {
			try {
				return await this.consume(url, src.host, signal, src.shareLink, src);
			} catch (e) {
				if (signal.aborted) throw e;
				last = e;
			}
		}
		throw last instanceof CameraError ? last : new CameraError('Could not reach the camera');
	}

	/**
	 * A still picture fetched again every `pollMs` (shared by all viewers, only while the session
	 * is open): JPEG magic bytes required, size capped, unchanged pictures not sent on. A picture
	 * that has not changed for `stallTimeoutMs` (the camera stopped writing) counts as a stall, so
	 * the camera-on is repeated and the fetch retried.
	 */
	private async pollStills(
		url: string,
		host: string,
		signal: AbortSignal,
		src: CameraSource,
		first: Response
	): Promise<boolean> {
		let res = first;
		let prev: Buffer | null = null;
		let changedAt = Date.now();
		let frames = 0;
		for (;;) {
			const jpg = cleanJpeg(
				await readCapped(res, this.opts.maxFrameBytes, this.opts.stallTimeoutMs)
			);
			if (!jpg) throw new CameraError(NOT_A_STILL);
			const now = Date.now();
			if (!prev || !prev.equals(jpg)) {
				prev = jpg;
				changedAt = now;
				frames++;
				this.publish(jpg);
			} else if (now - changedAt > this.opts.stallTimeoutMs) {
				throw new CameraError('Camera stream stopped', { stalled: true });
			} else if (this.latest) {
				this.latest.at = now; // same picture: still current for a snapshot, not sent again
			}
			await sleep(this.opts.pollMs, signal);
			if (signal.aborted) return frames > 0;
			res = await openUpstream(url, host, signal, this.opts, src.shareLink, src.headers);
		}
	}

	private async consume(
		url: string,
		host: string,
		signal: AbortSignal,
		shareLink = false,
		src?: CameraSource
	): Promise<boolean> {
		this.connects++;
		const res = await openUpstream(url, host, signal, this.opts, shareLink, src?.headers);
		const ct = res.headers.get('content-type');
		let frames = 0;
		if (src?.stills) {
			if (isMultipart(ct)) {
				await res.body?.cancel().catch(() => {});
				throw new CameraError(NOT_A_STILL);
			}
			return this.pollStills(url, host, signal, src, res);
		}
		if (isMultipart(ct)) {
			const b = boundaryOf(ct);
			if (!b) throw new CameraError('Camera stream has no boundary');
			const parser = new MjpegParser(b, this.opts.maxFrameBytes);
			const reader = res.body!.getReader();
			let stall: ReturnType<typeof setTimeout> | undefined;
			let stalled = false;
			const arm = () => {
				clearTimeout(stall);
				stall = setTimeout(() => {
					stalled = true;
					void reader.cancel().catch(() => {});
				}, this.opts.stallTimeoutMs);
			};
			arm();
			try {
				for (;;) {
					const { done, value } = await reader.read();
					if (done) break;
					arm();
					for (const f of parser.push(value)) {
						frames++;
						this.publish(f);
					}
					if (parser.error) throw new CameraError(parser.error);
				}
			} catch (e) {
				if (signal.aborted) throw e;
				if (e instanceof CameraError) throw e;
				stalled = true; // network error mid-stream
			} finally {
				clearTimeout(stall);
				void reader.cancel().catch(() => {});
			}
			if (stalled || frames === 0)
				throw new CameraError(frames === 0 ? 'Camera sent no frames' : 'Camera stream stopped', {
					stalled: true
				});
			return true;
		}
		// Plain JPEG: this response is frame one, then poll (throttled, shared by all viewers).
		let jpg = cleanJpeg(await readCapped(res, this.opts.maxFrameBytes, this.opts.stallTimeoutMs));
		for (;;) {
			if (!jpg) throw new CameraError('The camera did not send a JPEG image');
			frames++;
			this.publish(jpg);
			await sleep(this.opts.pollMs, signal);
			if (signal.aborted) return frames > 0;
			const r = await openUpstream(url, host, signal, this.opts, shareLink);
			jpg = cleanJpeg(await readCapped(r, this.opts.maxFrameBytes, this.opts.stallTimeoutMs));
		}
	}
}

/** Sessions per printer. */
export class CameraHub {
	private sessions = new Map<string, CameraSession>();
	private lastEnable = new Map<string, number>();
	readonly opts: HubOptions;
	constructor(opts: Partial<HubOptions> = {}) {
		this.opts = { ...DEFAULT_HUB_OPTIONS, ...opts };
	}

	/**
	 * Wrap a camera-on sender so it runs at most once per `enableThrottleMs` per key (printer),
	 * across sessions and the settings Test. A throttled call returns false without sending.
	 */
	throttledEnabler(
		key: string,
		send: () => Promise<boolean>,
		throttleMs = this.opts.enableThrottleMs
	): CameraEnabler {
		return async () => {
			const now = Date.now();
			const last = this.lastEnable.get(key);
			if (last !== undefined && now - last < throttleMs) return false;
			this.lastEnable.set(key, now);
			try {
				return await send();
			} catch {
				return false;
			}
		};
	}

	/**
	 * `send` makes this an Elegoo printer: the session sends camera-on (throttled) when needed.
	 * `keepAlive` makes it a printer whose camera sleeps: camera-on goes out before the first
	 * fetch and every `everyMs` while the session is open (at most one per `everyMs - 1 s`).
	 */
	session(
		printerId: string,
		resolver: () => Promise<CameraSource | null>,
		send?: () => Promise<boolean>,
		keepAlive?: () => CameraKeepAlive
	): CameraSession {
		let s = this.sessions.get(printerId);
		if (!s) {
			const ka = !send && keepAlive ? keepAlive() : undefined;
			const created: CameraSession = new CameraSession(
				resolver,
				this.opts,
				() => {
					if (this.sessions.get(printerId) === created) this.sessions.delete(printerId);
				},
				send
					? this.throttledEnabler(printerId, send)
					: ka
						? this.throttledEnabler(printerId, ka.send, Math.max(0, ka.everyMs - 1000))
						: undefined,
				ka?.everyMs ?? 0,
				ka?.dispose
			);
			s = created;
			this.sessions.set(printerId, s);
		}
		return s;
	}

	/** The printer's camera settings changed or it was deleted: drop its connection now. */
	invalidate(printerId: string) {
		this.sessions.get(printerId)?.close();
	}

	get size() {
		return this.sessions.size;
	}

	closeAll() {
		for (const s of [...this.sessions.values()]) s.close();
	}
}

let hub: CameraHub | undefined;
export const getCameraHub = (): CameraHub => (hub ??= new CameraHub());

const OUT_BOUNDARY = 'tmtframe';

/**
 * A `multipart/x-mixed-replace` response for one browser. Slow readers skip frames (latest wins);
 * the stream ends when the browser leaves or the camera fails, which closes the viewer's hold.
 */
export function streamResponse(session: CameraSession, requestSignal: AbortSignal): Response {
	const enc = new TextEncoder();
	let pending: Frame | null = null;
	let wake: (() => void) | null = null;
	let ended = false;
	// The watch handle, released exactly once. `end` can run before `watch` has returned its handle
	// (a state callback that ends the stream at once), so a late handle is released on arrival.
	let stop: (() => void) | null = null;
	let released = false;
	const release = () => {
		if (released || !stop) return;
		released = true;
		stop();
	};
	// Listeners on the request signal and on shutdown, both removed when the stream ends (the
	// shutdown signal lives for the whole process: nothing may accumulate on it).
	let unlisten: () => void = () => {};
	const end = (ctl?: ReadableStreamDefaultController<Uint8Array>) => {
		if (ended) return;
		ended = true;
		unlisten();
		release();
		wake?.();
		try {
			ctl?.close();
		} catch {
			/* already closed */
		}
	};
	const body = new ReadableStream<Uint8Array>(
		{
			start(ctl) {
				pending = session.latest;
				const handle = session.watch(
					(f) => {
						if (ended) return;
						pending = f;
						wake?.();
					},
					() => {
						if (session.status === 'error' || session.status === 'idle') end(ctl);
					}
				);
				stop = handle;
				if (ended) {
					release(); // ended before the handle existed
					return;
				}
				// Also ends on server shutdown, so `docker stop` is not held up by an open stream.
				const onAbort = () => end(ctl);
				requestSignal.addEventListener('abort', onAbort, { once: true });
				const offShutdown = onShutdown(onAbort); // runs now if shutdown already began
				unlisten = () => {
					requestSignal.removeEventListener('abort', onAbort);
					offShutdown();
				};
				if (ended)
					unlisten(); // shutdown ran synchronously above, before `unlisten` was set
				else if (requestSignal.aborted) end(ctl);
			},
			async pull(ctl) {
				while (!pending && !ended) await new Promise<void>((r) => (wake = r));
				wake = null;
				if (ended) return;
				const f = pending!;
				pending = null;
				ctl.enqueue(
					Buffer.concat([
						enc.encode(
							`--${OUT_BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${f.data.length}\r\n\r\n`
						),
						f.data,
						enc.encode('\r\n')
					])
				);
			},
			cancel() {
				end();
			}
		},
		{ highWaterMark: 0 }
	);
	return new Response(body, {
		headers: {
			'content-type': `multipart/x-mixed-replace; boundary=${OUT_BOUNDARY}`,
			'cache-control': 'no-store',
			'x-accel-buffering': 'no',
			connection: 'keep-alive'
		}
	});
}
