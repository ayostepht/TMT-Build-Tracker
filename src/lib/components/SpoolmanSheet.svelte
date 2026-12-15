<script lang="ts">
	import { saveOrgSettings, testSpoolman, type OrgSettingsDto } from '#lib/client/api.ts';
	import { SPOOLMAN_TEXT, guideUrl } from '#lib/printers/setup-steps.ts';
	import InfoTip from './InfoTip.svelte';
	import PrinterSheet from './PrinterSheet.svelte';

	/**
	 * Spoolman's settings in a sheet, opened from "For all printers" on the Printers page: the
	 * setup steps behind "How to set it up", the address (Save, Test) and who keeps the weights up
	 * to date. The radios save as they are chosen, the address with its Save button, as before.
	 * Owners only; the server decides.
	 */
	let {
		open = $bindable(false),
		orgId,
		settings,
		blocked = null,
		canEdit,
		onsaved
	}: {
		open?: boolean;
		orgId: string;
		settings: OrgSettingsDto;
		blocked?: string | null;
		canEdit: boolean;
		onsaved: (s: OrgSettingsDto) => void;
	} = $props();

	let url = $state('');
	let msg = $state('');
	let err = $state('');
	let busy = $state(false);

	$effect(() => {
		if (open) {
			url = settings.spoolmanUrl ?? '';
			msg = '';
			err = '';
		}
	});

	async function save(patch: Partial<OrgSettingsDto>) {
		busy = true;
		err = '';
		msg = '';
		try {
			const s = (await saveOrgSettings(orgId, patch)).settings;
			url = s.spoolmanUrl ?? '';
			msg = 'Saved';
			onsaved(s);
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not save';
		} finally {
			busy = false;
		}
	}
	async function test() {
		busy = true;
		err = '';
		msg = '';
		try {
			const r = await testSpoolman(orgId, url || undefined);
			msg = `Connected to Spoolman${r.version ? ` ${r.version}` : ''}: ${r.spoolCount} spool${r.spoolCount === 1 ? '' : 's'}.`;
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not reach Spoolman';
		} finally {
			busy = false;
		}
	}
</script>

<!-- External guide link only (the repository on GitHub): nothing to resolve. -->
<!-- eslint-disable svelte/no-navigation-without-resolve -->
<PrinterSheet bind:open title="Spoolman" testid="spoolman-sheet">
	<p class="muted" data-testid="spoolman-description">{SPOOLMAN_TEXT.description}</p>
	<details class="sp-steps" data-testid="spoolman-steps">
		<summary>How to set it up</summary>
		<ol>
			{#each SPOOLMAN_TEXT.steps as st (st)}<li>{st}</li>{/each}
		</ol>
		<a
			href={guideUrl(SPOOLMAN_TEXT.anchor)}
			target="_blank"
			rel="noreferrer noopener"
			data-testid="spoolman-guide">Full guide</a
		>
	</details>
	<label class="field"
		>Spoolman address
		<input
			bind:value={url}
			placeholder="http://192.168.0.20:7912"
			disabled={!canEdit}
			autocapitalize="none"
			data-testid="spoolman-url"
		/>
	</label>
	<fieldset
		class="sp-kept"
		data-testid="spoolman-kept-by"
		disabled={!canEdit || busy || !settings.spoolmanUrl}
	>
		<legend
			>Weights are kept up to date by
			<InfoTip label="About Spoolman weights">
				<span data-testid="spoolman-per-printer-note"
					>Each printer can override this on its own page, for example when your slicer already
					updates Spoolman for one printer.</span
				>
				{#if settings.spoolmanUrl}
					<span data-testid="spoolman-where">
						Link a filament to its Spoolman filament on the build's Overview (filaments), in the
						setup wizard's Spoolman step, or on a colour slot in the Design tab. Stock then comes
						from Spoolman, and with “This app” each logged print moves on to the next spool when one
						runs out.
					</span>
				{/if}
			</InfoTip></legend
		>
		<label class="sp-radio">
			<input
				type="radio"
				name="spoolman-kept-by"
				value="app"
				checked={settings.spoolmanKeptBy === 'app'}
				data-testid="spoolman-deduct"
				onchange={() => save({ spoolmanKeptBy: 'app' })}
			/>
			<span>
				<b>This app</b>
				<span class="muted"
					>Logged grams are taken off the linked spool automatically, and Spare counts prints the
					app has not delivered yet.</span
				>
			</span>
		</label>
		<label class="sp-radio">
			<input
				type="radio"
				name="spoolman-kept-by"
				value="other"
				checked={settings.spoolmanKeptBy === 'other'}
				data-testid="spoolman-kept-other"
				onchange={() => save({ spoolmanKeptBy: 'other' })}
			/>
			<span>
				<b>Something else</b>
				<span class="muted"
					>Another tool or your printer updates the weights. The app only reads Spoolman and never
					changes a weight; Spare uses what Spoolman says is left.</span
				>
			</span>
		</label>
		{#if !settings.spoolmanUrl}<p class="muted">Save an address first.</p>{/if}
	</fieldset>
	{#if blocked}<div class="error" role="alert" data-testid="spoolman-blocked">
			This saved Spoolman address can no longer be used: {blocked}
		</div>{/if}
	{#if !canEdit}<p class="muted">Only chapter owners can change these settings.</p>{/if}
	<div role="status" class="sp-msg">{msg}</div>
	{#if err}<div class="error" role="alert">{err}</div>{/if}
	{#snippet foot()}
		{#if canEdit}
			<button class="btn" type="button" disabled={busy || !url.trim()} onclick={test}
				>Test Spoolman</button
			>
		{/if}
		<button class="btn ghost" type="button" onclick={() => (open = false)}>Close</button>
		{#if canEdit}
			<button
				class="btn primary"
				type="button"
				disabled={busy}
				data-testid="spoolman-save"
				onclick={() => save({ spoolmanUrl: url.trim() || null })}>Save address</button
			>
		{/if}
	{/snippet}
</PrinterSheet>

<style>
	.sp-steps summary {
		cursor: pointer;
		min-height: 24px;
		font-size: var(--fs-sm);
	}
	.sp-steps ol {
		margin: var(--sp-3) 0;
		padding-left: 1.3em;
		display: grid;
		gap: var(--sp-3);
		font-size: var(--fs-sm);
	}
	.sp-kept {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--sp-4);
		min-width: 0;
	}
	.sp-kept legend {
		font: 600 var(--fs-lg) / 1 var(--f-display);
		letter-spacing: 0.02em;
		padding: 0 0 var(--sp-3);
		display: inline-flex;
		align-items: center;
		gap: var(--sp-3);
	}
	.sp-radio {
		display: flex;
		gap: var(--sp-4);
		align-items: flex-start;
		font-size: var(--fs-md);
	}
	.sp-radio input {
		margin-top: 0.3em;
	}
	.sp-radio span span {
		display: block;
		font-size: var(--fs-sm);
	}
	.sp-msg {
		font-size: var(--fs-sm);
		color: var(--ok);
		min-height: 1em;
	}
	.error {
		white-space: normal;
	}
</style>
