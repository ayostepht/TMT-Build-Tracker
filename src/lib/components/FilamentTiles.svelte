<script lang="ts">
	import Icon from './Icon.svelte';
	import {
		fmt,
		partBySlug,
		fmtH,
		fmtSpools,
		filamentStats,
		timeStats,
		timeLeftText,
		stockKg
	} from '#lib/domain/index.ts';
	import {
		addSpool,
		addSpoolmanSpool,
		removeSpoolAdd,
		removeSpoolmanSpoolAdd
	} from '#lib/client/api.ts';
	import { getBuildCtx, filLabel } from './build-context.svelte.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Swatch from './Swatch.svelte';
	import SpoolRemaining from './SpoolRemaining.svelte';
	import SpoolmanSlotLine from './SpoolmanSlotLine.svelte';
	import FilamentOnHand from './FilamentOnHand.svelte';
	import SpoolSuggestion from './SpoolSuggestion.svelte';
	import InfoTip from './InfoTip.svelte';
	import { calendarDayLabel } from './plan-view.ts';

	const ctx = getBuildCtx();
	const stats = $derived(filamentStats(ctx.view));
	const time = $derived(timeStats(ctx.view));
	const timeDone = $derived(time.totalSec ? (1 - time.leftSec / time.totalSec) * 100 : 0);
	const tl = $derived(timeLeftText(time));
	const r1 = (h: number) => Math.round(h * 10) / 10;
	// Adding stock is for tracked builds only: a Studio draft has no stock.
	// Fine desktop: the add button sits on the row (one click); phones keep it in the expanded area.
	let wide = $state(false);
	$effect(() => {
		const mq = window.matchMedia('(min-width: 761px)');
		const on = () => (wide = mq.matches);
		on();
		mq.addEventListener('change', on);
		return () => mq.removeEventListener('change', on);
	});
	const canAdd = $derived(ctx.canEdit && ctx.view.build.kind !== 'draft');

	// Spoolman (#59): each colour gets a line; "Connect Spoolman" only for editors of a workspace without it.
	const spoolmanOn = $derived(ctx.view.spoolman?.configured ?? false);
	const integrationsHref = $derived.by(() => {
		const slug = (page.data as { teams?: { id: string; slug: string }[] }).teams?.find(
			(t) => t.id === ctx.view.build.organizationId
		)?.slug;
		return ctx.canEdit && slug ? resolve('/(app)/teams/[slug]/integrations', { slug }) : null;
	});
	const printUrl = $derived(resolve('/(app)/builds/[id]/print', { id: ctx.id }));
	const settingsUrl = $derived(resolve('/(app)/builds/[id]/settings', { id: ctx.id }));
	const nameOf = (slug: string) => partBySlug(ctx.view, slug)?.name ?? slug;
	let openRole = $state<string | null>(null);
	/** Roles whose spool history is open, the role whose add form is open, the add awaiting remove confirmation. */
	let histOpen = $state<Record<string, boolean>>({});
	let formRole = $state<string | null>(null);
	let confirmId = $state<string | null>(null);
	let kg = $state('1');
	let note = $state('');
	let formError = $state('');
	let busy = $state(false);
	/** Spoolman said something worth showing after a remove (e.g. the archive did not go through). */
	let rmWarning = $state('');

	function openForm(role: string) {
		formRole = role;
		kg = '1';
		note = '';
		formError = '';
	}
	async function saveAdd(role: string, inSpoolman: boolean) {
		const v = Math.round((Number(kg) || 0) * 100) / 100;
		if (!(v >= 0.01 && v <= 99)) {
			formError = 'Enter a weight from 0.01 to 99 kg.';
			return;
		}
		busy = true;
		const n = note.trim() || undefined;
		const ok = await ctx.act(() =>
			inSpoolman ? addSpoolmanSpool(ctx.id, role, v, n) : addSpool(ctx.id, role, { kg: v, note: n })
		);
		busy = false;
		if (ok) {
			formRole = null;
			histOpen[role] = true;
		}
	}
	/** `archive` is undefined for an app-only spool; a Spoolman spool asks first and passes the answer. */
	async function removeAdd(role: string, id: string, archive?: boolean) {
		rmWarning = '';
		busy = true;
		const ok = await ctx.act(async () => {
			if (archive === undefined) return removeSpoolAdd(ctx.id, role, id);
			const r = await removeSpoolmanSpoolAdd(ctx.id, role, id, archive);
			if (r?.warning) rmWarning = r.warning;
		});
		busy = false;
		// A failed archive (Spoolman down) keeps the entry and the question so they can retry or answer No.
		if (ok) confirmId = null;
	}
	const dateOf = (ms: number) =>
		new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
</script>

{#snippet plus(role: string, f: ReturnType<typeof ctx.filament>, spoolmanLinked: boolean)}
	{#if canAdd}
		<button
			type="button"
			class="btn sm ft-plus"
			class:ft-quick={wide}
			data-testid={spoolmanLinked ? 'spoolman-add' : 'spool-add'}
			aria-expanded={formRole === role}
			aria-label={spoolmanLinked
				? `Add spool in Spoolman for ${filLabel(f, role)}`
				: `Add a spool of ${filLabel(f, role)}`}
			title={spoolmanLinked ? 'Add spool in Spoolman' : undefined}
			onclick={() => {
				if (formRole === role) formRole = null;
				else {
					openForm(role);
					openRole = role;
				}
			}}>+</button
		>
	{/if}
{/snippet}

<ul class="ds-rules ft-list" aria-label="Filament" data-testid="filament-tiles">
	{#each stats as s (s.role)}
		{@const f = ctx.filament(s.role)}
		{@const spare = s.spareG}
		{@const linked = s.haveSource !== 'app'}
		{@const spoolmanLinked = f?.spoolman?.filamentId != null}
		{@const unknownStock = s.haveSource === 'unknown'}
		{@const scale = Math.max(s.haveGrams, s.used + s.need, 1)}
		{@const isOpen = openRole === s.role}
		{@const gone = s.notOnHand}
		{@const noStock = !linked && !gone && stockKg(f ?? { spools: 0 }) <= 0}
		{@const more = Math.ceil(-spare / 1000)}
		{@const adds = f?.spoolAdds ?? []}
		{@const hist = !!histOpen[s.role]}
		<li
			class="ft-item"
			class:ft-has-quick={wide && canAdd}
			data-testid="filament-tile"
			data-role={s.role}
		>
			<button
				type="button"
				class="ds-rules__row ft-row"
				aria-expanded={isOpen}
				aria-controls="ft-edit-{s.role}"
				onclick={() => (openRole = isOpen ? null : s.role)}
			>
				<span class="ft-who">
					{#if f}<Swatch hex={f.hex} tpu={f.tpu} />{:else}<span></span>{/if}
					<span class="ft-name">{filLabel(f, s.role)}</span>
					{#if f?.notOnHand}
						{@const back = f.backOn ? calendarDayLabel(f.backOn) : null}
						<span
							class="ds-badge ft-noh"
							data-testid="filament-not-on-hand"
							title="Not on hand{back ? `, back ${back}` : ''}"
							>{#if back}<span class="sr-only">Not on hand,</span>&nbsp;Back {back}{:else}Not on
								hand{/if}</span
						>
					{/if}
				</span>
				<span class="ft-mid">
					<span
						class="ft-bar"
						role="img"
						aria-label="{fmt(s.keptG)} g kept, {fmt(s.lostG)} g lost, {fmt(
							s.need
						)} g to print{noStock ? ', no spools entered' : `, of ${fmt(s.haveGrams)} g on hand`}"
						title="Kept, lost, then still to print, against the filament on hand"
					>
						<span class="kept" style="width:{(s.keptG / scale) * 100}%"></span>
						<span
							class="lostbar"
							style="left:{(s.keptG / scale) * 100}%;width:{(s.lostG / scale) * 100}%"
						></span>
						<span
							class="need"
							style="left:{(s.used / scale) * 100}%;width:{(s.need / scale) * 100}%"
						></span>
						{#if s.haveGrams < scale}<span class="have" style="left:{(s.haveGrams / scale) * 100}%"
							></span>{/if}
					</span>
					<span class="ft-line"
						><span data-testid="filament-used"
							>{fmt(s.used)} g used{#if s.lostG >= 0.5}<span
									class="ft-lost"
									data-testid="filament-lost"
								>
									({fmt(s.lostG)} g lost)</span
								>{/if}</span
						>
						· {s.unknownParts.length ? '≥ ' : ''}{fmt(s.need)} g to print · {noStock
							? 'no spools entered'
							: `${fmtSpools(stockKg(f ?? { spools: 0 }))} kg of spools`}</span
					>
				</span>
				<span
					class="ft-spare"
					data-testid="filament-spare"
					class:ft-ok={!unknownStock && !gone && spare >= 0}
					class:ft-bad={!unknownStock && !gone && spare < 0}
					>{#if gone}not on hand{:else if unknownStock}spare unknown{:else if spare >= 0}{s
							.unknownParts.length
							? '≤ '
							: ''}{fmt(spare)} g spare{:else}short {s.unknownParts.length ? '≥ ' : ''}{fmt(-spare)} g{/if}</span
				>
				<svg
					class="ft-chev"
					viewBox="0 0 20 20"
					width="18"
					height="18"
					aria-hidden="true"
					focusable="false"
					><path
						d="M5 7.5l5 5 5-5"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
					/></svg
				>
				<span class="sr-only">Show spools and stock.</span>
			</button>
			{#if wide}{@render plus(s.role, f, spoolmanLinked)}{/if}
			{#if isOpen}
				<div class="ds-rules__sub ft-edit" id="ft-edit-{s.role}">
					{#if s.unknownParts.length}
						<span class="ft-gap" data-testid="unknown-weights">
							{s.unknownParts.length}
							{s.unknownParts.length === 1 ? 'part' : 'parts'} without weight, not counted:
							{#each s.unknownParts as slug, i (slug)}{i ? ', ' : ' '}<a
									href="{printUrl}#part-{slug}">{nameOf(slug)}</a
								>{/each}. Add a weight on the Print tab.
						</span>
					{/if}
					<span class="ft-stock">
						<button
							type="button"
							class="ft-total"
							data-testid="spool-total"
							aria-expanded={hist}
							aria-controls="ft-hist-{s.role}"
							onclick={() => (histOpen[s.role] = !hist)}
						>
							<span class="ft-total-n"
								>{#if linked}{unknownStock ? '? g' : `${fmt(s.haveGrams)} g`}{:else}{fmtSpools(
										stockKg(f ?? { spools: 0 })
									)} kg{/if}</span
							>
							<span class="sr-only">
								{linked
									? 'in Spoolman, show the earlier spool history'
									: 'of spools, show history'}</span
							>
							<span class="ft-caret" aria-hidden="true"
								><Icon name={hist ? 'chevron-up' : 'chevron-down'} size={14} /></span
							>
						</button>
						{#if !wide}{@render plus(s.role, f, spoolmanLinked)}{/if}
					</span>
					{#if spare < 0 && !unknownStock && !gone}<span class="ft-more"
							>{linked
								? 'Short of filament.'
								: `Get ${more} more spool${more > 1 ? 's' : ''}.`}</span
						>{/if}
					{#if noStock && s.need > 0}<SpoolSuggestion role={s.role} />{/if}
					{#if !f?.spoolman?.filamentId}<SpoolRemaining role={s.role} />{/if}
					{#if spoolmanOn}
						<div class="ft-sm" data-testid="filament-spoolman">
							<SpoolmanSlotLine
								buildId={ctx.id}
								slot={{ key: s.role, name: filLabel(f, s.role), spoolman: f?.spoolman }}
								workspaceConfigured={spoolmanOn}
								canEdit={canAdd}
								{integrationsHref}
								onchange={() => ctx.refresh()}
							/>
						</div>
					{/if}
					<div class="ft-oh" data-testid="filament-on-hand">
						<FilamentOnHand role={s.role} />
					</div>
					<div class="ft-panel">
						{#if formRole === s.role && canAdd}
							<form
								class="ft-form"
								data-testid={spoolmanLinked ? 'spoolman-add-form' : 'spool-form'}
								onsubmit={(e) => {
									e.preventDefault();
									saveAdd(s.role, spoolmanLinked);
								}}
							>
								{#if spoolmanLinked}
									<span class="ft-f-title">Add spool in Spoolman</span>
								{/if}
								<label class="ft-f"
									>Weight (kg)
									<input
										type="number"
										min="0.01"
										max="99"
										step="0.01"
										inputmode="decimal"
										data-testid="spool-kg"
										bind:value={kg}
									/></label
								>
								<label class="ft-f ft-f-note"
									>Note (optional)
									<input
										type="text"
										maxlength="200"
										placeholder="e.g. bought another roll"
										data-testid="spool-note"
										bind:value={note}
									/></label
								>
								<span class="ft-form-btns">
									<button
										type="submit"
										class="btn primary sm"
										data-testid="spool-save"
										disabled={busy}>{spoolmanLinked ? 'Add in Spoolman' : 'Save'}</button
									>
									<button
										type="button"
										class="btn ghost sm"
										data-testid="spool-cancel"
										onclick={() => (formRole = null)}>Cancel</button
									>
								</span>
								{#if formError}<span class="ft-err" role="alert">{formError}</span>{/if}
							</form>
						{/if}
						{#if hist}
							<ul class="ft-hist" id="ft-hist-{s.role}" data-testid="spool-history">
								{#if rmWarning}
									<li class="ft-h-note" role="status" data-testid="spool-remove-warning">
										{rmWarning}
									</li>
								{/if}
								{#if linked}
									<li class="ft-h-note" data-testid="spool-hidden-note">
										Linked to Spoolman: these spools are not counted while the link is on. Unlink to
										use them again.
									</li>
								{/if}
								<li data-testid="spool-start">
									<span class="ft-h-main"
										>Starting spools <b>{fmtSpools(f?.spools ?? 0)} kg</b></span
									>
									{#if ctx.canEdit}<a class="ft-h-link" href={settingsUrl}>Change in Settings</a
										>{/if}
								</li>
								{#each adds as a (a.id)}
									<li data-testid="spool-add-row">
										<span class="ft-h-main"
											>Added <b>{fmtSpools(a.kg)} kg</b>{#if a.spoolmanSpoolId != null}
												<span class="ft-h-sm" data-testid="spool-spoolman-tag"
													>Spoolman spool #{a.spoolmanSpoolId}</span
												>{/if}
											<span class="ft-h-meta"
												>{dateOf(a.at)}{a.userName ? ` · ${a.userName}` : ''}{a.note
													? ` · ${a.note}`
													: ''}</span
											></span
										>
										{#if canAdd && (!linked || a.spoolmanSpoolId != null)}
											{#if confirmId === a.id && a.spoolmanSpoolId != null}
												<span
													class="ft-h-confirm"
													role="group"
													aria-label="Also archive it in Spoolman?"
													data-testid="spool-archive-question"
												>
													<span>Also archive it in Spoolman?</span>
													<button
														type="button"
														class="btn danger sm"
														data-testid="spool-archive-yes"
														disabled={busy}
														onclick={() => removeAdd(s.role, a.id, true)}>Yes</button
													>
													<button
														type="button"
														class="btn ghost sm"
														data-testid="spool-archive-no"
														disabled={busy}
														onclick={() => removeAdd(s.role, a.id, false)}>No</button
													>
													<button
														type="button"
														class="btn ghost sm"
														data-testid="spool-archive-cancel"
														onclick={() => (confirmId = null)}>Cancel</button
													>
												</span>
											{:else if confirmId === a.id}
												<span class="ft-h-confirm" role="group" aria-label="Remove this spool?">
													<span>Remove?</span>
													<button
														type="button"
														class="btn danger sm"
														data-testid="spool-remove-yes"
														onclick={() => removeAdd(s.role, a.id)}>Yes</button
													>
													<button
														type="button"
														class="btn ghost sm"
														data-testid="spool-remove-no"
														onclick={() => (confirmId = null)}>No</button
													>
												</span>
											{:else}
												<button
													type="button"
													class="btn ghost sm"
													data-testid="spool-remove"
													aria-label="Remove the {fmtSpools(a.kg)} kg spool added {dateOf(a.at)}"
													onclick={() => {
														rmWarning = '';
														confirmId = a.id;
													}}>Remove</button
												>
											{/if}
										{/if}
									</li>
								{/each}
							</ul>
						{/if}
					</div>
				</div>
			{/if}
		</li>
	{/each}

	{#if !spoolmanOn && integrationsHref && stats.length}
		<li class="ft-item">
			<div class="ds-rules__row ft-sm-off" data-testid="spoolman-line-off">
				<span class="muted">Track these filaments' grams in Spoolman.</span>
				<a class="btn ghost sm" href={integrationsHref}>Connect Spoolman</a>
			</div>
		</li>
	{/if}

	<li class="ft-item ft-time" data-testid="filament-tile">
		<div class="ds-rules__row ft-row">
			<span class="ft-who"
				><span class="clock ft-clock" aria-hidden="true"></span><span class="ft-name"
					>Print time</span
				></span
			>
			<span class="ft-mid">
				<span class="ft-bar" title="Share of estimated print time done">
					<span class="kept" style="width:{timeDone}%;background:var(--ok)"></span>
				</span>
				<span class="ft-line"
					><b>{tl.text}</b> left ·
					<span data-testid="time-logged"
						>{r1(time.loggedHours)} h logged{time.lostHours > 0
							? ` (${r1(time.lostHours)} h failed)`
							: ''}</span
					></span
				>
			</span>
			<span class="ft-tipcell">
				<InfoTip label="About print time">
					<div class="ft-tip-list">
						<p>
							{r1(time.keptHours)} h good · {r1(time.lostHours)} h failed{#if time.known}; ~{fmtH(
									time.totalSec
								)}{time.estimated ? ' (est.)' : ''} in total, about {Math.round(
									time.totalSec / 86400
								)} days nonstop{/if}.
						</p>
						<p>
							Time left{time.adjustedLeftSec && time.known ? ' at your pace' : ''}{tl.kind ===
							'estimate'
								? ' (est.)'
								: time.learned
									? ' (from your slice)'
									: ''}.
						</p>
						<p>
							{time.paceRatio
								? `Calibrated: ${time.pace?.text ?? ''}`
								: !time.known
									? 'No time estimate yet. Upload a sliced file to get one.'
									: time.estimated
										? (time.rough ? 'Rough estimate' : 'Estimate') +
											" from MakeGood's X/P/A plate times. Log hours to calibrate."
										: 'Estimates from the template profile. Log hours to calibrate.'}
						</p>
					</div>
				</InfoTip>
			</span>
		</div>
	</li>
</ul>

<style>
	.ft-list {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.ft-item {
		position: relative;
		min-width: 0;
	}
	.ft-item + .ft-item {
		border-top: 1px solid var(--line);
	}
	.ft-item > .ds-rules__row:first-child {
		border-top: 0;
	}
	/* One line per filament: name | bar and figures | spare | chevron. */
	.ft-row {
		display: grid;
		grid-template-columns: minmax(140px, 1fr) minmax(0, 2fr) 128px 44px 18px;
		align-items: center;
		gap: var(--sp-3) var(--sp-6);
		min-height: 48px;
		padding-block: var(--sp-3);
		padding-right: var(--sp-6);
	}
	.ft-who {
		display: flex;
		align-items: center;
		gap: var(--sp-4);
		min-width: 0;
	}
	.ft-who :global(.sw) {
		width: 20px;
		height: 20px;
	}
	.ft-clock {
		width: 20px;
		height: 20px;
		border-width: 2px;
	}
	.ft-name {
		font: 600 var(--fs-base) / 1.15 var(--f-display);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		min-width: 0;
	}
	.ft-mid {
		display: grid;
		gap: 4px;
		min-width: 0;
	}
	.ft-line {
		font: 400 var(--fs-sm) / 1.3 var(--f-body);
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.ft-line b {
		color: var(--ink);
		font-weight: 600;
	}
	.ft-bar {
		display: block;
		height: 6px;
		border-radius: 3px;
		background: var(--line);
		position: relative;
		overflow: hidden;
	}
	.ft-bar .kept {
		position: absolute;
		inset: 0 auto 0 0;
		background: var(--muted);
	}
	/* Lost filament is hatched so it never relies on colour alone. */
	.ft-bar .lostbar {
		position: absolute;
		top: 0;
		bottom: 0;
		background: repeating-linear-gradient(
			135deg,
			var(--bad) 0 2px,
			color-mix(in srgb, var(--bad) 25%, transparent) 2px 4px
		);
	}
	.ft-bar .have {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 2px;
		background: var(--ink);
	}
	.ft-bar .need {
		position: absolute;
		top: 0;
		bottom: 0;
		background: var(--accent);
		opacity: 0.45;
	}
	.ft-spare {
		justify-self: end;
		text-align: right;
		font: 600 var(--fs-md) / 1.2 var(--f-body);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		color: var(--muted);
	}
	.ft-spare.ft-ok {
		color: var(--ok);
	}
	.ft-spare.ft-bad {
		color: var(--bad);
	}
	.ft-lost {
		margin-left: 0.3em;
		color: var(--bad);
	}
	.ft-chev {
		color: var(--muted);
		transition: transform 0.18s ease;
	}
	.ft-row[aria-expanded='true'] .ft-chev {
		transform: rotate(180deg);
	}
	@media (prefers-reduced-motion: reduce) {
		.ft-chev {
			transition: none;
		}
	}
	.ft-spare {
		grid-column: 3;
	}
	.ft-chev {
		grid-column: 5;
	}
	.ft-tipcell {
		grid-column: 3 / 6;
		justify-self: end;
	}
	.ft-tip-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--sp-2);
	}
	.ft-noh {
		color: var(--warn);
		background: var(--warn-soft);
		white-space: nowrap;
		flex: none;
	}
	.ft-sm-off {
		justify-content: space-between;
		flex-wrap: wrap;
		gap: var(--sp-2) var(--sp-5);
		font-size: var(--fs-sm);
	}
	/* What a row opens to: stock, spare notes, Spoolman, on-hand switch, add form and history. */
	.ft-edit {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-3) var(--sp-5);
	}
	.ft-gap {
		flex-basis: 100%;
		font-size: var(--fs-xs);
		line-height: 1.35;
		color: var(--muted);
	}
	.ft-gap a {
		color: var(--ink);
		text-decoration: underline;
	}
	.ft-sm {
		flex-basis: 100%;
		min-width: 0;
	}
	.ft-sm :global(.sl) {
		justify-items: start;
	}
	.ft-oh {
		flex-basis: 100%;
		min-width: 0;
	}
	.ft-more {
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.ft-stock {
		display: inline-flex;
		align-items: center;
		gap: var(--sp-3);
	}
	.ft-total {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 44px;
		padding: 0 var(--sp-3);
		background: none;
		border: 0;
		border-radius: var(--r-sm);
		font: 500 var(--fs-sm) / 1.2 var(--f-mono);
		color: inherit;
		cursor: pointer;
	}
	.ft-total:hover {
		background: var(--accent-soft);
	}
	/* On the row at desktop width: quiet, in the row's last-but-one slot, no extra height. */
	.ft-quick {
		position: absolute;
		top: 2px;
		right: calc(var(--sp-6) + 18px + var(--sp-6));
		min-width: 44px;
		min-height: 44px;
		background: none;
		border-color: transparent;
		box-shadow: none;
		color: var(--muted);
	}
	.ft-quick:hover {
		background: var(--accent-soft);
		color: var(--accent);
	}
	.ft-plus {
		min-width: 44px;
		min-height: 44px;
		font-size: var(--fs-lg, 1.25rem);
		line-height: 1;
	}
	.ft-panel {
		flex-basis: 100%;
		display: grid;
		gap: var(--sp-4);
	}
	.ft-panel:empty {
		display: none;
	}
	.ft-form {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-end;
		gap: var(--sp-4);
	}
	.ft-f {
		display: grid;
		gap: 4px;
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.ft-f input {
		min-height: 44px;
		width: 9ch;
	}
	.ft-f-note {
		flex: 1 1 200px;
	}
	.ft-f-note input {
		width: 100%;
	}
	.ft-form-btns {
		display: inline-flex;
		gap: var(--sp-3);
	}
	.ft-form-btns .btn,
	.ft-hist .btn {
		min-height: 44px;
	}
	.ft-err {
		flex-basis: 100%;
		color: var(--bad);
		font-size: var(--fs-sm);
	}
	.ft-hist {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 2px;
		font-size: var(--fs-sm);
	}
	.ft-hist li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-3);
		padding: 2px 0;
		border-top: 1px solid var(--line);
		min-width: 0;
	}
	.ft-hist li:first-child {
		border-top: 0;
	}
	.ft-hist .ft-h-note {
		color: var(--muted);
		font-size: var(--fs-xs);
	}
	.ft-h-main {
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.ft-h-meta {
		display: block;
		color: var(--muted);
		font-size: var(--fs-xs);
	}
	.ft-h-confirm {
		display: inline-flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--sp-3);
	}
	.ft-h-sm {
		margin-left: var(--sp-3);
		color: var(--muted);
		font-size: var(--fs-xs);
		white-space: nowrap;
	}
	.ft-f-title {
		flex: 1 0 100%;
		font-weight: 600;
		font-size: var(--fs-sm);
	}
	.ft-h-link {
		color: var(--ink);
		text-decoration: underline;
		font-size: var(--fs-xs);
	}

	@media (max-width: 760px) {
		.ft-row {
			grid-template-columns: minmax(0, 1fr) auto 18px;
			gap: var(--sp-2) var(--sp-4);
			padding-block: var(--sp-4);
		}
		.ft-mid {
			grid-column: 1 / -1;
			grid-row: 2;
		}
		.ft-spare,
		.ft-chev {
			grid-column: auto;
		}
		.ft-tipcell {
			grid-column: 2 / 4;
		}
	}
</style>
