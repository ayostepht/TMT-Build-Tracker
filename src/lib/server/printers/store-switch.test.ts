/**
 * Changing a saved printer's connection type (Elegoo to COSMOS, Klipper to COSMOS, an
 * OctoEverywhere link to another printer type): same printer row, a fresh connection. Nothing
 * from the old connection survives (port, keys, profile, custom camera address, last status),
 * the hosted rules still hold, and the Supervisor reconnects with the new adapter.
 */
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PrinterConfig } from './types';
import { ApiError } from '../access';
import { QuotaError } from '../quota';
import { openDb, runMigrations } from '../db';
import { organization, printerJobs, printers, user } from '../db/schema';
import { decryptSecrets } from './secrets';
import { configFromInput, createPrinter, toPublic, updatePrinter } from './store';
import { Supervisor } from './supervisor';

const LINK = 'https://shared-testtoken12345678.octoeverywhere.com';
const LINK2 = 'https://shared-secondtoken87654321.octoeverywhere.com';
afterEach(() => vi.unstubAllEnvs());

function setup() {
	const db = openDb(':memory:');
	runMigrations(db);
	db.insert(user).values({ id: 'u1', name: 'U', email: 'u@example.test' }).run();
	db.insert(organization).values({ id: 'o', name: 'O', slug: 'o', createdAt: new Date() }).run();
	return db;
}
const COSMOS = { profile: 'centauri-carbon-cosmos' };
const elegoo = () => ({
	name: 'Shop Centauri',
	kind: 'elegoo-sdcp',
	host: '10.0.0.20',
	port: 3030,
	catalogId: 'elegoo-centauri-carbon',
	cameraUrl: 'http://10.0.0.20:3031/video',
	secrets: { mainboardId: 'ABC123' }
});
const secretsOf = (row: { secretEnc: string | null }) => decryptSecrets(row.secretEnc);

describe('switching a printer to another connection type', () => {
	it('Elegoo LAN to COSMOS keeps the row, drops the SDCP port, id, camera address and last status', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', elegoo());
		db.update(printers)
			.set({ lastStatus: { state: 'idle', progress: null }, lastSeenAt: new Date() })
			.where(eq(printers.id, row.id))
			.run();
		db.insert(printerJobs)
			.values({ printerId: row.id, plateNumber: 2, fileName: 'plate_2.gcode', status: 'done' })
			.run();
		const next = updatePrinter(db, row.id, 'o', {
			name: 'Shop Centauri',
			kind: 'moonraker',
			host: '10.0.0.20',
			port: null,
			secrets: COSMOS
		});
		expect(next).toMatchObject({
			id: row.id,
			name: 'Shop Centauri',
			kind: 'moonraker',
			host: '10.0.0.20',
			port: null,
			catalogId: 'elegoo-centauri-carbon',
			enabled: true,
			cameraUrl: null,
			lastStatus: null,
			lastSeenAt: null
		});
		expect(secretsOf(next)).toEqual(COSMOS); // the mainboard id is gone
		expect(toPublic(next, true).identifiers).toEqual(COSMOS);
		// history stays with the printer
		expect(
			db.select().from(printerJobs).where(eq(printerJobs.printerId, row.id)).all()
		).toHaveLength(1);
	});

	it('a stale port does not survive even when the request leaves the port out', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', elegoo());
		const next = updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: COSMOS });
		expect(next.port).toBeNull();
		expect(next.cameraUrl).toBeNull();
		// a port typed with the switch is kept
		const typed = createPrinter(db, 'o', 'u1', elegoo());
		expect(
			updatePrinter(db, typed.id, 'o', { kind: 'moonraker', port: 7125, secrets: COSMOS }).port
		).toBe(7125);
	});

	it('Klipper to COSMOS (same kind, new profile) is a fresh connection too: key and port dropped', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'K',
			kind: 'moonraker',
			host: '10.0.0.21',
			port: 7125,
			cameraUrl: 'http://10.0.0.21:8080/old',
			secrets: { apiKey: 'KEY' }
		});
		const next = updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: COSMOS });
		expect(secretsOf(next)).toEqual(COSMOS);
		expect(next.port).toBeNull();
		expect(next.cameraUrl).toBeNull();
	});

	it('COSMOS back to generic Klipper clears the profile (an empty one is named by the form)', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'C',
			kind: 'moonraker',
			host: '10.0.0.22',
			secrets: { ...COSMOS, apiKey: 'KEY' }
		});
		const next = updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: { profile: '' } });
		expect(secretsOf(next)).toEqual({});
		expect(toPublic(next, true).identifiers).toEqual({});
	});

	it('an edit that does not change the type keeps everything, an unchanged profile too', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'C',
			kind: 'moonraker',
			host: '10.0.0.22',
			port: 80,
			cameraUrl: 'http://10.0.0.22:8080/stream',
			secrets: { ...COSMOS, apiKey: 'KEY' }
		});
		db.update(printers)
			.set({ lastStatus: { state: 'idle', progress: null } })
			.where(eq(printers.id, row.id))
			.run();
		for (const body of [
			{ name: 'Renamed' },
			{ kind: 'moonraker', name: 'Renamed' },
			{ kind: 'moonraker', secrets: COSMOS, name: 'Renamed' }
		]) {
			const next = updatePrinter(db, row.id, 'o', body);
			expect(secretsOf(next)).toEqual({ ...COSMOS, apiKey: 'KEY' });
			expect(next).toMatchObject({
				port: 80,
				cameraUrl: 'http://10.0.0.22:8080/stream',
				lastStatus: { state: 'idle', progress: null }
			});
		}
		// a generic Klipper printer edited with an empty profile is not "changed" either
		const gen = createPrinter(db, 'o', 'u1', {
			name: 'G',
			kind: 'moonraker',
			host: '10.0.0.23',
			port: 7125,
			secrets: { apiKey: 'K2' }
		});
		const same = updatePrinter(db, gen.id, 'o', { kind: 'moonraker', secrets: { profile: '' } });
		expect(secretsOf(same)).toEqual({ apiKey: 'K2' });
		expect(same.port).toBe(7125);
	});

	it('an unknown profile is still refused on a switch', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', elegoo());
		expect(() =>
			updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: { profile: 'nope' } })
		).toThrow(ApiError);
	});

	it('a connection test of a switched printer uses none of the old connection', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'K',
			kind: 'moonraker',
			host: '10.0.0.21',
			port: 7125,
			secrets: { apiKey: 'KEY' }
		});
		const cfg = configFromInput(db, 'o', {
			id: row.id,
			kind: 'moonraker',
			host: '10.0.0.21',
			port: null,
			secrets: COSMOS
		});
		expect(cfg).toMatchObject({ kind: 'moonraker', port: null, secrets: COSMOS });
		// the same test without a type change keeps the stored key
		const keep = configFromInput(db, 'o', { id: row.id, kind: 'moonraker', host: '10.0.0.21' });
		expect(keep.secrets.apiKey).toBe('KEY');
		expect(keep.port).toBe(7125);
	});

	it('a link printer can become a LAN COSMOS printer with a typed address; the link is gone', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'L',
			kind: 'moonraker',
			secrets: { shareLink: LINK }
		});
		expect(() =>
			updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: { ...COSMOS, shareLink: '' } })
		).toThrow(/printer address/);
		const next = updatePrinter(db, row.id, 'o', {
			kind: 'moonraker',
			host: '10.0.0.24',
			secrets: { ...COSMOS, shareLink: '' }
		});
		expect(next.host).toBe('10.0.0.24');
		expect(secretsOf(next)).toEqual(COSMOS);
	});

	it('a connected printer becomes not connected and back, keeping its row and history', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', elegoo());
		db.insert(printerJobs)
			.values({ printerId: row.id, plateNumber: 1, fileName: 'p1.gcode', status: 'done' })
			.run();
		const man = updatePrinter(db, row.id, 'o', { kind: 'manual' });
		expect(man).toMatchObject({
			id: row.id,
			name: 'Shop Centauri',
			kind: 'manual',
			port: null,
			cameraUrl: null,
			cameraEnabled: false,
			catalogId: 'elegoo-centauri-carbon',
			lastStatus: null
		});
		expect(secretsOf(man)).toEqual({});
		// leaving it needs an address (or link)
		expect(() => updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: COSMOS })).toThrow(
			/printer address/
		);
		const back = updatePrinter(db, row.id, 'o', {
			kind: 'moonraker',
			host: '10.0.0.20',
			cameraEnabled: true,
			secrets: COSMOS
		});
		expect(back).toMatchObject({
			id: row.id,
			kind: 'moonraker',
			host: '10.0.0.20',
			cameraEnabled: true
		});
		expect(
			db.select().from(printerJobs).where(eq(printerJobs.printerId, row.id)).all()
		).toHaveLength(1);
	});

	it('a link printer switched to Not connected loses its link', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'L',
			kind: 'octoprint',
			secrets: { shareLink: LINK, apiKey: 'K' }
		});
		const man = updatePrinter(db, row.id, 'o', { kind: 'manual' });
		expect(secretsOf(man)).toEqual({});
		expect(man.host).not.toBe('octoeverywhere');
	});

	it('a connection test of a link printer switched to another link type reuses the stored link only', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'L',
			kind: 'elegoo-sdcp',
			secrets: { shareLink: LINK }
		});
		const cfg = configFromInput(db, 'o', {
			id: row.id,
			kind: 'moonraker',
			host: 'octoeverywhere',
			secrets: {}
		});
		expect(cfg.secrets).toEqual({ shareLink: LINK });
		const lan = configFromInput(db, 'o', {
			id: row.id,
			kind: 'moonraker',
			host: '10.0.0.30',
			secrets: {}
		});
		expect(lan.secrets).toEqual({});
		expect(lan.host).toBe('10.0.0.30');
	});

	it('the supervisor reconnects with the new adapter and the old one is closed', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', elegoo());
		const made: { kind: string; closed: boolean; secrets: PrinterConfig['secrets'] }[] = [];
		const fake = (cfg: PrinterConfig) => {
			const rec = { kind: cfg.kind, closed: false, secrets: cfg.secrets };
			made.push(rec);
			return {
				status$: () => () => {},
				close: () => {
					rec.closed = true;
				}
			};
		};
		const sup = new Supervisor(db, {
			'elegoo-sdcp': fake,
			moonraker: fake,
			octoprint: fake,
			'bambu-lan': fake,
			manual: fake
		});
		sup.start();
		expect(made.map((m) => m.kind)).toEqual(['elegoo-sdcp']);
		const next = updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: COSMOS });
		sup.refresh(next.id);
		expect(made.map((m) => m.kind)).toEqual(['elegoo-sdcp', 'moonraker']);
		expect(made[0].closed).toBe(true);
		expect(made[1].secrets).toEqual(COSMOS);
		sup.stop();
	});
});

describe('hosted site (TMT_MODE=public)', () => {
	const hosted = () => {
		vi.stubEnv('TMT_MODE', 'public');
		vi.stubEnv('BETTER_AUTH_SECRET', 'unit-test-secret-not-for-production-0123456789abcdef');
		return setup();
	};
	const linkPrinter = (db: ReturnType<typeof setup>, kind = 'elegoo-sdcp', link = LINK) =>
		createPrinter(db, 'o', 'u1', { name: 'L', kind, secrets: { shareLink: link } });

	it('a LAN COSMOS connection is refused on a switch', () => {
		const db = hosted();
		const row = linkPrinter(db);
		const err = (() => {
			try {
				updatePrinter(db, row.id, 'o', {
					kind: 'moonraker',
					host: '10.0.0.24',
					secrets: { ...COSMOS, shareLink: '' }
				});
			} catch (e) {
				return e;
			}
		})();
		expect(err).toBeInstanceOf(ApiError);
		expect((err as ApiError).status).toBe(403);
		expect(db.select().from(printers).where(eq(printers.id, row.id)).get()?.kind).toBe(
			'elegoo-sdcp'
		);
	});

	it('Elegoo link to Klipper link to OctoPrint link: the stored link is reused, nothing else is, and the cap does not count it twice', () => {
		const db = hosted();
		vi.stubEnv('QUOTA_LINK_PRINTERS_PER_WORKSPACE', '1');
		const row = linkPrinter(db);
		const k = updatePrinter(db, row.id, 'o', { kind: 'moonraker', host: 'octoeverywhere' });
		expect(k).toMatchObject({ id: row.id, kind: 'moonraker', host: 'octoeverywhere', port: null });
		expect(secretsOf(k)).toEqual({ shareLink: LINK });
		const o = updatePrinter(db, row.id, 'o', { kind: 'octoprint', secrets: { apiKey: 'K' } });
		expect(secretsOf(o)).toEqual({ shareLink: LINK, apiKey: 'K' });
		// a typed link replaces it; an empty one is "no link" and a hosted site refuses the rest
		const n = updatePrinter(db, row.id, 'o', { kind: 'moonraker', secrets: { shareLink: LINK2 } });
		expect(secretsOf(n)).toEqual({ shareLink: LINK2 });
		expect(() =>
			updatePrinter(db, row.id, 'o', { kind: 'octoprint', secrets: { shareLink: '' } })
		).toThrow(ApiError);
	});

	it('the stored link is never reused for a LAN address, from LAN or from not connected', () => {
		const db = hosted();
		const row = linkPrinter(db);
		expect(() => updatePrinter(db, row.id, 'o', { kind: 'moonraker', host: '10.0.0.24' })).toThrow(
			ApiError
		); // hosted refuses the LAN printer, the link is not turned into a LAN one
		const man = createPrinter(db, 'o', 'u1', { name: 'M', kind: 'manual' });
		expect(() => updatePrinter(db, man.id, 'o', { kind: 'moonraker' })).toThrow(
			/shared link again/
		);
	});

	it('switching to and from not connected obeys the manual cap without counting the printer itself', () => {
		const db = hosted();
		vi.stubEnv('QUOTA_MANUAL_PRINTERS_PER_WORKSPACE', '1');
		const l = linkPrinter(db);
		const toManual = updatePrinter(db, l.id, 'o', { kind: 'manual' });
		expect(toManual).toMatchObject({ id: l.id, kind: 'manual', port: null, lastStatus: null });
		expect(secretsOf(toManual)).toEqual({});
		// the one slot is taken by itself: another printer cannot join it
		const l2 = linkPrinter(db, 'octoprint', LINK2);
		let err: unknown;
		try {
			updatePrinter(db, l2.id, 'o', { kind: 'manual' });
		} catch (e) {
			err = e;
		}
		expect(err).toBeInstanceOf(QuotaError);
		// and back to a link: needs a link, and its own slot is freed
		const back = updatePrinter(db, l.id, 'o', {
			kind: 'elegoo-sdcp',
			secrets: { shareLink: LINK }
		});
		expect(back).toMatchObject({ id: l.id, kind: 'elegoo-sdcp', cameraUrl: null });
		expect(updatePrinter(db, l2.id, 'o', { kind: 'manual' }).kind).toBe('manual');
	});

	it('the link cap holds when a not-connected printer is switched to a link', () => {
		const db = hosted();
		vi.stubEnv('QUOTA_LINK_PRINTERS_PER_WORKSPACE', '1');
		linkPrinter(db);
		const manual = createPrinter(db, 'o', 'u1', { name: 'M', kind: 'manual' });
		let err: unknown;
		try {
			updatePrinter(db, manual.id, 'o', {
				kind: 'moonraker',
				secrets: { shareLink: LINK2 }
			});
		} catch (e) {
			err = e;
		}
		expect(err).toBeInstanceOf(QuotaError);
	});

	it('pausing and renaming stay possible on any row', () => {
		const db = hosted();
		const row = linkPrinter(db);
		expect(updatePrinter(db, row.id, 'o', { name: 'Renamed', enabled: false }).name).toBe(
			'Renamed'
		);
	});
});
