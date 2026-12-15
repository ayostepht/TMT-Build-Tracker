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

/**
 * The address a pending, unexpired invitation was sent to, for prefilling the sign-in and
 * sign-up forms of someone who opened that invitation link. Any other id (unknown, accepted,
 * declined, canceled, expired) gives null, so nothing is revealed about it.
 */
export function invitedEmailFromRedirect(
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
	return row?.email ?? null;
}
