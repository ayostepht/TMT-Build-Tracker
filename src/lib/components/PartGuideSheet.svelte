<script lang="ts">
	import type { PartDef } from '#lib/domain/types.ts';
	import { getBuildCtx } from './build-context.svelte.ts';

	/**
	 * The reference side of a part, out of the Print tab's way: its file, notes, per-piece slicer
	 * settings and file names, and the maker-guide pages that mention it. The row keeps only what
	 * the printing itself needs. A bottom sheet on a phone, a centred dialog on a desktop (`.ds-modal`).
	 * Page chips close the sheet and open the build guide, as the part name does.
	 */
	let { part, open = $bindable(false) }: { part: PartDef; open?: boolean } = $props();

	const ctx = getBuildCtx();
	const uid = $props.id();
	let dlg = $state<HTMLDialogElement>();
	let trigger: HTMLElement | null = null;
	let copied = $state('Copy');

	$effect(() => {
		if (!dlg) return;
		if (open && !dlg.open) {
			trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			dlg.showModal();
		} else if (!open && dlg.open) dlg.close();
	});
	function onclose() {
		open = false;
		if (trigger?.isConnected) trigger.focus();
		trigger = null;
	}

	const pages = $derived(
		part.guideRefs.map((g) => ({
			...g,
			title: ctx.view.guidePages.find((p) => p.page === g.page)?.title ?? ''
		}))
	);
	const settings = $derived(
		[
			part.qty ? `×${part.qty}` : '',
			part.walls != null ? `${part.walls} walls` : '',
			part.infill,
			part.supports ? (part.supports === 'Yes' ? 'supports' : 'no supports') : '',
			part.brim ? `${part.brim} brim` : ''
		].filter(Boolean)
	);

	async function copy() {
		try {
			await navigator.clipboard.writeText(part.sourceFile);
			copied = 'Copied';
		} catch {
			copied = 'Select and copy';
		}
		setTimeout(() => (copied = 'Copy'), 1500);
	}
	function openPage() {
		open = false;
		ctx.openGuide(part.slug);
	}
</script>

<dialog
	bind:this={dlg}
	class="ds-modal ds-modal--sheet"
	aria-labelledby="{uid}-t"
	data-testid="part-guide-sheet"
	{onclose}
	onclick={(e) => e.target === dlg && (open = false)}
>
	{#if open}
		<header class="ds-modal__head pgs-head">
			<h2 id="{uid}-t">{part.name}</h2>
			<button class="pgs-x" type="button" aria-label="Close" onclick={() => (open = false)}
				>×</button
			>
		</header>
		<div class="ds-modal__body pgs-body">
			<section>
				<h3 class="sect-h">File</h3>
				<div class="file">
					<code>{part.sourceFile}</code>
					{#if part.sourceFile.includes('.')}
						<button class="btn sm" type="button" onclick={copy}>{copied}</button>
					{/if}
				</div>
				{#if settings.length}<p class="pgs-set ds-mono">{settings.join(' · ')}</p>{/if}
			</section>
			{#if part.notes.length}
				<section>
					<h3 class="sect-h">Notes</h3>
					<ul class="notes">
						{#each part.notes as n (n)}<li>{n}</li>{/each}
					</ul>
				</section>
			{/if}
			{#if part.components.length}
				<section>
					<h3 class="sect-h">Pieces</h3>
					<ul class="pgs-pieces">
						{#each part.components as c, i (i)}
							<li>
								<span>{c.name}</span>
								<small>{c.settings}{c.file ? ` · ${c.file}` : ''}</small>
							</li>
						{/each}
					</ul>
				</section>
			{/if}
			{#if pages.length}
				<section>
					<h3 class="sect-h">Guide pages</h3>
					<div class="chips">
						{#each pages as g (g.page)}
							<button class="ds-badge" type="button" title={g.text} onclick={openPage}
								>p{g.page}{g.title ? ` · ${g.title.replace(/:.*/, '')}` : ''}</button
							>
						{/each}
					</div>
				</section>
			{/if}
		</div>
	{/if}
</dialog>

<style>
	.pgs-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-4);
	}
	.pgs-head h2 {
		margin: 0;
		font-family: var(--f-display);
		font-size: var(--fs-xl);
	}
	.pgs-x {
		border: 0;
		background: transparent;
		color: var(--muted);
		font-size: var(--fs-xl);
		line-height: 1;
		padding: var(--sp-2) var(--sp-5);
		min-width: 44px;
		min-height: 44px;
		cursor: pointer;
	}
	.pgs-body {
		display: grid;
		gap: var(--sp-6);
		padding-top: 0;
	}
	.pgs-body :global(.sect-h) {
		margin: 0 0 var(--sp-3);
	}
	.pgs-set {
		margin: var(--sp-3) 0 0;
		font-size: var(--fs-xs);
		color: var(--muted);
	}
	.pgs-pieces {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--sp-2);
		font-size: var(--fs-sm);
	}
	.pgs-pieces li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--sp-4);
		align-items: baseline;
	}
	.pgs-pieces small {
		color: var(--muted);
		font-family: var(--f-mono);
		font-size: var(--fs-xs);
	}
	@media (pointer: coarse) {
		.pgs-body :global(.btn),
		.pgs-body :global(.ds-badge) {
			min-height: 44px;
		}
	}
</style>
