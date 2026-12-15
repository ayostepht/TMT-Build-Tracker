import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, runMigrations, type Db } from './db';
import { invitation, organization, user } from './db/schema';
import { inviteIdFromRedirect, invitedEmailFromRedirect } from './invite-email';

describe('inviteIdFromRedirect', () => {
	it('reads the id from the invite page path', () => {
		expect(inviteIdFromRedirect('/invite/abc123')).toBe('abc123');
		expect(inviteIdFromRedirect('/invite/a%20b')).toBe('a b');
	});
	it('ignores anything else', () => {
		for (const v of [
			null,
			undefined,
			'',
			'/',
			'/builds/x',
			'/invite/',
			'/invite/a/b',
			'/invite/%E0%A4%A'
		])
			expect(inviteIdFromRedirect(v)).toBeNull();
	});
});

describe('invitedEmailFromRedirect', () => {
	let db: Db;
	const now = new Date('2026-01-10T00:00:00Z');
	beforeEach(() => {
		db = openDb(':memory:');
		runMigrations(db);
		db.insert(user)
			.values({
				id: 'u1',
				name: 'U',
				email: 'u1@example.test',
				emailVerified: true,
				createdAt: now
			})
			.run();
		db.insert(organization)
			.values({ id: 'o1', name: 'Chapter', slug: 'chapter', createdAt: now })
			.run();
		const add = (id: string, status: string, expiresAt: Date) =>
			db
				.insert(invitation)
				.values({
					id,
					organizationId: 'o1',
					email: `${id}@example.test`,
					role: 'editor',
					status,
					expiresAt,
					inviterId: 'u1'
				})
				.run();
		add('ok', 'pending', new Date('2026-01-20T00:00:00Z'));
		add('old', 'pending', new Date('2026-01-01T00:00:00Z'));
		add('used', 'accepted', new Date('2026-01-20T00:00:00Z'));
	});
	it('gives the address of a pending, unexpired invitation only', () => {
		expect(invitedEmailFromRedirect(db, '/invite/ok', now)).toBe('ok@example.test');
		expect(invitedEmailFromRedirect(db, '/invite/old', now)).toBeNull();
		expect(invitedEmailFromRedirect(db, '/invite/used', now)).toBeNull();
		expect(invitedEmailFromRedirect(db, '/invite/nope', now)).toBeNull();
		expect(invitedEmailFromRedirect(db, '/builds/ok', now)).toBeNull();
	});
});
