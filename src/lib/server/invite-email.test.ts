import { beforeEach, describe, expect, it } from 'vitest';
import { openDb, runMigrations, type Db } from './db';
import { invitation, organization, user } from './db/schema';
import { safeRedirect } from './teams';
import { inviteIdFromRedirect, invitedEmailHintFromRedirect, maskEmail } from './invite-email';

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

describe('maskEmail', () => {
	it('keeps the first character, three dots and the domain', () => {
		expect(maskEmail('sam@example.com')).toBe('s\u2022\u2022\u2022@example.com');
		expect(maskEmail('sa@example.com')).toBe('s\u2022\u2022\u2022@example.com');
	});
	it('shows only the dots for a one-character local part', () => {
		expect(maskEmail('s@example.com')).toBe('\u2022\u2022\u2022@example.com');
	});
	it('uses the same three dots for a long local part', () => {
		expect(maskEmail('a.very.long.local.part@example.com')).toBe('a\u2022\u2022\u2022@example.com');
	});
	it('handles plus-addresses, subdomains and uppercase', () => {
		expect(maskEmail('s+tag@x.org')).toBe('s\u2022\u2022\u2022@x.org');
		expect(maskEmail('sam@mail.chapter.example.org')).toBe(
			's\u2022\u2022\u2022@mail.chapter.example.org'
		);
		expect(maskEmail('SAM@Example.COM')).toBe('S\u2022\u2022\u2022@Example.COM');
	});
	it('counts code points, so an astral character is one character', () => {
		expect(maskEmail('\u{1F600}@x.org')).toBe('\u2022\u2022\u2022@x.org');
		expect(maskEmail('\u{1F600}a@x.org')).toBe('\u{1F600}\u2022\u2022\u2022@x.org');
	});
	it('gives dots only for malformed input, without throwing', () => {
		for (const v of ['no-at-sign', '', '@x.org', 'sam@', null, undefined, 'a@b@c'])
			expect(maskEmail(v)).toBe('\u2022\u2022\u2022');
	});
});

describe('invitedEmailHintFromRedirect', () => {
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
	it('gives the masked address of a pending, unexpired invitation only', () => {
		const hint = invitedEmailHintFromRedirect(db, '/invite/ok', now);
		expect(hint).toBe('o\u2022\u2022\u2022@example.test');
		expect(hint).not.toContain('ok@');
		expect(invitedEmailHintFromRedirect(db, '/invite/old', now)).toBeNull();
		expect(invitedEmailHintFromRedirect(db, '/invite/used', now)).toBeNull();
		expect(invitedEmailHintFromRedirect(db, '/invite/nope', now)).toBeNull();
		expect(invitedEmailHintFromRedirect(db, '/builds/ok', now)).toBeNull();
	});
	it('never throws on malformed escapes or an encoded NUL, as /login and /signup call it', () => {
		for (const raw of [
			'/invite/%E0%A4%A',
			'/invite/%',
			'/invite/%00',
			'/invite/ok%00',
			'/invite/%zz',
			'/invite/%C0%AE'
		]) {
			const to = safeRedirect(raw);
			expect(() => invitedEmailHintFromRedirect(db, to, now)).not.toThrow();
			expect(invitedEmailHintFromRedirect(db, to, now)).toBeNull();
		}
		// And the query-string decoding the pages start from.
		for (const q of ['%E0%A4%A', '%00', '%', '/invite/%00', '/invite/%E0%A4%A'])
			expect(() =>
				invitedEmailHintFromRedirect(
					db,
					safeRedirect(new URL(`http://x/login?redirect=${q}`).searchParams.get('redirect')),
					now
				)
			).not.toThrow();
	});
});
