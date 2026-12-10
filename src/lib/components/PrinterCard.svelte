<script lang="ts">
	import type { Snippet } from 'svelte';
	import { summarizeSchedule } from '#lib/domain/schedule-summary.ts';
	import {
		fmtRemaining,
		printerTypeLabel,
		type PrinterPublic,
		type PrinterStatus
	} from '#lib/printers/status.ts';

	/**
	 * Live card for one printer: state, progress, file, time left, temps, CANVAS / AMS slots.
	 * `status` overrides the printer's own (used for the connection-test snapshot).
	 */
	let {
		printer,
		status = undefined,
		compact = false,
		manageHref = undefined,
		actions,
		onSchedule = undefined
	}: {
		printer: Pick<PrinterPublic, 'name' | 'kind' | 'enabled' | 'lastSeenAt' | 'status'> & {
			blocked?: string | null;
			identifiers?: Record<string, string>;
			planner?: PrinterPublic['planner'];
		};
		status?: PrinterStatus | null;
		compact?: boolean;
		/** Editors: where this printer is set up (the Integrations page); shown as a small "Manage" link. */
		manageHref?: string;
		actions?: Snippet;
		/** Printers page: shows the schedule line; for editors the button opens the schedule sheet. */
		onSchedule?: () => void;
	} = $props();

	const scheduleText = $derived(summarizeSchedule(printer.planner?.schedule));

	const s = $derived(status === undefined ? printer.status : status);
	/** A printer that is not connected: never contacted, so never "offline". */
	const manual = $derived(printer.kind === 'manual');
	const state = $derived(
		manual
			? 'manual'
			: !printer.enabled || printer.blocked
				? 'disabled'
				: (s?.state ?? 'connecting')
	);
	const LABEL: Record<string, string> = {
		idle: 'Idle',
		printing: 'Printing',
		paused: 'Paused',
		done: 'Finished',
		failed: 'Failed',
		offline: 'Offline',
		error: 'Error',
		disabled: 'Monitoring stopped',
		manual: 'Not connected',
		connecting: 'Connecting…'
	};
	const t = (v: number | undefined) => (v === undefined ? null : `${Math.round(v)}°`);
</script>

<article
	class="pc"
	data-state={state}
	data-testid="printer-card"
	aria-label="{printer.name} status"
>
	<div class="who">
		<h3>{printer.name}</h3>
		{#if !manual}<span class="kind">{printerTypeLabel(printer)}</span>{/if}
	</div>
	<div class="side">
		<span class="pc-state" data-testid="printer-state">{LABEL[state]}</span>
		{#if actions || manageHref}
			<div class="acts">
				{#if actions}{@render actions()}{/if}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				{#if manageHref}<a class="pc-manage" href={manageHref} data-testid="printer-manage"
						>Manage</a
					>{/if}
			</div>
		{/if}
	</div>
	<div class="mid">
		{#if manual}
			<p class="msg" data-testid="printer-manual">
				The app does not contact this printer. Prints on it are logged by hand.
			</p>
		{:else if printer.blocked}
			<p class="msg" data-testid="printer-blocked">{printer.blocked}</p>
		{:else if s && (s.state === 'printing' || s.state === 'paused' || s.state === 'done')}
			<div class="prog" data-testid="printer-progress">
				<div
					class="pc-bar"
					role="progressbar"
					aria-valuenow={s.progress ?? 0}
					aria-valuemin="0"
					aria-valuemax="100"
					aria-label="Print progress"
				>
					<span style="width:{s.progress ?? 0}%"></span>
				</div>
				<b class="num">{s.progress != null ? Math.round(s.progress) : '–'}%</b>
			</div>
			{#if s.fileName}<div class="file" title={s.fileName} data-testid="printer-file">
					{s.fileName}
				</div>{/if}
		{:else if s && (s.state === 'offline' || s.state === 'error') && s.message}
			<p class="msg">{s.message}</p>
		{:else if !s && printer.enabled}
			<p class="msg">Waiting for the first status…</p>
		{/if}

		{#if !manual && !printer.blocked && s}
			{@const showJob = s.state === 'printing' || s.state === 'paused' || s.state === 'done'}
			{@const showTemps = !compact && s.state !== 'offline'}
			{#if showJob || showTemps}
				<div class="log">
					{#if showJob}
						{#if s.layer !== undefined && s.totalLayers}<span
								>Layer {s.layer} / {s.totalLayers}</span
							>{:else if s.totalLayers}<span data-testid="printer-layers"
								>{s.totalLayers} layers</span
							>{/if}
						{#if s.remainingSec !== undefined && s.state !== 'done'}<span data-testid="printer-left"
								>{fmtRemaining(s.remainingSec)} left</span
							>{/if}
						{#if s.elapsedSec !== undefined}<span>{fmtRemaining(s.elapsedSec)} elapsed</span>{/if}
					{/if}
					{#if showTemps}
						{#if s.nozzles && s.nozzles.length > 1}
							{#each s.nozzles as n, i (i)}
								<span
									class="noz"
									class:act={n.active}
									title="Nozzle T{i + 1}{n.active ? ' (in use)' : ''}"
									data-testid="printer-nozzle"
									data-active={n.active ? 'true' : 'false'}
									>T{i + 1} {n.c == null ? '–' : t(n.c)}</span
								>
							{/each}
						{:else if t(s.nozzleC)}<span title="Nozzle">nozzle {t(s.nozzleC)}</span>{/if}
						{#if t(s.bedC)}<span title="Bed">bed {t(s.bedC)}</span>{/if}
						{#if t(s.chamberC)}<span title="Chamber">chamber {t(s.chamberC)}</span>{/if}
					{/if}
				</div>
			{/if}
			{#if !compact && s.state !== 'offline' && s.filaments?.length}
				<div class="slots" aria-label="Filament slots">
					{#each s.filaments as f (f.slot)}
						<span class="slot"
							><i style="background:{f.color ?? 'var(--line)'}"></i>{f.slot}{f.type
								? ` ${f.type}`
								: ''}</span
						>
					{/each}
				</div>
			{/if}
		{/if}
		{#if !s && printer.lastSeenAt && !compact}<p class="msg">
				Last seen {new Date(printer.lastSeenAt).toLocaleString()}
			</p>{/if}
		{#if printer.planner}
			<div class="pc-sched" data-testid="printer-schedule">
				<span class="msg" data-testid="schedule-summary"
					>{scheduleText || 'No schedule set: counts as always attended.'}</span
				>
				{#if onSchedule}<button
						class="btn ghost sm"
						type="button"
						data-testid="schedule-open"
						onclick={onSchedule}>When can someone be here?</button
					>{/if}
			</div>
		{/if}
	</div>
</article>

<style>
	/* One row: who | live details | status + actions. The 3px left rule carries the state. */
	.pc {
		display: grid;
		grid-template-columns: minmax(130px, 210px) minmax(0, 1fr) auto;
		grid-template-areas: 'who mid side';
		gap: var(--sp-4) var(--sp-8);
		align-items: start;
		padding: var(--sp-6) var(--sp-7);
		border-left: 3px solid transparent;
		min-width: 0;
		--pc-tone: var(--muted);
	}
	.pc[data-state='printing'] {
		border-left-color: var(--run);
		--pc-tone: var(--run);
	}
	.pc[data-state='paused'] {
		border-left-color: var(--warn);
		--pc-tone: var(--warn);
	}
	.pc[data-state='done'],
	.pc[data-state='idle'] {
		--pc-tone: var(--ok);
	}
	.pc[data-state='done'] {
		border-left-color: var(--ok);
	}
	.pc[data-state='failed'],
	.pc[data-state='error'],
	.pc[data-state='offline'] {
		--pc-tone: var(--bad);
	}
	.pc[data-state='failed'],
	.pc[data-state='error'] {
		border-left-color: var(--bad);
	}
	.pc[data-state='disabled'] {
		--pc-tone: var(--warn);
	}
	.who {
		grid-area: who;
		min-width: 0;
	}
	.mid {
		grid-area: mid;
		display: grid;
		gap: var(--sp-3);
		min-width: 0;
	}
	.mid:empty {
		display: none;
	}
	.side {
		grid-area: side;
		display: grid;
		justify-items: end;
		gap: var(--sp-2);
	}
	h3 {
		margin: 0;
		font-size: var(--fs-lg);
		overflow-wrap: anywhere;
	}
	.kind {
		font: 400 var(--fs-xs) / 1.4 var(--f-mono);
		color: var(--muted);
	}
	.pc-state {
		color: var(--pc-tone);
		font-weight: 600;
		font-size: var(--fs-sm);
		white-space: nowrap;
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
	.pc-bar {
		flex: 1;
		height: 4px;
		border-radius: 2px;
		background: var(--line);
		overflow: hidden;
		display: flex;
	}
	.pc-bar span {
		display: block;
		height: 100%;
		background: var(--pc-tone);
		transition: width 0.3s;
	}
	@media (prefers-reduced-motion: reduce) {
		.pc-bar span {
			transition: none;
		}
	}
	.file {
		font: 400 var(--fs-xs) / 1.4 var(--f-mono);
		color: var(--muted);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.log,
	.slots {
		display: flex;
		flex-wrap: wrap;
		color: var(--muted);
	}
	.log {
		font: 400 var(--fs-sm) / 1.5 var(--f-mono);
		font-variant-numeric: tabular-nums;
	}
	.slots {
		gap: var(--sp-2) var(--sp-7);
		font-size: var(--fs-sm);
	}
	.log > span:not(:last-child)::after {
		content: '·';
		margin: 0 var(--sp-4);
	}
	.noz.act {
		color: var(--ink);
		font-weight: 600;
	}
	.slot {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	.slot i {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		border: 1px solid var(--line);
		display: inline-block;
	}
	.msg {
		margin: 0;
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.acts {
		display: flex;
		gap: var(--sp-4);
		flex-wrap: wrap;
		justify-content: flex-end;
	}
	.pc-manage {
		display: inline-flex;
		align-items: center;
		min-height: 32px;
		font-size: var(--fs-sm);
	}
	@media (pointer: coarse) {
		.pc-manage {
			min-height: 44px;
		}
	}
	.pc-sched {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2) var(--sp-5);
	}
	@media (max-width: 760px) {
		.pc {
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas:
				'who side'
				'mid mid';
			padding: var(--sp-6);
			gap: var(--sp-3) var(--sp-6);
		}
	}
</style>
