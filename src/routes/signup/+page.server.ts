import { redirect } from '@sveltejs/kit';
import { accountsPaused, effectiveSignup } from '#lib/server/auth-policy.ts';
import { appMode, oidcConfig, signupMode } from '#lib/server/config.ts';
import { getDb } from '#lib/server/db/index.ts';
import { invitedEmailHintFromRedirect } from '#lib/server/invite-email.ts';
import { safeRedirect } from '#lib/server/teams.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const to = safeRedirect(url.searchParams.get('redirect'));
	if (locals.user) redirect(303, to ?? '/');
	const publicMode = appMode() === 'public';
	// Public mode has no password sign-up: Google/GitHub sign-in creates the account.
	if (publicMode) redirect(303, to ? `/login?redirect=${encodeURIComponent(to)}` : '/login');
	const oidc = oidcConfig();
	return {
		sso: oidc ? { providerName: oidc.providerName } : null,
		signup: effectiveSignup(getDb(), { publicMode, signup: signupMode() }),
		accountsPaused: accountsPaused(getDb()),
		redirectTo: to,
		// A masked hint, only for someone who came from a pending invitation link; the full address
		// never reaches the page.
		invitedEmailHint: invitedEmailHintFromRedirect(getDb(), to)
	};
};
