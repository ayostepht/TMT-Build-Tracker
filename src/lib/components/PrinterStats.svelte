<script lang="ts">
	import { fmtRemaining, type PrinterStatus } from '#lib/printers/status.ts';
	import IconStat from './ui/IconStat.svelte';

	/**
	 * One-line printer figures with line icons: layers, time left, elapsed, nozzle, bed, chamber.
	 * Labels are screen-reader text (and titles). `prefix` picks the test ids ("live" | "printer").
	 */
	let {
		s,
		prefix,
		job = true,
		temps = true
	}: {
		s: Pick<
			PrinterStatus,
			| 'state'
			| 'layer'
			| 'totalLayers'
			| 'remainingSec'
			| 'elapsedSec'
			| 'nozzleC'
			| 'nozzles'
			| 'bedC'
			| 'chamberC'
		>;
		prefix: 'live' | 'printer';
		/** Layers, time left and elapsed. */
		job?: boolean;
		/** Nozzle, bed and chamber. */
		temps?: boolean;
	} = $props();

	/** 58 min -> "58m", 1 h 5 min -> "1h05m". */
	function compact(sec: number): string {
		const t = Math.max(0, Math.round(sec / 60));
		const h = Math.floor(t / 60);
		const m = t % 60;
		return h ? `${h}h${String(m).padStart(2, '0')}m` : `${m}m`;
	}
	const deg = (v: number) => `${Math.round(v)}°`;
	const layersId = $derived(prefix === 'live' ? 'live-layer' : 'printer-layers');
	const leftId = $derived(prefix === 'live' ? 'live-left' : 'printer-left');
	const nozId = $derived(prefix === 'live' ? 'live-nozzle' : 'printer-nozzle');
	const chamberId = $derived(prefix === 'live' ? 'live-chamber' : undefined);
</script>

<div class="pstats" data-testid="{prefix}-stats">
	{#if job}
		{#if s.layer !== undefined && s.totalLayers}<IconStat
				icon="layers"
				label="Layer "
				value="{s.layer} / {s.totalLayers}"
				testid={layersId}
			/>{:else if s.totalLayers}<IconStat
				icon="layers"
				label="Layers "
				value={s.totalLayers}
				testid={layersId}
			/>{/if}
		{#if s.remainingSec !== undefined && s.state !== 'done'}<IconStat
				icon="clock"
				label="{fmtRemaining(s.remainingSec)} left"
				value={compact(s.remainingSec)}
				testid={leftId}
			/>{/if}
		{#if s.elapsedSec !== undefined && prefix === 'printer'}<IconStat
				icon="elapsed"
				label="{fmtRemaining(s.elapsedSec)} elapsed"
				value={compact(s.elapsedSec)}
			/>{/if}
	{/if}
	{#if temps}
		{#if s.nozzles && s.nozzles.length > 1}
			{#each s.nozzles as n, i (i)}
				<span class="noz" class:act={n.active} data-active={n.active ? 'true' : 'false'}
					><IconStat
						icon="nozzle"
						label="Nozzle T{i + 1}{n.active ? ' (in use)' : ''} "
						value="T{i + 1} {n.c == null ? '–' : deg(n.c)}"
						testid={nozId}
					/></span
				>
			{/each}
		{:else if s.nozzleC !== undefined}<IconStat
				icon="nozzle"
				label="Nozzle "
				value={deg(s.nozzleC)}
			/>{/if}
		{#if s.bedC !== undefined}<IconStat icon="bed" label="Bed " value={deg(s.bedC)} />{/if}
		{#if s.chamberC !== undefined}<IconStat
				icon="chamber"
				label="Chamber "
				value={deg(s.chamberC)}
				testid={chamberId}
			/>{/if}
	{/if}
</div>

<style>
	.pstats {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-1) var(--sp-5);
		min-width: 0;
	}
	.noz.act :global(.ds-stat-v) {
		font-weight: 600;
	}
</style>
