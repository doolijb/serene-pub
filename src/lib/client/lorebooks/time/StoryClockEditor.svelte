<script lang="ts">
	import StoryDateField from "$lib/client/components/inputs/StoryDateField.svelte"
	import * as Icons from "@lucide/svelte"
	import { nextStoryDate, type StoryDate } from "$lib/shared/lorebooks/storyDate"
	// The workspace's spelling: through the open book's calendar.
	import { formatDate } from "../sections/historyDates"
	import { openBookTime } from "./bookTime.svelte"

	type Clock = Sockets.Lorebooks.StoryClock

	/**
	 * The story's present, on the line being read (DESIGN-story-time §3).
	 *
	 * The clock is where the story stands. With none stored the present is the
	 * newest history entry on the line, which is what it always was; setting
	 * one stores it, and clearing it goes back to following the entries. Each
	 * line keeps its own: a branch never stands at main's present.
	 *
	 * ⚠ A reading, not a gate: moving the clock changes what `age` is measured
	 * against and what the prompt says the date is. It does not hide or apply
	 * amendments — reading as of a date is the Moment bar's job.
	 */
	interface Props {
		/** The line being read; null is main. */
		branchId: number | null
		branchName: string | null
		/** The present as the workspace derives it: clock, else newest entry. */
		present: { date: Clock; from: "clock" | "history" } | null
		onSetClock: (clock: Clock | null) => void
	}

	let { branchId, branchName, present, onSetClock }: Props = $props()

	let calendar = $derived(openBookTime.calendar)
	let lineName = $derived(branchId == null ? "Main" : (branchName ?? "this line"))

	let editing = $state(false)
	/** What the field holds while editing; the field writes it as parts are typed. */
	let draft = $state<Clock | null>(null)
	/** The field's own sentence; the one story-time rule the server answers with. */
	let problem = $state<string | null>(null)

	function edit() {
		// No present: where a new session on the book would start, date
		// parts only; with neither, the inputs start empty (never Year 1).
		const d = present?.date ?? openBookTime.start?.date
		const timed = present?.date != null
		draft = d
			? {
					year: d.year,
					month: d.month ?? null,
					day: d.day ?? null,
					hour: timed ? (d.hour ?? null) : null,
					minute: timed ? (d.minute ?? null) : null
				}
			: null
		problem = null
		editing = true
	}

	function save() {
		if (!draft || problem) return
		onSetClock(draft)
		editing = false
	}

	/** One step on, by the calendar — the same step "next date" takes. */
	function advance() {
		const d = present?.date
		if (!d) return
		const next = nextStoryDate(d as StoryDate, calendar)
		onSetClock({ ...next, hour: d.hour ?? null, minute: d.minute ?? null })
	}
</script>

<section
	class="card preset-filled-surface-100-900 space-y-3 p-3"
	data-lore-clock
	aria-labelledby="clockHeading"
>
	<p
		id="clockHeading"
		class="text-primary-ink flex items-center gap-1.5 text-xs font-semibold"
	>
		<Icons.Clock size={13} aria-hidden="true" />
		The story's present · {lineName}
	</p>

	{#if present}
		<p class="font-semibold" data-lore-clock-now>{formatDate(present.date)}</p>
		<p class="text-surface-700-300 text-sm">
			{present.from === "clock"
				? "Set on the clock. It stays here until you move it."
				: "The newest history entry. Set the clock to hold the story somewhere else."}
		</p>
	{:else}
		<p class="text-surface-700-300 text-sm">
			Nothing is dated on {lineName} yet, and no clock is set. Set one to say
			when the story stands.
		</p>
	{/if}

	{#if editing}
		<StoryDateField
			bind:value={draft}
			bind:problem
			{calendar}
			legend="The story's present"
			legendHidden
			parts="clock"
			reads
			onenter={save}
		/>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="btn btn-sm preset-filled-primary-500"
				disabled={!!problem}
				onclick={save}
			>
				<Icons.Save size={14} aria-hidden="true" /> Set the clock
			</button>
			<button
				type="button"
				class="btn btn-sm preset-tonal-surface"
				onclick={() => (editing = false)}
			>
				Cancel
			</button>
		</div>
	{:else}
		<div class="flex flex-wrap gap-2">
			<button type="button" class="btn btn-sm preset-tonal-surface" onclick={edit}>
				<Icons.Pencil size={14} aria-hidden="true" />
				{present?.from === "clock" ? "Move the clock" : "Set the clock"}
			</button>
			{#if present}
				<button
					type="button"
					class="btn btn-sm preset-tonal-surface"
					onclick={advance}
					title="One step on, by the calendar"
				>
					<Icons.ChevronsRight size={14} aria-hidden="true" /> Next
					{present.date.day != null ? "day" : present.date.month != null ? "month" : "year"}
				</button>
			{/if}
			{#if present?.from === "clock"}
				<button
					type="button"
					class="btn btn-sm preset-tonal-surface"
					onclick={() => onSetClock(null)}
				>
					Follow the newest entry
				</button>
			{/if}
		</div>
	{/if}
</section>
