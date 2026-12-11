<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import Dialog from '#lib/components/design/share/Dialog.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
	const isOwner = $derived(data.role === 'owner');
	const inviteUrl = (id: string) => `${page.url.origin}/invite/${id}`;

	/** Member being removed: asked about in a dialog, not a browser confirm(). */
	let removing = $state<{ id: string; name: string } | null>(null);

	/** Which invite link was just copied ("Copied" confirmation); a failed copy leaves the field selected. */
	let copied = $state<string | null>(null);
	let pendingLinks = $state<Record<string, HTMLInputElement | null>>({});
	let newLink = $state<HTMLInputElement | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;
	async function copyLink(id: string, input: HTMLInputElement | null) {
		try {
			await navigator.clipboard.writeText(inviteUrl(id));
			copied = id;
			clearTimeout(copyTimer);
			copyTimer = setTimeout(() => (copied = null), 2500);
		} catch {
			// No clipboard access (plain http, permissions): select the link so it can be copied by hand.
			input?.focus();
			input?.select();
		}
	}
</script>

<svelte:head><title>Members · {data.team.name}</title></svelte:head>

{#if form?.error}<div class="error" role="alert">{form.error}</div>{/if}

<h2>Members</h2>
<ul class="ds-list mem-list">
	{#each data.members as m (m.id)}
		<li class="mem-row" data-testid="member-row">
			<span class="mem-who"
				><b>{m.name}</b> <span class="ds-mono ds-mono--xs muted mem-mail">{m.email}</span></span
			>
			{#if isOwner}
				<form method="post" action="?/setRole" use:enhance>
					<input type="hidden" name="memberId" value={m.id} />
					<select
						class="mem-field"
						name="role"
						value={m.role}
						aria-label="Role of {m.name}"
						onchange={(e) => e.currentTarget.form?.requestSubmit()}
					>
						<option value="owner">owner</option>
						<option value="editor">editor</option>
						<option value="viewer">viewer</option>
					</select>
				</form>
				<button
					class="tbtn"
					type="button"
					data-testid="remove-member"
					onclick={() => (removing = { id: m.id, name: m.name })}>Remove</button
				>
			{:else}
				<span class="ds-mono ds-mono--xs muted">{m.role}</span>
			{/if}
		</li>
	{/each}
</ul>

{#if isOwner}
	<h2>Invite</h2>
	{#if form?.invited}
		<div class="mem-new" data-testid="invite-created">
			<span class="muted">Invitation for {form.invited.email}. Share this link:</span>
			<div class="mem-link">
				<input
					class="mem-field"
					bind:this={newLink}
					readonly
					aria-label="Invite link"
					value={inviteUrl(form.invited.id)}
					onfocus={(e) => e.currentTarget.select()}
				/>
				<button
					class="btn sm"
					type="button"
					data-testid="copy-invite"
					onclick={() => copyLink(form.invited!.id, newLink)}
					>{copied === form.invited.id ? 'Copied' : 'Copy link'}</button
				>
			</div>
		</div>
	{/if}
	<form class="mem-invite" method="post" action="?/invite" use:enhance>
		<label class="field mem-email"
			>Email<input class="mem-field" type="email" name="email" required /></label
		>
		<label class="field"
			>Role
			<select class="mem-field" name="role">
				<option value="editor" selected>editor</option>
				<option value="viewer">viewer</option>
			</select>
		</label>
		<button class="btn primary">Create invite link</button>
	</form>
	{#if data.invites.length}
		<h3>Pending invitations</h3>
		<ul class="ds-list mem-list">
			{#each data.invites as i (i.id)}
				<li class="mem-pend">
					<span class="mem-who"
						>{i.email} <span class="ds-mono ds-mono--xs muted">{i.role}</span></span
					>
					<div class="mem-link">
						<input
							class="mem-field"
							bind:this={pendingLinks[i.id]}
							readonly
							aria-label="Invite link for {i.email}"
							value={inviteUrl(i.id)}
							onfocus={(e) => e.currentTarget.select()}
						/>
						<button
							class="btn sm"
							type="button"
							data-testid="copy-pending-invite"
							onclick={() => copyLink(i.id, pendingLinks[i.id] ?? null)}
							>{copied === i.id ? 'Copied' : 'Copy link'}</button
						>
					</div>
					<form method="post" action="?/revoke" use:enhance>
						<input type="hidden" name="id" value={i.id} />
						<button class="tbtn">Revoke</button>
					</form>
				</li>
			{/each}
		</ul>
	{/if}
{/if}

{#if removing}
	{@const who = removing}
	<Dialog
		title="Remove {who.name}?"
		onclose={() => (removing = null)}
		testid="remove-member-dialog"
		danger
	>
		<p>
			{who.name} will lose access to this chapter's builds and printers. Their print history stays.
		</p>
		<form
			class="mem-actions"
			method="post"
			action="?/remove"
			use:enhance={() => {
				return async ({ update }) => {
					await update();
					removing = null;
				};
			}}
		>
			<input type="hidden" name="memberId" value={who.id} />
			<button class="btn" type="button" data-cancel onclick={() => (removing = null)}>Cancel</button
			>
			<button class="btn primary" data-testid="confirm-remove-member">Remove member</button>
		</form>
	</Dialog>
{/if}

<style>
	.mem-row,
	.mem-pend {
		display: flex;
		align-items: center;
		gap: 4px 12px;
		flex-wrap: wrap;
		padding: var(--sp-3) var(--sp-5);
	}
	.mem-who {
		flex: 1 1 200px;
		min-width: 0;
		display: flex;
		align-items: baseline;
		gap: 4px 10px;
		flex-wrap: wrap;
	}
	.mem-mail {
		overflow-wrap: anywhere;
	}
	/* Fields styled like the app's own inputs (the native select was ~22px tall). */
	.mem-field {
		padding: var(--sp-3) var(--sp-5);
		min-height: 36px;
		box-sizing: border-box;
		border: 1px solid var(--field-line);
		border-radius: var(--r-md);
		background: var(--paper);
		font-size: var(--fs-base);
		min-width: 0;
	}
	.tbtn {
		border: 0;
		background: none;
		padding: 6px 4px;
		color: var(--bad);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.tbtn:hover {
		text-decoration: underline;
	}
	.mem-pend .tbtn {
		color: var(--muted);
	}
	@media (pointer: coarse) {
		.mem-field {
			min-height: 44px;
		}
		.tbtn {
			min-height: 44px;
			padding-inline: 10px;
		}
	}
	.mem-invite {
		display: flex;
		align-items: end;
		gap: var(--sp-5);
		flex-wrap: wrap;
	}
	.mem-invite .mem-email {
		flex: 1 1 240px;
		min-width: 0;
	}
	.mem-new {
		display: grid;
		gap: var(--sp-3);
	}
	.mem-link {
		display: flex;
		gap: 8px;
		align-items: center;
		flex: 1 1 260px;
		min-width: 0;
	}
	.mem-link input {
		flex: 1 1 140px;
		min-width: 0;
	}
	.mem-actions {
		display: flex;
		gap: 8px;
		justify-content: flex-end;
		flex-wrap: wrap;
	}
</style>
