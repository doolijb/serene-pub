<script lang="ts">
	/**
	 * Test-only. Renders one lines-dialog host under two branches of an
	 * `{#if}`, both bound to the one `linesOpen` held here: the shape the
	 * lorebook workspace has across its phone breakpoint.
	 */
	import BranchChip from "$lib/client/lorebooks/time/BranchChip.svelte"
	import BookSettings from "$lib/client/lorebooks/BookSettings.svelte"

	interface Props {
		host: "chip" | "settings"
		ctl: { wide: boolean }
		branches: any[]
		lorebookId: number
	}
	let { host, ctl, branches, lorebookId }: Props = $props()

	let linesOpen = $state(false)

	const settingsProps = $derived({
		lorebookId,
		bookName: "Harbour",
		branchId: null,
		branchName: null,
		branches,
		present: null,
		onSetClock: () => {},
		counts: { entries: 0, places: 0, cast: 0 },
		rowsByType: {},
		scenes: [],
		relationships: 0,
		readingInto: null,
		primaryRuleset: "core:ruleset/freeform@1",
		loreWriteMode: null,
		hasUnsavedChanges: false,
		onClose: () => {},
		onImport: () => {},
		onDuplicate: () => {},
		onDelete: () => {}
	})
</script>

{#snippet chip()}
	<BranchChip
		{lorebookId}
		{branches}
		branchId={null}
		onSwitch={() => {}}
		bind:linesOpen
	/>
{/snippet}

{#snippet settings()}
	<BookSettings {...settingsProps as any} bind:linesOpen />
{/snippet}

{#if ctl.wide}
	<div data-branch="wide">
		{#if host === "chip"}{@render chip()}{:else}{@render settings()}{/if}
	</div>
{:else}
	<div data-branch="compact">
		{#if host === "chip"}{@render chip()}{:else}{@render settings()}{/if}
	</div>
{/if}
