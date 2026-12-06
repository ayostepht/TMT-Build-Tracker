import { describe, expect, it } from 'vitest';
import { CONNECTION_OPTIONS, connectionOptionsFor } from './connection-options.ts';
import { PRINTER_KIND_INFO, PRINTER_KINDS } from './status.ts';
import { catalogPrinter } from './catalog.ts';
import { supportsShareLink } from './share-link.ts';

describe('connection options', () => {
	it('has unique keys and covers every printer kind', () => {
		const keys = CONNECTION_OPTIONS.map((o) => o.key);
		expect(new Set(keys).size).toBe(keys.length);
		for (const k of PRINTER_KINDS) expect(CONNECTION_OPTIONS.some((o) => o.kind === k)).toBe(true);
	});

	it('Elegoo, the Snapmaker U1, and Klipper and COSMOS (LAN and link) are marked verified on real hardware', () => {
		expect(
			CONNECTION_OPTIONS.filter((o) => o.verifiedOnHardware)
				.map((o) => o.key)
				.sort()
		).toEqual([
			'centauri-cosmos-lan',
			'elegoo-lan',
			'klipper-lan',
			'octoeverywhere-elegoo',
			'octoeverywhere-klipper',
			'snapmaker-u1-lan'
		]);
	});

	it('link options exist exactly for the kinds that can use a link, and require the link', () => {
		const links = CONNECTION_OPTIONS.filter((o) => o.via === 'link');
		expect(links.map((o) => o.kind).sort()).toEqual(['elegoo-sdcp', 'moonraker', 'octoprint']);
		for (const o of links) {
			expect(supportsShareLink(o.kind)).toBe(true);
			const f = o.fields.find((x) => x.key === 'shareLink')!;
			expect(f).toMatchObject({ where: 'secrets', required: true, secret: true });
			expect(o.fields.some((x) => x.key === 'host')).toBe(false);
		}
		expect(supportsShareLink('bambu-lan')).toBe(false);
		expect(supportsShareLink('manual')).toBe(false);
	});

	it('secret fields agree with PRINTER_KIND_INFO', () => {
		for (const o of CONNECTION_OPTIONS) {
			const known = new Map(PRINTER_KIND_INFO[o.kind].secrets.map((s) => [s.key, s.secret]));
			for (const f of o.fields.filter((x) => x.where === 'secrets')) {
				expect(known.has(f.key)).toBe(true);
				expect(known.get(f.key)).toBe(f.secret);
			}
		}
	});

	it('manual takes no address and no secrets', () => {
		const m = CONNECTION_OPTIONS.find((o) => o.key === 'manual')!;
		expect(m.label).toBe('Not connected');
		expect(m.fields.some((f) => f.key === 'host' || f.where === 'secrets')).toBe(false);
	});

	it('hosted mode offers links and Not connected only', () => {
		const hosted = connectionOptionsFor(true);
		expect(hosted.filter((o) => o.available).map((o) => o.key)).toEqual([
			'octoeverywhere-elegoo',
			'octoeverywhere-klipper',
			'octoeverywhere-octoprint',
			'manual'
		]);
		expect(hosted.find((o) => o.key === 'elegoo-lan')!.unavailableReason).toMatch(/hosted site/);
		expect(connectionOptionsFor(false).every((o) => o.available)).toBe(true);
	});

	it('Centauri Carbon (COSMOS): a Klipper-kind LAN option with its profile, verified, not hosted', () => {
		const o = CONNECTION_OPTIONS.find((x) => x.key === 'centauri-cosmos-lan')!;
		expect(o).toMatchObject({
			label: 'Centauri Carbon (COSMOS)',
			kind: 'moonraker',
			via: 'lan',
			group: 'lan',
			hosted: false,
			verifiedOnHardware: true,
			camera: true,
			profile: 'centauri-carbon-cosmos',
			defaultCatalogId: 'elegoo-centauri-carbon'
		});
		expect(catalogPrinter(o.defaultCatalogId!)).toBeTruthy();
		expect(o.fields.map((f) => f.key)).toEqual(['name', 'host', 'port', 'apiKey', 'catalogId']);
		expect(o.fields.find((f) => f.key === 'apiKey')?.required).toBe(false);
		expect(connectionOptionsFor(true).find((x) => x.key === o.key)!.available).toBe(false);
	});

	it('Snapmaker U1: a Klipper-kind LAN option with its profile and model, verified, not hosted', () => {
		const o = CONNECTION_OPTIONS.find((x) => x.key === 'snapmaker-u1-lan')!;
		expect(o).toMatchObject({
			label: 'Snapmaker U1',
			kind: 'moonraker',
			via: 'lan',
			group: 'lan',
			hosted: false,
			verifiedOnHardware: true,
			camera: true,
			profile: 'snapmaker-u1',
			defaultCatalogId: 'snapmaker-u1'
		});
		expect(catalogPrinter(o.defaultCatalogId!)).toBeTruthy();
		expect(o.fields.map((f) => f.key)).toEqual(['name', 'host', 'port', 'apiKey', 'catalogId']);
		expect(o.fields.find((f) => f.key === 'apiKey')?.required).toBe(false);
		// the generic option has no profile
		expect(CONNECTION_OPTIONS.find((x) => x.key === 'klipper-lan')!.profile).toBeUndefined();
		// unavailable on the hosted site
		const hosted = connectionOptionsFor(true).find((x) => x.key === 'snapmaker-u1-lan')!;
		expect(hosted.available).toBe(false);
		expect(hosted.unavailableReason).toMatch(/hosted site/);
	});
});
