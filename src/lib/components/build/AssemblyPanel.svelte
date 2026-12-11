<script lang="ts">
	import { resolve } from '$app/paths';
	import { setAssemblyItem, guidePageImageUrl } from '#lib/client/api.ts';
	import {
		assemblyProgress,
		checkItemKey,
		hwItemKey,
		readyToAssemble,
		stepProgress
	} from '#lib/domain/index.ts';
	import { untrack } from 'svelte';
	import type { AssemblyStep } from '#lib/domain/types.ts';
	import { ago, getBuildCtx } from '#lib/components/build-context.svelte.ts';
	import PhotoGallery from '#lib/components/PhotoGallery.svelte';
	import { MAKEGOOD_GUIDE_URL } from '#lib/makegood.ts';
	import InfoTip from '#lib/components/ui/InfoTip.svelte';
	import Icon from '#lib/components/ui/Icon.svelte';

	const ctx = getBuildCtx();
	const view = $derived(ctx.view);
	const prog = $derived(assemblyProgress(view));
	const ready = $derived(readyToAssemble(view));
	const partName = (slug: string) => view.parts.find((p) => p.slug === slug)?.name ?? slug;
	const statusOf = (slug: string) => view.state[slug]?.status ?? 'To print';
	const guideImage = (page: number | null) =>
		page !== null && view.guidePages.some((g) => g.page === page && g.hasImage)
			? guidePageImageUrl(view.build.templateId, page)
			: null;

	const sections = $derived.by(() => {
		const out: { name: string; steps: { step: AssemblyStep; n: number }[] }[] = [];
		view.assembly.steps.forEach((step, i) => {
			let s = out[out.length - 1];
			if (!s || s.name !== step.section) {
				s = { name: step.section, steps: [] };
				out.push(s);
			}
			s.steps.push({ step, n: i + 1 });
		});
		return out;
	});

	// Completed steps fold away (Finish is long); a toggle brings them back. Only steps that were
	// already done when this page opened fold: one ticked off during the visit (by you or by someone
	// else, live) stays open until the next visit, so the tap visibly worked.
	let showDone = $state(false);
	const foldedAtOpen = new Set(
		untrack(() =>
			view.assembly.steps.filter((st) => stepProgress(view, st).done).map((st) => st.key)
		)
	);
	const foldedCount = $derived(
		view.assembly.steps.filter((st) => foldedAtOpen.has(st.key) && stepProgress(view, st).done)
			.length
	);
	const isShown = (st: AssemblyStep) =>
		showDone || !foldedAtOpen.has(st.key) || !stepProgress(view, st).done;

	// Only the next open step shows its body; any row can be opened or closed by hand.
	const nextKey = $derived(view.assembly.steps.find((st) => !stepProgress(view, st).done)?.key);
	let openOverride = $state<Record<string, boolean>>({});
	const isOpen = (key: string) => openOverride[key] ?? key === nextKey;
	const toggleOpen = (key: string) => (openOverride[key] = !isOpen(key));
	// A note box shows when the step has a note or the Note toggle was pressed.
	let noteOpen = $state<Record<string, boolean>>({});

	const set = (key: string, patch: { done?: boolean; note?: string }) =>
		ctx.act(() => setAssemblyItem(ctx.id, key, patch));
	const item = (key: string) => view.assembly.items[key];
</script>

<section class="stack asm">
	<div class="card sum" aria-labelledby="readyTitle">
		<div class="sum-top">
			<h2 id="readyTitle">Ready to assemble</h2>
			{#if !view.guidePages.some((g) => g.hasImage)}
				<InfoTip label="About guide page numbers" testid="guide-note">
					Guide pages are MakeGood maker guide page numbers.
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<a href={MAKEGOOD_GUIDE_URL} target="_blank" rel="noopener noreferrer"
						>Open MakeGood's guide</a
					>
				</InfoTip>
			{/if}
			<span
				class="ds-badge ds-badge--sm"
				class:ds-badge--ok={ready.ready}
				class:ds-badge--warn={!ready.ready}
			>
				{ready.ready ? 'All parts printed' : `${ready.printed} of ${ready.total} parts printed`}
			</span>
			<b class="num prog-n" data-testid="asm-progress">{prog.done} of {prog.total} steps done</b>
		</div>
		<div
			class="bar"
			role="progressbar"
			aria-label="Assembly steps done"
			aria-valuemin="0"
			aria-valuemax="100"
			aria-valuenow={prog.percent}
		>
			<span style="width:{prog.percent}%;background:var(--ok)"></span>
		</div>
		{#if !ready.ready}
			<p class="missing ds-mono">
				<span class="ds-label">Still to print</span>
				{#each ready.missing.slice(0, 8) as p, i (p.slug)}<span
						>{i ? ' · ' : ' '}{p.name} isn't printed yet
						<span class="muted">({statusOf(p.slug)})</span></span
					>{/each}{#if ready.missing.length > 8}<span class="muted">
						· and {ready.missing.length - 8} more</span
					>{/if}
				<a class="pill-link" href={resolve('/(app)/builds/[id]/print', { id: ctx.id })}
					>Print tab <span class="btn-arrow" aria-hidden="true">→</span></a
				>
			</p>
		{/if}
	</div>

	{#if foldedCount > 0}
		<button
			type="button"
			class="btn sm done-toggle"
			aria-expanded={showDone}
			data-testid="toggle-done-steps"
			onclick={() => (showDone = !showDone)}
			>{showDone
				? 'Hide completed steps'
				: `Show ${foldedCount} completed ${foldedCount === 1 ? 'step' : 'steps'}`}</button
		>
	{/if}

	{#each sections as sec (sec.name)}
		{#if sec.steps.some((x) => isShown(x.step))}
			<div class="sec">
				<h2 class="sect-h ds-label">{sec.name}</h2>
				<div class="ds-list steps">
					{#each sec.steps.filter((x) => isShown(x.step)) as { step, n } (step.key)}
						{@const sp = stepProgress(view, step)}
						{@const si = item(step.key)}
						{@const img = guideImage(step.guidePage)}
						{@const open = isOpen(step.key)}
						<article class="astep" class:done={sp.done} data-step={step.key} data-done={sp.done}>
							<header>
								<button
									type="button"
									class="tog"
									aria-expanded={open}
									aria-controls="body-{step.key}"
									onclick={() => toggleOpen(step.key)}
								>
									<span class="no" aria-hidden="true">{sp.done ? '✓' : n}</span>
									<h3>{step.title}</h3>
									<span class="chev" class:up={open}><Icon name="chevron-down" size={16} /></span>
								</button>
								{#if !open}
									<InfoTip label="About {step.title}" text={step.description} />
								{/if}
								{#if step.guidePage !== null}
									<button
										type="button"
										class="pill-link guide"
										class:withimg={!!img}
										aria-label="Open guide page {step.guidePage}"
										onclick={() => ctx.openGuidePage(step.guidePage!)}
									>
										{#if img}<img src={img} alt="" loading="lazy" />{/if}
										<span>Guide p. {step.guidePage}</span>
									</button>
								{/if}
								{#if sp.done}
									<span class="doneby ds-mono ds-mono--xs"
										>Done{si?.doneByName ? ` by ${si.doneByName}` : ''}{si?.doneAt
											? ` · ${ago(si.doneAt, ctx.now)}`
											: ''}</span
									>
								{/if}
								{#if ctx.canEdit}
									{#if sp.done}
										<button
											type="button"
											class="btn sm"
											onclick={() => set(step.key, { done: false })}>Reopen step</button
										>
									{:else}
										<button
											type="button"
											class="btn sm primary"
											onclick={() => set(step.key, { done: true })}>Mark step done</button
										>
									{/if}
								{/if}
							</header>

							<div class="abody" id="body-{step.key}" hidden={!open}>
								{#if step.description}
									<p class="adesc">{step.description}</p>
								{/if}
								{#if step.parts.length}
									<div class="blk">
										<span class="ds-label">Parts</span>
										<ul class="parts">
											{#each step.parts as slug (slug)}
												{@const st = statusOf(slug)}
												<li>
													{#if st === 'Printed'}
														<span>{partName(slug)}</span> <span class="pst ok">Printed</span>
													{:else}
														<span class="warntext">{partName(slug)} isn't printed yet</span>
														<span class="muted">({st})</span>
													{/if}
												</li>
											{/each}
										</ul>
									</div>
								{/if}

								{#if step.hardware.length}
									<div class="blk">
										<span class="ds-label">Hardware</span>
										<ul class="ticks">
											{#each step.hardware as h (h.name)}
												<li>
													<label>
														<input
															type="checkbox"
															checked={item(hwItemKey(step.key, h.name))?.done ?? false}
															disabled={!ctx.canEdit}
															onchange={(e) =>
																set(hwItemKey(step.key, h.name), { done: e.currentTarget.checked })}
														/>
														<span>{h.name}{h.qty ? ` × ${h.qty}` : ''}</span>
													</label>
												</li>
											{/each}
										</ul>
									</div>
								{/if}

								{#if step.checks.length}
									<div class="blk">
										<span class="ds-label">Checks</span>
										<ul class="ticks">
											{#each step.checks as c (c.key)}
												{@const ci = item(checkItemKey(step.key, c.key))}
												<li>
													<label>
														<input
															type="checkbox"
															checked={ci?.done ?? false}
															disabled={!ctx.canEdit}
															onchange={(e) =>
																set(checkItemKey(step.key, c.key), {
																	done: e.currentTarget.checked
																})}
														/>
														<span>{c.text}</span>
													</label>
													{#if ci?.done && ci.doneByName}
														<span class="who">{ci.doneByName}</span>
													{/if}
												</li>
											{/each}
										</ul>
									</div>
								{/if}

								{#if si?.note || noteOpen[step.key]}
									<textarea
										class="note"
										rows="2"
										aria-label="Notes"
										placeholder={ctx.canEdit ? 'Anything to remember about this step' : ''}
										value={si?.note ?? ''}
										readonly={!ctx.canEdit}
										onchange={(e) => set(step.key, { note: e.currentTarget.value })}></textarea>
								{:else if ctx.canEdit}
									<button
										type="button"
										class="tbtn"
										aria-expanded="false"
										onclick={() => (noteOpen[step.key] = true)}>+ Note</button
									>
								{/if}
							</div>
						</article>
					{/each}
				</div>
			</div>
		{/if}
	{:else}
		<p class="muted">This kit has no assembly checklist yet.</p>
	{/each}

	<div class="card" id="photos">
		<h2>Progress photos</h2>
		<PhotoGallery
			kinds={['progress']}
			uploadKind="progress"
			label="progress photo"
			emptyText="No progress photos yet. Add some as the chair comes together."
		/>
	</div>
</section>

<style>
	.asm {
		display: grid;
		gap: var(--sp-6);
	}
	.sum {
		gap: var(--sp-4);
	}
	.sum-top {
		display: flex;
		align-items: center;
		gap: 8px 10px;
		flex-wrap: wrap;
	}
	.sum-top h2 {
		margin-right: 2px;
	}
	.prog-n {
		margin-left: auto;
		font-size: var(--fs-sm);
	}
	.missing {
		margin: 0;
		color: var(--warn);
		overflow-wrap: anywhere;
	}
	.missing .ds-label {
		color: var(--muted);
	}
	.missing .pill-link {
		margin-left: 6px;
		font-family: var(--f-body);
	}
	.done-toggle {
		justify-self: start;
	}
	.sec {
		display: grid;
		gap: var(--sp-3);
	}
	.sect-h {
		margin: 0;
	}
	/* The list is one box; its rows keep a visible info tip bubble, so no clipping here. */
	.steps {
		overflow: visible;
	}
	.steps > :first-child {
		border-top-left-radius: var(--r-md);
		border-top-right-radius: var(--r-md);
	}
	.steps > :last-child {
		border-bottom-left-radius: var(--r-md);
		border-bottom-right-radius: var(--r-md);
	}
	.astep {
		padding: var(--sp-4) var(--sp-5);
		box-shadow: inset 3px 0 0 var(--line);
		display: grid;
		gap: var(--sp-4);
	}
	.astep.done {
		box-shadow: inset 3px 0 0 var(--ok);
	}
	.astep header {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 6px 10px;
	}
	.tog {
		flex: 1 1 200px;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 2px 0;
		min-height: 32px;
		border: 0;
		background: none;
		text-align: left;
	}
	.astep h3 {
		min-width: 0;
		margin: 0;
		font-size: var(--fs-lg, 18px);
	}
	.no {
		flex: none;
		min-width: 22px;
		color: var(--muted);
		font: 500 var(--fs-sm) var(--f-mono);
		font-variant-numeric: tabular-nums;
	}
	.done .no {
		color: var(--ok);
	}
	.chev {
		display: inline-flex;
		color: var(--muted);
		transition: transform 0.15s;
	}
	.chev.up {
		transform: rotate(180deg);
	}
	.guide {
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 28px;
	}
	.guide.withimg img {
		width: 28px;
		height: 36px;
		object-fit: cover;
		object-position: top;
		border: 1px solid var(--line);
		border-radius: var(--r-sm);
		background: #fff;
	}
	.doneby {
		color: var(--ok);
	}
	.abody {
		display: grid;
		gap: var(--sp-4);
		padding-left: 32px;
	}
	.adesc {
		margin: 0;
		font-size: var(--fs-sm);
		color: var(--muted);
	}
	.abody[hidden] {
		display: none;
	}
	.blk {
		display: grid;
		gap: 2px;
	}
	.parts,
	.ticks {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 2px 16px;
		font-size: var(--fs-md);
	}
	.ticks {
		display: grid;
		gap: 2px;
	}
	.warntext {
		color: var(--warn);
	}
	.pst.ok {
		color: var(--ok);
		font-size: var(--fs-xs);
	}
	.ticks label {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		min-height: 28px;
		cursor: pointer;
	}
	.ticks input {
		width: 20px;
		height: 20px;
		margin-top: 1px;
		flex: none;
	}
	.ticks li {
		display: flex;
		gap: 8px;
		align-items: baseline;
		justify-content: space-between;
	}
	.who {
		font-size: var(--fs-xs);
		color: var(--muted);
		white-space: nowrap;
	}
	.tbtn {
		justify-self: start;
		border: 0;
		background: none;
		padding: 4px 0;
		color: var(--accent);
		font-size: var(--fs-sm);
		font-weight: 600;
	}
	.note {
		width: 100%;
		box-sizing: border-box;
		padding: 8px 10px;
		border: 1px solid var(--field-line);
		border-radius: var(--r-md);
		background: var(--paper);
		color: var(--ink);
		font: inherit;
		resize: vertical;
	}
	@media (pointer: coarse) {
		.tog,
		.tbtn {
			min-height: 44px;
		}
		.ticks label {
			min-height: 44px;
			align-items: center;
		}
	}
	@media (max-width: 760px) {
		.abody {
			padding-left: 0;
		}
	}
</style>
