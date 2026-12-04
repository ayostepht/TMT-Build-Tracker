/**
 * Snapmaker U1 stock camera: the wake (`camera.start_monitor`, the one allowed Moonraker write),
 * the stills source and hub path, and hostile answers. No real printer: `mock-moonraker.ts`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
	cameraWakeFrame,
	MOONRAKER_WRITE_METHODS,
	moonrakerWriteFrame,
	MonitorWaker,
	wakeOnce
} from './adapters/moonraker-camera';
import { CameraHub, CameraError, grabFrame, type CameraKeepAlive } from './camera';
import { resolveCameraSource, U1_STILL_PATH, type CameraTarget } from './camera-source';
import { MockMoonraker, STILL_PATH } from './mock-moonraker';
import type { PrinterConfig } from './types';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	while (cleanup.length) await cleanup.pop()!();
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(fn: () => T | undefined | false, ms = 5000): Promise<T> {
	const t0 = Date.now();
	for (;;) {
		const v = fn();
		if (v) return v;
		if (Date.now() - t0 > ms) throw new Error('timeout');
		await sleep(10);
	}
}

async function rig(configure: (m: MockMoonraker) => void = () => {}) {
	const mock = new MockMoonraker();
	configure(mock);
	await mock.start();
	cleanup.push(() => mock.stop());
	const secrets: Record<string, string> = { profile: 'snapmaker-u1' };
	if (mock.apiKey) secrets.apiKey = mock.apiKey;
	const cfg: PrinterConfig = {
		id: 'p1',
		kind: 'moonraker',
		host: '127.0.0.1',
		port: mock.port,
		secrets
	};
	const target: CameraTarget = {
		kind: 'moonraker',
		host: '127.0.0.1',
		port: mock.port,
		cameraUrl: null,
		cameraEnabled: true,
		secrets
	};
	return { mock, cfg, target };
}

const hubOpts = {
	connectTimeoutMs: 800,
	stallTimeoutMs: 1500,
	pollMs: 40,
	lingerMs: 80,
	backoffBaseMs: 30,
	backoffMaxMs: 80,
	enableRetryMs: 50,
	enableWaitMs: 600
};

function keepAlive(waker: MonitorWaker, everyMs = 150): () => CameraKeepAlive {
	return () => ({ send: () => waker.wake(), everyMs, dispose: () => waker.close() });
}

describe('Moonraker write allowlist', () => {
	it('the only write method is camera.start_monitor with the one fixed parameter set', () => {
		expect([...MOONRAKER_WRITE_METHODS]).toEqual(['camera.start_monitor']);
		expect(JSON.parse(cameraWakeFrame(7))).toEqual({
			jsonrpc: '2.0',
			method: 'camera.start_monitor',
			params: { domain: 'lan', interval: 0, req_id: 7 },
			id: 7
		});
	});

	it('every other method is refused (control, gcode, stop, reads)', () => {
		const others = [
			'camera.stop_monitor',
			'printer.gcode.script',
			'printer.print.start',
			'printer.print.pause',
			'printer.print.resume',
			'printer.print.cancel',
			'printer.emergency_stop',
			'printer.restart',
			'printer.firmware_restart',
			'machine.reboot',
			'machine.shutdown',
			'server.restart',
			'server.files.delete_file',
			'printer.objects.subscribe',
			'printer.objects.list',
			'server.info',
			'CAMERA.START_MONITOR',
			'camera.start_monitor ',
			''
		];
		for (const m of others) {
			expect(() => moonrakerWriteFrame(m, { domain: 'lan', interval: 0, req_id: 1 }, 1), m).toThrow(
				/not allowed/
			);
			expect(() => moonrakerWriteFrame(m, { script: 'G28' }, 1), m).toThrow();
		}
	});

	it('the parameters are exact', () => {
		const bad: unknown[] = [
			{},
			{ domain: 'lan', interval: 0 },
			{ domain: 'wan', interval: 0, req_id: 1 },
			{ domain: 'lan', interval: 1, req_id: 1 },
			{ domain: 'lan', interval: 0, req_id: 2 },
			{ domain: 'lan', interval: 0, req_id: 1, script: 'G28' },
			{ interval: 0, domain: 'lan', req_id: 1 },
			null,
			'x'
		];
		for (const p of bad) expect(() => moonrakerWriteFrame('camera.start_monitor', p, 1)).toThrow();
		for (const id of [0, -1, 1.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2])
			expect(() => cameraWakeFrame(id)).toThrow();
	});
});

describe('camera source for a stock U1', () => {
	it('an empty webcam list gives the stills source on the answering port', async () => {
		const { target, mock } = await rig();
		const src = await resolveCameraSource(target);
		expect(src).toMatchObject({ origin: 'snapmaker-u1', stills: true, host: '127.0.0.1' });
		expect(src!.urls).toEqual([`http://127.0.0.1:${mock.port}${U1_STILL_PATH}`]);
		expect(U1_STILL_PATH).toBe(STILL_PATH);
		expect(src!.headers).toBeUndefined();
	});

	it('a failing webcam list still falls back to the stills (every port offered)', async () => {
		const { target } = await rig((m) => (m.webcams = null));
		const src = await resolveCameraSource(target);
		expect(src?.origin).toBe('snapmaker-u1');
		expect(src!.urls).toHaveLength(1); // a typed port: only that one
	});

	it('a listed webcam (custom firmware) wins', async () => {
		const { target } = await rig(
			(m) => (m.webcams = [{ enabled: true, stream_url: '/webcam/?action=stream' }])
		);
		const src = await resolveCameraSource(target);
		expect(src?.origin).toBe('moonraker');
		expect(src?.stills).toBeUndefined();
	});

	it('a custom camera address wins, and generic Klipper gets no stills', async () => {
		const { target, mock } = await rig();
		const custom = await resolveCameraSource({
			...target,
			cameraUrl: `http://127.0.0.1:${mock.port}/cam`
		});
		expect(custom?.origin).toBe('custom');
		const klipper = await resolveCameraSource({ ...target, secrets: {} });
		expect(klipper).toBeNull();
	});

	it('an API key travels as a header on the source, never in a URL', async () => {
		const { target } = await rig((m) => (m.apiKey = 'abcdefghijklmnopqrstuvwxyz0123456789'));
		const src = await resolveCameraSource(target);
		expect(src?.headers).toEqual({ 'X-Api-Key': 'abcdefghijklmnopqrstuvwxyz0123456789' });
		expect(JSON.stringify(src!.urls)).not.toContain('abcdefgh');
	});

	it('camera off: no source', async () => {
		const { target } = await rig();
		expect(await resolveCameraSource({ ...target, cameraEnabled: false })).toBeNull();
	});
});

describe('the wake', () => {
	it('sends exactly the one frame, over a socket of its own', async () => {
		const { mock, cfg } = await rig();
		const w = new MonitorWaker(cfg);
		cleanup.push(() => w.close());
		expect(await w.wake()).toBe(true);
		expect(mock.frames).toHaveLength(1);
		expect(mock.frames[0]).toMatchObject({
			jsonrpc: '2.0',
			method: 'camera.start_monitor',
			params: { domain: 'lan', interval: 0, req_id: mock.frames[0].id }
		});
		expect(mock.awake).toBe(true);
		// the second wake reuses the open socket
		expect(await w.wake()).toBe(true);
		expect(mock.connections).toBe(1);
		expect(mock.frames.every((f) => f.method === 'camera.start_monitor')).toBe(true);
	});

	it('trades the API key for a one-shot token; the key is not on the socket URL', async () => {
		const key = 'abcdefghijklmnopqrstuvwxyz0123456789';
		const { mock, cfg } = await rig((m) => (m.apiKey = key));
		expect(await wakeOnce(cfg, {}, 50)).toBe(true);
		expect(mock.httpHits.map((h) => h.path)).toContain('/access/oneshot_token');
		expect(mock.wakes).toHaveLength(1);
	});

	it('only a U1 profile on a LAN address is ever woken', async () => {
		const { mock, cfg } = await rig();
		for (const c of [
			{ ...cfg, secrets: {} },
			{ ...cfg, kind: 'octoprint' as const },
			{
				...cfg,
				secrets: {
					profile: 'snapmaker-u1',
					shareLink: 'https://shared-testtoken12345678.octoeverywhere.com'
				}
			},
			{ ...cfg, host: 'octoeverywhere' }
		]) {
			const w = new MonitorWaker(c);
			expect(await w.wake()).toBe(false);
			w.close();
		}
		expect(mock.connections).toBe(0);
	});

	it.each(['not-found', 'error'] as const)(
		'an error reply (%s) is a quiet false and not retried at once',
		async (reply) => {
			const { mock, cfg } = await rig((m) => (m.wakeReply = reply));
			const w = new MonitorWaker(cfg, { refusedMs: 400 });
			cleanup.push(() => w.close());
			expect(await w.wake()).toBe(false);
			for (let i = 0; i < 20; i++) expect(await w.wake()).toBe(false);
			expect(mock.wakes).toHaveLength(1); // nothing sent while it is held off
			await sleep(450);
			expect(await w.wake()).toBe(false);
			expect(mock.wakes).toHaveLength(2);
		}
	);

	it('no answer within the wait counts as sent', async () => {
		const { cfg } = await rig((m) => (m.wakeReply = 'silent'));
		const w = new MonitorWaker(cfg, { replyTimeoutMs: 100 });
		cleanup.push(() => w.close());
		expect(await w.wake()).toBe(true);
	});

	it('a flood of replies or an oversize one drops the socket, no exception', async () => {
		for (const reply of ['flood', 'huge', 'binary'] as const) {
			const { mock, cfg } = await rig((m) => (m.wakeReply = reply));
			const w = new MonitorWaker(cfg, { replyTimeoutMs: 200, failBaseMs: 30 });
			cleanup.push(() => w.close());
			await expect(w.wake()).resolves.toBeTypeOf('boolean');
			await sleep(100);
			expect(mock.wakes.length).toBe(1);
			w.close();
		}
	});

	it('nothing listens: false, with a backoff, never an exception', async () => {
		const { cfg, mock } = await rig();
		await mock.stop();
		const w = new MonitorWaker({ ...cfg }, { openTimeoutMs: 300, failBaseMs: 500 });
		expect(await w.wake()).toBe(false);
		expect(await w.wake()).toBe(false); // held off, instant
		w.close();
	});

	it('a socket that never finishes the handshake times out', async () => {
		const { createServer } = await import('node:net');
		const held = new Set<import('node:net').Socket>();
		const srv = createServer((c) => held.add(c)); // accepts, says nothing
		await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
		cleanup.push(
			() =>
				new Promise((r) => {
					for (const c of held) c.destroy();
					srv.close(() => r(null));
				})
		);
		const port = (srv.address() as { port: number }).port;
		const w = new MonitorWaker(
			{ id: 'p', kind: 'moonraker', host: '127.0.0.1', port, secrets: { profile: 'snapmaker-u1' } },
			{ openTimeoutMs: 200 }
		);
		const t0 = Date.now();
		expect(await w.wake()).toBe(false);
		expect(Date.now() - t0).toBeLessThan(3000);
		w.close();
	});
});

describe('stills through the hub', () => {
	it('wakes before the first fetch, retries the 404 and delivers pictures', async () => {
		const { mock, cfg, target } = await rig((m) => (m.frameMs = 60));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub(hubOpts);
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg);
		const s = hub.session('p1', async () => src, undefined, keepAlive(w));
		const seen = new Set<number>();
		const stop = s.watch((f) => seen.add(f.seq));
		await until(() => seen.size >= 3);
		expect(s.status).toBe('live');
		expect(mock.wakes.length).toBeGreaterThanOrEqual(1);
		// the wake went out before any picture was asked for
		expect(mock.events[0]).toBe('wake');
		expect(mock.events).toContain('still');
		expect(s.latest!.data[0]).toBe(0xff);
		stop();
	});

	it('keeps waking while watched and stops everything after the last viewer', async () => {
		const { mock, cfg, target } = await rig((m) => (m.awakeMs = 400));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub(hubOpts);
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg);
		const s = hub.session('p1', async () => src, undefined, keepAlive(w, 150));
		const stop = s.watch(() => {});
		await until(() => s.latest);
		await sleep(1200); // far longer than one awake window: only the repeats keep it alive
		expect(mock.wakes.length).toBeGreaterThanOrEqual(4);
		expect(s.status).toBe('live');
		const f = s.latest!;
		await sleep(100);
		expect(s.latest!.seq).toBeGreaterThanOrEqual(f.seq);
		stop();
		await until(() => hub.size === 0); // linger passed: closed
		const wakes = mock.wakes.length;
		const hits = mock.httpHits.length;
		await sleep(600);
		expect(mock.wakes.length).toBe(wakes);
		expect(mock.httpHits.length).toBe(hits);
	});

	it('unchanged pictures are not sent on; a frozen camera ends as a stall', async () => {
		const { cfg, target } = await rig((m) => (m.stillMode = 'frozen'));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub({ ...hubOpts, stallTimeoutMs: 300 });
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg);
		const s = hub.session('p1', async () => src, undefined, keepAlive(w));
		let n = 0;
		const stop = s.watch(() => n++);
		await until(() => s.latest);
		await sleep(250);
		expect(n).toBe(1); // one picture, repeats skipped
		await until(() => s.status === 'error' || s.connects >= 2, 3000);
		stop();
	});

	it('a camera that refuses the wake ends as "camera unavailable", without a loop', async () => {
		const { mock, cfg, target } = await rig((m) => (m.wakeReply = 'not-found'));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub({ ...hubOpts, enableWaitMs: 300 });
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg, { refusedMs: 5000 });
		const s = hub.session('p1', async () => src, undefined, keepAlive(w, 100));
		const stop = s.watch(() => {});
		await until(() => s.status === 'error');
		expect(s.lastError).toMatch(/Camera answered 404/);
		await sleep(600);
		expect(mock.wakes).toHaveLength(1); // held off: one try, not a loop
		expect(s.latest).toBeNull();
		await expect(s.snapshot()).rejects.toBeInstanceOf(CameraError);
		stop();
	});

	it('the camera going to sleep mid-watch is woken again', async () => {
		const { mock, cfg, target } = await rig((m) => (m.awakeMs = 5000));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub(hubOpts);
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg);
		const s = hub.session('p1', async () => src, undefined, keepAlive(w, 200));
		const stop = s.watch(() => {});
		await until(() => s.latest);
		const seq = s.latest!.seq;
		mock.sleep(); // printer timeout
		await until(() => s.latest!.seq > seq, 4000);
		expect(mock.wakes.length).toBeGreaterThanOrEqual(2);
		stop();
	});

	it('the API key is sent as a header on the picture fetch', async () => {
		const key = 'abcdefghijklmnopqrstuvwxyz0123456789';
		const { mock, cfg, target } = await rig((m) => (m.apiKey = key));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub(hubOpts);
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg);
		const s = hub.session('p1', async () => src, undefined, keepAlive(w));
		const f = await s.snapshot();
		expect(f.data[0]).toBe(0xff);
		const still = mock.httpHits.filter((h) => h.path === STILL_PATH);
		expect(still.length).toBeGreaterThan(0);
		expect(still.every((h) => h.key === key)).toBe(true);
	});
});

describe('hostile pictures', () => {
	async function viewer(mode: MockMoonraker['stillMode'], extra: Record<string, number> = {}) {
		const { cfg, target } = await rig((m) => (m.stillMode = mode));
		const src = (await resolveCameraSource(target))!;
		const hub = new CameraHub({
			...hubOpts,
			stallTimeoutMs: 400,
			maxFrameBytes: 200_000,
			...extra
		});
		cleanup.push(() => hub.closeAll());
		const w = new MonitorWaker(cfg);
		const s = hub.session('p1', async () => src, undefined, keepAlive(w));
		const stop = s.watch(() => {});
		cleanup.push(stop);
		return s;
	}

	it.each(['png', 'html', 'multipart', 'redirect', 'oversize', 'endless', 'drip'] as const)(
		'%s never becomes a picture',
		async (mode) => {
			const s = await viewer(mode);
			await until(() => s.status === 'error', 6000);
			expect(s.latest).toBeNull();
			expect(s.lastError).toBeTruthy();
			// whatever it says, it names no secret
			expect(s.lastError).not.toMatch(/X-Api-Key|token|tok-/i);
		}
	);

	it('the test button path: wake, then one still', async () => {
		const { mock, cfg, target } = await rig();
		const src = (await resolveCameraSource(target))!;
		const jpg = await grabFrame(src, { ...hubOpts, enableThrottleMs: 0 }, () =>
			wakeOnce(cfg, {}, 50)
		);
		expect(jpg[0]).toBe(0xff);
		expect(jpg[1]).toBe(0xd8);
		expect(mock.wakes).toHaveLength(1);
	});

	it('the test button without a wake (404) fails with a plain message', async () => {
		const { target } = await rig();
		const src = (await resolveCameraSource(target))!;
		await expect(grabFrame(src, { ...hubOpts, enableWaitMs: 100 })).rejects.toBeInstanceOf(
			CameraError
		);
	});
});
