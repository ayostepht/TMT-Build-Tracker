/**
 * Snapmaker U1 (stock firmware, Moonraker): the status shape the real printer sends, four nozzles,
 * the port fallback, the object list before subscribing, and the file-metadata reads. Mock sockets
 * only: nothing here contacts a printer.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { adapters } from './adapters';
import {
	MAX_LAYER_COUNT,
	META_MAX_ASKS,
	META_MIN_INTERVAL_MS,
	MetaQueue,
	normalizeMoonraker,
	parseFileMeta,
	remainingSeconds,
	setProfilePorts
} from './adapters/moonraker';
import { MiniWsServer, sendJson } from './mini-ws';
import type { AdapterHandle, PrinterConfig } from './types';

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
	vi.useRealTimers();
	setProfilePorts(null);
	while (cleanup.length) await cleanup.pop()!();
});
function collect(h: AdapterHandle) {
	const seen: PrinterStatus[] = [];
	h.status$((s) => seen.push(s));
	cleanup.push(() => h.close());
	return seen;
}
async function until<T>(fn: () => T | undefined | false, ms = 5000): Promise<T> {
	const t0 = Date.now();
	for (;;) {
		const v = fn();
		if (v) return v;
		if (Date.now() - t0 > ms) throw new Error('timeout');
		await new Promise((r) => setTimeout(r, 25));
	}
}
const cfg = (port: number | null, secrets: Record<string, string> = {}): PrinterConfig => ({
	id: 'p',
	kind: 'moonraker',
	host: '127.0.0.1',
	port,
	secrets
});
const U1 = { profile: 'snapmaker-u1' };

/** What the stock U1 sends while printing (read-only queries on real hardware), file name made up. */
const REAL_U1 = {
	print_stats: {
		state: 'printing',
		filename: 'sample_part_plate1.gcode',
		print_duration: 1000,
		total_duration: 1100,
		message: '',
		exception: {},
		info: { total_layer: null, current_layer: null }
	},
	virtual_sdcard: { progress: 0.3697, is_active: true, pl_env_valid: true },
	toolhead: { extruder: 'extruder3' },
	extruder: { temperature: 176.0, target: 70.0, extruder_index: 0, state: 'PARKED' },
	extruder1: { temperature: 38.0, target: 0, extruder_index: 1, state: 'PARKED' },
	extruder2: { temperature: 37.5, target: 0, extruder_index: 2, state: 'PARKED' },
	extruder3: { temperature: 219.6, target: 220, extruder_index: 3, state: 'ACTIVATED' },
	heater_bed: { temperature: 60.1, target: 60 }
};

describe('normalizeMoonraker: the real U1 shape', () => {
	it('takes the nozzle temperature from the tool toolhead names, lists all four, layers stay unset', () => {
		const s = normalizeMoonraker(structuredClone(REAL_U1));
		expect(s).toMatchObject({ state: 'printing', progress: 37, nozzleC: 219.6, bedC: 60.1 });
		expect(s.fileName).toBe('sample_part_plate1.gcode');
		expect(s.nozzles).toEqual([
			{ c: 176, targetC: 70, active: false },
			{ c: 38, targetC: 0, active: false },
			{ c: 37.5, targetC: 0, active: false },
			{ c: 219.6, targetC: 220, active: true }
		]);
		expect(s.layer).toBeUndefined();
		expect(s.totalLayers).toBeUndefined();
		// no metadata: today's extrapolation (1000 s at 36.97 % -> about 1705 s left)
		expect(s.remainingSec).toBe(Math.round(1000 / 0.3697 - 1000));
	});

	it('with file metadata the total layers and the slicer-based time left appear', () => {
		const s = normalizeMoonraker(structuredClone(REAL_U1), { estimatedSec: 7200, layerCount: 120 });
		expect(s.totalLayers).toBe(120);
		expect(s.layer).toBeUndefined();
		expect(s.remainingSec).toBe(Math.round(7200 * (1 - 0.3697)));
	});

	it('a single-extruder printer has no nozzle list and is unchanged', () => {
		const s = normalizeMoonraker({
			print_stats: { state: 'printing', filename: 'a.gcode', print_duration: 600 },
			display_status: { progress: 0.25 },
			extruder: { temperature: 215.2, target: 215 },
			heater_bed: { temperature: 60, target: 60 }
		});
		expect(s.nozzles).toBeUndefined();
		expect(s).toMatchObject({ nozzleC: 215.2, remainingSec: 1800, progress: 25 });
	});

	it('an unknown or hostile toolhead.extruder falls back to extruder', () => {
		for (const v of ['__proto__', 'extruder9', 7, null, {}]) {
			const s = normalizeMoonraker({
				toolhead: { extruder: v },
				extruder: { temperature: 100 },
				extruder1: { temperature: 50 }
			});
			expect(s.nozzleC).toBe(100);
			expect(s.nozzles?.map((n) => n.active)).toEqual([true, false]);
		}
	});
});

describe('file metadata', () => {
	it('keeps only sane numbers', () => {
		expect(parseFileMeta({ result: { estimated_time: 3600.4, layer_count: 120 } })).toEqual({
			estimatedSec: 3600,
			layerCount: 120
		});
		const bad = [
			{ estimated_time: -5, layer_count: 0 },
			{ estimated_time: 1e12, layer_count: 1e9 },
			{ estimated_time: '3600', layer_count: '12' },
			{ estimated_time: NaN, layer_count: 12.5 },
			{ estimated_time: null, layer_count: MAX_LAYER_COUNT + 1 },
			{ estimated_time: 0 }
		];
		for (const r of bad) expect(parseFileMeta({ result: r })).toBeNull();
		for (const j of [null, 5, 'x', [], { result: 'x' }, { error: { code: 404 } }])
			expect(parseFileMeta(j)).toBeNull();
		// one good field is kept, the bad one dropped
		expect(parseFileMeta({ result: { estimated_time: 1e12, layer_count: 40 } })).toEqual({
			layerCount: 40
		});
	});

	it('time left is estimate x (1 - progress), never negative, never above the estimate', () => {
		const m = { estimatedSec: 1000 };
		expect(remainingSeconds(m, 0, 0)).toBe(1000);
		expect(remainingSeconds(m, 0.5, 400)).toBe(500);
		expect(remainingSeconds(m, 1, 1200)).toBe(0);
		expect(remainingSeconds(m, 1.4, 1)).toBe(0);
		expect(remainingSeconds(m, undefined, 300)).toBe(700);
		expect(remainingSeconds(m, undefined, 5000)).toBe(0);
		expect(remainingSeconds(m, undefined, undefined)).toBeUndefined();
		expect(remainingSeconds(undefined, 0.5, 600)).toBe(600);
		expect(remainingSeconds(undefined, 0, 600)).toBeUndefined();
	});
});

/** A Moonraker mock: socket plus the REST side (metadata) on the same port. */
async function mock(opts: {
	status?: unknown;
	objects?: string[] | 'error' | 'silent';
	rejectTools?: boolean;
	metadata?: (url: URL) => unknown | number;
}) {
	const ws = new MiniWsServer();
	const methods: string[] = [];
	const subscribes: Record<string, unknown>[] = [];
	const metaAsks: { path: string; key: unknown }[] = [];
	ws.onMessage = (sock, text) => {
		const m = JSON.parse(text);
		methods.push(m.method);
		if (m.method === 'printer.objects.list') {
			if (opts.objects === 'silent') return;
			if (opts.objects === 'error')
				return sendJson(sock, { jsonrpc: '2.0', id: m.id, error: { code: -32601 } });
			sendJson(sock, {
				jsonrpc: '2.0',
				id: m.id,
				result: { objects: opts.objects ?? [] }
			});
		} else if (m.method === 'printer.objects.subscribe') {
			const asked = m.params.objects as Record<string, unknown>;
			subscribes.push(asked);
			if (opts.rejectTools && 'extruder1' in asked)
				return sendJson(sock, { jsonrpc: '2.0', id: m.id, error: { code: -32602 } });
			sendJson(sock, { jsonrpc: '2.0', id: m.id, result: { status: opts.status ?? {} } });
		}
	};
	ws.server.removeAllListeners('request');
	ws.server.on('request', (req: IncomingMessage, res: ServerResponse) => {
		const url = new URL(req.url ?? '/', 'http://x');
		// the one-shot token request (API key set) is not a metadata read
		if (url.pathname === '/access/oneshot_token') {
			res.setHeader('content-type', 'application/json');
			return res.end('{"result":"TOK"}');
		}
		metaAsks.push({ path: url.pathname + url.search, key: req.headers['x-api-key'] });
		const r = opts.metadata?.(url) ?? 404;
		if (typeof r === 'number') return res.writeHead(r).end();
		res.setHeader('content-type', 'application/json');
		res.end(typeof r === 'string' ? r : JSON.stringify(r));
	});
	await ws.start();
	cleanup.push(() => ws.stop());
	return { ws, methods, subscribes, metaAsks };
}
const ALL_OBJECTS = ['print_stats', 'extruder', 'extruder1', 'extruder2', 'extruder3', 'toolhead'];

describe('Snapmaker U1 adapter', () => {
	it('lists objects first, then subscribes to the tool objects with only the keys it needs', async () => {
		const m = await mock({ objects: ALL_OBJECTS, status: REAL_U1 });
		const seen = collect(adapters.moonraker(cfg(m.ws.port, U1)));
		const s = await until(() => seen.find((x) => x.state === 'printing'));
		expect(s.nozzleC).toBe(219.6);
		expect(m.methods.slice(0, 2)).toEqual(['printer.objects.list', 'printer.objects.subscribe']);
		expect(m.subscribes[0]).toMatchObject({
			extruder: ['temperature', 'target'],
			extruder1: ['temperature', 'target'],
			extruder3: ['temperature', 'target'],
			toolhead: ['extruder']
		});
	});

	it('subscribes only to objects the printer lists', async () => {
		const m = await mock({ objects: ['print_stats', 'extruder'] });
		collect(adapters.moonraker(cfg(m.ws.port, U1)));
		await until(() => m.subscribes.length);
		expect(Object.keys(m.subscribes[0])).toEqual([
			'print_stats',
			'display_status',
			'virtual_sdcard',
			'extruder',
			'heater_bed'
		]);
	});

	it('a failed object list still subscribes (plain set)', async () => {
		const m = await mock({ objects: 'error' });
		collect(adapters.moonraker(cfg(m.ws.port, U1)));
		await until(() => m.subscribes.length);
		expect('extruder1' in m.subscribes[0]).toBe(false);
	});

	it('a refused subscribe with tool objects is retried with the plain set', async () => {
		const m = await mock({ objects: ALL_OBJECTS, rejectTools: true, status: REAL_U1 });
		const seen = collect(adapters.moonraker(cfg(m.ws.port, U1)));
		await until(() => m.subscribes.length === 2);
		expect('extruder1' in m.subscribes[1]).toBe(false);
		await until(() => seen.find((x) => x.state === 'printing'));
	});

	it('a generic Klipper printer subscribes exactly as before, first, and only then asks for the list', async () => {
		const m = await mock({});
		collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => m.subscribes.length);
		expect(m.methods).toEqual(['printer.objects.subscribe', 'printer.objects.list']);
		expect('extruder1' in m.subscribes[0]).toBe(false);
		expect(m.subscribes).toHaveLength(1); // nothing extra listed: no second subscribe
	});

	it('with no port it falls back from a dead first port to the second', async () => {
		const m = await mock({ objects: ALL_OBJECTS, status: REAL_U1 });
		const dead = createServer();
		await new Promise<void>((r) => dead.listen(0, '127.0.0.1', r));
		const deadPort = (dead.address() as { port: number }).port;
		await new Promise((r) => dead.close(r));
		setProfilePorts({ 'snapmaker-u1': [deadPort, m.ws.port] });
		const seen = collect(adapters.moonraker(cfg(null, U1)));
		expect(await until(() => seen.find((x) => x.state === 'printing'), 9000)).toBeTruthy();
	}, 12000);

	it('a typed port is used as is, with no fallback', async () => {
		const m = await mock({ objects: ALL_OBJECTS, status: REAL_U1 });
		setProfilePorts({ 'snapmaker-u1': [1, 2] }); // would never connect
		const seen = collect(adapters.moonraker(cfg(m.ws.port, U1)));
		expect(await until(() => seen.find((x) => x.state === 'printing'))).toBeTruthy();
	});
});

describe('file metadata over REST', () => {
	const META = { result: { estimated_time: 7200, layer_count: 120, layer_height: 0.2 } };

	it('is fetched once per file, with the encoded name and the key, and fills total layers and time left', async () => {
		const m = await mock({
			status: { ...REAL_U1, print_stats: { ...REAL_U1.print_stats, filename: 'a b/c&d.gcode' } },
			metadata: () => META
		});
		const seen = collect(adapters.moonraker(cfg(m.ws.port, { apiKey: 'KEY' })));
		const s = await until(() => seen.find((x) => x.totalLayers === 120));
		expect(s.remainingSec).toBe(Math.round(7200 * (1 - 0.3697)));
		expect(s.layer).toBeUndefined();
		m.ws.broadcast({
			jsonrpc: '2.0',
			method: 'notify_status_update',
			params: [{ virtual_sdcard: { progress: 0.5 } }, 1]
		});
		await until(() => seen.find((x) => x.progress === 50));
		expect(m.metaAsks).toEqual([
			{ path: '/server/files/metadata?filename=a%20b%2Fc%26d.gcode', key: 'KEY' }
		]);
		expect(seen.at(-1)?.totalLayers).toBe(120);
	});

	it('is fetched again for a new file name', async () => {
		const m = await mock({ status: REAL_U1, metadata: () => META });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.totalLayers === 120));
		m.ws.broadcast({
			jsonrpc: '2.0',
			method: 'notify_status_update',
			params: [{ print_stats: { filename: 'next.gcode' } }, 1]
		});
		await until(() => m.metaAsks.length === 2, 9000);
		expect(m.metaAsks[1].path).toBe('/server/files/metadata?filename=next.gcode');
	}, 12000);

	it('missing, erroring, hostile and oversized answers are silent and never retried', async () => {
		const answers: (unknown | number)[] = [
			404,
			500,
			{ error: { message: 'File not found' } },
			'not json',
			{ result: { estimated_time: 'soon', layer_count: -4 } },
			JSON.stringify({ result: { pad: 'x'.repeat(1.2 * 1024 * 1024) } })
		];
		for (const a of answers) {
			const m = await mock({ status: REAL_U1, metadata: () => a });
			const seen = collect(adapters.moonraker(cfg(m.ws.port)));
			const s = await until(() => seen.find((x) => x.state === 'printing'));
			await until(() => m.metaAsks.length === 1);
			await new Promise((r) => setTimeout(r, 150));
			expect(m.metaAsks).toHaveLength(1);
			expect(seen.at(-1)?.totalLayers).toBeUndefined();
			expect(s.remainingSec).toBe(Math.round(1000 / 0.3697 - 1000)); // extrapolation as before
			while (cleanup.length) await cleanup.pop()!();
		}
	});

	it('is not asked while idle', async () => {
		const m = await mock({ status: { print_stats: { state: 'standby', filename: '' } } });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.state === 'idle'));
		await new Promise((r) => setTimeout(r, 100));
		expect(m.metaAsks).toEqual([]);
	});
});

describe('metadata requests are bounded', () => {
	/** A request that stays in flight until `finish()` is called. */
	function queue(max = META_MAX_ASKS) {
		const asked: string[] = [];
		const pending: (() => void)[] = [];
		const q = new MetaQueue(
			(name) =>
				new Promise<void>((r) => {
					asked.push(name);
					pending.push(r);
				}),
			() => true,
			META_MIN_INTERVAL_MS,
			max
		);
		const finish = async () => {
			pending.shift()?.();
			await vi.advanceTimersByTimeAsync(0);
		};
		return { q, asked, finish };
	}

	it('a name that changes on every message gives one in-flight request, spaced, latest name wins', async () => {
		vi.useFakeTimers();
		const { q, asked, finish } = queue();
		for (let i = 0; i < 1000; i++) q.want(`f${i}.gcode`);
		expect(asked).toEqual(['f0.gcode']); // one at once, the rest only remembered
		await finish(); // answered, but the interval has not passed
		for (let i = 1000; i < 2000; i++) q.want(`f${i}.gcode`);
		expect(asked).toEqual(['f0.gcode']);
		await vi.advanceTimersByTimeAsync(META_MIN_INTERVAL_MS);
		expect(asked).toEqual(['f0.gcode', 'f1999.gcode']); // only the latest name
		q.stop();
	});

	it('never more than one in flight, however slow the answer', async () => {
		vi.useFakeTimers();
		const { q, asked, finish } = queue();
		q.want('a.gcode');
		await vi.advanceTimersByTimeAsync(60_000);
		q.want('b.gcode');
		await vi.advanceTimersByTimeAsync(60_000);
		expect(asked).toEqual(['a.gcode']);
		await finish();
		expect(asked).toEqual(['a.gcode', 'b.gcode']);
		q.stop();
	});

	it('the cap holds', async () => {
		vi.useFakeTimers();
		const { q, asked, finish } = queue(3);
		for (let i = 0; i < 10; i++) {
			q.want(`f${i}.gcode`);
			await vi.advanceTimersByTimeAsync(META_MIN_INTERVAL_MS);
			await finish();
		}
		expect(asked).toHaveLength(3);
		q.stop();
	});

	it('the normal case: one file per print, the next print asks again after the interval', async () => {
		vi.useFakeTimers();
		const { q, asked, finish } = queue();
		q.want('a.gcode');
		await finish();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		q.want('b.gcode');
		expect(asked).toEqual(['a.gcode', 'b.gcode']);
		await finish();
		q.stop();
	});

	it('over a real connection, a file name that changes on every message costs one GET', async () => {
		const m = await mock({ status: REAL_U1, metadata: () => META_OK });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.state === 'printing'));
		for (let i = 0; i < 100; i++)
			m.ws.broadcast({
				jsonrpc: '2.0',
				method: 'notify_status_update',
				params: [{ print_stats: { filename: `n${i}.gcode` } }, 1]
			});
		await new Promise((r) => setTimeout(r, 400));
		expect(m.metaAsks.length).toBe(1);
	});
});
const META_OK = { result: { estimated_time: 7200, layer_count: 120 } };

describe('hostile numbers from the printer', () => {
	it('temperatures outside -50..1000 are missing, in the nozzle list too', () => {
		const s = normalizeMoonraker({
			toolhead: { extruder: 'extruder1' },
			extruder: { temperature: 1e308, target: -1e9 },
			extruder1: { temperature: 200, target: 1001 },
			heater_bed: { temperature: -51 }
		});
		expect(s.nozzleC).toBe(200);
		expect(s.bedC).toBeUndefined();
		expect(s.nozzles).toEqual([
			{ c: null, targetC: null, active: false },
			{ c: 200, targetC: null, active: true }
		]);
		expect(normalizeMoonraker({ extruder: { temperature: -50 } }).nozzleC).toBe(-50);
		expect(normalizeMoonraker({ extruder: { temperature: 1000 } }).nozzleC).toBe(1000);
	});
	it('layer numbers from the printer are positive whole numbers up to the limit, else unset', () => {
		const st = (cur: unknown, total: unknown) =>
			normalizeMoonraker({
				print_stats: { state: 'printing', info: { current_layer: cur, total_layer: total } }
			});
		expect(st(5, 120)).toMatchObject({ layer: 5, totalLayers: 120 });
		for (const bad of [0, -3, 1.5, 1e12, MAX_LAYER_COUNT + 1, '9', NaN]) {
			const s = st(bad, bad);
			expect(s.layer).toBeUndefined();
			expect(s.totalLayers).toBeUndefined();
		}
		// a bad printer total falls back to the file's
		expect(
			normalizeMoonraker(
				{ print_stats: { state: 'printing', info: { total_layer: 1e12 } } },
				{ layerCount: 80 }
			).totalLayers
		).toBe(80);
	});
});
