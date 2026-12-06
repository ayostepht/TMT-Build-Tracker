/**
 * A fake stock Snapmaker U1 (Moonraker) for tests and e2e (not used by the app): a WebSocket at
 * `/websocket` that answers JSON-RPC, and HTTP for the webcam list, the one-shot token and the
 * camera still. Like the real camera, `/server/files/camera/monitor.jpg` is a 404 until a
 * `camera.start_monitor` frame arrives and then serves a fresh picture for `awakeMs`.
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import { fakeJpeg } from './mock-camera';
import { MiniWsServer, sendJson, sendText } from './mini-ws';

export type WakeReply = 'ok' | 'not-found' | 'error' | 'silent' | 'flood' | 'huge' | 'binary';
export type StillMode =
	'jpeg' | 'png' | 'html' | 'oversize' | 'endless' | 'drip' | 'redirect' | 'multipart' | 'frozen';

export const STILL_PATH = '/server/files/camera/monitor.jpg';

export class MockMoonraker extends MiniWsServer {
	/** Every JSON-RPC frame received, parsed. */
	frames: { method?: string; params?: unknown; id?: unknown }[] = [];
	wakeReply: WakeReply = 'ok';
	stillMode: StillMode = 'jpeg';
	/** How long a wake keeps the camera writing pictures. */
	awakeMs = 3000;
	/** A new picture every this many ms while awake. */
	frameMs = 1000;
	/** `/server/webcams/list` answer (empty on stock firmware); `null` = 500. */
	webcams: unknown[] | null = [];
	/** When set, HTTP and the socket need this API key (token trade). */
	apiKey: string | null = null;
	/** Real (decodable) pictures to serve instead of the fake ones, cycled once a `frameMs`. */
	pictures: Buffer[] = [];
	/** What `printer.objects.subscribe` answers (the printer's state). */
	status: Record<string, unknown> = {
		print_stats: { state: 'standby', filename: '' },
		virtual_sdcard: { progress: 0 },
		extruder: { temperature: 25, target: 0 },
		heater_bed: { temperature: 24, target: 0 }
	};
	httpHits: { path: string; key: string | null }[] = [];
	/** `wake` / `still`, in the order they arrived. */
	events: ('wake' | 'still')[] = [];
	/** Number of socket connections accepted. */
	connections = 0;
	private wokeAt = 0;
	private token = 'tok-' + Math.random().toString(36).slice(2);

	constructor() {
		super();
		this.server.removeAllListeners('request');
		this.server.on('request', (req, res) => this.http(req, res));
		const upgrade = this.server.listeners('upgrade')[0] as (...a: unknown[]) => void;
		this.server.removeAllListeners('upgrade');
		this.server.on('upgrade', (req: IncomingMessage, socket: Socket, head: Buffer) => {
			if (this.apiKey) {
				const t = new URL(req.url ?? '/', 'http://x').searchParams.get('token');
				if (t !== this.token) {
					socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
					return socket.destroy();
				}
			}
			this.connections++;
			upgrade(req, socket, head);
		});
		this.onMessage = (socket, text) => this.rpc(socket, text);
	}

	get awake(): boolean {
		return Date.now() - this.wokeAt < this.awakeMs && this.wokeAt > 0;
	}

	/** Frames that asked for the camera. */
	get wakes() {
		return this.frames.filter((f) => f.method === 'camera.start_monitor');
	}

	/** Put the camera to sleep right now (the printer's timeout). */
	sleep() {
		this.wokeAt = 0;
	}

	private rpc(socket: Socket, text: string) {
		let m: { method?: string; params?: unknown; id?: unknown };
		try {
			m = JSON.parse(text);
		} catch {
			return;
		}
		this.frames.push(m);
		if (m.method === 'camera.start_monitor') {
			this.events.push('wake');
			const mode = this.wakeReply;
			if (mode === 'ok' || mode === 'silent' || mode === 'flood' || mode === 'huge') {
				this.wokeAt = Date.now();
			}
			if (mode === 'ok') sendJson(socket, { jsonrpc: '2.0', result: 'ok', id: m.id });
			else if (mode === 'not-found')
				sendJson(socket, {
					jsonrpc: '2.0',
					error: { code: -32601, message: 'Method not found for transport WebSocket' },
					id: m.id
				});
			else if (mode === 'error')
				sendJson(socket, { jsonrpc: '2.0', error: { code: -32000, message: 'busy' }, id: m.id });
			else if (mode === 'flood')
				for (let i = 0; i < 400; i++) sendJson(socket, { jsonrpc: '2.0', i });
			else if (mode === 'huge') sendText(socket, JSON.stringify({ pad: 'x'.repeat(1_200_000) }));
			else if (mode === 'binary') socket.write(Buffer.from([0x82, 0x02, 0x01, 0x02]));
			return;
		}
		if (m.method === 'printer.objects.subscribe')
			return sendJson(socket, { jsonrpc: '2.0', result: { status: this.status }, id: m.id });
		if (m.method === 'printer.objects.list')
			return sendJson(socket, {
				jsonrpc: '2.0',
				result: { objects: Object.keys(this.status) },
				id: m.id
			});
		// Anything else (server.info, ...): an empty result.
		sendJson(socket, { jsonrpc: '2.0', result: {}, id: m.id });
	}

	private http(req: IncomingMessage, res: ServerResponse) {
		const url = new URL(req.url ?? '/', 'http://x');
		const key = (req.headers['x-api-key'] as string | undefined) ?? null;
		this.httpHits.push({ path: url.pathname, key });
		if (this.apiKey && key !== this.apiKey) return void res.writeHead(401).end('{}');
		if (url.pathname === '/access/oneshot_token')
			return void res
				.writeHead(200, { 'content-type': 'application/json' })
				.end(JSON.stringify({ result: this.token }));
		if (url.pathname === '/server/webcams/list') {
			if (!this.webcams) return void res.writeHead(500).end();
			return void res
				.writeHead(200, { 'content-type': 'application/json' })
				.end(JSON.stringify({ result: { webcams: this.webcams } }));
		}
		if (url.pathname === STILL_PATH) return this.still(res);
		res.writeHead(404).end();
	}

	private still(res: ServerResponse) {
		this.events.push('still');
		if (!this.awake && this.stillMode !== 'frozen') return void res.writeHead(404).end();
		const n =
			this.stillMode === 'frozen' ? 0 : Math.floor((Date.now() - this.wokeAt) / this.frameMs);
		const jpg = this.pictures.length
			? this.pictures[n % this.pictures.length]
			: fakeJpeg(`still-${n}`);
		switch (this.stillMode) {
			case 'png':
				return void res
					.writeHead(200, { 'content-type': 'image/jpeg' })
					.end(Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(100)]));
			case 'html':
				return void res.writeHead(200, { 'content-type': 'text/html' }).end('<html>login</html>');
			case 'oversize':
				return void res
					.writeHead(200, { 'content-type': 'image/jpeg' })
					.end(Buffer.concat([fakeJpeg('big', 6 * 1024 * 1024)]));
			case 'endless': {
				res.writeHead(200, { 'content-type': 'image/jpeg' });
				res.write(Buffer.from([0xff, 0xd8]));
				const t = setInterval(() => res.write(Buffer.alloc(256 * 1024, 0x41)), 5);
				res.on('close', () => clearInterval(t));
				return;
			}
			case 'drip': {
				res.writeHead(200, { 'content-type': 'image/jpeg' });
				res.write(Buffer.from([0xff, 0xd8]));
				const t = setInterval(() => res.write(Buffer.from([0x41])), 400);
				res.on('close', () => clearInterval(t));
				return;
			}
			case 'redirect':
				return void res.writeHead(302, { location: 'http://127.0.0.1:1/x.jpg' }).end();
			case 'multipart':
				res.writeHead(200, { 'content-type': 'multipart/x-mixed-replace; boundary=f' });
				return void res.write('--f\r\n\r\n');
			default:
				return void res
					.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': jpg.length })
					.end(jpg);
		}
	}
}
