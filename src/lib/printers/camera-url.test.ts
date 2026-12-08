import { describe, expect, it } from 'vitest';
import { cameraSupported, checkCameraUrl, defaultCameraUrl, resolveCameraUrl } from './camera-url';
import { cleanHost } from './address';

describe('camera URL defaults', () => {
	it('Elegoo SDCP defaults to the MJPEG port on the printer host', () => {
		expect(defaultCameraUrl('elegoo-sdcp', '192.168.1.50')).toBe('http://192.168.1.50:3031/video');
		expect(defaultCameraUrl('elegoo-sdcp', 'printer.lan')).toBe('http://printer.lan:3031/video');
		expect(defaultCameraUrl('elegoo-sdcp', 'fe80::1')).toBe('http://[fe80::1]:3031/video');
	});
	it('other kinds have no fixed default; Bambu is unsupported', () => {
		expect(defaultCameraUrl('moonraker', 'h')).toBeNull();
		expect(defaultCameraUrl('octoprint', 'h')).toBeNull();
		expect(cameraSupported('bambu-lan')).toBe(false);
		expect(cameraSupported('elegoo-sdcp')).toBe(true);
	});
});

describe('same-host guard', () => {
	const ok = (u: string, h: string) => checkCameraUrl(u, h).ok;
	it('accepts http(s) on the printer host, any port, any case', () => {
		expect(ok('http://192.168.1.50:3031/video', '192.168.1.50')).toBe(true);
		expect(ok('https://192.168.1.50/cam', '192.168.1.50')).toBe(true);
		expect(ok('http://Printer.LAN:8080/s', 'printer.lan')).toBe(true);
		expect(ok('http://[fe80::1]:81/s', 'fe80::1')).toBe(true);
		expect(ok('http://printer.lan./s', 'printer.lan')).toBe(true);
	});
	it('accepts a camera-streamer stream with its query string and a snapshot path (Snapmaker U1, paxx12 firmware)', () => {
		const r = checkCameraUrl('http://192.0.2.7/webcam/stream.mjpg?fps=15', '192.0.2.7');
		expect(r.ok && r.url.toString()).toBe('http://192.0.2.7/webcam/stream.mjpg?fps=15');
		expect(ok('http://192.0.2.7/webcam/snapshot.jpg', '192.0.2.7')).toBe(true);
		expect(ok('http://192.0.2.8/webcam/stream.mjpg?fps=15', '192.0.2.7')).toBe(false);
	});
	it('refuses other hosts, schemes, credentials and junk', () => {
		expect(ok('http://192.168.1.51:3031/video', '192.168.1.50')).toBe(false);
		expect(ok('http://169.254.169.254/latest', '192.168.1.50')).toBe(false);
		expect(ok('http://localhost/x', '192.168.1.50')).toBe(false);
		expect(ok('ftp://192.168.1.50/x', '192.168.1.50')).toBe(false);
		expect(ok('file:///etc/passwd', '192.168.1.50')).toBe(false);
		expect(ok('http://user:pw@192.168.1.50/x', '192.168.1.50')).toBe(false);
		expect(ok('http://192.168.1.50.evil.test/x', '192.168.1.50')).toBe(false);
		expect(ok('http://evil.test/@192.168.1.50', '192.168.1.50')).toBe(false);
		expect(ok('not a url', '192.168.1.50')).toBe(false);
		expect(ok('//192.168.1.50/x', '192.168.1.50')).toBe(false);
	});
	it('normalizes hosts', () => {
		expect(cleanHost(' [::1] ')).toBe('::1');
		expect(cleanHost('Host.')).toBe('host');
		expect(cleanHost('Host...')).toBe('host');
	});
	it('uses the same normaliser as the guard: a multi-dot host still matches, a different one does not', () => {
		expect(ok('http://printer.lan./x', 'Printer.LAN..')).toBe(true);
		expect(ok('http://printer.lan./x', 'other.lan')).toBe(false);
	});
	it('resolves relative URLs from a printer API against its host and still guards them', () => {
		expect(
			resolveCameraUrl('/webcam/?action=stream', 'http://10.0.0.5/', '10.0.0.5')?.toString()
		).toBe('http://10.0.0.5/webcam/?action=stream');
		expect(
			resolveCameraUrl('http://10.0.0.5:8080/s', 'http://10.0.0.5/', '10.0.0.5')
		).not.toBeNull();
		expect(resolveCameraUrl('http://evil.test/s', 'http://10.0.0.5/', '10.0.0.5')).toBeNull();
	});
	it('an absolute URL on the printer host is kept on any port (COSMOS: :8080), another host is not', () => {
		const r = (u: string) => resolveCameraUrl(u, 'http://10.0.0.5/', '10.0.0.5')?.toString();
		expect(r('http://10.0.0.5:8080/stream')).toBe('http://10.0.0.5:8080/stream');
		expect(r('http://10.0.0.5:8080/snapshot')).toBe('http://10.0.0.5:8080/snapshot');
		expect(r('http://10.0.0.6:8080/stream')).toBeUndefined();
		expect(r('http://localhost:8080/stream')).toBeUndefined();
	});
	it('the port-relative form means the printer host on that port, not a path', () => {
		const r = (u: string, host = '10.0.0.5', base = 'http://10.0.0.5/') =>
			resolveCameraUrl(u, base, host)?.toString();
		expect(r(':8080/stream')).toBe('http://10.0.0.5:8080/stream');
		expect(r(':8080/snapshot?x=1')).toBe('http://10.0.0.5:8080/snapshot?x=1');
		expect(r(':8080')).toBe('http://10.0.0.5:8080/');
		expect(r(':80/stream')).toBe('http://10.0.0.5/stream');
		expect(r(':8080/stream', 'printer.lan', 'http://printer.lan/')).toBe(
			'http://printer.lan:8080/stream'
		);
		expect(r(':8080/stream', 'fe80::1', 'http://[fe80::1]/')).toBe('http://[fe80::1]:8080/stream');
		// a protocol-relative tail must not move the host
		expect(r(':80//evil/x')).toBeUndefined();
		expect(r(':8080//evil.test/x')).toBeUndefined();
		for (const bad of [':0/stream', ':65536/stream']) expect(r(bad)).toBeUndefined();
		// never on a share link: the link host takes the default port only
		expect(
			resolveCameraUrl(
				':8080/stream',
				'https://shared-testtoken12345678.octoeverywhere.com/',
				'shared-testtoken12345678.octoeverywhere.com'
			)
		).toBeNull();
	});
});
