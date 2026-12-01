<script lang="ts">
	/**
	 * The zone switch (PLAN D11): a segmented control that picks which zone —
	 * Left, Middle or Right — is drawn while the sides do not fit. One tab stop;
	 * the arrow keys move focus and select.
	 *
	 * A button is named by what its zone holds: the title of the first tab of
	 * the zone's top panel; its `title` lists every tab in the zone. Two zones
	 * that would read alike, or a blank title, read the position word instead
	 * (`zoneSwitchLabels`). Before labels are published the position words show.
	 *
	 * The group is as wide as its labels and never wider than its row; when
	 * the labels do not fit, the buttons shrink and truncate. A button keeps its
	 * label's own width as its basis: a zero basis sizes the group from nothing
	 * and cuts short labels that would have fitted.
	 */
	import {
		ZONE_LABELS,
		rovingStep,
		sessionZones,
		type ZoneId
	} from "./sessionZones.svelte"

	let {
		zones = sessionZones,
		class: klass = ""
	}: { zones?: typeof sessionZones; class?: string } = $props()

	let group = $state<HTMLElement | null>(null)

	const stop = $derived(
		Math.max(
			0,
			zones.available.findIndex((z) => z === zones.shown)
		)
	)

	function onKey(e: KeyboardEvent, index: number) {
		const next = rovingStep(e.key, index, zones.available.length)
		if (next === null) return
		e.preventDefault()
		zones.show(zones.available[next])
		group?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus()
	}
</script>

{#if zones.switchOn}
	<div
		role="group"
		aria-label="Zone shown"
		bind:this={group}
		class="bg-surface-100-900 rounded-container flex max-w-full min-w-0 p-0.5 {klass}"
	>
		{#each zones.available as zone, i (zone)}
			<button
				type="button"
				class="btn rounded-container min-h-11 max-w-36 min-w-0 shrink px-3 {zone ===
				zones.shown
					? 'preset-pressed'
					: ''}"
				aria-pressed={zone === zones.shown}
				title={zones.labels[zone]?.title}
				tabindex={i === stop ? 0 : -1}
				onclick={() => zones.show(zone as ZoneId)}
				onkeydown={(e) => onKey(e, i)}
			>
				<span class="truncate">
					{zones.labels[zone]?.label ?? ZONE_LABELS[zone]}
				</span>
			</button>
		{/each}
	</div>
{/if}
