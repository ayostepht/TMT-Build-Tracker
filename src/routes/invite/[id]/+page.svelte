<script lang="ts">
	import AppMark from '#lib/components/AppMark.svelte';
	import { roleLabel } from '#lib/domain/role-labels.ts';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const back = $derived(encodeURIComponent(`/invite/${encodeURIComponent(data.invitation.id)}`));
</script>

{#snippet invited()}{#if data.invitation.email}the email address <b data-testid="invited-email"
			>{data.invitation.email}</b
		>{:else}the email address that was invited{/if}{/snippet}

<svelte:head><title>Join {data.invitation.team} · TMT Build Tracker</title></svelte:head>

<main id="main" class="wrap" tabindex="-1">
	<div class="card auth">
		<div>
			<div class="brand-lockup"><AppMark size={24} />TMT Build Tracker</div>
			<h1>Join {data.invitation.team}</h1>
		</div>
		<p>
			{data.invitation.inviter} invited you to join <b>{data.invitation.team}</b> as
			<b>{roleLabel(data.invitation.role)}</b>.
		</p>
		{#if form?.error}<div class="error" role="alert">{form.error}</div>{/if}

		{#if data.invitation.status !== 'pending'}
			<p class="muted">This invitation is {data.invitation.status}.</p>
		{:else if !data.signedIn}
			{#if data.publicMode}
				<p class="muted">
					Sign in with the Google or GitHub account that uses {@render invited()}.
				</p>
				<a class="btn primary" href={resolve(`/login?redirect=${back}`)}>Sign in</a>
			{:else if data.signup === 'closed'}
				<p class="muted">
					Sign in with {@render invited()}. Sign-up is closed on this server.
				</p>
				<a class="btn primary" href={resolve(`/login?redirect=${back}`)}>Sign in</a>
			{:else}
				<p class="muted">Sign in or create an account with {@render invited()}.</p>
				<a class="btn primary" href={resolve(`/login?redirect=${back}`)}>Sign in</a>
				<a class="btn" href={resolve(`/signup?redirect=${back}`)}>Create account</a>
			{/if}
		{:else if data.needsVerifiedEmail}
			<div class="error" role="alert">
				Your email address is not verified by your sign-in provider, so this invitation cannot be
				accepted.
			</div>
		{:else if data.wrongAccount}
			<div class="error" role="alert">
				You are signed in as {data.userEmail}, but this invitation was sent to a different address.
			</div>
		{:else}
			<form method="post" action="?/accept" use:enhance>
				<button class="btn primary">Accept</button>
			</form>
			<form method="post" action="?/decline" use:enhance>
				<button class="btn">Decline</button>
			</form>
		{/if}
	</div>
</main>

<style>
</style>
