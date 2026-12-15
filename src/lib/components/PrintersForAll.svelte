<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { getOrgSettings, saveOrgSettings, type OrgSettingsDto } from '#lib/client/api.ts';
	import type { PrinterStore } from '#lib/client/printer-store.svelte.ts';
	import { hasConnectedPrinter } from '#lib/printers/integrations-view.ts';
	import { SPOOLMAN_TEXT } from '#lib/printers/setup-steps.ts';
	import Icon from './Icon.svelte';
	import SpoolmanSheet from './SpoolmanSheet.svelte';

	/**
	 * "For all printers" at the bottom of the Printers page: automatic print logging (a checkbox
	 * line, or the hint while no printer is connected) and Spoolman (a line with its state word that
	 * opens the Spoolman sheet; on a hosted site the reason it is unavailable). Loaded with
	 * `#spoolman`, the page opens the sheet for someone who can change it and otherwise just lands
	 * here. Permissions are the server's; the controls only follow what it says.
	 */
	let {
		orgId,
		store,
		hosted,
		isEditor
	}: { orgId: string; store: PrinterStore; hosted: boolean; isEditor: boolean } = $props();

	let s = $state<OrgSettingsDto | null>(null);
	let canEdit = $state(false);
	let blocked = $state<string | null>(null);
	let loadErr = $state('');
	let err = $state('');
	let busy = $state(false);
	let sheet = $state(false);
	let section = $state<HTMLElement>();

	const spoolBtn = $derived(canEdit && !hosted);

	async function openFromHash() {
		if (typeof location === 'undefined' || location.hash !== '#spoolman') return;
		await tick();
		section?.scrollIntoView({ block: 'start' });
		if (spoolBtn && s) sheet = true;
	}
	onMount(() => {
		window.addEventListener('hashchange', openFromHash);
		void getOrgSettings(orgId)
			.then((r) => {
				s = r.settings;
				canEdit = r.canEdit;
				blocked = r.blocked ?? null;
				return openFromHash();
			})
			.catch((e) => (loadErr = e instanceof Error ? e.message : 'Could not load settings'));
		return () => window.removeEventListener('hashchange', openFromHash);
	});

	async function setAutoLog(on: boolean) {
		busy = true;
		err = '';
		try {
			s = (await saveOrgSettings(orgId, { autoLogPrints: on })).settings;
		} catch (e) {
			err = e instanceof Error ? e.message : 'Could not save';
		} finally {
			busy = false;
		}
	}

	const spool = $derived.by(() => {
		if (hosted)
			return { word: 'Not available', tone: 'ds-state--todo', note: SPOOLMAN_TEXT.hostedReason };
		if (!s) return { word: '', tone: 'ds-state--todo', note: '' };
		if (!s.spoolmanUrl)
			return {
				word: 'Not set up',
				tone: 'ds-state--todo',
				note: 'Filament stock from your spools. Works with or without printers.'
			};
		if (blocked)
			return {
				word: 'Address not usable',
				tone: 'ds-state--bad',
				note: 'The saved address can no longer be used.'
			};
		return {
			word: 'On',
			tone: 'ds-state--ok',
			note: `Filament stock from your spools. Weights kept by ${s.spoolmanKeptBy === 'app' ? 'this app' : 'something else'}.`
		};
	});
</script>

<section class="fa" id="spoolman" bind:this={section} aria-labelledby="fa-h">
	<div class="fa-head">
		<h2 id="fa-h">For all printers</h2>
	</div>
	{#if loadErr}<div class="error" role="alert">{loadErr}</div>{/if}
	<div class="ds-rules" data-testid="autolog-section">
		{#if store.loaded && !hasConnectedPrinter(store.printers)}
			<div class="ds-rules__row fa-set">
				<span class="fa-k"
					><b>Log finished prints automatically</b><span data-testid="autolog-hint"
						>This appears once a printer is connected: a printer that is not connected cannot tell
						the app when a print finishes.</span
					></span
				>
			</div>
		{:else if s}
			{#if canEdit}
				<label class="ds-rules__row fa-set fa-check">
					<input
						type="checkbox"
						checked={s.autoLogPrints}
						disabled={busy}
						data-testid="autolog"
						onchange={(e) => setAutoLog(e.currentTarget.checked)}
					/>
					<span class="fa-k"
						><b>Log finished prints automatically</b><span
							>With the plate's slicer grams and the printer's print time. Off: you confirm each
							print log.</span
						></span
					>
				</label>
			{:else}
				<div class="ds-rules__row fa-set">
					<span class="fa-k"><b>Log finished prints automatically</b></span>
					<span class="fa-v" data-testid="autolog-value">{s.autoLogPrints ? 'On' : 'Off'}</span>
				</div>
			{/if}
		{/if}

		{#if s || hosted}
			{#if spoolBtn}
				<button
					class="ds-rules__row fa-set fa-btn"
					type="button"
					data-testid="team-spoolman"
					onclick={() => (sheet = true)}
				>
					<span class="fa-k"
						><b>Spoolman</b><span data-testid="spoolman-state-note">{spool.note}</span></span
					>
					<span class="fa-v"
						><span class="ds-state {spool.tone}" data-testid="spoolman-state">{spool.word}</span
						><Icon name="chevron" size={14} /></span
					>
				</button>
			{:else}
				<div class="ds-rules__row fa-set" data-testid="team-spoolman">
					<span class="fa-k"
						><b>Spoolman</b>
						{#if hosted}<span data-testid="integrations-unavailable">{spool.note}</span>{:else}<span
								data-testid="spoolman-state-note">{spool.note}</span
							>{/if}</span
					>
					<span class="fa-v"
						><span class="ds-state {spool.tone}" data-testid="spoolman-state">{spool.word}</span
						></span
					>
				</div>
			{/if}
		{/if}
		{#if store.loaded && !canEdit && s}
			<p class="fa-readonly">
				{isEditor
					? 'Only chapter owners can change these.'
					: 'Only chapter owners and editors can change these.'}
			</p>
		{/if}
	</div>
	{#if err}<div class="error" role="alert">{err}</div>{/if}
</section>

{#if s && !hosted}
	<SpoolmanSheet
		bind:open={sheet}
		{orgId}
		settings={s}
		{blocked}
		{canEdit}
		onsaved={(next) => (s = next)}
	/>
{/if}

<style>
	.fa {
		display: grid;
		gap: var(--sp-5);
		align-content: start;
		min-width: 0;
		scroll-margin-top: var(--sp-8);
	}
	.fa-head {
		display: flex;
		align-items: center;
		gap: var(--sp-3);
	}
	.fa h2 {
		margin: 0;
		font-size: var(--fs-xl);
	}
	.fa-set {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		column-gap: var(--sp-5);
		padding-block: var(--sp-3);
	}
	.fa-check {
		grid-template-columns: auto minmax(0, 1fr);
		cursor: pointer;
	}
	.fa-check input {
		width: 18px;
		height: 18px;
		accent-color: var(--accent);
	}
	.fa-btn {
		width: 100%;
	}
	.fa-k {
		display: grid;
		gap: 1px;
		min-width: 0;
	}
	.fa-k b {
		font-weight: 600;
		font-size: var(--fs-md);
	}
	.fa-k span {
		color: var(--muted);
		font-size: var(--fs-sm);
	}
	.fa-v {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-3);
		color: var(--muted);
		font-size: var(--fs-sm);
	}
	.fa-readonly {
		margin: 0;
		padding: var(--sp-4) var(--sp-7) var(--sp-5);
		border-top: 1px solid var(--line);
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.error {
		white-space: normal;
	}
</style>
