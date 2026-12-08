/**
 * A Snapmaker U1 on the paxx12 firmware with a camera address typed by the maker: the stream.mjpg
 * address (with its query) is streamed as MJPEG, the snapshot.jpg address is polled as stills.
 * No real printer: `mock-camera.ts` answers camera-streamer's paths.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { CameraHub } from './camera';
import { resolveCameraSource, type CameraTarget } from './camera-source';
import { fakeJpeg, MockCamera } from './mock-camera';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	while (cleanup.length) await cleanup.pop()!();
});

const target = (cameraUrl: string): CameraTarget => ({
	kind: 'moonraker',
	host: '127.0.0.1',
	port: null,
	cameraUrl,
	cameraEnabled: true,
	secrets: { profile: 'snapmaker-u1' }
});

async function rig() {
	const cam = new MockCamera();
	cam.frames = [fakeJpeg('one'), fakeJpeg('two')];
	await cam.start();
	cleanup.push(() => cam.stop());
	const hub = new CameraHub({
		lingerMs: 80,
		pollMs: 30,
		connectTimeoutMs: 500,
		stallTimeoutMs: 400
	});
	cleanup.push(() => hub.closeAll());
	return { cam, hub };
}

async function until<T>(fn: () => T | undefined | false, ms = 4000): Promise<T> {
	const end = Date.now() + ms;
	for (;;) {
		const v = fn();
		if (v) return v;
		if (Date.now() > end) throw new Error('timeout');
		await new Promise((r) => setTimeout(r, 10));
	}
}

describe('typed U1 camera addresses (camera-streamer)', () => {
	it('keeps the stream.mjpg query string and the snapshot.jpg address as typed', async () => {
		const a = await resolveCameraSource(target('http://127.0.0.1/webcam/stream.mjpg?fps=15'));
		expect(a?.origin).toBe('custom');
		expect(a?.urls).toEqual(['http://127.0.0.1/webcam/stream.mjpg?fps=15']);
		expect(a?.stills).toBeUndefined();
		const b = await resolveCameraSource(target('http://127.0.0.1/webcam/snapshot.jpg'));
		expect(b?.urls).toEqual(['http://127.0.0.1/webcam/snapshot.jpg']);
		expect(
			await resolveCameraSource(target('http://192.0.2.9/webcam/stream.mjpg?fps=15'))
		).toBeNull();
	});

	it('streams stream.mjpg?fps=15 as MJPEG through the proxy session', async () => {
		const { cam, hub } = await rig();
		const url = cam.url('/webcam/stream.mjpg?fps=15');
		const s = hub.session('u1', async () => ({ urls: [url], origin: 'custom', host: '127.0.0.1' }));
		const seen: number[] = [];
		const stop = s.watch((f) => seen.push(f.seq));
		await until(() => seen.length >= 3);
		stop();
		expect(cam.hits.filter((h) => h === '/video').length).toBe(1); // one open stream, not polling
		expect(s.latest?.data[0]).toBe(0xff);
	});

	it('handles snapshot.jpg as stills: one picture fetched again and again', async () => {
		const { cam, hub } = await rig();
		const url = cam.url('/webcam/snapshot.jpg');
		const s = hub.session('u1', async () => ({ urls: [url], origin: 'custom', host: '127.0.0.1' }));
		const seen: number[] = [];
		const stop = s.watch((f) => seen.push(f.seq));
		await until(() => seen.length >= 3);
		stop();
		expect(cam.hits.filter((h) => h === '/snapshot').length).toBeGreaterThanOrEqual(3);
		expect(s.latest?.data[0]).toBe(0xff);
	});
});
