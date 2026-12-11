<script lang="ts">
	import { inlineConfirm } from '#lib/client/focus.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { moveBuild } from '#lib/client/api.ts';
	import { getBuildCtx } from '#lib/components/build-context.svelte.ts';
	import InfoTip from '#lib/components/ui/InfoTip.svelte';

	type Workspace = { id: string; name: string; slug: string; role: string; personal: boolean };

	const ctx = getBuildCtx();
	const workspaces = $derived(((page.data as { teams?: Workspace[] }).teams ?? []) as Workspace[]);
	const current = $derived(workspaces.find((t) => t.id === ctx.view.build.organizationId));
	const targets = $derived(
		workspaces.filter((t) => !t.personal && (t.role === 'owner' || t.role === 'editor'))
	);
	let choice = $state('');
	let confirming = $state(false);
	let trigger = $state<HTMLButtonElement>();
	const target = $derived(targets.find((t) => t.id === (choice || targets[0]?.id)));

	async function move() {
		if (!target) return;
		if (await ctx.act(() => moveBuild(ctx.id, target.id)))
			await goto(resolve('/(app)/teams/[slug]', { slug: target.slug }));
	}
</script>

{#if current?.personal && ctx.view.role === 'owner'}
	<section class="mv ds-rule">
		<div class="mv-h">
			<h2>Move to chapter</h2>
			{#if targets.length}<InfoTip
					label="About moving to a chapter"
					text="Share this build with a chapter you own or edit. Its members will see it and can work on it."
				/>{/if}
		</div>
		{#if targets.length}
			{#if !confirming}
				<div class="mv-row">
					<label class="field"
						>Chapter
						<select bind:value={choice}>
							{#each targets as t (t.id)}<option value={t.id}>{t.name}</option>{/each}
						</select>
					</label>
					<button
						class="btn sm"
						type="button"
						bind:this={trigger}
						onclick={() => (confirming = true)}>Move to chapter…</button
					>
				</div>
			{:else}
				<div
					role="alertdialog"
					aria-label="Confirm move"
					tabindex="-1"
					use:inlineConfirm={{
						initial: 'button:not(.primary)',
						oncancel: () => (confirming = false),
						returnTo: () => trigger
					}}
					style="display:grid;gap:10px"
				>
					<strong>Move "{ctx.view.build.name}" to {target?.name}?</strong>
					<div>
						<button class="btn primary" type="button" onclick={move}>Move build</button>
						<button class="btn" type="button" onclick={() => (confirming = false)}>Cancel</button>
					</div>
				</div>
			{/if}
		{:else}
			<p class="muted">
				You are not part of a chapter yet. <a href={resolve('/(app)/onboarding')}
					>Create a chapter</a
				> to share this build.
			</p>
		{/if}
	</section>
{/if}

<style>
	.mv {
		display: grid;
		gap: var(--sp-4);
		padding-top: var(--sp-6);
	}
	.mv-h {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.mv-h h2 {
		font-size: var(--fs-lg);
	}
	.mv-row {
		display: flex;
		align-items: center;
		gap: var(--sp-6);
		flex-wrap: wrap;
	}
	.mv-row :global(label.field) {
		grid-template-columns: 160px minmax(0, 360px);
		align-items: center;
		column-gap: var(--sp-6);
	}
	@media (max-width: 760px) {
		.mv-row :global(label.field) {
			grid-template-columns: 1fr;
			width: 100%;
		}
	}
</style>
