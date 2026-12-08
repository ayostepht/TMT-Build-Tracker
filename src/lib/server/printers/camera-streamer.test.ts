/**
 * Moonraker webcams served by camera-streamer (the paxx12 Snapmaker U1 firmware): the webcam
 * list names a WebRTC player page, which is not an image stream, so the sibling `stream.mjpg`
 * is offered instead. No real printer: `mock-moonraker.ts`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { resolveCameraSource, type CameraTarget } from './camera-source';
import { MockMoonraker } from './mock-moonraker';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	while (cleanup.length) await cleanup.pop()!();
});

const cam = (over: Record<string, unknown> = {}) => ({
	name: 'case',
	enabled: true,
	service: 'webrtc-camerastreamer',
	stream_url: '/webcam/webrtc',
	snapshot_url: '/webcam/snapshot.jpg',
	target_fps: 15,
	...over
});

async function urlsFor(webcams: unknown[]) {
	const mock = new MockMoonraker();
	mock.webcams = webcams;
	await mock.start();
	cleanup.push(() => mock.stop());
	const secrets = { profile: 'snapmaker-u1' };
	const target: CameraTarget = {
		kind: 'moonraker',
		host: '127.0.0.1',
		port: mock.port,
		cameraUrl: null,
		cameraEnabled: true,
		secrets
	};
	return { src: await resolveCameraSource(target), o: 'http://127.0.0.1' }; // relative urls resolve against the host (port 80), as before
}

describe('camera-streamer webcam', () => {
	it('offers the sibling stream.mjpg (bounded fps) before the snapshot, never the player', async () => {
		const { src, o } = await urlsFor([cam()]);
		expect(src?.origin).toBe('moonraker');
		expect(src?.stills).toBeUndefined();
		expect(src?.urls).toEqual([`${o}/webcam/stream.mjpg?fps=15`, `${o}/webcam/snapshot.jpg`]);
	});

	it('caps the fps hint, and omits it without a target_fps', async () => {
		expect((await urlsFor([cam({ target_fps: 60 })])).src?.urls[0]).toContain('?fps=15');
		const { src, o } = await urlsFor([cam({ target_fps: undefined })]);
		expect(src?.urls[0]).toBe(`${o}/webcam/stream.mjpg`);
	});

	it('recognises a /webrtc path without a service, and drops the player query', async () => {
		const { src, o } = await urlsFor([cam({ service: undefined, stream_url: '/cam/webrtc?x=1' })]);
		expect(src?.urls[0]).toBe(`${o}/cam/stream.mjpg?fps=15`);
	});

	it('drops other non-MJPEG streams and keeps the snapshot', async () => {
		for (const stream_url of ['/webcam/stream.h264', '/hls/index.m3u8']) {
			const { src, o } = await urlsFor([cam({ service: 'hlsstream', stream_url })]);
			expect(src?.urls).toEqual([`${o}/webcam/snapshot.jpg`]);
		}
		const go = await urlsFor([cam({ service: 'webrtc-go2rtc', stream_url: '/go2rtc/webrtc' })]);
		expect(go.src?.urls).toEqual([`${go.o}/webcam/snapshot.jpg`]);
	});

	it('a foreign host in the player url yields no derived stream', async () => {
		const { src, o } = await urlsFor([cam({ stream_url: 'http://10.9.9.9/webcam/webrtc' })]);
		expect(src?.urls).toEqual([`${o}/webcam/snapshot.jpg`]);
	});

	it('through a shared link the sibling stays on the link host', async () => {
		const link = 'https://shared-testtoken12345678.octoeverywhere.com';
		const fetchFn = (async () =>
			new Response(JSON.stringify({ result: { webcams: [cam()] } }))) as unknown as typeof fetch;
		const src = await resolveCameraSource(
			{
				kind: 'moonraker',
				host: 'octoeverywhere',
				port: null,
				cameraUrl: null,
				cameraEnabled: true,
				secrets: { shareLink: link }
			},
			{ fetchFn }
		);
		expect(src?.shareLink).toBe(true);
		expect(src?.urls).toEqual([`${link}/webcam/stream.mjpg?fps=15`, `${link}/webcam/snapshot.jpg`]);
	});

	it('plain MJPEG streams are untouched', async () => {
		const { src, o } = await urlsFor([
			cam({ service: 'mjpegstreamer', stream_url: '/webcam/?action=stream' })
		]);
		expect(src?.urls).toEqual([`${o}/webcam/?action=stream`, `${o}/webcam/snapshot.jpg`]);
	});
});
