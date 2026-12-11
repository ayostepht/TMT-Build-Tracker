<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import Icon from './Icon.svelte';

	/**
	 * InfoTip: the one way to tuck explanatory helper text behind a small "i".
	 * `<InfoTip label="About logging a result" text="..." />` or with a children snippet.
	 * Shows on hover (mouse only) and keyboard focus, toggles on click/tap, closes on Esc, click
	 * outside, or when keyboard focus leaves. The bubble stays in the DOM (visually hidden
	 * with the sr-only clip, never display:none) and the button points at it with aria-describedby,
	 * so a screen reader reads the text on focus whether or not it is open.
	 */
	let {
		label,
		text,
		children,
		testid
	}: { label: string; text?: string; children?: Snippet; testid?: string } = $props();

	const uid = $props.id();
	const bubbleId = `infotip-${uid}`;

	let pinned = $state(false);
	let hovered = $state(false);
	let focused = $state(false);
	const open = $derived(pinned || hovered || focused);

	let root: HTMLElement | undefined = $state();
	let btn: HTMLButtonElement | undefined = $state();
	let bubble: HTMLElement | undefined = $state();
	let dx = $state(0);
	let above = $state(false);
	let right = $state(false);

	// Anchor the bubble to the icon's right edge when the icon sits in the right half, decided
	// before the bubble opens so it is never first laid out past the viewport edge (on phones that
	// widens the layout viewport until it closes).
	function pickSide() {
		if (!btn) return;
		const r = btn.getBoundingClientRect();
		right = r.left + r.width / 2 > document.documentElement.clientWidth / 2;
	}

	// Keep the bubble inside the viewport: shift sideways to fit, flip above when below is cut off.
	// Measures the un-shifted position (current rect minus the shift already applied, and the
	// below-the-icon bottom from the icon's rect) and reads state untracked, so it never feeds back
	// into the effect that calls it.
	function place() {
		untrack(() => {
			if (!bubble || !btn) return;
			const m = 8;
			const b = bubble.getBoundingClientRect();
			const a = btn.getBoundingClientRect();
			const vw = document.documentElement.clientWidth;
			const vh = window.innerHeight;
			const left = b.left - dx;
			const right = b.right - dx;
			let nx = 0;
			if (right > vw - m) nx = vw - m - right;
			if (left + nx < m) nx = m - left;
			dx = nx;
			above = a.bottom + 6 + b.height > vh - m && a.top - b.height - 6 > m;
		});
	}

	$effect(() => {
		if (!open) return;
		untrack(place);
		const onDown = (e: PointerEvent) => {
			if (root && !root.contains(e.target as Node)) {
				pinned = false;
				hovered = false;
				focused = false;
			}
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key !== 'Escape') return;
			e.preventDefault();
			e.stopPropagation();
			pinned = false;
			hovered = false;
			focused = false;
		};
		window.addEventListener('pointerdown', onDown, true);
		window.addEventListener('keydown', onKey, true);
		window.addEventListener('resize', place);
		return () => {
			window.removeEventListener('pointerdown', onDown, true);
			window.removeEventListener('keydown', onKey, true);
			window.removeEventListener('resize', place);
		};
	});
</script>

<!-- Hover is a mouse-only extra; the button inside is the accessible control. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<span
	class="ds-infotip"
	bind:this={root}
	onpointerenter={(e) => {
		if (e.pointerType === 'mouse') {
			pickSide();
			hovered = true;
		}
	}}
	onpointerleave={() => (hovered = false)}
>
	<button
		type="button"
		class="ds-infotip-btn"
		bind:this={btn}
		aria-label={label}
		aria-expanded={open}
		aria-controls={bubbleId}
		aria-describedby={bubbleId}
		data-testid={testid}
		onclick={() => {
			pickSide();
			pinned = !pinned;
		}}
		onfocus={(e) => {
			// Keyboard focus shows it; a mouse or tap focus does not (the click toggles instead).
			if (e.currentTarget.matches(':focus-visible')) {
				pickSide();
				focused = true;
			}
		}}
		onblur={() => (focused = false)}
	>
		<Icon name="info" size={16} />
	</button>
	<span
		id={bubbleId}
		role="tooltip"
		class="ds-infotip-bubble"
		class:ds-infotip-open={open}
		class:ds-infotip-above={above}
		class:ds-infotip-right={right}
		bind:this={bubble}
		style:--dx="{dx}px"
		>{#if children}{@render children()}{:else}{text}{/if}</span
	>
</span>
