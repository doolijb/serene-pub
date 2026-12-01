<script lang="ts">
	/**
	 * Test fixture: a `PanelSplit` whose detail holds local state, with the
	 * mode and the open flag driven from outside. Never mounted by the app.
	 */
	import type { ViewMode } from "$lib/client/shell/viewMode.svelte"
	import PanelSplit from "./PanelSplit.svelte"
	import PanelSplitModeDetail from "./PanelSplitModeDetail.svelte"

	let {
		mode,
		hasDetail = false,
		kind = "list"
	}: {
		mode: ViewMode
		hasDetail?: boolean
		kind?: "list" | "sections"
	} = $props()
</script>

<PanelSplit {mode} {hasDetail} {kind} emptyMessage="Pick one">
	{#snippet list()}
		<p data-test-list>LIST</p>
	{/snippet}
	{#snippet detail()}
		<PanelSplitModeDetail />
	{/snippet}
</PanelSplit>
