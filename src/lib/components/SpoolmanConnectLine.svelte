<script lang="ts">
	/**
	 * The one "Connect Spoolman" prompt under a colour list, for a workspace without Spoolman (Overview
	 * filament list, Design tab slots, setup step 3). The per-colour SpoolmanSlotLine renders nothing then.
	 * `href` is already resolved by the parent; the parent only passes it to people who may set it up.
	 */
	let { href, class: cls = '' }: { href: string; class?: string } = $props();
</script>

<div class="scl {cls}" data-testid="spoolman-line-off">
	<span class="muted">Track these filaments' grams in Spoolman.</span>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- the href is resolved by the parent -->
	<a class="btn ghost sm" {href}>Connect Spoolman</a>
</div>

<style>
	.scl {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--sp-2) var(--sp-5);
		font-size: var(--fs-sm);
	}
</style>
