import { and, eq, gt } from 'drizzle-orm';
import type { Db } from './db';
import { invitation } from './db/schema';

/**
 * The invitation id inside a validated redirect value (`/invite/<encoded id>`, as the invite
 * page builds it), or null for any other target.
 */
export function inviteIdFromRedirect(redirectTo: string | null | undefined): string | null {
	const m = /^\/invite\/([^/?#]+)\/?$/.exec(redirectTo ?? '');
	if (!m) return null;
	try {
		const id = decodeURIComponent(m[1]);
		return id && id.length <= 200 ? id : null;
	} catch {
		return null;
	}
}

const DOTS = '\u2022\u2022\u2022';

/**
 * A hint at an email address that does not give it away: the first character of the local part,
 * three dots (always three, whatever the length), then the full domain. A one-character local part
 * shows only the dots. Anything that is not `local@domain` gives dots only.
 */
export function maskEmail(address: string | null | undefined): string {
	const s = (address ?? '').trim();
	const at = s.lastIndexOf('@');
	if (at < 1 || at === s.length - 1) return DOTS;
	const local = s.slice(0, at);
	const domain = s.slice(at + 1);
	if (/\s/.test(domain) || local.includes('@')) return DOTS;
	// Code points, not UTF-16 units: one emoji is one character.
	const chars = Array.from(local);
	return `${chars.length > 1 ? chars[0] : ''}${DOTS}@${domain}`;
}

/**
 * A masked hint of the address a pending, unexpired invitation was sent to, for the sign-in and
 * sign-up pages of someone who opened that invitation link. The full address is never returned
 * from here. Any other id (unknown, accepted, declined, canceled, expired) gives null, so nothing
 * is revealed about it.
 */
export function invitedEmailHintFromRedirect(
	db: Db,
	redirectTo: string | null | undefined,
	now = new Date()
): string | null {
	const id = inviteIdFromRedirect(redirectTo);
	if (!id) return null;
	const row = db
		.select({ email: invitation.email })
		.from(invitation)
		.where(
			and(eq(invitation.id, id), eq(invitation.status, 'pending'), gt(invitation.expiresAt, now))
		)
		.get();
	return row ? maskEmail(row.email) : null;
}
