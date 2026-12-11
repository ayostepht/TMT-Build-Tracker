<script lang="ts">
	import { inlineConfirm } from '#lib/client/focus.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { BUILD_PHASES, type BuildPhase, type FilamentRole } from '#lib/domain/types.ts';
	import { filamentLabel } from '#lib/domain/labels.ts';
	import { updateBuild, updateFilament, deleteBuild } from '#lib/client/api.ts';
	import { getBuildCtx } from '#lib/components/build-context.svelte.ts';
	import Swatch from '#lib/components/Swatch.svelte';
	import MoveToChapter from '#lib/components/MoveToChapter.svelte';
	import SpoolLink from '#lib/components/SpoolLink.svelte';
	import DraftSettings from '#lib/components/build/DraftSettings.svelte';
	import InfoTip from '#lib/components/ui/InfoTip.svelte';

	const ctx = getBuildCtx();
	const b = $derived(ctx.view.build);

	// Drafts start from the saved values; they only reset when the saved value changes.
	let name = $derived(b.name);
	let recipient = $derived(b.recipient ?? '');
	let hospital = $derived(b.hospital ?? '');
	let deliveryDate = $derived(b.deliveryDate ?? '');
	let phase = $derived<BuildPhase>(b.phase);
	let saved = $state('');

	async function saveBuild(e: SubmitEvent) {
		e.preventDefault();
		const ok = await ctx.act(() =>
			updateBuild(ctx.id, {
				name: name.trim() || b.name,
				recipient: recipient.trim() || null,
				hospital: hospital.trim() || null,
				deliveryDate: deliveryDate || null,
				phase
			})
		);
		saved = ok ? 'Saved' : '';
		setTimeout(() => (saved = ''), 2000);
	}

	function saveFil(
		f: FilamentRole,
		patch: Partial<Pick<FilamentRole, 'name' | 'hex' | 'material' | 'spools'>>
	) {
		ctx.act(() => updateFilament(ctx.id, f.key, patch));
	}

	let confirming = $state(false);
	let confirmText = $state('');
	let trigger = $state<HTMLButtonElement>();
	async function remove() {
		if (confirmText !== b.name) return;
		if (await ctx.act(() => deleteBuild(ctx.id))) await goto(resolve('/(app)'));
	}
</script>

<svelte:head><title>Settings · {ctx.view.build.name} · TMT Build Tracker</title></svelte:head>

{#if b.kind === 'draft'}
	<DraftSettings />
{:else}
	<div class="card set">
		<form class="set-sec" onsubmit={saveBuild}>
			<h2>Build details</h2>
			<div class="rows">
				<label class="field"
					>Name <input bind:value={name} disabled={!ctx.canEdit} required maxlength="200" /></label
				>
				<label class="field"
					>Phase
					<select bind:value={phase} disabled={!ctx.canEdit}>
						{#each BUILD_PHASES as p (p)}<option value={p}>{p}</option>{/each}
					</select>
				</label>
				<label class="field"
					>Recipient <input bind:value={recipient} disabled={!ctx.canEdit} maxlength="200" /></label
				>
				<label class="field"
					>Hospital <input bind:value={hospital} disabled={!ctx.canEdit} maxlength="200" /></label
				>
				<label class="field"
					>Delivery date <input
						type="date"
						bind:value={deliveryDate}
						disabled={!ctx.canEdit}
					/></label
				>
			</div>
			{#if ctx.canEdit}
				<div class="save">
					<button class="btn primary" type="submit">Save details</button>
					<span class="muted" role="status">{saved}</span>
				</div>
			{/if}
		</form>

		<section class="set-sec ds-rule" data-testid="settings-filament">
			<div class="sec-h">
				<h2>Filament</h2>
				<InfoTip
					label="About filament settings"
					text="The colors this build uses, and the spools you started with. Colors are chosen in the Design tab. Add more spools later from the Overview with the + button."
				/>
				<a
					class="btn sm go"
					href={resolve('/(app)/builds/[id]/design', { id: ctx.id })}
					data-testid="change-colors"
					>Change colors in Design <span class="btn-arrow" aria-hidden="true">→</span></a
				>
			</div>
			<div class="fil-head ds-label" aria-hidden="true">
				<span>Color</span><span>Starting spools (kg)</span>
			</div>
			{#each ctx.view.filaments as f (f.key)}
				<div class="fil-role" data-role={f.key}>
					<div class="fil-sum">
						<Swatch hex={f.hex} tpu={f.tpu} />
						<span class="fil-name">{filamentLabel(f, f.key)}</span>
					</div>
					<input
						type="number"
						aria-label="Starting spools (kg) for {filamentLabel(f, f.key)}"
						min="0"
						step="0.25"
						inputmode="decimal"
						value={f.spools}
						disabled={!ctx.canEdit}
						onchange={(e) =>
							saveFil(f, {
								spools: Math.min(
									99,
									Math.max(0, Math.round((Number(e.currentTarget.value) || 0) * 100) / 100)
								)
							})}
					/>
				</div>
			{/each}
			<SpoolLink />
		</section>

		<section class="set-sec ds-rule">
			<div class="sec-h">
				<h2>Setup</h2>
				<InfoTip
					label="About setup"
					text="Choose the kit files, options, colors and printer again, step by step."
				/>
				<a
					class="btn sm"
					href={resolve('/(app)/builds/[id]/setup', { id: ctx.id })}
					data-testid="rerun-setup">Open the setup steps</a
				>
			</div>
		</section>

		<MoveToChapter />

		{#if ctx.view.role === 'owner'}
			<section class="set-sec ds-rule danger-sec">
				<div class="sec-h">
					<h2>Delete build</h2>
					<InfoTip
						label="About deleting"
						text="Deletes this build with all its progress and print logs for everyone who can see it. This cannot be undone."
					/>
					{#if !confirming}
						<button
							class="btn sm danger"
							type="button"
							bind:this={trigger}
							onclick={() => (confirming = true)}>Delete this build…</button
						>
					{/if}
				</div>
				{#if confirming}
					<div
						role="alertdialog"
						aria-labelledby="delTitle"
						tabindex="-1"
						use:inlineConfirm={{
							initial: 'input',
							oncancel: () => ((confirming = false), (confirmText = '')),
							returnTo: () => trigger
						}}
						class="stack"
						style="display:grid;gap:10px"
					>
						<strong id="delTitle">Type the build name to confirm: {b.name}</strong>
						<input
							aria-label="Build name"
							bind:value={confirmText}
							autocomplete="off"
							style="padding:9px 10px;border:1px solid var(--line);border-radius:var(--r-md);background:var(--paper)"
						/>
						<div>
							<button
								class="btn danger solid"
								type="button"
								disabled={confirmText !== b.name}
								onclick={remove}>Delete forever</button
							>
							<button
								class="btn"
								type="button"
								onclick={() => ((confirming = false), (confirmText = ''))}>Cancel</button
							>
						</div>
					</div>
				{/if}
			</section>
		{/if}
	</div>
{/if}

<style>
	.set {
		gap: var(--sp-6);
	}
	.set-sec {
		display: grid;
		gap: var(--sp-4);
		min-width: 0;
	}
	.set-sec.ds-rule {
		padding-top: var(--sp-6);
	}
	.sec-h {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-wrap: wrap;
	}
	.sec-h h2 {
		font-size: var(--fs-lg);
	}
	.sec-h > :global(.btn) {
		margin-left: auto;
	}
	.rows {
		display: grid;
		gap: var(--sp-3);
	}
	/* Label left, control right: the label's text and its field become the two grid cells. */
	.rows :global(label.field) {
		grid-template-columns: 160px minmax(0, 360px);
		align-items: center;
		column-gap: var(--sp-6);
	}
	.rows :global(label.field input),
	.rows :global(label.field select) {
		padding: var(--sp-4) var(--sp-5);
	}
	.save {
		display: flex;
		align-items: center;
		gap: 10px;
		padding-left: 176px;
	}
	.fil-head,
	.fil-role {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 120px;
		max-width: 520px;
		gap: 10px;
		align-items: center;
	}
	.fil-role {
		padding: 4px 0;
	}
	.fil-role input {
		min-width: 0;
		width: 100%;
		box-sizing: border-box;
		padding: var(--sp-4) var(--sp-5);
		border: 1px solid var(--field-line);
		border-radius: var(--r-md);
		background: var(--paper);
		font-size: var(--fs-base);
	}
	.fil-sum {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.fil-name {
		min-width: 0;
		overflow-wrap: anywhere;
		font-weight: 600;
	}
	@media (max-width: 760px) {
		.rows :global(label.field) {
			grid-template-columns: 1fr;
			gap: var(--sp-2);
		}
		.save {
			padding-left: 0;
		}
	}
</style>
