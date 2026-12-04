import { describe, expect, it } from 'vitest';
import { openDb, runMigrations } from '../db';
import { organization, user } from '../db/schema';
import { ApiError } from '../access';
import { configFromInput, createPrinter, toPublic, updatePrinter } from './store';
import { decryptSecrets } from './secrets';

function setup() {
	const db = openDb(':memory:');
	runMigrations(db);
	db.insert(user).values({ id: 'u1', name: 'U', email: 'u@example.test' }).run();
	db.insert(organization).values({ id: 'o', name: 'O', slug: 'o', createdAt: new Date() }).run();
	return db;
}
const body = (secrets: Record<string, string>) => ({
	name: 'U1',
	kind: 'moonraker',
	host: '10.0.0.10',
	catalogId: 'snapmaker-u1',
	secrets
});

describe('Moonraker profile (Snapmaker U1)', () => {
	it('is stored as kind moonraker, shown back as an identifier, and reaches the adapter config', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', body({ profile: 'snapmaker-u1' }));
		expect(row.kind).toBe('moonraker');
		expect(row.port).toBeNull();
		expect(toPublic(row, true).identifiers).toEqual({ profile: 'snapmaker-u1' });
		expect(decryptSecrets(row.secretEnc).profile).toBe('snapmaker-u1');
		const cfg = configFromInput(db, 'o', { id: row.id, host: '10.0.0.10' });
		expect(cfg.secrets.profile).toBe('snapmaker-u1');
	});
	it('a generic Klipper printer has none', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', body({}));
		expect(toPublic(row, true).identifiers).toEqual({});
	});
	it('an unknown profile is refused, an empty one clears it', () => {
		const db = setup();
		expect(() => createPrinter(db, 'o', 'u1', body({ profile: 'other' }))).toThrow(ApiError);
		const row = createPrinter(db, 'o', 'u1', body({ profile: 'snapmaker-u1', apiKey: 'K' }));
		const next = updatePrinter(db, row.id, 'o', { name: 'Renamed' });
		expect(decryptSecrets(next.secretEnc)).toMatchObject({ profile: 'snapmaker-u1', apiKey: 'K' });
		const cleared = updatePrinter(db, row.id, 'o', { secrets: { profile: '' } });
		expect(decryptSecrets(cleared.secretEnc).profile).toBeUndefined();
	});
	it('moving the address keeps the profile (not a secret) but not the API key', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', body({ profile: 'snapmaker-u1', apiKey: 'K' }));
		expect(() => updatePrinter(db, row.id, 'o', { host: '10.0.0.11' })).toThrow(/Re-enter/);
		const moved = updatePrinter(db, row.id, 'o', { host: '10.0.0.11', secrets: { apiKey: 'N' } });
		expect(decryptSecrets(moved.secretEnc)).toMatchObject({ profile: 'snapmaker-u1', apiKey: 'N' });
	});
	it('is dropped on kinds that do not use it', () => {
		const db = setup();
		const row = createPrinter(db, 'o', 'u1', {
			name: 'O',
			kind: 'octoprint',
			host: '10.0.0.12',
			secrets: { apiKey: 'K', profile: 'snapmaker-u1' }
		});
		expect(decryptSecrets(row.secretEnc).profile).toBeUndefined();
	});
	it('is never kept on a printer that has a share link', () => {
		const db = setup();
		const link = 'https://shared-testtoken12345678.octoeverywhere.com';
		const row = createPrinter(db, 'o', 'u1', {
			name: 'L',
			kind: 'moonraker',
			secrets: { shareLink: link, profile: 'snapmaker-u1' }
		});
		expect(decryptSecrets(row.secretEnc).profile).toBeUndefined();
		expect(toPublic(row, true).identifiers.profile).toBeUndefined();
		// a LAN U1 that gains a link loses the profile
		const lan = createPrinter(db, 'o', 'u1', body({ profile: 'snapmaker-u1' }));
		const linked = updatePrinter(db, lan.id, 'o', { secrets: { shareLink: link } });
		expect(decryptSecrets(linked.secretEnc).profile).toBeUndefined();
	});
});
