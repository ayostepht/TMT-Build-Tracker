import { isObj } from '#lib/domain/guards.ts';
/**
 * Where a printer's camera is: the team's override, the printer type's default, or what the
 * printer itself reports (Moonraker webcam list, OctoPrint settings). Every URL that comes out
 * has passed the SSRF guard: http(s) only, same host as the printer (and the connection itself
 * only ever goes to a validated local address, or the shared link's validated public one, see
 * `outbound.ts`).
 */
import {
	cameraSupported,
	checkCameraUrl,
	defaultCameraUrl,
	resolveCameraUrl
} from '#lib/printers/camera-url.ts';
import {
	SHARE_LINK_HOST_PLACEHOLDER,
	shareLinkCameraUrl,
	shareLinkFor,
	shareLinkUrl
} from '#lib/printers/share-link.ts';
import type { PrinterKind } from '#lib/printers/status.ts';
import type { printers } from '../db/schema';
import { defaultPorts, moonrakerProfile, SNAPMAKER_U1 } from '#lib/printers/moonraker-profile.ts';
import { assertOutboundAllowed, guardedFetch, isRedirect, readJsonCapped } from './outbound';
import { decryptSecrets } from './secrets';

export type CameraOrigin = 'custom' | 'default' | 'moonraker' | 'octoprint' | 'snapmaker-u1';

/** Moonraker's file root `camera`: the stock Snapmaker U1 writes its latest picture here while awake. */
export const U1_STILL_PATH = '/server/files/camera/monitor.jpg';

export interface CameraSource {
	/** Candidates in order of preference (stream before snapshot); the first that works is used. */
	urls: string[];
	origin: CameraOrigin;
	/** The printer's host: redirects and every request are held to it. */
	host: string;
	/** Built from an OctoEverywhere link: the only source allowed to reach a share host. */
	shareLink?: boolean;
	/**
	 * A single picture fetched again about once a second (the U1's `monitor.jpg`), not a stream:
	 * a multipart answer and anything that is not a JPEG are refused.
	 */
	stills?: boolean;
	/** Request headers the printer's API needs (Moonraker `X-Api-Key`). Never leaves the server. */
	headers?: Record<string, string>;
}

export interface CameraTarget {
	kind: PrinterKind;
	host: string;
	port: number | null;
	cameraUrl: string | null;
	cameraEnabled: boolean;
	secrets: Record<string, string>;
}

export function toCameraTarget(r: typeof printers.$inferSelect): CameraTarget {
	return {
		kind: r.kind as PrinterKind,
		host: r.host,
		port: r.port,
		cameraUrl: r.cameraUrl,
		cameraEnabled: r.cameraEnabled,
		secrets: decryptSecrets(r.secretEnc)
	};
}

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

/** Most camera URLs / webcam entries kept from what a remote Moonraker or OctoPrint reports. */
export const MAX_CAMERA_URLS = 4;
/** Longest remote camera URL kept (the same cap as a saved custom address). */
const MAX_CAMERA_URL_LENGTH = 500;

const hostPart = (h: string) => (h.includes(':') && !h.startsWith('[') ? `[${h}]` : h);

/** GET JSON from the printer's own API; never follows redirects, short timeout. */
async function getJson(
	url: string,
	headers: Record<string, string>,
	fetchFn: typeof fetch,
	timeoutMs: number,
	shareLink = false
): Promise<unknown> {
	const res = await fetchFn(url, {
		headers,
		redirect: 'manual',
		signal: AbortSignal.timeout(timeoutMs),
		...(shareLink ? { allowShareLink: true } : {})
	} as RequestInit);
	if (isRedirect(res.status)) throw new Error('redirect');
	if (!res.ok) throw new Error(`status ${res.status}`);
	return readJsonCapped(res);
}

export interface ResolveOptions {
	fetchFn?: typeof fetch;
	apiTimeoutMs?: number;
}

/** The camera for a printer, or null when it has none (off, unsupported, nothing reported). */
export async function resolveCameraSource(
	t: CameraTarget,
	opts: ResolveOptions = {}
): Promise<CameraSource | null> {
	if (!t.cameraEnabled || !cameraSupported(t.kind)) return null;
	const link = shareLinkFor(t.kind, t.secrets);
	assertOutboundAllowed({ allowShareLink: !!link }); // public mode: only a link printer goes on
	const fetchFn = opts.fetchFn ?? guardedFetch;
	const timeout = opts.apiTimeoutMs ?? 5000;
	// Through an OctoEverywhere shared link every request and redirect is pinned to the link's
	// host (a custom address is ignored): Elegoo's stream is the link's /video; Moonraker's and
	// OctoPrint's come from the printer's own API, and only same-host (relative) URLs survive.
	if (link) {
		if (t.kind === 'elegoo-sdcp') {
			const c = checkCameraUrl(shareLinkCameraUrl(link.origin), link.host);
			return c.ok
				? { urls: [c.url.toString()], origin: 'default', host: link.host, shareLink: true }
				: null;
		}
		const listed = await listedCameras(t, link.origin, link.host, fetchFn, timeout, true);
		return listed ? { ...listed, shareLink: true } : null;
	}
	const host = t.host;
	if (host === SHARE_LINK_HOST_PLACEHOLDER) return null; // link missing: never dial the placeholder
	if (t.cameraUrl) {
		const c = checkCameraUrl(t.cameraUrl, host);
		return c.ok ? { urls: [c.url.toString()], origin: 'custom', host } : null;
	}
	if (t.kind === 'elegoo-sdcp') {
		const d = defaultCameraUrl(t.kind, host);
		return d ? { urls: [d], origin: 'default', host } : null;
	}
	// A U1 with no typed port answers on 80, maybe also on 7125: ask each in turn.
	const profile = moonrakerProfile(t.kind, t.secrets);
	const ports = t.port ? [t.port] : t.kind === 'moonraker' ? defaultPorts(profile) : [80];
	const answered: number[] = [];
	for (const port of ports) {
		const reached = { ok: false };
		const found = await listedCameras(
			t,
			`http://${hostPart(host)}:${port}`,
			host,
			fetchFn,
			timeout,
			false,
			reached
		);
		if (found) return found;
		if (reached.ok) answered.push(port);
	}
	// Stock Snapmaker U1: no webcam is listed, but its camera writes a picture to a file once it
	// is woken (`adapters/moonraker-camera.ts`). Use the port that answered, else offer each.
	if (profile === SNAPMAKER_U1) {
		const use = answered.length ? answered.slice(0, 1) : ports;
		return {
			urls: use.map((p) => `http://${hostPart(host)}:${p}${U1_STILL_PATH}`),
			origin: 'snapmaker-u1',
			host,
			stills: true,
			...(t.secrets.apiKey ? { headers: { 'X-Api-Key': t.secrets.apiKey } } : {})
		};
	}
	return null;
}

/** Newest fps a derived camera-streamer MJPEG url asks for: bounds what the hub fans out. */
const MAX_STREAM_FPS = 15;
const WEBRTC_PATH = /\/webrtc\/?$/i;
/** Streams a browser-less proxy cannot read as MJPEG: players, H.264, HLS, WebRTC. */
const NOT_MJPEG_PATH = /(\/webrtc|\/hls|\/whep|\.h264|\.m3u8|\.mp4|\.webm|\.ts)\/?$/i;

/**
 * The stream address(es) to offer for one Moonraker webcam entry, before its snapshot. A
 * camera-streamer webcam (paxx12 U1 firmware) lists its WebRTC player page, which is not an
 * image stream: its sibling `stream.mjpg` is offered instead (with a bounded `?fps=` hint
 * from `target_fps`). Any other non-MJPEG stream (h264, HLS, go2rtc WebRTC) is dropped, so
 * the snapshot is used. Relative-path based, so it also works through a shared link.
 */
function moonrakerStreamUrls(
	cam: Record<string, unknown>,
	pick: (...cands: unknown[]) => string[]
): unknown[] {
	const raw = str(cam.stream_url);
	if (!raw) return [];
	const service = (str(cam.service) ?? '').toLowerCase();
	const [path] = raw.split(/[?#]/);
	if (
		service === 'webrtc-camerastreamer' ||
		(WEBRTC_PATH.test(path) && !service.includes('go2rtc'))
	) {
		const fps = Number(cam.target_fps);
		const hint =
			Number.isFinite(fps) && fps >= 1 ? `?fps=${Math.min(Math.round(fps), MAX_STREAM_FPS)}` : '';
		// Resolve the player url first so the sibling keeps the same origin and any port prefix.
		const player = pick(raw)[0];
		if (!player) return [];
		const u = new URL(player);
		const base = u.pathname.slice(0, u.pathname.lastIndexOf('/') + 1);
		return [`${u.origin}${base}stream.mjpg${hint}`];
	}
	if (/webrtc|hls/.test(service) || NOT_MJPEG_PATH.test(path)) return [];
	return [raw];
}

/** Moonraker's webcam list / OctoPrint's webcam settings, asked of the printer's API at `api`. */
async function listedCameras(
	t: CameraTarget,
	api: string,
	host: string,
	fetchFn: typeof fetch,
	timeout: number,
	shareLink: boolean,
	/** Set to true when the printer answered the webcam question at all (even with an empty list). */
	reached?: { ok: boolean }
): Promise<CameraSource | null> {
	const base = shareLink ? `${api}/` : `http://${hostPart(host)}/`;
	const pick = (...cands: unknown[]) =>
		cands
			.map((u) =>
				str(u) && str(u)!.length <= MAX_CAMERA_URL_LENGTH
					? resolveCameraUrl(str(u)!, base, host)
					: null
			)
			.filter((u): u is URL => !!u)
			.map((u) => u.toString())
			.slice(0, MAX_CAMERA_URLS);
	if (t.kind === 'moonraker') {
		const headers: Record<string, string> = {};
		if (t.secrets.apiKey) headers['X-Api-Key'] = t.secrets.apiKey;
		try {
			const j = await getJson(
				shareLinkUrl(api, '/server/webcams/list'),
				headers,
				fetchFn,
				timeout,
				shareLink
			);
			if (reached) reached.ok = true;
			const cams =
				isObj(j) && isObj(j.result) && Array.isArray(j.result.webcams) ? j.result.webcams : [];
			for (const cam of cams.slice(0, MAX_CAMERA_URLS)) {
				if (!isObj(cam) || cam.enabled === false) continue;
				const urls = pick(...moonrakerStreamUrls(cam, pick), cam.snapshot_url);
				if (urls.length) return { urls, origin: 'moonraker', host };
			}
		} catch {
			/* no webcam list: no camera */
		}
		return null;
	}
	if (t.kind === 'octoprint') {
		if (!t.secrets.apiKey) return null;
		try {
			const j = await getJson(
				shareLinkUrl(api, '/api/settings'),
				{ 'X-Api-Key': t.secrets.apiKey },
				fetchFn,
				timeout,
				shareLink
			);
			const w = isObj(j) && isObj(j.webcam) ? j.webcam : null;
			if (w && w.webcamEnabled !== false) {
				const urls = pick(w.streamUrl, w.snapshotUrl);
				if (urls.length) return { urls, origin: 'octoprint', host };
			}
		} catch {
			/* key lacks settings permission, or old OctoPrint: no camera */
		}
		return null;
	}
	return null;
}
