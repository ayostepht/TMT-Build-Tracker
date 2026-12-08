<script lang="ts">
	import { page } from '$app/state';
	import { onMount } from 'svelte';
	import { applyPlan, pinPlanned, setFilamentOnHand } from '#lib/client/api.ts';
	import type { PlanRow } from '#lib/domain/planner.ts';
	import { printersHrefFor } from '#lib/workspace-links.ts';
	import { getBuildCtx } from './build-context.svelte.ts';
	import type { PlanLive } from './plan-live.svelte.ts';
	import PlanBuildOrder from './PlanBuildOrder.svelte';
	import PlanCalendar from './PlanCalendar.svelte';
	import PlanSheet from './PlanSheet.svelte';
	import FilamentOnHand from './FilamentOnHand.svelte';
	import Swatch from './Swatch.svelte';
	import StartOnPrinter from './StartOnPrinter.svelte';
	import {
		AXIS_DAYS,
		acceptAssignments,
		clockLabel,
		dateLabel,
		busyLabel,
		calendarDayLabel,
		moreSpools,
		shortLine,
		waitGroups,
		durLabel,
		heldLine,
		startTarget,
		whenLabel
	} from './plan-view.ts';
	import { dayKeyIn } from '#lib/domain/schedule-windows.ts';
	import type { Plate } from '#lib/domain/types.ts';

	/**
	 * The Print tab's "Plan" view (print planner Phase 3c): the proposed plan, computed live in the browser
	 * from the build view and the printer store, never stored until someone accepts it. Phone: one card
	 * per printer with its next three prints. Desktop (1440 px and up): the same data as lanes over a
	 * 7-day axis with the attended windows shaded, above the cards. Viewers see it read-only.
	 * Nothing here ever sends anything to a printer. Test ids: `plan-view`, `plan-printer`, `plan-state`,
	 * `plan-row`, `plan-start`, `plan-pin`, `plan-move`, `plan-accept`, `plan-projected`, `plan-cant`,
	 * `plan-beyond`, `plan-waiting`, `plan-wait-group`, `plan-wait-line`, `plan-wait-row`, `plan-wait-plate`, `plan-lanes`, `plan-full`.
	 */
	let { live, onplate }: { live: PlanLive; onplate?: (plate: number) => void } = $props();
	const ctx = getBuildCtx();
	const store = $derived(live.store);
	const tz = $derived(live.tz);
	const tick = $derived(live.tick);
	const inputs = $derived(live.inputs);
	const plan = $derived(live.plan);
	const cards = $derived(live.cards);
	const changes = $derived(live.changes);
	let showChanges = $state(false);
	const toAccept = $derived(acceptAssignments(plan, ctx.view));
	const groups = $derived(waitGroups(plan.waiting, ctx.view));
	const anyRows = $derived(plan.lanes.some((l) => l.rows.length));
	const plateOf = (n: number) => ctx.view.plates.find((p) => p.number === n);
	const printersHref = $derived(
		printersHrefFor(
			(page.data as { teams?: { id: string; slug: string }[] }).teams,
			ctx.view.build.organizationId
		)
	);

	// The hours calendar starts collapsed on a phone and open from 1440 px.
	let hoursOpen = $state(false);
	onMount(() => {
		hoursOpen = window.matchMedia('(min-width: 1440px)').matches;
	});

	// ---- expand ("Show full plan"), per printer
	let full = $state<Record<string, boolean>>({});

	// ---- actions
	let busy = $state(false);
	async function accept() {
		if (busy || !toAccept.length) return;
		busy = true;
		await ctx.act(() => applyPlan(ctx.id, toAccept));
		busy = false;
	}
	async function acceptChanges() {
		if (busy || !changes.length) return;
		busy = true;
		await ctx.act(() =>
			applyPlan(
				ctx.id,
				changes.map((c) => ({ plate: c.plate, printerId: c.toId }))
			)
		);
		busy = false;
	}
	async function markNotOnHand(role: string) {
		if (busy) return;
		busy = true;
		await ctx.act(() => setFilamentOnHand(ctx.id, role, { notOnHand: true, backOn: null }));
		busy = false;
	}
	const printerName = (id: string) => store.printers.find((p) => p.id === id)?.name ?? 'a printer';
	async function pin(row: PlanRow, printerId: string, on: boolean) {
		if (busy) return;
		busy = true;
		await ctx.act(() => pinPlanned(ctx.id, [row.plate], printerId, on));
		busy = false;
	}
	let movePlate = $state<Plate | null>(null);
	let moveOpen = $state(false);
	function move(row: PlanRow) {
		movePlate = plateOf(row.plate) ?? null;
		moveOpen = !!movePlate;
	}
	let startFor = $state<{
		plate: number;
		slugs: string[];
		label: string;
		printerId: string;
	} | null>(null);
	let startOpen = $state(false);
	function start(row: PlanRow, printerId: string) {
		const pl = plateOf(row.plate);
		if (!pl) return;
		const t = startTarget(ctx.view, pl, row.unitKey);
		if (!t.slugs.length) return;
		startFor = { plate: pl.number, slugs: t.slugs, label: t.label, printerId };
		startOpen = true;
	}
	const pinnedHere = (row: PlanRow, printerId: string) => {
		const pl = plateOf(row.plate);
		return !!pl?.plannedPinned && pl.plannedPrinterId === printerId;
	};

	// ---- desktop lanes: 7 days from now
	const axisStart = $derived(tick);
	const axisEnd = $derived(tick + AXIS_DAYS * 86_400_000);
	const pct = (ms: number) =>
		((Math.min(Math.max(ms, axisStart), axisEnd) - axisStart) / (axisEnd - axisStart)) * 100;
	const days = $derived.by(() => {
		const out: { at: number; label: string }[] = [];
		let prev = dayKeyIn(axisStart, tz);
		for (let t = axisStart + 3_600_000; t < axisEnd; t += 3_600_000) {
			const k = dayKeyIn(t, tz);
			if (k !== prev) out.push({ at: t, label: dateLabel(t, tz) });
			prev = k;
		}
		return out;
	});
	const barText = (r: PlanRow) => `Plate ${r.plate}`;
	const barTitle = (r: PlanRow) =>
		`${r.label}: ${whenLabel(r.start, tick, tz)} to ${whenLabel(r.end, tick, tz)}. ${r.reason}`;
	const lateCount = (rows: PlanRow[]) => rows.filter((r) => r.start >= axisEnd).length;
</script>

<section class="plv" data-testid="plan-view" aria-labelledby="plv-t">
	<div class="plv-head">
		<h2 id="plv-t">Plan</h2>
		<p class="plv-lead">
			A proposal, worked out live from your printers, their schedules and what is left to print.
			Nothing is sent to a printer.
		</p>
	</div>

	{#if !store.loaded && !store.printers.length}
		<p class="empty" data-testid="plan-loading">Loading printers…</p>
	{:else if !inputs.printers.length}
		<p class="empty" data-testid="plan-no-printers">
			This workspace has no printers to plan for yet.
			{#if printersHref}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				Add one on the <a href={printersHref}>Printers page</a>.{/if}
		</p>
	{:else}
		{#if changes.length}
			<div class="plv-changed" data-testid="plan-changed" role="status">
				<p class="plv-changed-t">
					The plan has changed since it was accepted: {changes.length} plate{changes.length === 1
						? ''
						: 's'} would move.
				</p>
				<div class="plv-acts">
					<button
						class="btn sm ghost"
						type="button"
						data-testid="plan-changed-show"
						aria-expanded={showChanges}
						onclick={() => (showChanges = !showChanges)}>{showChanges ? 'Hide' : 'Show'}</button
					>
					{#if ctx.canEdit && ctx.view.build.kind === 'build'}
						<button
							class="btn sm primary"
							type="button"
							data-testid="plan-changed-accept"
							disabled={busy}
							onclick={acceptChanges}>Accept the new plan</button
						>
					{/if}
				</div>
				{#if showChanges}
					<ul class="plv-changed-list" data-testid="plan-changed-list">
						{#each changes as c (c.plate)}
							<li>Plate {c.plate}: {printerName(c.fromId)} to {c.toName}</li>
						{/each}
					</ul>
				{/if}
			</div>
		{/if}
		<div class="plv-bar">
			<p class="plv-proj" data-testid="plan-projected">
				{#if plan.projectedFinish != null}
					Projected: all plates done <strong>{dateLabel(plan.projectedFinish, tz)}</strong>
					<span class="plv-muted">{clockLabel(plan.projectedFinish, tz)}</span>{#if !plan.complete}
						<span class="plv-muted"> (plates that can be planned)</span>{/if}
				{:else if anyRows}
					Projected: nothing left to wait for.
				{:else}
					Nothing left to plan.
				{/if}
			</p>
			{#if ctx.canEdit && ctx.view.build.kind === 'build'}
				<button
					class="btn primary"
					type="button"
					data-testid="plan-accept"
					disabled={busy || !toAccept.length}
					onclick={accept}
					>{toAccept.length
						? `Accept plan (${toAccept.length} plate${toAccept.length === 1 ? '' : 's'})`
						: anyRows
							? 'Plan accepted'
							: 'Accept plan'}</button
				>
			{/if}
		</div>

		{#if anyRows}
			<div
				class="plv-lanes"
				data-testid="plan-lanes"
				role="group"
				aria-label="Plan over the next 7 days"
			>
				<div class="plv-axis" aria-hidden="true">
					<span></span>
					<div class="plv-axis-track">
						<span class="plv-axis-tick" style="left:0%">Now</span>
						{#each days.filter((d) => pct(d.at) < 90) as d (d.at)}
							<span class="plv-axis-tick" style="left:{pct(d.at)}%">{d.label}</span>
						{/each}
					</div>
				</div>
				{#each cards as c (c.lane.printerId)}
					<div class="plv-lane">
						<div class="plv-lane-name" title={c.lane.name}>{c.lane.name}</div>
						<div class="plv-track">
							{#if !c.pl.attend.length}
								<span class="plv-band plv-band--all" style="left:0%;width:100%"></span>
							{/if}
							{#each c.pl.attend as [s, e] (s)}
								{#if e > axisStart && s < axisEnd}
									<span class="plv-band" style="left:{pct(s)}%;width:{pct(e) - pct(s)}%"></span>
								{/if}
							{/each}
							{#each days as d (d.at)}<span class="plv-gridline" style="left:{pct(d.at)}%"
								></span>{/each}
							{#each c.lane.rows as r (r.unitKey)}
								{#if r.start < axisEnd}
									<span
										class="plv-bar-row"
										class:plv-bar-row--pinned={pinnedHere(r, c.lane.printerId)}
										style="left:{pct(r.start)}%;width:{Math.max(pct(r.end) - pct(r.start), 0.6)}%"
										title={barTitle(r)}
										role="img"
										aria-label={barTitle(r)}>{barText(r)}</span
									>
								{/if}
							{/each}
						</div>
					</div>
				{/each}
				<p class="plv-key">
					<span class="plv-key-band"></span> someone can be at the printer
					{#if cards.some((c) => lateCount(c.lane.rows))}
						· later prints are in the cards below{/if}
				</p>
			</div>
		{/if}

		<div class="plv-cards">
			{#each cards as c (c.lane.printerId)}
				{@const rows = full[c.lane.printerId] ? c.lane.rows : c.lane.rows.slice(0, 3)}
				{@const held = heldLine(c.state, c.busy, tick, tz)}
				<article class="plv-card" data-testid="plan-printer" data-printer={c.lane.printerId}>
					<header class="plv-card-head">
						<h3>{c.lane.name}</h3>
						<span class="plv-state" data-testid="plan-state">{held.text}</span>
						{#if c.state.notConnected && c.state.text !== 'Not connected'}
							<span class="plv-tag">Not connected</span>
						{/if}
					</header>
					{#if held.rest.length}
						<p class="plv-busy" data-testid="plan-busy">
							Busy with {held.rest
								.slice(0, 3)
								.map((b) => busyLabel(b, tick, tz))
								.join('; ')}{held.rest.length > 3 ? `; ${held.rest.length - 3} more` : ''}
						</p>
					{/if}
					{#if rows.length}
						<ol class="plv-rows">
							{#each rows as r, i (r.unitKey)}
								<li class="plv-row" data-testid="plan-row" data-plate={r.plate}>
									<div class="plv-r1">
										<strong>{r.label}</strong>
										<span class="plv-dur"
											>{durLabel(r.end - r.start)}{r.approx ? ' (about)' : ''}</span
										>
									</div>
									<div class="plv-r2">
										Starts {r.start <= tick + 60_000 ? 'now' : whenLabel(r.start, tick, tz)} · done {whenLabel(
											r.end,
											tick,
											tz
										)}
									</div>
									<p class="plv-why">{r.reason}</p>
									{#if ctx.canEdit && ctx.view.build.kind === 'build'}
										<div class="plv-acts">
											{#if i === 0 && c.canStart}
												<button
													class="btn go"
													type="button"
													data-testid="plan-start"
													onclick={() => start(r, c.lane.printerId)}
													>Start… <span class="btn-arrow" aria-hidden="true">→</span></button
												>
											{/if}
											{#if pinnedHere(r, c.lane.printerId)}
												<button
													class="btn sm ghost"
													type="button"
													data-testid="plan-pin"
													aria-pressed="true"
													disabled={busy}
													onclick={() => pin(r, c.lane.printerId, false)}
													>Pinned here · Unpin</button
												>
											{:else}
												<button
													class="btn sm ghost"
													type="button"
													data-testid="plan-pin"
													aria-pressed="false"
													disabled={busy}
													onclick={() => pin(r, c.lane.printerId, true)}>Pin to this printer</button
												>
											{/if}
											<button
												class="btn sm ghost"
												type="button"
												data-testid="plan-move"
												onclick={() => move(r)}>Move to…</button
											>
										</div>
									{/if}
								</li>
							{/each}
						</ol>
						{#if c.lane.rows.length > 3}
							<button
								class="btn sm ghost plv-full"
								type="button"
								data-testid="plan-full"
								aria-expanded={!!full[c.lane.printerId]}
								onclick={() => (full[c.lane.printerId] = !full[c.lane.printerId])}
								>{full[c.lane.printerId]
									? 'Show fewer'
									: `Show full plan (${c.lane.rows.length})`}</button
							>
						{/if}
					{:else}
						<p class="plv-none">Nothing planned for this printer.</p>
					{/if}
				</article>
			{/each}
		</div>

		{#if inputs.printingSomewhere.length}
			<p class="plv-note" data-testid="plan-somewhere">
				Printing on a printer that is not tracked here: {inputs.printingSomewhere
					.map((s) => `plate ${s.plate} (done ${whenLabel(s.until, tick, tz)})`)
					.join(', ')}.
			</p>
		{/if}

		{#if plan.unplaced.length}
			<section class="plv-miss" data-testid="plan-cant" aria-labelledby="plv-cant">
				<h3 id="plv-cant">Can't plan</h3>
				<ul>
					{#each plan.unplaced as m (m.unitKey)}
						<li data-plate={m.plate}><strong>{m.label}</strong>: {m.reason}</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#if groups.length}
			<section class="plv-miss" data-testid="plan-waiting" aria-labelledby="plv-waiting">
				<h3 id="plv-waiting">Waiting for filament</h3>
				<p class="plv-note">
					Left out of the plan until the filament is there. The plan skips prints that need it until
					it's back.
				</p>
				<ul class="plv-wg">
					{#each groups as g (g.key)}
						<li
							class="plv-wgrp"
							data-testid="plan-wait-group"
							data-role={g.role}
							data-kind={g.held || g.notOnHand ? 'not-on-hand' : 'stock'}
						>
							<div class="plv-wg-h">
								<Swatch hex={g.hex} tpu={g.tpu} />
								<strong>{g.label}</strong>
								{#if ctx.canEdit && !g.notOnHand && !g.held}
									<button
										class="plv-wg-mark"
										type="button"
										data-testid="plan-wait-mark"
										disabled={busy}
										onclick={() => markNotOnHand(g.role)}>Mark not on hand</button
									>
								{/if}
								{#if g.notOnHand}
									<span class="plv-wg-tag" data-testid="plan-wait-state"
										>Not on hand{g.backOn ? `, back ${calendarDayLabel(g.backOn)}` : ''}</span
									>
								{/if}
							</div>
							{#if g.short}
								<p class="plv-wg-short" data-testid="plan-wait-short">
									{shortLine(g)}.
									{moreSpools(g.needG - g.leftG, g.linked)}
								</p>
							{/if}
							{#if ctx.canEdit && g.notOnHand}
								<FilamentOnHand role={g.role} compact />
							{:else if !g.notOnHand && g.held}
								<p class="plv-muted">
									Marked in another build that uses the same Spoolman filament.
								</p>
							{/if}
							<p class="plv-wg-line" data-testid="plan-wait-line">
								{g.plates.length}
								{g.plates.length === 1 ? 'plate waits' : 'plates wait'}:
								{#each g.plates.slice(0, 3) as p, i (p.plate)}{i ? ', ' : ' '}<button
										type="button"
										class="plv-wg-plate"
										data-testid="plan-wait-plate"
										data-plate={p.plate}
										onclick={() => onplate?.(p.plate)}>{p.name}</button
									>{#if p.also.length}<span class="plv-muted">
											(also {p.also.join(', ')})</span
										>{/if}{/each}{#if g.plates.length > 3}, +{g.plates.length - 3} more{/if}
							</p>
							{#if g.plates.length > 3}
								<details class="plv-wg-all">
									<summary>Show all {g.plates.length}</summary>
									<ul>
										{#each g.plates as p (p.plate)}
											<li data-testid="plan-wait-row" data-plate={p.plate}>
												<button
													type="button"
													class="plv-wg-plate"
													data-testid="plan-wait-plate"
													data-plate={p.plate}
													onclick={() => onplate?.(p.plate)}>{p.name}</button
												>{#if p.also.length}
													<span class="plv-muted"> (also {p.also.join(', ')})</span>{/if}
											</li>
										{/each}
									</ul>
								</details>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/if}
		{#if plan.beyondHorizon.length}
			<section class="plv-miss" data-testid="plan-beyond" aria-labelledby="plv-beyond">
				<h3 id="plv-beyond">Beyond two weeks</h3>
				<ul>
					{#each plan.beyondHorizon as m (m.unitKey)}
						<li data-plate={m.plate}><strong>{m.label}</strong>: {m.reason}</li>
					{/each}
				</ul>
			</section>
		{/if}

		<details class="plv-hours" bind:open={hoursOpen} data-testid="plan-hours">
			<summary>Hours at the printers</summary>
			<PlanCalendar
				printers={store.printers}
				canEdit={ctx.canEdit}
				now={tick}
				hideTitle
				onsaved={() => void store.load()}
			/>
		</details>

		<PlanBuildOrder {live} />

		<details class="plv-how">
			<summary>How this plan works</summary>
			<p>
				It is a quick estimate, not a solver: it fills each printer in turn with the print that
				wastes the least time waiting for someone, and prefers the printer that prints a plate
				fastest. When the workspace has other active builds they share the printers: the first build
				goes first and the others fill the gaps. It does not know about failed prints or spool
				swaps, or who is tending which printer. Pin a plate to a printer to hold it there.
			</p>
			<p>
				It does know about filament. As it places prints it keeps a running total of the grams left
				of each color (the Filament card's own numbers: the spools you entered minus what you used,
				or Spoolman's weight when the color is linked). A plate that would use more than is left is
				not planned: it waits in "Waiting for filament" with how much is left. A color with no stock
				entered, or linked to Spoolman and not fetched yet, is never counted as short. Mark a color
				"Not on hand" (on the Overview's Filament card or right here) and the plan skips prints that
				need it: until the date you give, counted from local midnight, or, with no date, until you
				switch it back. Two builds share one pool only when both colors are linked to the same
				Spoolman filament (they draw from its weight together, and either build marking it not on
				hand holds both); otherwise each build counts its own spools.
			</p>
		</details>
	{/if}
</section>

{#if ctx.canEdit}
	{#if movePlate}<PlanSheet bind:open={moveOpen} plate={movePlate} pin />{/if}
	{#if startFor}
		<StartOnPrinter
			bind:open={startOpen}
			slugs={startFor.slugs}
			plateNumber={startFor.plate}
			label={startFor.label}
			preselect={startFor.printerId}
		/>
	{/if}
{/if}

<style>
	.plv {
		display: grid;
		gap: var(--sp-8);
		padding: var(--sp-8) 0;
	}
	.plv-head h2 {
		margin: 0;
		font-family: var(--f-display);
		font-size: var(--fs-xl);
	}
	.plv-lead,
	.plv-muted,
	.plv-note {
		margin: 0;
		color: var(--muted);
		font-size: var(--fs-sm);
	}
	.plv-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-6) var(--sp-8);
	}
	.plv-proj {
		margin: 0;
		font-size: var(--fs-base);
	}
	.plv-changed {
		display: grid;
		gap: var(--sp-4);
		padding: var(--sp-6) var(--sp-8);
		border: 1px solid var(--line);
		border-left: 4px solid var(--plan-bar-edge);
		border-radius: var(--r-xl);
		background: var(--card);
	}
	.plv-changed-t {
		margin: 0;
		font-size: var(--fs-base);
	}
	.plv-changed-list {
		margin: 0;
		padding-left: var(--sp-9);
		font-size: var(--fs-sm);
		display: grid;
		gap: var(--sp-2);
	}
	.plv-cards {
		display: grid;
		gap: var(--sp-8);
		grid-template-columns: minmax(0, 1fr);
	}
	.plv-card {
		border: 1px solid var(--line);
		border-radius: var(--r-xl);
		background: var(--card);
		padding: var(--sp-8);
		display: grid;
		gap: var(--sp-6);
		align-content: start;
		min-width: 0;
	}
	.plv-card-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--sp-2) var(--sp-6);
	}
	.plv-card-head h3 {
		margin: 0;
		font-family: var(--f-display);
		font-size: var(--fs-lg);
	}
	.plv-state {
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.plv-tag {
		font-size: var(--fs-xs);
		color: var(--muted);
		border: 1px solid var(--line);
		border-radius: var(--r-pill);
		padding: 0 var(--sp-4);
	}
	.plv-rows {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--sp-6);
	}
	.plv-row {
		display: grid;
		gap: var(--sp-2);
		padding-top: var(--sp-6);
		border-top: 1px solid var(--line);
	}
	.plv-r1 {
		display: flex;
		justify-content: space-between;
		gap: var(--sp-6);
	}
	.plv-dur,
	.plv-r2 {
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.plv-why {
		margin: 0;
		font-size: var(--fs-sm);
	}
	.plv-acts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--sp-4);
		margin-top: var(--sp-2);
	}
	.plv-full {
		justify-self: start;
	}
	.plv-none {
		margin: 0;
		color: var(--muted);
		font-size: var(--fs-sm);
	}
	.plv-miss h3 {
		margin: 0 0 var(--sp-3);
		font-family: var(--f-display);
		font-size: var(--fs-lg);
	}
	.plv-miss ul {
		margin: 0;
		padding-left: var(--sp-9);
		display: grid;
		gap: var(--sp-2);
		font-size: var(--fs-sm);
	}
	.plv-wg {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--sp-6);
	}
	.plv-wgrp {
		display: grid;
		gap: var(--sp-2);
		padding: var(--sp-5) var(--sp-8);
		border: 1px solid var(--line);
		border-radius: var(--r-lg);
		background: var(--card);
		min-width: 0;
	}
	.plv-wg-h {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-2) var(--sp-4);
		font-size: var(--fs-base);
	}
	.plv-wg-tag {
		font-size: var(--fs-xs);
		font-weight: 600;
		color: var(--warn);
		background: var(--warn-soft);
		border-radius: var(--r-pill, 999px);
		padding: 2px var(--sp-4);
	}
	.plv-wg-short,
	.plv-wg-line {
		margin: 0;
		font-size: var(--fs-sm);
	}
	.plv-wg-line {
		color: var(--muted);
	}
	.plv-wg-mark {
		order: 3;
		margin-left: auto;
		background: none;
		border: 0;
		padding: 0;
		min-height: 28px;
		font: inherit;
		font-size: var(--fs-sm);
		color: var(--ink);
		text-decoration: underline;
		cursor: pointer;
	}
	.plv-wg-all summary {
		cursor: pointer;
		font-size: var(--fs-sm);
	}
	.plv-wg-all ul {
		list-style: none;
		margin: var(--sp-2) 0 0;
		padding: 0;
		display: grid;
		gap: var(--sp-1);
		font-size: var(--fs-sm);
	}
	.plv-wg-plate {
		background: none;
		border: 0;
		padding: 2px 0;
		font: inherit;
		color: var(--ink);
		text-decoration: underline;
		cursor: pointer;
	}
	.plv-busy {
		margin: 0;
		color: var(--muted);
		font-size: var(--fs-sm);
	}
	.plv-how {
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.plv-how summary {
		cursor: pointer;
	}
	.plv-hours {
		border: 1px solid var(--line);
		border-radius: var(--r-md);
		background: var(--card);
		padding: var(--sp-4) var(--sp-5);
		min-width: 0;
	}
	.plv-hours summary {
		cursor: pointer;
		min-height: 32px;
		font-family: var(--f-display);
		font-size: var(--fs-lg);
		font-weight: 600;
	}
	.plv-hours[open] summary {
		margin-bottom: var(--sp-4);
	}
	/* desktop lanes: only on wide screens, the cards stay below */
	.plv-lanes {
		display: none;
	}
	@media (min-width: 761px) {
		.plv-cards {
			grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
		}
	}
	@media (min-width: 1440px) {
		.plv-lanes {
			display: grid;
			gap: var(--sp-3);
			border: 1px solid var(--line);
			border-radius: var(--r-xl);
			background: var(--card);
			padding: var(--sp-8);
		}
		.plv-axis,
		.plv-lane {
			display: grid;
			grid-template-columns: 180px minmax(0, 1fr);
			gap: var(--sp-6);
		}
		.plv-axis-track {
			position: relative;
			height: 20px;
		}
		.plv-axis-tick {
			position: absolute;
			bottom: 0;
			font-size: var(--fs-xs);
			color: var(--muted);
			white-space: nowrap;
			padding-left: var(--sp-2);
		}
		.plv-lane-name {
			font-size: var(--fs-sm);
			font-weight: 600;
			align-self: center;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.plv-track {
			position: relative;
			height: 36px;
			border-radius: var(--r-md);
			background: var(--paper);
			border: 1px solid var(--line);
			overflow: hidden;
		}
		.plv-band {
			position: absolute;
			top: 0;
			bottom: 0;
			background: var(--plan-band);
			border-left: 1px solid var(--plan-band-edge);
			border-right: 1px solid var(--plan-band-edge);
		}
		.plv-band--all {
			opacity: 0.45;
			border: 0;
		}
		.plv-gridline {
			position: absolute;
			top: 0;
			bottom: 0;
			width: 1px;
			background: var(--line);
		}
		.plv-bar-row {
			position: absolute;
			top: 4px;
			bottom: 4px;
			box-sizing: border-box;
			background: var(--plan-bar);
			border: 1px solid var(--plan-bar-edge);
			border-radius: var(--r-sm);
			font-size: var(--fs-xs);
			line-height: 26px;
			padding: 0 var(--sp-3);
			overflow: hidden;
			white-space: nowrap;
			text-overflow: ellipsis;
			color: var(--ink);
		}
		.plv-bar-row--pinned {
			background: var(--plan-bar-pinned);
		}
		.plv-key {
			margin: var(--sp-3) 0 0;
			font-size: var(--fs-xs);
			color: var(--muted);
			display: flex;
			align-items: center;
			gap: var(--sp-4);
		}
		.plv-key-band {
			width: 14px;
			height: 10px;
			background: var(--plan-band);
			border: 1px solid var(--plan-band-edge);
		}
	}
</style>
