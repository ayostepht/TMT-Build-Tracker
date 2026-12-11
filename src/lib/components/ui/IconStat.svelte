<script lang="ts">
	import Icon, { type IconName } from './Icon.svelte';

	/**
	 * IconStat: one figure with an icon, e.g. `<IconStat icon="layers" label="Layer" value="168/400" />`.
	 * The icon is decorative; the label is visually hidden text for screen readers (and the hover
	 * title), the value is mono tabular. Never wraps inside itself, so a row of stats flows as a line.
	 */
	let {
		icon,
		label,
		value,
		title,
		testid
	}: { icon: IconName; label: string; value: string | number; title?: string; testid?: string } =
		$props();
</script>

<span class="ds-stat" title={title ?? label} data-testid={testid}>
	<Icon name={icon} size={14} /><span class="sr-only">{label}</span><span class="ds-stat-v"
		>{value}</span
	>
</span>
