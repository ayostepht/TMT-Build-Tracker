import { getEventListeners } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
	vi.resetModules();
	delete (globalThis as Record<symbol, unknown>)[Symbol.for('tmt.shutdown')];
});

async function load() {
	// A fresh module and a fresh shutdown instance, so the global one is never left aborted.
	vi.resetModules();
	delete (globalThis as Record<symbol, unknown>)[Symbol.for('tmt.shutdown')];
	const sd = await import('./shutdown');
	const ls = await import('./live-stream');
	return { ...sd, ...ls };
}

function opts(signal: AbortSignal, release = () => {}) {
	return { signal, subscribe: () => () => {}, allowed: () => true, release };
}

describe('liveStream shutdown listeners', () => {
	it('does not grow the shutdown signal listeners over many open/close cycles', async () => {
		const { liveStream, shutdownSignal } = await load();
		const before = getEventListeners(shutdownSignal(), 'abort').length;
		let released = 0;
		for (let i = 0; i < 1000; i++) {
			const ac = new AbortController();
			const res = liveStream(opts(ac.signal, () => released++));
			if (i % 2) await res.body!.cancel();
			else ac.abort();
		}
		expect(released).toBe(1000);
		expect(getEventListeners(shutdownSignal(), 'abort').length).toBe(before);
	});

	it('ends open streams when shutdown begins and releases once', async () => {
		const { liveStream, installShutdown } = await load();
		const sd = installShutdown({ stopBackground() {}, closeDb() {} });
		sd.configure({ exit() {}, hardExitMs: 60_000 });
		let released = 0;
		const res = liveStream(opts(new AbortController().signal, () => released++));
		const reader = res.body!.getReader();
		await reader.read(); // connected comment
		sd.begin('test');
		expect((await reader.read()).done).toBe(true);
		expect(released).toBe(1);
		sd.finish(0);
	});

	it('closes at once when shutdown already began, or the request is already aborted', async () => {
		const { liveStream, installShutdown, shutdownSignal } = await load();
		const ac = new AbortController();
		ac.abort();
		let released = 0;
		liveStream(opts(ac.signal, () => released++));
		expect(released).toBe(1);

		const sd = installShutdown({ stopBackground() {}, closeDb() {} });
		sd.configure({ exit() {}, hardExitMs: 60_000 });
		sd.begin('test');
		const res = liveStream(opts(new AbortController().signal, () => released++));
		expect(released).toBe(2);
		expect((await res.body!.getReader().read()).done).toBe(true);
		expect(getEventListeners(shutdownSignal(), 'abort').length).toBe(0);
		sd.finish(0);
	});
});

describe('liveStream subscribe ordering', () => {
	it('releases the subscription once when the callback ends the stream during subscribe', async () => {
		const { liveStream, shutdownSignal } = await load();
		const ac = new AbortController();
		let unsubs = 0;
		let released = 0;
		const res = liveStream({
			signal: ac.signal,
			subscribe: (fn: (e: number) => void) => {
				fn(1); // not allowed: closes before the handle exists
				fn(2); // must not enqueue after close
				return () => unsubs++;
			},
			allowed: () => false,
			release: () => released++
		});
		expect(unsubs).toBe(1);
		expect(released).toBe(1);
		const r = res.body!.getReader();
		expect((await r.read()).done).toBe(true);
		expect(getEventListeners(ac.signal, 'abort').length).toBe(0);
		expect(getEventListeners(shutdownSignal(), 'abort').length).toBe(0);
	});

	it('releases the subscription once when the request aborts during subscribe', async () => {
		const { liveStream } = await load();
		const ac = new AbortController();
		let unsubs = 0;
		let released = 0;
		const res = liveStream({
			signal: ac.signal,
			subscribe: () => {
				ac.abort();
				return () => unsubs++;
			},
			allowed: () => true,
			release: () => released++
		});
		expect(unsubs).toBe(1);
		expect(released).toBe(1);
		expect((await res.body!.getReader().read()).done).toBe(true);
		ac.abort();
		expect(unsubs).toBe(1);
	});

	it('delivers an immediate event and releases once on a later cancel', async () => {
		const { liveStream } = await load();
		let unsubs = 0;
		let released = 0;
		const res = liveStream({
			signal: new AbortController().signal,
			subscribe: (fn: (e: string) => void) => {
				fn('now');
				return () => unsubs++;
			},
			allowed: () => true,
			release: () => released++
		});
		const r = res.body!.getReader();
		const first = new TextDecoder().decode((await r.read()).value);
		expect(first).toContain('data: "now"');
		await r.cancel();
		await r.cancel();
		expect(unsubs).toBe(1);
		expect(released).toBe(1);
	});
});
