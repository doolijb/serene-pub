<script lang="ts">
	/**
	 * 🚧 Picks the date of a version: for a new one, or to move one.
	 * It picks a value and removes nothing, so it is a `dialog` in a `Portal`
	 * (STYLE-GUIDE §6.6), answered and never dismissed by a click outside.
	 *
	 * The calendar's reading and problems come from the open book's calendar;
	 * the bounds and a taken date are the caller's. A taken date merges (the
	 * confirm stays on and says so) or is refused (the confirm is off).
	 */
	import * as Icons from "@lucide/svelte"
	import { untrack } from "svelte"
	import { Dialog, Portal } from "@skeletonlabs/skeleton-svelte"
	import StoryDateField from "$lib/client/components/inputs/StoryDateField.svelte"
	import type { StoryClock } from "$lib/shared/lorebooks/storyDate"
	import type { StoryDate } from "../sections/historyDates"
	import { openBookTime } from "./bookTime.svelte"
	import {
		TAKEN_REDATE_SENTENCE,
		TAKEN_SAVE_SENTENCE,
		versionDateProblem,
		type DateBounds
	} from "./entryVersions"

	interface Props {
		open: boolean
		title: string
		description: string
		/** Prefill, applied each time the dialog opens. */
		initial: StoryDate | null
		bounds: DateBounds
		/** The line's own version at a date, if one is there (only tested for a value). */
		taken: (date: StoryDate) => object | null
		takenMode: "merge" | "refuse"
		confirmLabel: string
		busy?: boolean
		onConfirm: (date: StoryDate) => void
		onCancel: () => void
	}

	let {
		open,
		title,
		description,
		initial,
		bounds,
		taken,
		takenMode,
		confirmLabel,
		busy = false,
		onConfirm,
		onCancel
	}: Props = $props()

	let value = $state<StoryClock | null>(null)
	let fieldProblem = $state<string | null>(null)
	/** Bumped on each open so the field mounts fresh and untouched. */
	let openCount = $state(0)

	$effect(() => {
		if (!open) return
		untrack(() => {
			value = initial
				? {
						year: initial.year,
						month: initial.month ?? null,
						day: initial.day ?? null,
						hour: null,
						minute: null
					}
				: null
			fieldProblem = null
			openCount += 1
		})
	})

	const date = $derived<StoryDate | null>(
		value && !fieldProblem
			? { year: value.year, month: value.month ?? null, day: value.day ?? null }
			: null
	)

	const boundsProblem = $derived(
		date ? versionDateProblem(date, bounds) : null
	)
	const takenBy = $derived(date ? taken(date) : null)
	const refused = $derived(takenBy !== null && takenMode === "refuse")
	const extraProblem = $derived(
		boundsProblem ?? (refused && date ? TAKEN_REDATE_SENTENCE(date) : null)
	)
	const canConfirm = $derived(
		date !== null && !fieldProblem && !boundsProblem && !refused && !busy
	)

	function confirm() {
		if (canConfirm && date) onConfirm(date)
	}
</script>

<Dialog
	{open}
	role="dialog"
	closeOnInteractOutside={false}
	onOpenChange={(e: OpenChangeDetails) => {
		if (!e.open) onCancel()
	}}
>
	<Portal>
		<Dialog.Backdrop class="bg-surface-50-950/50 fixed inset-0 z-50" />
		<Dialog.Positioner
			class="fixed inset-0 z-50 flex items-center justify-center p-4"
		>
			<Dialog.Content
				class="card bg-surface-100-900 w-full max-w-md space-y-4 p-6 shadow-xl"
				data-testid="version-date-dialog"
			>
				<header class="flex items-start justify-between gap-2">
					<div class="space-y-1">
						<Dialog.Title class="h4">{title}</Dialog.Title>
						<Dialog.Description
							class="text-surface-700-300 text-sm"
						>
							{description}
						</Dialog.Description>
					</div>
					<Dialog.CloseTrigger
						class="btn-icon hover:preset-tonal min-h-11 min-w-11"
						aria-label="Close"
					>
						<Icons.X size={16} aria-hidden="true" />
					</Dialog.CloseTrigger>
				</header>
				{#key openCount}
					<StoryDateField
						bind:value
						bind:problem={fieldProblem}
						calendar={openBookTime.calendar}
						legend={title}
						legendHidden
						parts="date"
						{extraProblem}
						reads={openBookTime.calendar != null}
						onenter={confirm}
					/>
				{/key}
				{#if takenBy && date && takenMode === "merge"}
					<p
						class="text-surface-700-300 text-xs"
						aria-live="polite"
						data-version-date-taken
					>
						{TAKEN_SAVE_SENTENCE(date)}
					</p>
				{/if}
				<footer class="flex justify-end gap-2">
					<button
						type="button"
						class="btn preset-tonal min-h-11"
						onclick={onCancel}
					>
						Cancel
					</button>
					<button
						type="button"
						class="btn preset-filled-primary-500 min-h-11"
						disabled={!canConfirm}
						onclick={confirm}
					>
						{confirmLabel}
					</button>
				</footer>
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog>
