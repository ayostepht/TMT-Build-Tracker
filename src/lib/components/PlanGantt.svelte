<script lang="ts">
	import type { MoveCheck } from '#lib/domain/plan-move.ts';
	import {
		axisTicks,
		blockAria,
		blockLabel,
		inkOn,
		place,
		pxPerHour,
		xOf,
		type TlBlock,
		type TlLane,
		type Zoom
	} from './plan-timeline.ts';
	import {
		currentPosition,
		dropEstimate,
		dropPosition,
		dropText,
		dropX,
		msAt,
		queueBlocks
	} from './plan-move-ui.ts';

	/**
	 * The desktop timeline: one row per printer, time along the x axis from now to the projected finish, in
	 * a horizontally scrolling box with the printer names pinned at the left. Bands show when someone can be
	 * at the printer, hatching the days marked out; the light amber wash is a printer that is free and
	 * waiting for someone. Blocks are buttons coloured by the plate's main filament. Plain CSS, no chart
	 * library.
	 *
	 * Drag and drop (editors, this build's own blocks): press a block and move 6 px to lift it, drop it on a
	 * printer's lane where it should go. While it is held the lane under the pointer is lit, a marker shows
	 * the place in that printer's queue, and a label says when it would start (about) or why it is not
	 * allowed. Escape or letting go outside a lane cancels. Pointer events, so a pen or touch screen works;
	 * the block's popover (Move to…) is the keyboard route to the same moves. A drop is handed to
	 * `ondrop`; this component never sends anything. Test ids: `plan-tl-gantt`, `plan-tl-lane`,
	 * `plan-tl-block`, `plan-tl-now`, `plan-tl-drop` (the marker), `plan-tl-drop-label`, `plan-tl-ghost`,
	 * `plan-tl-pin`, `plan-tl-pref`.
	 */
	let {
		lanes,
		from,
		to,
		zoom,
		now,
		tz,
		multi,
		onselect,
		canDrag = false,
		checkDrop,
		ondrop
	}: {
		lanes: TlLane[];
		from: number;
		to: number;
		zoom: Zoom;
		now: number;
		tz: string;
		multi: boolean;
		onselect: (b: TlBlock) => void;
		/** The viewer may move this build's plates by dragging them. */
		canDrag?: boolean;
		/** May this block go to that printer? (hard issues refuse, soft ones ask) */
		checkDrop?: (b: TlBlock, printerId: string) => MoveCheck;
		/** A drop that is allowed: the printer and the place in its queue (0 = next). */
		ondrop?: (b: TlBlock, printerId: string, position: number, check: MoveCheck) => void;
	} = $props();

	const LABEL = 150;
	let vw = $state(0);
	const fit = $derived(Math.max(240, vw - LABEL));
	const pph = $derived(pxPerHour(zoom, from, to, fit));
	const trackW = $derived(Math.max(fit, ((to - from) / 3_600_000) * pph));
	/** A label is dropped when the next one is closer than its own width (the partial first day). */
	const ticks = $derived.by(() => {
		const all = axisTicks(from, to, zoom, tz, pph);
		return all.map((t, i) => {
			if (!t.label || !t.major) return t;
			const nxt = all.slice(i + 1).find((o) => o.label);
			const tooClose = nxt && xOf(nxt.at, from, pph) - xOf(t.at, from, pph) < 110;
			return tooClose ? { ...t, label: '' } : t;
		});
	});
	const px = (s: number, e: number) => {
		const a = place(Math.max(s, from), Math.min(e, to), from, pph);
		return `left:${a.left}px;width:${Math.max(0, a.width)}px`;
	};
	/** What a hover says about moving it: only this build's blocks drag. */
	const blockTitle = (b: TlBlock, text: string) =>
		b.kind === 'other'
			? `${text}. Open that build to move it.`
			: canDrag
				? `${text}. Drag to move it, or click for more.`
				: text;
	const widthOf = (b: TlBlock) => place(b.start, b.end, from, pph).width;
	const nowX = $derived(xOf(now, from, pph));

	// ---- drag and drop
	const DRAG_PX = 6;
	let scrollEl = $state<HTMLElement>();
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- DOM nodes by id, read only inside event handlers
	const tracks = new Map<string, HTMLElement>();
	const track = (node: HTMLElement, id: string) => {
		tracks.set(id, node);
		return { destroy: () => tracks.delete(id) };
	};
	interface Over {
		printerId: string;
		position: number;
		check: MoveCheck;
		x: number;
		start: number;
		noop: boolean;
		text: string;
	}
	let press: { b: TlBlock; id: number; x: number; y: number } | null = null;
	let drag = $state<{ b: TlBlock; x: number; y: number; over: Over | null } | null>(null);
	/** A click that ends a drag must not open the popover. */
	let swallowClick = false;
	// eslint-disable-next-line svelte/prefer-svelte-reactivity -- per-drag memo, never rendered
	const cache = new Map<string, MoveCheck>();

	function laneAt(y: number): TlLane | null {
		let best: { l: TlLane; d: number } | null = null;
		for (const l of lanes) {
			const r = tracks.get(l.printerId)?.getBoundingClientRect();
			if (!r) continue;
			const d = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
			if (!best || d < best.d) best = { l, d };
		}
		// Lanes are 64 px tall and touch; a pointer well outside all of them is "no target".
		return best && best.d < 24 ? best.l : null;
	}
	function overAt(b: TlBlock, cx: number, cy: number): Over | null {
		const l = laneAt(cy);
		const el = l && tracks.get(l.printerId);
		if (!l || !el || b.plate == null) return null;
		const r = el.getBoundingClientRect();
		const at = msAt(from, cx - r.left, pph);
		const queue = queueBlocks(l, b.plate);
		const position = dropPosition(queue, at);
		const key = `${b.id}>${l.printerId}`;
		let check = cache.get(key);
		if (!check)
			cache.set(key, (check = checkDrop?.(b, l.printerId) ?? { ok: true, hard: [], soft: [] }));
		const start = dropEstimate(l, queue, position, now);
		const cur = currentPosition(l, b.plate);
		return {
			printerId: l.printerId,
			position,
			check,
			x: dropX(queue, position, (ms) => xOf(ms, from, pph), now),
			start,
			noop: cur === position,
			text: dropText({
				printerName: l.name,
				position,
				start,
				now,
				tz,
				hard: check.hard,
				soft: check.soft
			})
		};
	}
	function autoScroll(cx: number) {
		const r = scrollEl?.getBoundingClientRect();
		if (!scrollEl || !r) return;
		if (cx > r.right - 48) scrollEl.scrollLeft += 14;
		else if (cx < r.left + LABEL + 48) scrollEl.scrollLeft -= 14;
	}
	function down(e: PointerEvent, b: TlBlock) {
		if (!canDrag || b.kind !== 'plan' || e.button !== 0 || !e.isPrimary) return;
		press = { b, id: e.pointerId, x: e.clientX, y: e.clientY };
		window.addEventListener('pointermove', move);
		window.addEventListener('pointerup', up);
		window.addEventListener('pointercancel', cancel);
		window.addEventListener('keydown', key, true);
	}
	function move(e: PointerEvent) {
		if (!press || e.pointerId !== press.id) return;
		if (!drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_PX) return;
		if (!drag) {
			cache.clear();
			// No text selection and a grabbing cursor for the whole page while a block is held (WebKit starts a selection otherwise).
			prevSelect = document.documentElement.style.userSelect;
			document.documentElement.style.userSelect = 'none';
			document.documentElement.style.setProperty('-webkit-user-select', 'none');
			document.documentElement.style.cursor = 'grabbing';
			window.getSelection()?.removeAllRanges();
		}
		autoScroll(e.clientX);
		drag = { b: press.b, x: e.clientX, y: e.clientY, over: overAt(press.b, e.clientX, e.clientY) };
	}
	let prevSelect = '';
	function end() {
		if (drag) {
			document.documentElement.style.userSelect = prevSelect;
			document.documentElement.style.removeProperty('-webkit-user-select');
			document.documentElement.style.cursor = '';
		}
		window.removeEventListener('pointermove', move);
		window.removeEventListener('pointerup', up);
		window.removeEventListener('pointercancel', cancel);
		window.removeEventListener('keydown', key, true);
		press = null;
		drag = null;
	}
	function up(e: PointerEvent) {
		if (!press || e.pointerId !== press.id) return;
		const d = drag;
		if (d) {
			swallowClick = true;
			setTimeout(() => (swallowClick = false), 0);
			const o = overAt(d.b, e.clientX, e.clientY);
			end();
			if (o && !o.noop) ondrop?.(d.b, o.printerId, o.position, o.check);
			return;
		}
		end();
	}
	function cancel() {
		if (drag) {
			swallowClick = true;
			setTimeout(() => (swallowClick = false), 0);
		}
		end();
	}
	function key(e: KeyboardEvent) {
		if (e.key !== 'Escape' || !drag) return;
		e.preventDefault();
		e.stopPropagation();
		cancel();
	}
	function click(b: TlBlock) {
		if (swallowClick) return;
		onselect(b);
	}
	$effect(() => end);
</script>

<div class="ptl-scroll" bind:clientWidth={vw} bind:this={scrollEl} data-testid="plan-tl-gantt">
	<div class="ptl-canvas" style="width:{LABEL + trackW}px; --lab:{LABEL}px">
		<div class="ptl-head">
			<div class="ptl-corner"></div>
			<div class="ptl-axis" style="width:{trackW}px" aria-hidden="true">
				{#each ticks as t, i (i)}
					{#if t.label}
						<span
							class="ptl-tick"
							class:ptl-tick-major={t.major}
							style="left:{xOf(t.at, from, pph)}px{Math.abs(xOf(t.at, from, pph) - nowX) < 8
								? ';margin-left:42px'
								: ''}">{t.label}</span
						>
					{/if}
				{/each}
			</div>
		</div>
		{#each lanes as l (l.printerId)}
			<div
				class="ptl-lane"
				class:ptl-over={drag?.over?.printerId === l.printerId &&
					drag.over.check.ok &&
					!drag.over.noop}
				class:ptl-over-bad={drag?.over?.printerId === l.printerId && !drag.over.check.ok}
				data-printer={l.printerId}
				data-testid="plan-tl-lane"
			>
				<div class="ptl-name" title={l.name}>{l.name}</div>
				<div class="ptl-track" style="width:{trackW}px" use:track={l.printerId}>
					{#if l.always}<i class="ptl-always" aria-hidden="true"></i>{/if}
					{#each l.idle as [s, e] (s)}
						<i class="ptl-idle" style={px(s, e)} aria-hidden="true"></i>
					{/each}
					{#each l.attend as [s, e] (s)}
						{#if e > from && s < to}<i class="ptl-band" style={px(s, e)} aria-hidden="true"
							></i>{/if}
					{/each}
					{#each l.out as [s, e] (s)}<i class="ptl-out" style={px(s, e)} aria-hidden="true"
						></i>{/each}
					{#each ticks as t, i (i)}
						{#if t.major}<i
								class="ptl-line"
								style="left:{xOf(t.at, from, pph)}px"
								aria-hidden="true"
							></i>{/if}
					{/each}
					{#if drag?.over?.printerId === l.printerId && !drag.over.noop}
						<i
							class="ptl-drop"
							class:ptl-drop-bad={!drag.over.check.ok}
							style="left:{drag.over.x}px"
							data-testid="plan-tl-drop"
							data-position={drag.over.position}
							aria-hidden="true"
						></i>
					{/if}
					{#each l.blocks as b (b.id)}
						{@const w = widthOf(b)}
						{#if b.kind === 'run'}
							<div
								class="ptl-block ptl-run"
								class:ptl-ink-light={inkOn(b.hex) === 'light'}
								style="{px(b.start, b.end)}; --hex:{b.hex ?? 'var(--plan-bar)'}"
								role="img"
								aria-label={blockAria(b, l.name, now, tz)}
								title="{blockAria(b, l.name, now, tz)}. Printing now: it cannot be moved."
								data-testid="plan-tl-run"
							>
								{#if b.progress != null}<i
										class="ptl-prog"
										style="width:{Math.min(100, Math.max(0, b.progress))}%"
									></i>{/if}
								<span class="ptl-text">{blockLabel(b, w)}</span>
							</div>
						{:else}
							<button
								type="button"
								class="ptl-block"
								class:ptl-other={b.kind === 'other'}
								class:ptl-mine={multi && b.kind === 'plan'}
								class:ptl-ink-light={b.kind === 'plan' && inkOn(b.hex) === 'light'}
								class:ptl-drag={canDrag && b.kind === 'plan'}
								class:ptl-dragging={drag?.b.id === b.id}
								style="{px(b.start, b.end)}; --hex:{b.hex ?? 'var(--plan-bar)'}"
								aria-label={blockAria(b, l.name, now, tz)}
								title={blockTitle(b, blockAria(b, l.name, now, tz))}
								data-testid="plan-tl-block"
								data-plate={b.plate}
								data-printer={l.printerId}
								data-kind={b.kind}
								data-pinned={b.pinned || undefined}
								data-manual={b.manual || undefined}
								draggable="false"
								ondragstart={(e) => e.preventDefault()}
								onpointerdown={(e) => down(e, b)}
								onclick={() => click(b)}
							>
								{#if b.pinned}<svg
										class="ptl-pin"
										viewBox="0 0 16 16"
										data-testid="plan-tl-pin"
										aria-hidden="true"
										><path
											d="M9.5 1.5 14.5 6.5l-1.6.7-2.3 2.3.2 3.2-1 1L6.6 10.4 3 14l-.9-.9 3.6-3.6L2.6 6.4l1-1 3.2.2 2.3-2.3z"
											fill="currentColor"
										/></svg
									>{/if}
								{#if b.prefer.length}<svg
										class="ptl-pref"
										viewBox="0 0 16 16"
										data-testid="plan-tl-pref"
										aria-hidden="true"
										><path
											d="m8 1.6 1.9 4 4.4.5-3.3 3 .9 4.3L8 11.1l-3.9 2.3.9-4.3-3.3-3 4.4-.5z"
											fill="currentColor"
										/></svg
									>{/if}
								<span class="ptl-text"
									>{blockLabel(b, w - (b.pinned ? 14 : 0) - (b.prefer.length ? 14 : 0))}</span
								>
							</button>
						{/if}
					{/each}
				</div>
			</div>
		{/each}
		{#if nowX >= 0 && nowX <= trackW}
			<i class="ptl-now" style="left:{LABEL + nowX}px" data-testid="plan-tl-now" aria-hidden="true"
				><b>Now</b></i
			>
		{/if}
	</div>
</div>

{#if drag}
	<div
		class="ptl-ghost"
		class:ptl-ghost-bad={drag.over && !drag.over.check.ok}
		style="left:{Math.min(
			drag.x + 14,
			(typeof window === 'undefined' ? 9999 : window.innerWidth) - 270
		)}px;top:{drag.y + 16}px"
		data-testid="plan-tl-ghost"
	>
		<b
			>Plate {drag.b.plate}{drag.b.name && drag.b.name !== `Plate ${drag.b.plate}`
				? ` · ${drag.b.name}`
				: ''}</b
		>
		<span data-testid="plan-tl-drop-label"
			>{drag.over
				? drag.over.noop
					? 'Where it is now: no change'
					: drag.over.text
				: 'Drop on a printer to move it. Escape cancels.'}</span
		>
	</div>
	<p class="ptl-sr-only" role="status">{drag.over?.text ?? ''}</p>
{/if}

<style>
	.ptl-scroll {
		overflow-x: auto;
		overscroll-behavior-x: contain;
		border: 1px solid var(--line);
		border-radius: var(--r-xl);
		background: var(--card);
		max-width: 100%;
	}
	.ptl-canvas {
		position: relative;
		min-width: 100%;
	}
	.ptl-head,
	.ptl-lane {
		display: flex;
	}
	.ptl-corner,
	.ptl-name {
		position: sticky;
		left: 0;
		z-index: 4;
		flex: none;
		width: var(--lab);
		box-sizing: border-box;
		background: var(--card);
	}
	.ptl-name {
		display: flex;
		align-items: center;
		padding: 0 var(--sp-5) 0 var(--sp-6);
		font-family: var(--f-display);
		font-size: var(--fs-lg);
		font-weight: 600;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		border-right: 1px solid var(--line);
	}
	.ptl-axis {
		position: relative;
		flex: none;
		height: 30px;
		border-bottom: 1px solid var(--line);
	}
	.ptl-corner {
		border-bottom: 1px solid var(--line);
		border-right: 1px solid var(--line);
	}
	.ptl-tick {
		position: absolute;
		bottom: 5px;
		padding-left: 5px;
		font-size: var(--fs-xs);
		color: var(--muted);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.ptl-tick-major {
		color: var(--ink);
		font-weight: 600;
	}
	.ptl-lane + .ptl-lane .ptl-name,
	.ptl-lane + .ptl-lane .ptl-track {
		border-top: 1px solid var(--line);
	}
	.ptl-track {
		position: relative;
		flex: none;
		height: 64px;
		overflow: hidden;
		background: var(--paper);
	}
	.ptl-track > i {
		position: absolute;
		top: 0;
		bottom: 0;
	}
	.ptl-always {
		left: 0;
		right: 0;
		background: var(--plan-band);
		opacity: 0.35;
	}
	.ptl-band {
		background: var(--plan-band);
		border-left: 1px solid var(--plan-band-edge);
		border-right: 1px solid var(--plan-band-edge);
		box-sizing: border-box;
	}
	.ptl-idle {
		background: var(--ptl-idle);
	}
	.ptl-out {
		background: repeating-linear-gradient(
			135deg,
			var(--bad-soft),
			var(--bad-soft) 5px,
			transparent 5px,
			transparent 10px
		);
	}
	.ptl-line {
		width: 1px;
		background: var(--line);
	}
	.ptl-block {
		position: absolute;
		top: 11px;
		bottom: 11px;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		gap: 4px;
		min-width: 0;
		padding: 0 6px;
		border: 0;
		border-radius: 7px;
		background: var(--hex);
		color: var(--ptl-on-light);
		box-shadow:
			inset 0 0 0 1px var(--ptl-edge),
			0 1px 2px rgb(0 0 0 / 0.14);
		font: inherit;
		font-size: var(--fs-xs);
		font-weight: 600;
		line-height: 1;
		text-align: left;
		overflow: hidden;
		cursor: pointer;
	}
	.ptl-ink-light {
		color: var(--ptl-on-dark);
	}
	.ptl-block:hover {
		filter: brightness(1.06);
		z-index: 2;
	}
	.ptl-block:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
		z-index: 3;
	}
	.ptl-mine {
		box-shadow:
			inset 0 0 0 1px var(--ptl-edge),
			0 0 0 2px var(--accent);
	}
	.ptl-other {
		cursor: default;
		background: var(--ptl-other);
		color: var(--muted);
		box-shadow: inset 0 0 0 1px var(--ptl-other-edge);
		font-weight: 500;
	}
	.ptl-run {
		cursor: default;
		background-image: repeating-linear-gradient(
			135deg,
			rgb(255 255 255 / 0.22) 0 6px,
			transparent 6px 12px
		);
		background-color: var(--hex);
	}
	.ptl-prog {
		position: absolute;
		left: 0;
		top: 0;
		bottom: 0;
		background: rgb(0 0 0 / 0.28);
	}
	.ptl-text {
		position: relative;
		min-width: 0;
		overflow: hidden;
		text-overflow: clip;
		white-space: nowrap;
	}
	.ptl-pin,
	.ptl-pref {
		flex: none;
		width: 12px;
		height: 12px;
	}
	.ptl-drag {
		cursor: grab;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.ptl-dragging {
		opacity: 0.35;
		cursor: grabbing;
	}
	.ptl-over .ptl-track {
		background: var(--accent-soft);
		box-shadow: inset 0 0 0 2px var(--accent);
	}
	.ptl-over-bad .ptl-track {
		box-shadow: inset 0 0 0 2px var(--bad);
	}
	.ptl-drop {
		z-index: 3;
		width: 4px;
		margin-left: -2px;
		border-radius: 2px;
		background: var(--accent);
		pointer-events: none;
	}
	.ptl-drop-bad {
		background: var(--bad);
	}
	.ptl-ghost {
		position: fixed;
		z-index: 1000;
		display: grid;
		gap: 2px;
		max-width: 256px;
		padding: var(--sp-4) var(--sp-5);
		border: 1px solid var(--accent);
		border-radius: var(--r-md);
		background: var(--card);
		color: var(--ink);
		box-shadow: var(--shadow-3);
		font-size: var(--fs-sm);
		pointer-events: none;
	}
	.ptl-ghost-bad {
		border-color: var(--bad);
	}
	.ptl-ghost-bad span {
		color: var(--bad);
	}
	.ptl-sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.ptl-now {
		position: absolute;
		top: 0;
		bottom: 0;
		width: 0;
		border-left: 2px solid var(--ptl-now);
		z-index: 5;
		pointer-events: none;
	}
	.ptl-now b {
		position: absolute;
		top: 2px;
		left: 3px;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--ptl-now);
		color: var(--paper);
		font-size: 11px;
		font-weight: 700;
		line-height: 1.3;
	}
</style>
