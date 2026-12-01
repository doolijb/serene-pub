<script lang="ts">
	import * as Icons from "@lucide/svelte"
	import { untrack } from "svelte"
	import { Switch } from "@skeletonlabs/skeleton-svelte"
	import type { EntryEditorProps } from "./types"
	import EntryAdvancedFields from "./EntryAdvancedFields.svelte"
	import EntryCoreFields from "./EntryCoreFields.svelte"
	import StoryDateField from "$lib/client/components/inputs/StoryDateField.svelte"
	import { editBounds, formatDate } from "./historyDates"
	import type { StoryClock } from "$lib/shared/lorebooks/storyDate"
	import { NEEDS_YEAR_SENTENCE } from "$lib/shared/lorebooks/storyDateField"
	import { openBookTime } from "../time/bookTime.svelte"

	/**
	 * A dated entry: the date, and what happened.
	 *
	 * The scenes it was compiled from are a tab of the inspector rather than a
	 * tab of the editor: two levels of disclosure hold, and a tab strip inside
	 * level one is a third.
	 *
	 * The date is the heading rather than a field beside a name, and it is the
	 * one field with a rule the list depends on — the entry has to stay
	 * between its neighbours, or the story reorders itself with nothing saying
	 * so. A new entry has no neighbours yet, so it has no bounds.
	 */
	let {
		draft = $bindable(),
		source,
		isNew,
		bindings = $bindable(),
		vectorizationEnabled,
		siblings
	}: EntryEditorProps = $props()

	const num = (n: unknown) =>
		typeof n === "number" && Number.isFinite(n) ? n : null

	/** The draft's date as the field holds it; null without a year. Hour and minute are never written. */
	function clockOf(d: Record<string, any>): StoryClock | null {
		const year = num(d.year)
		if (year === null) return null
		return {
			year,
			month: num(d.month),
			day: num(d.day),
			hour: null,
			minute: null
		}
	}

	const sameDate = (a: StoryClock | null, b: StoryClock | null) =>
		!!a &&
		!!b &&
		a.year === b.year &&
		(a.month ?? null) === (b.month ?? null) &&
		(a.day ?? null) === (b.day ?? null)

	// The field leaves its value as it was when the year is emptied, so the
	// draft follows it from here: `held` is what the field holds, the draft is
	// what Save reads.
	let held = $state<StoryClock | null>(untrack(() => clockOf(draft)))
	let fieldProblem = $state<string | null>(null)

	function hold(next: StoryClock | null) {
		held = next
		if (!next) return
		draft.year = next.year
		draft.month = next.month ?? null
		draft.day = next.day ?? null
	}

	// A draft changed from outside (another reading of the entry) is what the field shows.
	$effect(() => {
		const next = clockOf(draft)
		untrack(() => {
			if (next) {
				if (!sameDate(held, next)) held = next
				return
			}
			if (held && fieldProblem === NEEDS_YEAR_SENTENCE) return
			held = null
		})
	})

	// An emptied Year is a draft with no year, which Save refuses.
	$effect(() => {
		if (fieldProblem !== NEEDS_YEAR_SENTENCE) return
		untrack(() => {
			if (held) draft.year = null
		})
	})

	let bounds = $derived(
		isNew
			? { min: null, max: null }
			: editBounds(siblings as any, source?.id)
	)
</script>

<div class="flex flex-col gap-1" data-lore-field="date">
	<span
		class="flex items-center gap-1 text-sm font-semibold"
		aria-hidden="true"
	>
		When
		<Icons.ScanEye
			size={13}
			class="text-surface-600-400 relative top-[1px]"
		/>
	</span>
	<StoryDateField
		bind:value={() => held, hold}
		bind:problem={fieldProblem}
		calendar={openBookTime.calendar}
		legend="When"
		legendHidden
		reads={!!openBookTime.calendar}
	/>
	{#if bounds.min || bounds.max}
		<p class="text-surface-700-300 text-xs">
			{#if bounds.min && bounds.max}
				Must be between {formatDate(bounds.min)} and {formatDate(
					bounds.max
				)}
			{:else if bounds.min}
				Must be after {formatDate(bounds.min)}
			{:else if bounds.max}
				Must be before {formatDate(bounds.max)}
			{/if}
		</p>
	{/if}
</div>

<EntryCoreFields
	bind:draft
	bind:bindings
	idPrefix="hee"
	{vectorizationEnabled}
	showName={false}
/>

<EntryAdvancedFields
	bind:draft
	idPrefix="hee"
	{vectorizationEnabled}
	showPriority={false}
>
	{#snippet extra()}
		<Switch
			name="heeCompleted"
			checked={draft.isCompleted || false}
			onCheckedChange={(e) => (draft.isCompleted = e.checked)}
			class="flex w-full items-center justify-between gap-2"
		>
			<Switch.Label>Completed</Switch.Label>
			<Switch.Control
				class="preset-filled-surface-300-700 data-[state=checked]:preset-filled-primary-500"
			>
				<Switch.Thumb />
			</Switch.Control>
			<Switch.HiddenInput />
		</Switch>
	{/snippet}
</EntryAdvancedFields>
