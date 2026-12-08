import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installShutdown, Shutdown, shutdownSignal, type ShutdownDeps } from './shutdown';

function make(over: Partial<ShutdownDeps> = {}) {
	const deps = {
		stopBackground: vi.fn(),
		closeDb: vi.fn(),
		exit: vi.fn(),
		log: vi.fn(),
		hardExitMs: 8000,
		...over
	};
	return { sd: new Shutdown(deps), deps };
}

describe('Shutdown', () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it('aborts the signal and stops background work once', () => {
		const { sd, deps } = make();
		expect(sd.signal.aborted).toBe(false);
		sd.begin('SIGTERM');
		sd.begin('SIGINT');
		expect(sd.signal.aborted).toBe(true);
		expect(deps.stopBackground).toHaveBeenCalledTimes(1);
		expect(deps.exit).not.toHaveBeenCalled();
	});

	it('closes the database and exits 0 when the server has closed', () => {
		const { sd, deps } = make();
		sd.begin('SIGTERM');
		sd.finish(0);
		sd.finish(0);
		expect(deps.closeDb).toHaveBeenCalledTimes(1);
		expect(deps.exit).toHaveBeenCalledTimes(1);
		expect(deps.exit).toHaveBeenCalledWith(0);
		vi.advanceTimersByTime(20_000);
		expect(deps.exit).toHaveBeenCalledTimes(1);
	});

	it('exits 1 at the hard timeout, still closing the database', () => {
		const { sd, deps } = make();
		sd.begin('SIGTERM');
		vi.advanceTimersByTime(7999);
		expect(deps.exit).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(deps.closeDb).toHaveBeenCalledTimes(1);
		expect(deps.exit).toHaveBeenCalledTimes(1);
		expect(deps.exit).toHaveBeenCalledWith(1);
	});

	it('still exits when stopping or closing throws', () => {
		const { sd, deps } = make({
			stopBackground: vi.fn(() => {
				throw new Error('boom');
			}),
			closeDb: vi.fn(() => {
				throw new Error('locked');
			})
		});
		sd.begin('SIGTERM');
		sd.finish(0);
		expect(deps.exit).toHaveBeenCalledWith(0);
	});

	it('a signal obtained before install is the one install aborts, and listeners install once', () => {
		const before = shutdownSignal();
		const stop = vi.fn();
		const closeDb = vi.fn();
		const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
		const count = () => process.listenerCount('SIGTERM');
		const n0 = count();
		const sd = installShutdown({ stopBackground: stop, closeDb });
		installShutdown({ stopBackground: stop, closeDb });
		expect(count()).toBe(n0 + 1);
		expect(sd.signal).toBe(before);
		sd.begin('SIGTERM');
		expect(before.aborted).toBe(true);
		expect(stop).toHaveBeenCalledTimes(1);
		sd.finish(0);
		expect(closeDb).toHaveBeenCalledTimes(1);
		exit.mockRestore();
	});
});
