/**
 * Centauri Carbon on COSMOS (Klipper + Moonraker, port 80) and the chamber sensor every Moonraker
 * printer may list: the status shape read from the real printer, the object list (about 200
 * entries), the second subscribe, and its caps. Mock sockets only: nothing here contacts a printer.
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultPorts } from '#lib/printers/moonraker-profile.ts';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { adapters } from './adapters';
import {
	CHAMBER_OBJECT,
	MAX_LISTED_OBJECTS,
	normalizeMoonraker,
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
const COSMOS = { profile: 'centauri-carbon-cosmos' };

/** What COSMOS reports while printing (read-only queries on the real printer), names made up. */
const REAL_COSMOS = {
	webhooks: { state: 'ready' },
	print_stats: {
		state: 'printing',
		filename: 'sample_part_plate1.gcode',
		print_duration: 1200,
		info: { current_layer: 12, total_layer: 150 }
	},
	display_status: { progress: 0.08 },
	virtual_sdcard: { progress: 0.08 },
	extruder: { temperature: 219.8, target: 220 },
	heater_bed: { temperature: 60, target: 60 },
	[CHAMBER_OBJECT]: { temperature: 31.4 }
};

/** About 200 object names like the real list (lane objects included), the chamber sensor among them. */
function longList(chamberAt = 120): string[] {
	const names = [
		'print_stats',
		'display_status',
		'virtual_sdcard',
		'extruder',
		'heater_bed',
		'webhooks',
		'toolhead'
	];
	for (let i = 0; names.length < 200; i++) names.push(`AFC_stepper lane${i}`);
	names.splice(chamberAt, 0, CHAMBER_OBJECT);
	return names;
}

async function mock(opts: {
	status?: unknown;
	objects?: unknown[] | 'silent' | 'error';
	/** Refuse any subscribe that names the chamber sensor. */
	rejectChamber?: boolean;
}) {
	const ws = new MiniWsServer();
	const methods: string[] = [];
	const subscribes: Record<string, unknown>[] = [];
	ws.onMessage = (sock, text) => {
		const m = JSON.parse(text);
		methods.push(m.method);
		if (m.method === 'printer.objects.list') {
			if (opts.objects === 'silent') return;
			if (opts.objects === 'error')
				return sendJson(sock, { jsonrpc: '2.0', id: m.id, error: { code: -32601 } });
			sendJson(sock, { jsonrpc: '2.0', id: m.id, result: { objects: opts.objects ?? [] } });
		} else if (m.method === 'printer.objects.subscribe') {
			const asked = m.params.objects as Record<string, unknown>;
			subscribes.push(asked);
			if (
				opts.rejectChamber &&
				Object.keys(asked).some((k) =>
					/^(temperature_sensor|heater_generic|temperature_fan) /.test(k)
				)
			)
				return sendJson(sock, { jsonrpc: '2.0', id: m.id, error: { code: -32602 } });
			sendJson(sock, { jsonrpc: '2.0', id: m.id, result: { status: opts.status ?? {} } });
		}
	};
	ws.server.removeAllListeners('request');
	ws.server.on('request', (_req: IncomingMessage, res: ServerResponse) => res.writeHead(404).end());
	await ws.start();
	cleanup.push(() => ws.stop());
	return { ws, methods, subscribes };
}

describe('normalizeMoonraker: the real COSMOS shape', () => {
	it('reads layers, progress and the chamber temperature', () => {
		const s = normalizeMoonraker(structuredClone(REAL_COSMOS));
		expect(s).toMatchObject({
			state: 'printing',
			progress: 8,
			layer: 12,
			totalLayers: 150,
			nozzleC: 219.8,
			bedC: 60,
			chamberC: 31.4
		});
	});
	it('no chamber object, or a bad value: no chamberC', () => {
		const { [CHAMBER_OBJECT]: _c, ...without } = structuredClone(REAL_COSMOS);
		void _c;
		expect(normalizeMoonraker(without).chamberC).toBeUndefined();
		for (const bad of [{ temperature: 5000 }, { temperature: 'warm' }, {}, null, 7])
			expect(
				normalizeMoonraker({ ...REAL_COSMOS, [CHAMBER_OBJECT]: bad }).chamberC
			).toBeUndefined();
	});
});

describe('the COSMOS profile', () => {
	it('dials 80, then 7125 when no port is typed', () => {
		expect(defaultPorts('centauri-carbon-cosmos')).toEqual([80, 7125]);
		expect(defaultPorts(null)).toEqual([7125]);
	});
	it('falls back from a dead first port to the second, and a typed port is used as is', async () => {
		const m = await mock({ objects: longList(), status: REAL_COSMOS });
		const dead = createServer();
		await new Promise<void>((r) => dead.listen(0, '127.0.0.1', r));
		const deadPort = (dead.address() as { port: number }).port;
		await new Promise((r) => dead.close(r));
		setProfilePorts({ 'centauri-carbon-cosmos': [deadPort, m.ws.port] });
		const seen = collect(adapters.moonraker(cfg(null, COSMOS)));
		expect(await until(() => seen.find((x) => x.state === 'printing'), 9000)).toBeTruthy();
		setProfilePorts({ 'centauri-carbon-cosmos': [1, 2] });
		const typed = collect(adapters.moonraker(cfg(m.ws.port, COSMOS)));
		expect(await until(() => typed.find((x) => x.state === 'printing'))).toBeTruthy();
	}, 12000);
	it('does not subscribe to the tool objects of a toolchanger, even when they are listed', async () => {
		const m = await mock({
			objects: [...longList(), 'extruder1', 'toolhead'],
			status: REAL_COSMOS
		});
		collect(adapters.moonraker(cfg(m.ws.port, COSMOS)));
		await until(() => m.subscribes.length === 2);
		expect(Object.keys(m.subscribes[1])).toEqual([
			'print_stats',
			'display_status',
			'virtual_sdcard',
			'extruder',
			'heater_bed',
			CHAMBER_OBJECT
		]);
	});
});

describe('chamber sensor on a Moonraker printer', () => {
	it('subscribes at once, asks for the list, then adds the chamber with only its temperature', async () => {
		const m = await mock({ objects: longList(), status: REAL_COSMOS });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => m.subscribes.length === 2);
		expect(m.methods.slice(0, 2)).toEqual(['printer.objects.subscribe', 'printer.objects.list']);
		expect(CHAMBER_OBJECT in m.subscribes[0]).toBe(false);
		expect(m.subscribes[1][CHAMBER_OBJECT]).toEqual(['temperature']);
		const s = await until(() => seen.find((x) => x.chamberC !== undefined));
		expect(s.chamberC).toBe(31.4);
	});
	it('a status update of the chamber alone moves chamberC', async () => {
		const m = await mock({ objects: longList(), status: REAL_COSMOS });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.chamberC === 31.4));
		m.ws.broadcast({
			jsonrpc: '2.0',
			method: 'notify_status_update',
			params: [{ [CHAMBER_OBJECT]: { temperature: 33 } }, 1]
		});
		expect(await until(() => seen.find((x) => x.chamberC === 33))).toBeTruthy();
	});
	it('a printer without a chamber sensor gets one subscribe only', async () => {
		const m = await mock({ objects: longList().filter((n) => n !== CHAMBER_OBJECT) });
		collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => m.methods.length >= 2);
		await new Promise((r) => setTimeout(r, 150));
		expect(m.subscribes).toHaveLength(1);
	});
	it('a list that never comes, or fails, leaves the plain subscription working', async () => {
		for (const objects of ['silent', 'error'] as const) {
			const { [CHAMBER_OBJECT]: _c, ...plain } = REAL_COSMOS;
			void _c;
			const m = await mock({ objects, status: plain });
			const seen = collect(adapters.moonraker(cfg(m.ws.port)));
			const s = await until(() => seen.find((x) => x.state === 'printing'));
			expect(s.chamberC).toBeUndefined();
			expect(m.subscribes).toHaveLength(1);
		}
	});
	it('a refused subscribe with the chamber is retried with the plain set', async () => {
		const m = await mock({ objects: longList(), rejectChamber: true, status: REAL_COSMOS });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => m.subscribes.length === 3);
		expect(CHAMBER_OBJECT in m.subscribes[2]).toBe(false);
		await until(() => seen.find((x) => x.state === 'printing'));
	});
	it('the list is capped: a sensor past the cap, junk entries and long names are ignored', async () => {
		const junk: unknown[] = Array.from({ length: MAX_LISTED_OBJECTS }, (_, i) => `obj${i}`);
		const m = await mock({
			objects: [...junk, CHAMBER_OBJECT, 5, null, { a: 1 }, 'x'.repeat(5000)],
			status: REAL_COSMOS
		});
		collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => m.methods.includes('printer.objects.list'));
		await new Promise((r) => setTimeout(r, 200));
		expect(m.subscribes).toHaveLength(1);
		// a chamber just inside the cap is found
		const ok = await mock({ objects: [...junk.slice(1), CHAMBER_OBJECT], status: REAL_COSMOS });
		collect(adapters.moonraker(cfg(ok.ws.port)));
		await until(() => ok.subscribes.length === 2);
	});
	it('the Snapmaker U1 still lists first and subscribes once, tool objects included', async () => {
		const m = await mock({
			objects: ['print_stats', 'extruder', 'extruder1', 'toolhead'],
			status: REAL_COSMOS
		});
		collect(adapters.moonraker(cfg(m.ws.port, { profile: 'snapmaker-u1' })));
		await until(() => m.subscribes.length);
		expect(m.methods.slice(0, 2)).toEqual(['printer.objects.list', 'printer.objects.subscribe']);
		expect('extruder1' in m.subscribes[0]).toBe(true);
		expect(CHAMBER_OBJECT in m.subscribes[0]).toBe(false);
		expect(m.subscribes).toHaveLength(1);
	});
});
