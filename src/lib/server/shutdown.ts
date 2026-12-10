/**
 * Graceful shutdown on SIGTERM / SIGINT (`docker stop`).
 *
 * adapter-node already listens for both signals: it closes idle connections, stops accepting new
 * ones, waits for open requests (up to `SHUTDOWN_TIMEOUT`, then drops them) and emits
 * `sveltekit:shutdown` on `process` once the server is closed. What it cannot do is end our
 * long-lived responses, which keep `server.close()` waiting: live-update (SSE) streams and the
 * camera proxy. So this module adds a second listener for the same signals that
 *
 *   1. aborts `shutdownSignal()` and runs the `onShutdown` listeners (streams register one and
 *      remove it on cleanup; do not combine the long-lived signal with `AbortSignal.any`),
 *   2. stops the printer supervisor,
 *   3. arms a hard fallback exit (`HARD_EXIT_MS`, below Docker's 10 s grace),
 *
 * and, on `sveltekit:shutdown` (server closed), waits until the requests still being handled
 * (`trackRequest`, counted by `handle` until it returns its Response) are done, then closes the
 * SQLite database and exits 0. Long-lived streams are not counted once their headers are out.
 * Both listeners run for the same signal; neither replaces the other. The hard exit bounds the wait.
 */

/** Hard fallback: exit even if something still holds the server open (Docker SIGKILLs at 10 s). */
export const HARD_EXIT_MS = 8000;

export interface ShutdownDeps {
	/** Stops background work (printer supervisor). */
	stopBackground: () => void;
	/** Closes the database. */
	closeDb: () => void;
	exit: (code: number) => void;
	log: (msg: string) => void;
	hardExitMs: number;
}

function why(e: unknown): string {
	return e instanceof Error ? e.message : String(e);
}

export class Shutdown {
	private ctl = new AbortController();
	private timer: ReturnType<typeof setTimeout> | undefined;
	private finished = false;
	private inFlight = 0;
	private idleWaiter: (() => void) | undefined;

	constructor(private deps: ShutdownDeps) {}

	/** Replace dependencies (used when the instance was created before the server was ready). */
	configure(deps: Partial<ShutdownDeps>): void {
		this.deps = { ...this.deps, ...deps };
	}

	/** Aborted as soon as shutdown begins; streams end when it fires. */
	get signal(): AbortSignal {
		return this.ctl.signal;
	}

	get started(): boolean {
		return this.ctl.signal.aborted;
	}

	/**
	 * Run `fn` once when shutdown begins (right away if it already did). Returns an idempotent
	 * disposer that removes the listener; call it when the stream ends so nothing accumulates on
	 * the long-lived signal.
	 */
	onShutdown(fn: () => void): () => void {
		const run = () => {
			try {
				fn();
			} catch (e) {
				this.deps.log(`[tmt] shutdown listener failed: ${why(e)}`);
			}
		};
		const signal = this.ctl.signal;
		if (signal.aborted) {
			run();
			return () => {};
		}
		signal.addEventListener('abort', run, { once: true });
		return () => signal.removeEventListener('abort', run);
	}

	/** Count a request in flight; the returned function (idempotent) marks it done. */
	trackRequest(): () => void {
		this.inFlight++;
		let done = false;
		return () => {
			if (done) return;
			done = true;
			this.inFlight--;
			if (this.inFlight === 0) {
				const w = this.idleWaiter;
				this.idleWaiter = undefined;
				w?.();
			}
		};
	}

	get requestsInFlight(): number {
		return this.inFlight;
	}

	/**
	 * The HTTP server is closed: finish now if no request is being handled, else when the last one
	 * ends. The hard exit armed in `begin` still bounds the wait.
	 */
	finishWhenIdle(code = 0): void {
		if (this.inFlight === 0) {
			this.finish(code);
			return;
		}
		this.deps.log(`[tmt] waiting for ${this.inFlight} request(s) to finish`);
		this.idleWaiter = () => this.finish(code);
	}

	/** First signal: end streams, stop background work, arm the hard exit. Idempotent. */
	begin(reason: string): void {
		if (this.started) return;
		this.deps.log(`[tmt] ${reason} received, shutting down`);
		this.ctl.abort();
		try {
			this.deps.stopBackground();
		} catch (e) {
			this.deps.log(`[tmt] stopping background work failed: ${why(e)}`);
		}
		this.timer = setTimeout(() => this.finish(1, 'timed out'), this.deps.hardExitMs);
	}

	/** The HTTP server is closed (or the hard timeout hit): close the database and exit. */
	finish(code: number, how = 'server closed'): void {
		if (this.finished) return;
		this.finished = true;
		if (this.timer) clearTimeout(this.timer);
		try {
			this.deps.closeDb();
		} catch (e) {
			this.deps.log(`[tmt] closing the database failed: ${why(e)}`);
		}
		this.deps.log(`[tmt] shutdown complete (${how})`);
		this.deps.exit(code);
	}
}

const KEY = Symbol.for('tmt.shutdown');
type G = typeof globalThis & { [KEY]?: Shutdown };
const g = globalThis as G;

function instance(): Shutdown {
	return (g[KEY] ??= new Shutdown({
		stopBackground() {},
		closeDb() {},
		exit: (c) => process.exit(c),
		log: () => {},
		hardExitMs: HARD_EXIT_MS
	}));
}

/** Run `fn` once when shutdown begins; the returned disposer removes the listener (idempotent). */
export function onShutdown(fn: () => void): () => void {
	return instance().onShutdown(fn);
}

/** Count a request in flight until the returned function is called (idempotent). */
export function trackRequest(): () => void {
	return instance().trackRequest();
}

/** Aborted once shutdown has begun. Before `installShutdown` it only waits; install reuses this instance. */
export function shutdownSignal(): AbortSignal {
	return instance().signal;
}

const LISTENERS = Symbol.for('tmt.shutdown.listeners');

/**
 * Wire the signal listeners once, at server start. Reuses the instance a stream may already hold
 * a signal from, and installs the process listeners only once (dev/HMR re-runs this).
 */
export function installShutdown(deps: Pick<ShutdownDeps, 'stopBackground' | 'closeDb'>): Shutdown {
	const sd = instance();
	sd.configure({ ...deps, log: (m) => console.log(m) });
	const gl = globalThis as Record<symbol, unknown>;
	if (!gl[LISTENERS]) {
		gl[LISTENERS] = true;
		process.on('SIGTERM', () => instance().begin('SIGTERM'));
		process.on('SIGINT', () => instance().begin('SIGINT'));
		// Emitted by adapter-node after `server.close()` completed.
		(process as NodeJS.EventEmitter).on('sveltekit:shutdown', () => instance().finishWhenIdle(0));
	}
	return sd;
}
