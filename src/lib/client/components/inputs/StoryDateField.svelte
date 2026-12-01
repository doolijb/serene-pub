<script lang="ts">
	import { untrack } from "svelte"
	import InlineError from "$lib/client/components/InlineError.svelte"
	import Select from "$lib/client/components/inputs/Select.svelte"
	import {
		formatDate,
		type StoryCalendar,
		type StoryClock
	} from "$lib/shared/lorebooks/storyDate"
	import {
		storyClockOfDraft,
		storyDateDraftOf,
		storyDateFieldProblem,
		type StoryDateFieldPart
	} from "$lib/shared/lorebooks/storyDateField"

	/**
	 * The one story date field: Year, Month, Day, and optionally Hour and
	 * Minute, in the calendar's own month names, with one sentence at a time
	 * saying what is wrong. It never invents a date and never clears the
	 * host's value by itself: emptying the year leaves `value` as it was and
	 * says **A date needs a year.** through `problem`.
	 */
	interface Props {
		/** The typed parts whenever a year exists, valid or not. */
		value?: StoryClock | null
		/** OUT: the field's own sentence, current always; null when the date stands. */
		problem?: string | null
		calendar: StoryCalendar | null
		legend: string
		legendHidden?: boolean
		parts?: "date" | "clock"
		require?: "year" | "day"
		/** Where an untouched field starts when `value` holds nothing. */
		start?: StoryClock | null
		/** The host's own refusal (bounds, a taken date), shown when the field has none. */
		extraProblem?: string | null
		/** Draws the muted "Reads as" line while the date stands. */
		reads?: boolean
		onenter?: () => void
		id?: string
		/** Ids of the host's own hint lines, appended to each part's `aria-describedby`. */
		describedBy?: string
	}

	let {
		value = $bindable(null),
		problem = $bindable(null),
		calendar,
		legend,
		legendHidden = false,
		parts = "date",
		require = "year",
		start = null,
		extraProblem = null,
		reads = false,
		onenter,
		id,
		describedBy
	}: Props = $props()

	const uid = $props.id()
	const prefix = $derived(id ?? uid)
	const errorId = $derived(`${prefix}-problem`)

	const sameClock = (a: StoryClock | null, b: StoryClock | null) =>
		a === b ||
		(!!a &&
			!!b &&
			(a.year ?? null) === (b.year ?? null) &&
			(a.month ?? null) === (b.month ?? null) &&
			(a.day ?? null) === (b.day ?? null) &&
			(a.hour ?? null) === (b.hour ?? null) &&
			(a.minute ?? null) === (b.minute ?? null))

	const startKey = (s: StoryClock | null | undefined) =>
		s ? JSON.stringify([s.year, s.month, s.day, s.hour, s.minute]) : ""

	// Plain bookkeeping, never read by the template.
	let lastWritten: StoryClock | null = null
	let seededStart = untrack(() => startKey(start))
	/** Whether a person has typed in the field. */
	let touched = $state(false)

	let draft = $state(
		untrack(() => storyDateDraftOf(value ?? start, parts))
	)

	// Seeding: a start writes the value, since a year then exists.
	untrack(() => {
		if (value) lastWritten = value
		else {
			const seeded = storyClockOfDraft(draft, parts)
			if (seeded) {
				lastWritten = seeded
				value = seeded
			}
		}
	})

	/** The draft a reset or a new start gives: the start, else empty. */
	function reseed() {
		draft = storyDateDraftOf(start, parts)
		touched = false
		const seeded = storyClockOfDraft(draft, parts)
		lastWritten = seeded
		if (seeded) value = seeded
	}

	// Following the host: a value that is not what the field last wrote.
	$effect(() => {
		const v = value
		untrack(() => {
			if (v == null) {
				if (lastWritten != null) reseed()
				return
			}
			if (sameClock(v, lastWritten)) return
			draft = storyDateDraftOf(v, parts)
			lastWritten = v
		})
	})

	// A new start re-seeds only while nobody has typed.
	$effect(() => {
		const key = startKey(start)
		untrack(() => {
			if (key === seededStart) return
			seededStart = key
			if (!touched) reseed()
		})
	})

	const own = $derived(storyDateFieldProblem(draft, calendar, require, parts))

	$effect.pre(() => {
		problem = own?.sentence ?? null
	})

	/** Whether the form this field sits in was submitted. */
	let submitted = $state(false)
	let fieldset = $state<HTMLFieldSetElement>()

	// A submitted form shows the field's sentence even when nobody typed.
	$effect(() => {
		const form = fieldset?.form
		if (!form) return
		const onsubmit = () => (submitted = true)
		form.addEventListener("submit", onsubmit)
		return () => form.removeEventListener("submit", onsubmit)
	})

	/** An empty untouched field says nothing until its form is submitted. */
	const showing = $derived(touched || submitted || draft.year !== null)

	/** The month select is as wide as the longest month name, in the characters it holds. */
	const monthMinWidth = $derived(
		Math.max(
			"No month".length,
			...(calendar?.months ?? []).map((m) => m.name.length)
		) + 4
	)
	const error = $derived(showing ? (own?.sentence ?? extraProblem ?? null) : null)
	const described = $derived(
		[error ? errorId : null, describedBy].filter(Boolean).join(" ") || undefined
	)
	const faulty = $derived<StoryDateFieldPart | null>(
		showing && own ? own.part : null
	)

	function set(part: StoryDateFieldPart, next: number | null) {
		draft[part] = next
		touched = true
		const clock = storyClockOfDraft(draft, parts)
		if (clock) {
			lastWritten = clock
			value = clock
		}
	}

	const read = (e: Event) => {
		const n = (e.currentTarget as HTMLInputElement).valueAsNumber
		return Number.isFinite(n) ? n : null
	}

	function keydown(e: KeyboardEvent) {
		if (e.key !== "Enter" || !onenter) return
		e.preventDefault()
		onenter()
	}

	const inputClass =
		"input preset-filled-surface-200-800 min-h-11 rounded-lg text-sm"
	const labelClass = "text-xs font-semibold"
</script>

{#snippet numberPart(
	part: StoryDateFieldPart,
	label: string,
	width: string,
	min?: number,
	max?: number
)}
	<label class={labelClass} for="{prefix}-{part}">{label}</label>
	<input
		id="{prefix}-{part}"
		class="{inputClass} {width}"
		type="number"
		step="1"
		{min}
		{max}
		value={draft[part]}
		oninput={(e) => set(part, read(e))}
		onkeydown={keydown}
		aria-invalid={faulty === part ? "true" : undefined}
		aria-describedby={described}
	/>
{/snippet}

<fieldset
	bind:this={fieldset}
	class="m-0 max-w-full min-w-0 border-0 p-0"
	data-story-date-field
>
	<legend class="text-surface-700-300 text-xs {legendHidden ? 'sr-only' : ''}">
		{legend}
	</legend>
	<!-- No inline-size containment here: it would zero the field's max-content
	     width, and a wrapping row would squeeze its parts. Whole parts wrap. -->
	<div class="flex flex-wrap items-end gap-2" data-story-date-parts>
		<div class="flex shrink-0 flex-col gap-1">
			{@render numberPart("year", "Year", "w-24")}
		</div>
		{#if calendar}
			<div
				class="w-40 shrink-0"
				style="min-width: {monthMinWidth}ch"
				data-story-date-month
			>
				<Select
					label="Month"
					class="w-full text-xs [&_input]:min-h-11 [&_input]:rounded-lg [&_input]:text-sm"
					options={[
						{ value: "", label: "No month" },
						...calendar.months.map((m, i) => ({
							value: String(i + 1),
							label: m.name
						}))
					]}
					value={draft.month == null ? "" : String(draft.month)}
					onValueChange={(v) => set("month", v === "" ? null : Number(v))}
					invalid={faulty === "month"}
					describedBy={described}
				/>
			</div>
		{:else}
			<div class="flex shrink-0 flex-col gap-1">
				{@render numberPart("month", "Month", "w-20", 1)}
			</div>
		{/if}
		{#if draft.month !== null}
			<div class="flex shrink-0 flex-col gap-1">
				{@render numberPart("day", "Day", "w-20", 1)}
			</div>
			{#if parts === "clock"}
				<div class="flex shrink-0 flex-col gap-1">
					{@render numberPart("hour", "Hour", "w-20", 0, 23)}
				</div>
				{#if draft.hour !== null}
					<div class="flex shrink-0 flex-col gap-1">
						{@render numberPart("minute", "Minute", "w-20", 0, 59)}
					</div>
				{/if}
			{/if}
		{/if}
	</div>
	{#if error}
		<InlineError id={errorId} class="mt-1">{error}</InlineError>
	{:else if reads && value && !own && !extraProblem}
		<p class="text-surface-700-300 mt-1 text-sm" data-story-date-reads>
			Reads as <strong>{formatDate(value, calendar)}</strong>
		</p>
	{/if}
</fieldset>
