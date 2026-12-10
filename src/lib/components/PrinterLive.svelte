<script lang="ts">
	import { jobAction } from '#lib/client/api.ts';
	import type { PrinterStore } from '#lib/client/printer-store.svelte.ts';
	import { fmtRemaining, type PrinterJobView } from '#lib/printers/status.ts';
	import { getBuildCtx } from './build-context.svelte.ts';
	import CameraTile from './CameraTile.svelte';
	import { runInfo } from '#lib/domain/index.ts';
	import { partColor, runChoices, runOptionLabel } from './run-label.ts';

	/** Live progress of the printer running a plate's job (inside a Now printing card). */
	let { job, store }: { job: PrinterJobView; store: PrinterStore } = $props();
	const ctx = getBuildCtx();
	const st = $derived(store.status(job.printerId));
	const live = $derived(st && st.fileName === job.fileName ? st : null);
	const pct = $derived(live?.progress ?? job.progress);
	let busy = $state(false);
	/** perPartRuns plate: which part (color) this print is. */
	const choices = $derived(job.plateNumber != null ? runChoices(ctx.view, job.plateNumber) : []);
	const slug = $derived(job.partSlugs?.length === 1 ? job.partSlugs[0] : null);
	const part = $derived(slug ? ctx.view.parts.find((p) => p.slug === slug) : null);
	const runLine = $derived.by(() => {
		if (!choices.length || !slug || job.plateNumber == null) return '';
		const info = runInfo(ctx.view, job.plateNumber, slug);
		return `${part?.name ?? slug} · ${partColor(ctx, slug)}${info ? `, run ${info.run} of ${info.of}` : ''}`;
	});
	async function change(next: string) {
		if (!next || next === slug || job.buildId == null || job.plateNumber == null) return;
		busy = true;
		await ctx.act(() =>
			jobAction(job.id, {
				action: 'link',
				buildId: job.buildId!,
				plateNumber: job.plateNumber!,
				partSlugs: [next]
			})
		);
		await store.load();
		busy = false;
	}
	async function unlink() {
		busy = true;
		await ctx.act(() => jobAction(job.id, { action: 'unlink' }));
		await store.load();
		busy = false;
	}
</script>

<div
	class="live"
	data-testid="printer-live"
	data-state={job.status === 'paused'
		? 'paused'
		: live?.state === 'offline'
			? 'offline'
			: 'printing'}
>
	<div class="live-main">
		<div class="live-head">
			<span class="live-name">{job.printerName}</span>
			<span class="live-state" role="status" aria-live="polite"
				>{job.status === 'paused'
					? 'Paused'
					: live?.state === 'offline'
						? 'Printer offline'
						: 'Printing'}</span
			>
		</div>
		<div class="prog">
			<div
				class="pl-bar"
				role="progressbar"
				aria-valuenow={pct ?? 0}
				aria-valuemin="0"
				aria-valuemax="100"
				aria-label="Printer progress"
			>
				<span style="width:{pct ?? 0}%"></span>
			</div>
			<b class="num" data-testid="live-pct">{pct != null ? Math.round(pct) : '–'}%</b>
		</div>
		{#if choices.length}
			<div class="which" data-testid="live-part">
				<span data-testid="live-part-text">{runLine || 'Choose which run this is'}</span>
				{#if ctx.canEdit}
					<label class="chg"
						><span class="sr-only">Change run</span>
						<select
							disabled={busy}
							data-testid="live-part-change"
							value={slug ?? ''}
							onchange={(e) => change(e.currentTarget.value)}
						>
							{#if !slug}<option value="">Change…</option>{/if}
							{#each choices as c (c.slug)}
								<option value={c.slug}>{runOptionLabel(ctx, c)}</option>
							{/each}
						</select>
					</label>
				{/if}
			</div>
		{/if}
		<div class="facts">
			{#if live?.layer !== undefined && live.totalLayers}<span data-testid="live-layer"
					>Layer {live.layer} / {live.totalLayers}</span
				>{:else if live?.totalLayers}<span data-testid="live-layer">{live.totalLayers} layers</span
				>{/if}
			{#if live?.remainingSec !== undefined}<span data-testid="live-left"
					>{fmtRemaining(live.remainingSec)} left</span
				>{/if}
			{#if live?.nozzles && live.nozzles.length > 1}
				{#each live.nozzles as n, i (i)}
					<span
						class:act={n.active}
						title={n.active ? 'In use' : undefined}
						data-testid="live-nozzle">T{i + 1} {n.c == null ? '–' : `${Math.round(n.c)}°`}</span
					>
				{/each}
			{:else if live?.nozzleC !== undefined}<span>nozzle {Math.round(live.nozzleC)}°</span>{/if}
			{#if live?.bedC !== undefined}<span>bed {Math.round(live.bedC)}°</span>{/if}
			{#if live?.chamberC !== undefined}<span data-testid="live-chamber"
					>chamber {Math.round(live.chamberC)}°</span
				>{/if}
		</div>
		{#if ctx.canEdit}
			<div class="acts">
				<button class="btn ghost sm" type="button" disabled={busy} onclick={unlink}
					>Not this plate</button
				>
			</div>
		{/if}
	</div>
	<div class="livecam"><CameraTile printerId={job.printerId} name={job.printerName} /></div>
</div>

<style>
	/* Flat section: a hairline above, no box. Details left, camera right (wraps below on a phone). */
	.live {
		border-top: 1px solid var(--line);
		padding-top: var(--sp-6);
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--sp-6) var(--sp-8);
		min-width: 0;
		box-sizing: border-box;
		--live-tone: var(--run);
	}
	.live[data-state='paused'] {
		--live-tone: var(--warn);
	}
	.live[data-state='offline'] {
		--live-tone: var(--bad);
	}
	.live-main {
		flex: 1 1 320px;
		display: grid;
		gap: var(--sp-3);
		min-width: 0;
	}
	.livecam {
		flex: 1 1 320px;
		max-width: 360px;
		min-width: 0;
	}
	.livecam:empty {
		display: none;
	}
	@media (max-width: 899px) {
		.livecam {
			max-width: none;
		}
	}
	.live-head {
		display: flex;
		align-items: baseline;
		gap: var(--sp-4);
		font-size: var(--fs-sm);
		min-width: 0;
	}
	.live-name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.live-state {
		color: var(--live-tone);
		font-weight: 600;
	}
	.prog {
		display: flex;
		align-items: center;
		gap: var(--sp-5);
	}
	.prog .num {
		font: 600 var(--fs-sm) / 1 var(--f-mono);
		font-variant-numeric: tabular-nums;
	}
	.pl-bar {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: var(--line);
		overflow: hidden;
		display: flex;
	}
	.pl-bar span {
		display: block;
		height: 100%;
		background: var(--live-tone);
		transition: width 0.3s;
	}
	@media (prefers-reduced-motion: reduce) {
		.pl-bar span {
			transition: none;
		}
	}
	.which {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-5);
		align-items: center;
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.chg {
		min-width: 0;
		max-width: 100%;
		flex: 0 1 auto;
	}
	.chg select {
		width: 100%;
		min-width: 0;
		text-overflow: ellipsis;
		box-sizing: border-box;
		padding: var(--sp-2) var(--sp-3);
		font-size: var(--fs-sm);
		border: 1px solid var(--field-line);
		border-radius: var(--r-md);
		background: var(--paper);
		max-width: 100%;
	}
	.which > span {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		font: 400 var(--fs-sm) / 1.5 var(--f-mono);
		font-variant-numeric: tabular-nums;
		color: var(--muted);
	}
	.facts > span:not(:last-child)::after {
		content: '·';
		margin: 0 var(--sp-4);
	}
	.facts .act {
		color: var(--ink);
		font-weight: 600;
	}
	.acts {
		display: flex;
	}
	@media (pointer: coarse) {
		.acts .btn {
			min-height: 44px;
		}
	}
</style>
