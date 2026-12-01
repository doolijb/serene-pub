<script lang="ts" module>
	import type { LineColumns } from "$lib/shared/lorebooks/lineColumns"
	import type { PlayedDate } from "$lib/shared/lorebooks/playedOrder"
	import {
		DRAWING_COLUMN_PX,
		RAIL_INSET,
		ROW_PX,
		cursorAt,
		type DrawingOrientation
	} from "./lineDrawing"

	/** Played dates sharing one point on the rail are moved across it by this much each. */
	const MARK_SPACING_PX = 22

	/**
	 * Where each played date's mark sits: on the rail of the line, at the
	 * date's place on the axis. A date the axis cannot place gets no mark; a
	 * date on a point an earlier played date holds is moved across the rail.
	 */
	export function playedMarks(
		model: LineColumns,
		dates: readonly PlayedDate[],
		line: number | null,
		orientation: DrawingOrientation
	): { n: number; x: number; y: number }[] {
		const column = model.columns.find((c) => c.id === line)?.column
		if (column == null) return []
		const held = new Map<string, number>()
		const marks: { n: number; x: number; y: number }[] = []
		for (const d of dates) {
			const along = cursorAt(model.axis, d.date)
			if (along == null) continue
			const base =
				orientation === "vertical"
					? { x: column * DRAWING_COLUMN_PX + RAIL_INSET, y: along }
					: { x: along, y: column * ROW_PX + RAIL_INSET }
			const key = `${base.x},${base.y}`
			const k = held.get(key) ?? 0
			held.set(key, k + 1)
			marks.push(
				orientation === "vertical"
					? { n: d.n, x: base.x + k * MARK_SPACING_PX, y: base.y }
					: { n: d.n, x: base.x, y: base.y + k * MARK_SPACING_PX }
			)
		}
		return marks
	}
</script>

<script lang="ts">
	/**
	 * Played order, drawn over the lines: the `drawing` part is the numbered
	 * marks and the path through them (a picture, hidden from assistive
	 * technology); the `list` part is the same played dates in words, the
	 * accessible way in. One chosen played date is shared by both.
	 */
	import ListGroupLabel from "$lib/client/components/panels/ListGroupLabel.svelte"
	import {
		formatDate,
		type StoryCalendar
	} from "$lib/shared/lorebooks/storyDate"

	type Props =
		| {
				part: "drawing"
				dates: PlayedDate[]
				chosen: number | null
				onchoose: (n: number) => void
				model: LineColumns
				orientation: DrawingOrientation
				line: number | null
		  }
		| {
				part: "list"
				dates: PlayedDate[]
				chosen: number | null
				onchoose: (n: number) => void
				calendar: StoryCalendar | null
				lineName: string
				total: number
				undated: number
				/** Whether the session's line is placed in the drawing's model. */
				placed: boolean
		  }

	let props: Props = $props()

	const marks = $derived(
		props.part === "drawing"
			? playedMarks(
					props.model,
					props.dates,
					props.line,
					props.orientation
				)
			: []
	)
	const points = $derived(marks.map((m) => `${m.x},${m.y}`).join(" "))

	let rows = $state<HTMLOListElement | null>(null)
	$effect(() => {
		if (props.part !== "list" || props.chosen == null || !rows) return
		const row = rows.querySelector<HTMLElement>(
			`[data-played-n="${props.chosen}"]`
		)
		row?.scrollIntoView?.({ block: "nearest" })
	})

	const messages = (count: number) =>
		count === 1 ? "1 message" : `${count} messages`
</script>

{#if props.part === "drawing"}
	<div
		aria-hidden="true"
		class="pointer-events-none"
		data-testid="played-marks"
	>
		<svg
			class="absolute top-0 left-0"
			width="1"
			height="1"
			style="overflow: visible; pointer-events: none;"
			aria-hidden="true"
		>
			<polyline
				{points}
				style="fill: none; stroke: var(--color-primary-500); stroke-width: 1.5;"
			/>
		</svg>
		{#each marks as mark (mark.n)}
			<button
				type="button"
				tabindex="-1"
				aria-hidden="true"
				data-testid="played-mark"
				data-played-n={mark.n}
				class="nodrag nopan text-meta pointer-events-auto absolute flex size-5 items-center justify-center rounded-full font-mono {props.chosen ===
				mark.n
					? 'preset-filled-primary-500'
					: 'bg-surface-50-950 border-primary-500 text-primary-ink border'}"
				style="left: {mark.x - 10}px; top: {mark.y - 10}px;"
				onclick={() => props.onchoose(mark.n)}
			>
				{mark.n}
			</button>
		{/each}
	</div>
{:else}
	{@const calendar = props.calendar}
	<section
		aria-label="Played order"
		class="flex max-h-48 shrink-0 flex-col gap-1 overflow-y-auto"
		data-testid="played-order-list"
	>
		<ListGroupLabel label="Played order" />
		<p class="text-surface-600-400 px-3 text-xs">
			{#if props.placed}
				Every date this session played, in the order it played them,
				drawn on the line it reads now: {props.lineName}.
			{:else}
				Every date this session played, in the order it played them. The
				line it reads now, {props.lineName}, has nothing dated, so they
				are listed here only.
			{/if}
		</p>
		{#if props.total > props.dates.length}
			<p class="text-surface-600-400 px-3 text-xs">
				The newest {props.dates.length} of {props.total} played dates.
			</p>
		{/if}
		{#if props.undated > 0}
			<p class="text-surface-600-400 px-3 text-xs">
				{props.undated === 1
					? "1 message has no story date and is left out."
					: `${props.undated} messages have no story date and are left out.`}
			</p>
		{/if}
		<ol class="flex flex-col gap-1" bind:this={rows}>
			{#each props.dates as d (d.n)}
				<li>
					<button
						type="button"
						class="hover:preset-tonal focus-visible:outline-primary-500 flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 {props.chosen ===
						d.n
							? 'sidebar-row-active font-semibold'
							: ''}"
						data-testid="played-row"
						data-played-n={d.n}
						aria-current={props.chosen === d.n ? "true" : undefined}
						onclick={() => props.onchoose(d.n)}
					>
						{d.n} · {formatDate(d.date, calendar)}{d.sceneName
							? ` · ${d.sceneName}`
							: ""} · {messages(d.count)}
					</button>
				</li>
			{/each}
		</ol>
	</section>
{/if}
