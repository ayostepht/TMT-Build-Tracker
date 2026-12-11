<script lang="ts">
	import { resolve } from '$app/paths';
	import { describeActivitySegments } from '#lib/domain/activity.ts';
	import { getBuildCtx, ago } from '#lib/components/build-context.svelte.ts';
	import NowPrinting from '#lib/components/NowPrinting.svelte';
	import FilamentTiles from '#lib/components/FilamentTiles.svelte';
	import PhaseSuggest from '#lib/components/PhaseSuggest.svelte';
	import InfoTip from '#lib/components/ui/InfoTip.svelte';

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
	<div class="cont" data-testid="continue-setup">
		<span><strong>Finish setting up this build</strong></span>
		<a class="btn primary sm" href={resolve('/(app)/builds/[id]/setup', { id: ctx.id })}
			>Continue setup (step {step} of 5)</a
		>
	</div>
{/if}
<PhaseSuggest />
<NowPrinting />
<FilamentTiles />
<p class="last" data-testid={last ? 'last-change' : undefined}>
	{#if last}
		<span class="last-t">Last change: {lastText}</span>
		<time datetime={last.at}>{ago(last.at, ctx.now)}</time>
		<a class="pill-link" href={resolve('/(app)/builds/[id]/activity', { id: ctx.id })}
			>All activity <span class="btn-arrow" aria-hidden="true">→</span></a
		>
	{/if}
	<InfoTip
		label="How filament estimates work"
		text="Estimates use each part's BOM weight until you enter slicer grams for a plate, then the slicer grams (per run where a plate prints more than once). Filament used only counts finished prints you log (failures included); a plate marked printed with no grams logged counts at its estimate."
	/>
</p>

<style>
	/* One compact log line; the estimate explanation sits behind its info tip. */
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
	.cont {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		flex-wrap: wrap;
		padding: var(--sp-3) var(--sp-5);
		border: 1px solid var(--accent);
		border-radius: var(--r-md);
		background: var(--card);
	}
</style>
