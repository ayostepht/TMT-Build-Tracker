/**
 * Moonraker chamber thermometer choice: `pickChamberObject` over a printer's (untrusted) object
 * list, the one object subscribed (temperature only) and read, in the generic path (subscribe at
 * once, then add) and the Snapmaker U1 path (list first, subscribe once). Mock sockets only:
 * nothing here contacts a printer.
 */
import { type IncomingMessage, type ServerResponse } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrinterStatus } from '#lib/printers/status.ts';
import { adapters } from './adapters';
import {
	CHAMBER_OBJECT,
	MAX_LISTED_OBJECTS,
	MAX_OBJECT_NAME,
	normalizeMoonraker,
	pickChamberObject,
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
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cfg = (port: number, secrets: Record<string, string> = {}): PrinterConfig => ({
	id: 'p',
	kind: 'moonraker',
	host: '127.0.0.1',
	port,
	secrets
});
const U1 = { profile: 'snapmaker-u1' };
const KINDS = /^(temperature_sensor|heater_generic|temperature_fan) /;

const BASE_STATUS = {
	print_stats: { state: 'printing', filename: 'a.gcode', print_duration: 60 },
	display_status: { progress: 0.5 },
	extruder: { temperature: 210.2, target: 210 },
	heater_bed: { temperature: 60, target: 60 }
};

async function mock(opts: {
	status?: Record<string, unknown>;
	objects?: unknown[];
	/** Refuse any subscribe that names a chamber-kind object. */
	rejectChamber?: boolean;
}) {
	const ws = new MiniWsServer();
	const methods: string[] = [];
	const subscribes: Record<string, unknown>[] = [];
	ws.onMessage = (sock, text) => {
		const m = JSON.parse(text);
		methods.push(m.method);
		if (m.method === 'printer.objects.list') {
			sendJson(sock, { jsonrpc: '2.0', id: m.id, result: { objects: opts.objects ?? [] } });
		} else if (m.method === 'printer.objects.subscribe') {
			const asked = m.params.objects as Record<string, unknown>;
			subscribes.push(asked);
			if (opts.rejectChamber && Object.keys(asked).some((k) => KINDS.test(k)))
				return sendJson(sock, { jsonrpc: '2.0', id: m.id, error: { code: -32602 } });
			sendJson(sock, { jsonrpc: '2.0', id: m.id, result: { status: opts.status ?? BASE_STATUS } });
		}
	};
	ws.server.removeAllListeners('request');
	ws.server.on('request', (_req: IncomingMessage, res: ServerResponse) => res.writeHead(404).end());
	await ws.start();
	cleanup.push(() => ws.stop());
	return { ws, methods, subscribes };
}
const notify = (ws: MiniWsServer, status: Record<string, unknown>) =>
	ws.broadcast({ jsonrpc: '2.0', method: 'notify_status_update', params: [status, 1] });

/** Invented COSMOS-shaped list: about 200 names, unrelated temperature objects among them. */
const cosmosList = (extra: string[] = []) => [
	'webhooks',
	'print_stats',
	'virtual_sdcard',
	'display_status',
	'extruder',
	'heater_bed',
	'temperature_sensor mcu_temp',
	'temperature_sensor host_temp',
	'temperature_sensor raspberry_pi',
	'temperature_sensor toolhead',
	'temperature_sensor nevermore',
	'temperature_fan exhaust_fan',
	'heater_generic dryer',
	...Array.from({ length: 180 }, (_, i) => `fan_generic aux${i}`),
	...extra
];

describe('pickChamberObject', () => {
	it('a COSMOS-like list picks the chamber sensor', () => {
		expect(pickChamberObject(cosmosList([CHAMBER_OBJECT]))).toBe(CHAMBER_OBJECT);
	});
	it('accepts the three read-only kinds and the common names', () => {
		expect(pickChamberObject(['heater_generic chamber'])).toBe('heater_generic chamber');
		expect(pickChamberObject(['temperature_fan chamber'])).toBe('temperature_fan chamber');
		expect(pickChamberObject(['temperature_sensor chamber_temp'])).toBe(
			'temperature_sensor chamber_temp'
		);
		expect(pickChamberObject(['temperature_sensor enclosure'])).toBe(
			'temperature_sensor enclosure'
		);
		expect(pickChamberObject(['temperature_sensor Box'])).toBe('temperature_sensor Box');
	});
	it('orders by name tier, then kind, then alphabetically, whatever the list order', () => {
		expect(pickChamberObject(['temperature_sensor enclosure', 'heater_generic chamber'])).toBe(
			'heater_generic chamber'
		);
		expect(
			pickChamberObject(['temperature_fan chamber', 'heater_generic chamber', CHAMBER_OBJECT])
		).toBe(CHAMBER_OBJECT);
		expect(pickChamberObject(['temperature_fan chamber', 'heater_generic chamber'])).toBe(
			'heater_generic chamber'
		);
		expect(
			pickChamberObject(['temperature_sensor my_chamber', 'temperature_sensor chamber_fan'])
		).toBe('temperature_sensor chamber_fan');
		const a = ['temperature_sensor zz_chamber', 'temperature_sensor aa_enclosure_x'];
		expect(pickChamberObject(a)).toBe('temperature_sensor aa_enclosure_x');
		expect(pickChamberObject([...a].reverse())).toBe('temperature_sensor aa_enclosure_x');
	});
	it('never picks unrelated sensors or other kinds', () => {
		expect(
			pickChamberObject([
				'temperature_sensor mcu',
				'temperature_sensor raspberry_pi',
				'temperature_sensor host',
				'temperature_sensor nevermore',
				'temperature_sensor boxer',
				'extruder',
				'heater_bed',
				'fan_generic chamber',
				'output_pin chamber',
				'chamber',
				'temperature_sensor ',
				'temperature_sensor'
			])
		).toBeUndefined();
	});
	it('hostile names, non-strings, long names and the cap', () => {
		expect(
			pickChamberObject([
				'temperature_sensor __proto__',
				'constructor',
				'temperature_sensor chamber\n',
				'temperature_sensor chamber"}',
				'temperature_sensor  chamber',
				`temperature_sensor chamber${'x'.repeat(MAX_OBJECT_NAME)}`,
				1,
				null,
				{},
				['temperature_sensor chamber']
			])
		).toBeUndefined();
		expect(pickChamberObject(['temperature_sensor chamber__proto__'])).toBe(
			'temperature_sensor chamber__proto__'
		);
		const junk = Array.from({ length: MAX_LISTED_OBJECTS }, (_, i) => `x${i}`);
		expect(pickChamberObject([...junk, CHAMBER_OBJECT])).toBeUndefined();
		expect(pickChamberObject([...junk.slice(1), CHAMBER_OBJECT])).toBe(CHAMBER_OBJECT);
	});
});

describe('normalizeMoonraker: chamber key', () => {
	it('reads each accepted object, ignores unrelated ones and own-property tricks', () => {
		for (const key of [
			'heater_generic chamber',
			'temperature_fan chamber',
			'temperature_sensor chamber_temp',
			'temperature_sensor enclosure'
		])
			expect(normalizeMoonraker({ [key]: { temperature: 28.04 } }).chamberC).toBe(28);
		expect(
			normalizeMoonraker({ 'temperature_sensor mcu_temp': { temperature: 50 } }).chamberC
		).toBeUndefined();
		expect(
			normalizeMoonraker(JSON.parse('{"__proto__":{"temperature":5}}') as never).chamberC
		).toBeUndefined();
	});
	it('an explicit key reads only that own property, null reads none', () => {
		const st = {
			[CHAMBER_OBJECT]: { temperature: 20 },
			'heater_generic chamber': { temperature: 30 }
		};
		expect(normalizeMoonraker(st, undefined, 'heater_generic chamber').chamberC).toBe(30);
		expect(normalizeMoonraker(st, undefined, null).chamberC).toBeUndefined();
		expect(normalizeMoonraker(st, undefined, 'toString').chamberC).toBeUndefined();
		expect(normalizeMoonraker(st).chamberC).toBe(20);
	});
});

describe('chamber discovery on a Moonraker connection', () => {
	const cases: [string, string[], string | undefined][] = [
		['COSMOS-like list', cosmosList([CHAMBER_OBJECT]), CHAMBER_OBJECT],
		['heater_generic only', cosmosList(['heater_generic chamber']), 'heater_generic chamber'],
		['temperature_fan only', cosmosList(['temperature_fan chamber']), 'temperature_fan chamber'],
		[
			'chamber_temp',
			cosmosList(['temperature_sensor chamber_temp']),
			'temperature_sensor chamber_temp'
		],
		['enclosure', cosmosList(['temperature_sensor enclosure']), 'temperature_sensor enclosure'],
		[
			'several candidates',
			cosmosList(['temperature_fan chamber', 'temperature_sensor enclosure', CHAMBER_OBJECT]),
			CHAMBER_OBJECT
		],
		['only unrelated sensors', cosmosList(), undefined]
	];
	for (const profile of [undefined, U1])
		for (const [label, objects, chosen] of cases)
			it(`${profile ? 'U1' : 'generic'}, ${label}: ${chosen ? 'one object, temperature only' : 'no chamberC'}`, async () => {
				const status: Record<string, unknown> = { ...BASE_STATUS };
				// the printer also reports unrelated sensors; they must never be read
				status['temperature_sensor mcu_temp'] = { temperature: 77 };
				if (chosen) status[chosen] = { temperature: 33.3 };
				const m = await mock({ status, objects });
				const seen = collect(adapters.moonraker(cfg(m.ws.port, profile)));
				await until(() => seen.find((x) => x.state === 'printing'));
				await until(() => m.methods.includes('printer.objects.list'));
				const asked = m.subscribes.flatMap((s) => Object.keys(s)).filter((k) => KINDS.test(k));
				if (!chosen) {
					await wait(150);
					expect(m.subscribes).toHaveLength(1);
					expect(asked).toEqual([]);
					expect(seen.every((x) => x.chamberC === undefined)).toBe(true);
					return;
				}
				expect((await until(() => seen.find((x) => x.chamberC !== undefined))).chamberC).toBe(33.3);
				const last = m.subscribes.at(-1)!;
				expect(Object.keys(last).filter((k) => KINDS.test(k))).toEqual([chosen]);
				expect(last[chosen]).toEqual(['temperature']);
				expect(last.print_stats).toBeNull(); // the base set is still asked for
				if (profile) {
					expect(m.methods.slice(0, 2)).toEqual([
						'printer.objects.list',
						'printer.objects.subscribe'
					]);
					expect(m.subscribes).toHaveLength(1);
				} else {
					expect(m.subscribes).toHaveLength(2);
					expect(Object.keys(m.subscribes[0]).filter((k) => KINDS.test(k))).toEqual([]);
				}
				// read requests only
				for (const method of m.methods)
					expect(['printer.objects.subscribe', 'printer.objects.list', 'server.info']).toContain(
						method
					);
			});

	it('U1 keeps its tool objects next to the chosen chamber', async () => {
		const m = await mock({
			objects: ['print_stats', 'extruder', 'extruder1', 'toolhead', 'heater_generic chamber'],
			status: { ...BASE_STATUS, 'heater_generic chamber': { temperature: 41 } }
		});
		const seen = collect(adapters.moonraker(cfg(m.ws.port, U1)));
		await until(() => seen.find((x) => x.chamberC === 41));
		expect(Object.keys(m.subscribes[0])).toEqual([
			'print_stats',
			'display_status',
			'virtual_sdcard',
			'extruder',
			'heater_bed',
			'extruder1',
			'toolhead',
			'heater_generic chamber'
		]);
	});

	it('a refused fuller subscribe falls back to the plain set and reads no chamber', async () => {
		for (const profile of [undefined, U1]) {
			const m = await mock({
				objects: ['heater_generic chamber'],
				rejectChamber: true,
				status: { ...BASE_STATUS, 'heater_generic chamber': { temperature: 30 } }
			});
			const seen = collect(adapters.moonraker(cfg(m.ws.port, profile)));
			await until(() => m.subscribes.length === (profile ? 2 : 3));
			expect(m.subscribes.at(-1)).not.toHaveProperty('heater_generic chamber');
			await until(() => seen.find((x) => x.state === 'printing'));
			notify(m.ws, {
				'heater_generic chamber': { temperature: 44 },
				extruder: { temperature: 211 }
			});
			await until(() => seen.find((x) => x.nozzleC === 211));
			expect(seen.every((x) => x.chamberC === undefined)).toBe(true);
		}
	});

	it('a notify naming another candidate does not change which object is shown', async () => {
		const m = await mock({
			objects: ['heater_generic chamber_heater'],
			status: { ...BASE_STATUS, 'heater_generic chamber_heater': { temperature: 30 } }
		});
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.chamberC === 30));
		await until(() => m.subscribes.length === 2);
		notify(m.ws, {
			[CHAMBER_OBJECT]: { temperature: 99 },
			'temperature_sensor enclosure': { temperature: 99 }
		});
		notify(m.ws, { 'heater_generic chamber_heater': { temperature: 31 } });
		await until(() => seen.find((x) => x.chamberC === 31));
		expect(seen.every((x) => x.chamberC !== 99)).toBe(true);
	});

	it('a printer that lists no chamber never shows one from a notify', async () => {
		const m = await mock({ objects: cosmosList() });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => m.methods.includes('printer.objects.list'));
		notify(m.ws, { [CHAMBER_OBJECT]: { temperature: 44 }, extruder: { temperature: 212 } });
		await until(() => seen.find((x) => x.nozzleC === 212));
		expect(seen.every((x) => x.chamberC === undefined)).toBe(true);
	});

	it('a hostile list: over the cap, non-strings, long names, __proto__ and constructor', async () => {
		const junk = Array.from({ length: MAX_LISTED_OBJECTS }, (_, i) => `x${i}`);
		const objects = [
			'temperature_sensor __proto__',
			'temperature_sensor constructor',
			1,
			null,
			{},
			`temperature_sensor chamber${'y'.repeat(MAX_OBJECT_NAME)}`,
			...junk,
			CHAMBER_OBJECT // past the cap
		];
		const m = await mock({ objects });
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.state === 'printing'));
		await until(() => m.methods.includes('printer.objects.list'));
		await wait(150);
		expect(m.subscribes).toHaveLength(1);
		expect(seen.every((x) => x.chamberC === undefined)).toBe(true);
	});

	it('a reconnect starts from no chamber and chooses again', async () => {
		const m = await mock({
			objects: ['heater_generic chamber'],
			status: { ...BASE_STATUS, 'heater_generic chamber': { temperature: 30 } }
		});
		const seen = collect(adapters.moonraker(cfg(m.ws.port)));
		await until(() => seen.find((x) => x.chamberC === 30));
		m.ws.dropClients();
		await until(() => seen.find((x) => x.state === 'offline'));
		const before = seen.length;
		await until(() => seen.slice(before).find((x) => x.chamberC === 30), 9000);
		await until(() => m.subscribes.length === 4);
		expect(Object.keys(m.subscribes[2]).filter((k) => KINDS.test(k))).toEqual([]);
		expect(Object.keys(m.subscribes[3]).filter((k) => KINDS.test(k))).toEqual([
			'heater_generic chamber'
		]);
	}, 12000);
});
