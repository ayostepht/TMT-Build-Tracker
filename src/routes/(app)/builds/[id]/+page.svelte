<script lang="ts">
	import { resolve } from '$app/paths';
	import { describeActivitySegments } from '#lib/domain/activity.ts';
	import { getBuildCtx, ago } from '#lib/components/build-context.svelte.ts';
	import NowPrinting from '#lib/components/NowPrinting.svelte';
	import FilamentTiles from '#lib/components/FilamentTiles.svelte';
	import PhaseSuggest from '#lib/components/PhaseSuggest.svelte';

	const ctx = getBuildCtx();
	const step = $derived(ctx.view.build.setupStep);
	const last = $derived(ctx.view.activity[0]);
	const lastText = $derived(
		last
			? describeActivitySegments(last, ctx.view)
					.map((s) => s.text)
					.join('')
			: ''
	);
</script>

{#if step !== null && ctx.canEdit}
	<div class="card cont" data-testid="continue-setup">
		<div>
			<strong>Finish setting up this build</strong>
			<div class="muted">Template, options, colors, printer and export.</div>
		</div>
		<a class="btn primary" href={resolve('/(app)/builds/[id]/setup', { id: ctx.id })}
			>Continue setup (step {step} of 5)</a
		>
	</div>
{/if}
<PhaseSuggest />
<NowPrinting />
<FilamentTiles />
{#if last}
	<p class="last" data-testid="last-change">
		<span class="last-t">Last change: {lastText}</span>
		<time datetime={last.at}>{ago(last.at, ctx.now)}</time>
		<a class="pill-link" href={resolve('/(app)/builds/[id]/activity', { id: ctx.id })}
			>All activity <span class="btn-arrow" aria-hidden="true">→</span></a
		>
	</p>
{/if}
<p class="foot">
	Estimates use each part's BOM weight until you enter slicer grams for a plate, then the slicer
	grams (per run where a plate prints more than once). Filament used only counts finished prints you
	log (failures included); a plate marked printed with no grams logged counts at its estimate.
</p>

<style>
	/* One compact log line, then the footnote as small muted text after a hairline. */
	.last {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 10px;
		margin: 0;
		color: var(--muted);
		font: 400 var(--fs-sm)/1.4 var(--f-mono);
		font-variant-numeric: tabular-nums;
	}
	.last-t {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.last time {
		white-space: nowrap;
	}
	.last .pill-link {
		font-family: var(--f-body);
	}
	.foot {
		margin: var(--sp-4) 0 0;
		padding-top: var(--sp-5);
		border-top: 1px solid var(--line);
		color: var(--muted);
		font-size: var(--fs-xs);
		line-height: 1.5;
	}
	.cont {
		grid-auto-flow: column;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		border-color: var(--accent);
		padding-block: var(--sp-5);
	}
	.cont .muted {
		font-size: var(--fs-sm);
	}
	@media (max-width: 760px) {
		.cont {
			grid-auto-flow: row;
		}
	}
</style>
