<script lang="ts">
	import AppMark from '#lib/components/AppMark.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authClient } from '#lib/auth-client.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let name = $state('');
	let email = $state('');
	let password = $state('');
	let error = $state('');
	let busy = $state(false);

	async function submit(e: SubmitEvent) {
		e.preventDefault();
		busy = true;
		error = '';
		const res = await authClient.signUp.email({ name, email, password });
		busy = false;
		if (res.error) {
			error = res.error.message ?? 'Sign up failed';
			return;
		}
		// One navigation: goto re-runs every load (`invalidateAll`), so the root layout reads the new
		// session and the page never shows signed-out data. A separate invalidateAll() first would
		// re-run this page's load, which redirects once signed in, and goto would then navigate a
		// second time to the same place. The target is read from `data` before it can be replaced.
		const dest = data.redirectTo ?? resolve('/(app)');
		// redirectTo is validated server-side (same-origin relative path only)
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		await goto(dest, { invalidateAll: true });
	}

	async function sso() {
		await authClient.signIn.social({
			provider: 'oidc',
			callbackURL: data.redirectTo ?? '/',
			errorCallbackURL: data.redirectTo
				? `/login?redirect=${encodeURIComponent(data.redirectTo)}`
				: '/login'
		});
	}
</script>

<svelte:head><title>Create account · TMT Build Tracker</title></svelte:head>

<main id="main" class="wrap" tabindex="-1">
	<div class="card auth">
		<div>
			<div class="brand-lockup"><AppMark size={24} />TMT Build Tracker</div>
			<h1>Create account</h1>
		</div>
		{#if error}<div class="error" role="alert">{error}</div>{/if}
		{#if data.accountsPaused}
			<p class="muted" role="status" data-testid="accounts-paused">
				This server is not taking new accounts right now.
			</p>
		{/if}
		{#if data.signup === 'closed'}
			<p>Sign-up is closed on this server. Ask the admin for an account.</p>
		{:else}
			{#if data.signup === 'invite'}
				<p class="muted">
					This server creates accounts only for invited people. Use the email address the invitation
					was sent to.
				</p>
			{/if}
			<form class="stack" onsubmit={submit}>
				<label class="field">Name<input bind:value={name} required autocomplete="name" /></label>
				<label class="field"
					>Email<input type="email" bind:value={email} required autocomplete="email" /></label
				>
				{#if data.invitedEmailHint}
					<p class="muted" data-testid="invite-email-hint">
						Use the address that was invited: {data.invitedEmailHint}
					</p>
				{/if}
				<label class="field"
					>Password (8+ characters)<input
						type="password"
						bind:value={password}
						required
						minlength="8"
						autocomplete="new-password"
					/></label
				>
				<button class="btn primary" disabled={busy}>Create account</button>
			</form>
			{#if data.sso}
				<button class="btn" onclick={sso}>Sign in with {data.sso.providerName}</button>
			{/if}
		{/if}
		<p class="muted">
			Already registered? <a
				href={resolve(
					data.redirectTo ? `/login?redirect=${encodeURIComponent(data.redirectTo)}` : '/login'
				)}>Sign in</a
			>
		</p>
		<p class="muted auth-legal">
			By creating an account you agree to the <a href={resolve('/terms')} data-testid="terms-link"
				>Terms</a
			>
			and
			<a href={resolve('/privacy')} data-testid="privacy-link">Privacy</a> notes.
		</p>
	</div>
</main>

<style>
	.auth-legal {
		font-size: var(--fs-sm);
	}
</style>
