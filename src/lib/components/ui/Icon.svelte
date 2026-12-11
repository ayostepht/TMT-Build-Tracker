<script lang="ts" module>
	// Small line-icon set, drawn for this app (24 viewBox, round caps and joins, stroke follows
	// currentColor). Same stroke style as the phone bottom bar icons in TabBar.svelte.
	const PATHS = {
		info: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 11v5.5', 'M12 7.6v.01'],
		layers: ['M12 3l9 4.5-9 4.5-9-4.5z', 'M3 12l9 4.5 9-4.5', 'M3 16.5l9 4.5 9-4.5'],
		clock: ['M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', 'M12 7.5V12l3 2'],
		elapsed: [
			'M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15z',
			'M12 13.5V9.5',
			'M9.5 3h5',
			'M12 3v3'
		],
		nozzle: ['M7 3.5h10V10H7z', 'M9.5 10l1.2 5.5h2.6L14.5 10', 'M12 15.5V20.5'],
		bed: [
			'M3 18h18v2.5H3z',
			'M8 14.5c-1.5-1.5 1.5-3 0-4.5',
			'M12 14.5c-1.5-1.5 1.5-3 0-4.5',
			'M16 14.5c-1.5-1.5 1.5-3 0-4.5'
		],
		chamber: [
			'M3.5 3.5h17v17h-17z',
			'M12 7.5v6.5',
			'M12 14.4a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6z'
		],
		pencil: ['M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z', 'M14.5 6.5l3 3'],
		book: [
			'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z',
			'M12 6.5v13'
		],
		file: ['M6 3h8l4 4v14H6z', 'M14 3v4h4'],
		check: ['M4 12.5l5 5L20 6.5'],
		'chevron-down': ['M6 9l6 6 6-6'],
		x: ['M6 6l12 12M18 6L6 18']
	} as const;

	export type IconName = keyof typeof PATHS;
</script>

<script lang="ts">
	/**
	 * Icon: inline line icon. `<Icon name="layers" size={14} />`. Decorative: always
	 * aria-hidden, so put the meaning in a label next to it (see IconStat) or on the button.
	 * Colour comes from the surrounding text colour.
	 */
	let { name, size = 16 }: { name: IconName; size?: number } = $props();
</script>

<svg
	class="ds-icon"
	viewBox="0 0 24 24"
	width={size}
	height={size}
	fill="none"
	stroke="currentColor"
	stroke-width="1.7"
	stroke-linecap="round"
	stroke-linejoin="round"
	aria-hidden="true"
	focusable="false"
>
	{#each PATHS[name] as d, i (i)}<path {d} />{/each}
</svg>
