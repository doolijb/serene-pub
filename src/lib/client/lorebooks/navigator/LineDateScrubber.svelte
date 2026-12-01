<script lang="ts">
	/**
	 * 🚧 Moves a draft clock along the dated points of a line (a slider that
	 * snaps to them, evenly spaced) and by a step of minutes to years (the
	 * same arithmetic a pipeline's advance runs, so what this previews is
	 * what saving stores).
	 *
	 * A snap replaces year, month and day and keeps the draft's hour and
	 * minute. Back and Forward do nothing while there is no draft.
	 */
	import Select from "$lib/client/components/inputs/Select.svelte"
	import {
		advanceStoryTime,
		compareDates,
		formatDate,
		STORY_TIME_UNITS,
		type StoryCalendar,
		type StoryClock,
		type StoryDate,
		type StoryTimeUnit
	} from "$lib/shared/lorebooks/storyDate"

	interface Props {
		/** The line's dates as it is read, oldest first. */
		points: StoryDate[]
		/** The draft. */
		value: StoryClock | null
		calendar: StoryCalendar | null
		/** Called on any move. */
		ontouch?: () => void
	}

	let { points, value = $bindable(), calendar, ontouch }: Props = $props()

	const dateOf = (c: StoryClock): StoryDate => ({
		year: c.year,
		month: c.month ?? null,
		day: c.day ?? null
	})

	/** 1-based index of the latest point at or before the draft; 1 when before the first or none. */
	const current = $derived.by(() => {
		if (!value) return 1
		const at = dateOf(value)
		let found = 0
		points.forEach((p, i) => {
			if (compareDates(p, at) <= 0) found = i
		})
		return found + 1
	})

	function snap(point: StoryDate | undefined) {
		if (!point) return
		value = {
			year: point.year,
			month: point.month ?? null,
			day: point.day ?? null,
			hour: value?.hour ?? null,
			minute: value?.minute ?? null
		}
		ontouch?.()
	}

	function onkeydown(event: KeyboardEvent) {
		const at = value ? dateOf(value) : null
		let target: StoryDate | undefined
		switch (event.key) {
			case "ArrowRight":
			case "ArrowUp":
				target = at
					? points.find((p) => compareDates(p, at) > 0)
					: points[0]
				break
			case "ArrowLeft":
			case "ArrowDown":
				target = at
					? [...points].reverse().find((p) => compareDates(p, at) < 0)
					: undefined
				break
			case "Home":
				target = points[0]
				break
			case "End":
				target = points[points.length - 1]
				break
			default:
				return
		}
		event.preventDefault()
		snap(target)
	}

	let track = $state<HTMLElement | null>(null)

	function onclick(event: MouseEvent) {
		if (!track || points.length === 0) return
		const rect = track.getBoundingClientRect()
		const fraction =
			rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0
		const index = Math.min(
			points.length - 1,
			Math.max(0, Math.round(fraction * (points.length - 1)))
		)
		snap(points[index])
	}

	const leftOf = (i: number) =>
		points.length <= 1 ? 50 : (i / (points.length - 1)) * 100

	/** An emptied number input binds null; so does a non-number. */
	const num = (v: unknown) =>
		typeof v === "number" && Number.isFinite(v) ? Math.trunc(v) : null

	let stepBy = $state<number | null>(1)
	let stepUnit = $state<StoryTimeUnit>("days")
	let stepProblem = $state<string | null>(null)
	const UNIT_LABELS: Record<StoryTimeUnit, string> = {
		minutes: "Minutes",
		hours: "Hours",
		days: "Days",
		months: "Months",
		years: "Years"
	}

	function step(direction: 1 | -1) {
		if (!value) return
		const by = num(stepBy)
		const moved = advanceStoryTime(
			value,
			(by ?? 0) * direction,
			stepUnit,
			calendar
		)
		if (moved.problem !== undefined) {
			stepProblem = moved.problem
			return
		}
		stepProblem = null
		value = {
			year: moved.time.year,
			month: moved.time.month ?? null,
			day: moved.time.day ?? null,
			hour: moved.time.hour ?? null,
			minute: moved.time.minute ?? null
		}
		ontouch?.()
	}
</script>

<div class="flex flex-col gap-2" data-testid="line-date-scrubber">
	{#if points.length > 0}
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<div
			bind:this={track}
			class="focus-visible:ring-primary-500 rounded-base relative mx-3 h-11 cursor-pointer outline-none focus-visible:ring-2"
			role="slider"
			tabindex="0"
			aria-label="Dates on this line"
			aria-valuemin={1}
			aria-valuemax={points.length}
			aria-valuenow={current}
			aria-valuetext={value ? formatDate(value, calendar) : "No date"}
			{onkeydown}
			{onclick}
		>
			<span
				class="bg-surface-300-700 absolute top-1/2 right-0 left-0 h-0.5 -translate-y-1/2 rounded-full"
				aria-hidden="true"
			></span>
			{#each points as point, i (`${point.year}-${point.month ?? "_"}-${point.day ?? "_"}`)}
				<span
					class="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full {i ===
					current - 1
						? 'bg-surface-950-50 size-3.5'
						: 'bg-surface-500 size-2.5'}"
					style="left: {leftOf(i)}%"
					aria-hidden="true"
				></span>
			{/each}
		</div>
	{/if}
	<div class="mt-1 flex flex-wrap items-end gap-2">
		<label class="flex flex-col gap-1 text-xs">
			<span class="text-surface-600-400">Step by</span>
			<input
				class="input rounded-base w-20"
				type="number"
				min="1"
				step="1"
				bind:value={stepBy}
			/>
		</label>
		<Select
			label="Unit"
			class="w-32"
			options={STORY_TIME_UNITS.map((u) => ({
				value: u,
				label: UNIT_LABELS[u]
			}))}
			value={stepUnit}
			onValueChange={(v) => {
				if (v) stepUnit = v as StoryTimeUnit
			}}
		/>
		<button
			type="button"
			class="btn btn-sm preset-tonal-surface min-h-11"
			onclick={() => step(-1)}
		>
			Back
		</button>
		<button
			type="button"
			class="btn btn-sm preset-tonal-surface min-h-11"
			onclick={() => step(1)}
		>
			Forward
		</button>
	</div>
	{#if stepProblem}
		<p class="text-error-600-400 text-xs" role="alert">{stepProblem}</p>
	{/if}
</div>
