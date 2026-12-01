<script lang="ts" module>
	import type { LineColumns, DrawnLine } from "$lib/shared/lorebooks/lineColumns"
	import type { MemoryBands } from "$lib/shared/lorebooks/castMemoryBands"
	import {
		compareDates,
		dayOnly,
		type StoryDate
	} from "$lib/shared/lorebooks/storyDate"
	import {
		ALONG_PX,
		DRAWING_COLUMN_PX,
		RAIL_INSET,
		ROW_PX,
		cursorAt,
		type DrawingOrientation
	} from "./lineDrawing"

	export interface MemoryPoint {
		x: number
		y: number
	}

	/**
	 * Where a cast member's memory band, *Nothing before* bar and body sit: each
	 * stretch's two ends on the line's rail (a line the drawing does not place
	 * is skipped), the date placed by the axis and held inside the line's own
	 * drawn span. `offset` moves the whole band across the rails so members'
	 * bands never sit on one another.
	 */
	export function memoryBandGeometry(
		model: LineColumns,
		bands: MemoryBands,
		orientation: DrawingOrientation,
		offset: number
	): {
		points: MemoryPoint[]
		end: MemoryPoint | null
		bar: MemoryPoint | null
		body: MemoryPoint | null
	} {
		const vertical = orientation === "vertical"
		const size = vertical ? DRAWING_COLUMN_PX : ROW_PX
		const lineAt = (id: number | null): DrawnLine | undefined =>
			model.columns.find((c) => c.id === id)
		const alongOn = (line: DrawnLine, date: StoryDate | null): number => {
			const start = line.start * ALONG_PX
			const end = line.end * ALONG_PX
			if (!date) return start
			const day = dayOnly(date)
			if (compareDates(day, dayOnly(line.startDate)) <= 0) return start
			if (compareDates(day, dayOnly(line.endDate)) >= 0) return end
			const placed = cursorAt(model.axis, day)
			return placed == null ? start : Math.min(end, Math.max(start, placed))
		}
		const at = (line: DrawnLine, along: number): MemoryPoint =>
			vertical
				? { x: line.column * size + RAIL_INSET + offset, y: along }
				: { x: along, y: line.column * size + RAIL_INSET + offset }

		const points: MemoryPoint[] = []
		for (const stretch of bands.band) {
			const line = lineAt(stretch.lineId)
			if (!line) continue
			points.push(at(line, alongOn(line, stretch.from)))
			points.push(at(line, alongOn(line, stretch.to)))
		}
		const bodyLine = bands.body ? lineAt(bands.body.lineId) : undefined
		return {
			points,
			end: points.length > 0 ? points[points.length - 1] : null,
			bar: bands.nothingBefore && points.length > 0 ? points[0] : null,
			body:
				bands.body && bodyLine
					? at(bodyLine, alongOn(bodyLine, bands.body.date))
					: null
		}
	}

	const RING_PX = 18
	const HEAD_PX = 7

	/** The dashed arrow from the band's end to the ring's edge, with its head; none when the two are too close to draw one. */
	export function memoryArrow(
		from: MemoryPoint,
		to: MemoryPoint
	): {
		x1: number
		y1: number
		x2: number
		y2: number
		head: string
	} | null {
		const dx = to.x - from.x
		const dy = to.y - from.y
		const length = Math.hypot(dx, dy)
		const reach = length - RING_PX / 2
		if (!(reach > HEAD_PX)) return null
		const ux = dx / length
		const uy = dy / length
		const tip = { x: from.x + ux * reach, y: from.y + uy * reach }
		const base = { x: tip.x - ux * HEAD_PX, y: tip.y - uy * HEAD_PX }
		const wing = HEAD_PX / 2
		return {
			x1: from.x,
			y1: from.y,
			x2: base.x,
			y2: base.y,
			head: `${tip.x},${tip.y} ${base.x - uy * wing},${base.y + ux * wing} ${base.x + uy * wing},${base.y - ux * wing}`
		}
	}
</script>

<script lang="ts">
	/**
	 * Cast members' **Memory** over the lines: the `drawing` part is each
	 * member's memory band (a thick line along the lines they remember), the
	 * *Nothing before* bar across its start, the ring where their body is and
	 * the dashed arrow that joins the band's end to it when they differ; the
	 * `list` part is the same in one sentence per member, the accessible way in.
	 * The opened member's two handles move *Remembers as of* and *Nothing before*.
	 * One chosen member is shared by both parts. Nothing here toasts.
	 */
	import { getContext } from "svelte"
	import ListGroupLabel from "$lib/client/components/panels/ListGroupLabel.svelte"
	import InlineError from "$lib/client/components/InlineError.svelte"
	import {
		castMemoryBands,
		dateAtAlong,
		type MemoryDrawing,
		type MemoryMember
	} from "$lib/shared/lorebooks/castMemoryBands"
	import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
	import type { LineBranch } from "$lib/shared/lorebooks/lineReading"
	import {
		formatDate,
		type StoryCalendar
	} from "$lib/shared/lorebooks/storyDate"
	import { DRAWING_CONTEXT_KEY, type LineDrawingContext } from "./lineDrawing"

	type Props =
		| {
				part: "drawing"
				model: LineColumns
				orientation: DrawingOrientation
				branches: readonly LineBranch[]
				drawing: MemoryDrawing
				/** Cast ids drawn: the opened member always first, then each other member toggled on. */
				drawn: readonly number[]
				chosen: number | null
				onchoose: (castId: number) => void
				calendar: StoryCalendar | null
				lineName: (id: number | null) => string
				/** Saves the opened member's Memory from a handle; resolves true when saved, false when refused. Absent: no handles. */
				onsave?: (part: Partial<CastMemory>) => Promise<boolean>
		  }
		| {
				part: "list"
				branches: readonly LineBranch[]
				drawing: MemoryDrawing
				calendar: StoryCalendar | null
				lineName: (id: number | null) => string
				/** The per-member toggles show only where the drawing is. */
				toggles?: boolean
				drawn?: readonly number[]
				ontoggle?: (castId: number) => void
				chosen?: number | null
				onchoose?: (castId: number) => void
				/** The last refusal of a handle save, shown under the rows. */
				refusal?: string | null
		  }

	let props: Props = $props()

	const drawingContext = getContext<LineDrawingContext | undefined>(
		DRAWING_CONTEXT_KEY
	)
	const zoom = () => drawingContext?.zoom || 1

	const BAND_PX = 6
	const BAND_CHOSEN_PX = 8
	const BAR_PX = 14
	const SNAP_PX = 8
	const OPENED_COLOUR = "var(--color-primary-500)"
	const OTHER_COLOUR =
		"light-dark(var(--color-surface-700), var(--color-surface-300))"

	/** The opened member's unsaved handle move; the band is drawn with it applied. */
	let draft = $state<Partial<CastMemory> | null>(null)
	let saving = false

	const vertical = $derived(
		props.part === "drawing" && props.orientation === "vertical"
	)

	const members = $derived.by(() => {
		// The drawing's data leaves a moment before the drawing does.
		if (props.part !== "drawing" || !props.drawing) return []
		const p = props
		const all: readonly MemoryMember[] = [
			p.drawing.opened,
			...p.drawing.others
		]
		return p.drawn.flatMap((castId, index) => {
			const member = all.find((m) => m.castId === castId)
			if (!member) return []
			const opened = castId === p.drawing.opened.castId
			const memory: CastMemory =
				opened && draft ? { ...member.memory, ...draft } : member.memory
			const bands = castMemoryBands(p.branches, p.drawing.reading, memory)
			const offset = -(8 + index * 10)
			// A move that leaves no stretch (the end before Nothing before) still
			// has a place on its line, so its handle stays where it can be moved back.
			const placed = (date: StoryDate) =>
				bands.end
					? memoryBandGeometry(
							p.model,
							{
								...bands,
								band: [
									{ lineId: bands.end.lineId, from: null, to: date }
								],
								nothingBefore: null
							},
							p.orientation,
							offset
						).end
					: null
			const geo = memoryBandGeometry(p.model, bands, p.orientation, offset)
			return [
				{
					castId,
					name: member.name,
					opened,
					bands,
					offset,
					geo,
					handleEnd:
						geo.end ?? (bands.end ? placed(bands.end.date) : null),
					handleBar:
						geo.bar ??
						(bands.nothingBefore ? placed(bands.nothingBefore) : null)
				}
			]
		})
	})
	const openedMember = $derived(members.find((m) => m.opened) ?? null)
	const colourOf = (opened: boolean) =>
		opened ? OPENED_COLOUR : OTHER_COLOUR

	const dayKey = (d: StoryDate) => {
		const x = dayOnly(d)
		return `${x.year}-${x.month ?? "_"}-${x.day ?? "_"}`
	}

	/** The opened member's end and bar as saved, for "did the value change". */
	function saved() {
		if (props.part !== "drawing" || !props.drawing) return null
		return castMemoryBands(
			props.branches,
			props.drawing.reading,
			props.drawing.opened.memory
		)
	}
	function changed(part: Partial<CastMemory>): boolean {
		const was = saved()
		if (!was) return false
		if (part.remembersAsOf) {
			const to = part.remembersAsOf
			return !(
				was.end &&
				was.end.lineId === to.branchId &&
				dayKey(was.end.date) === dayKey(to.date)
			)
		}
		if (part.nothingBefore)
			return !(
				was.nothingBefore &&
				dayKey(was.nothingBefore) === dayKey(part.nothingBefore)
			)
		return false
	}

	async function commit() {
		if (props.part !== "drawing" || !props.onsave || !draft || saving) return
		const part = draft
		if (!changed(part)) {
			draft = null
			return
		}
		saving = true
		try {
			await props.onsave(part)
		} finally {
			saving = false
			draft = null
		}
	}

	function tickDate(from: StoryDate, direction: -1 | 1): StoryDate | null {
		if (props.part !== "drawing") return null
		const day = dayOnly(from)
		const ticks = props.model.axis.map((t) => dayOnly(t.date))
		if (direction < 0)
			return (
				[...ticks].reverse().find((t) => compareDates(t, day) < 0) ?? null
			)
		return ticks.find((t) => compareDates(t, day) > 0) ?? null
	}

	function neighbourLine(
		lineId: number | null,
		direction: -1 | 1
	): number | null | undefined {
		if (props.part !== "drawing") return undefined
		const here = props.model.columns.find((c) => c.id === lineId)
		if (!here) return undefined
		const beyond = props.model.columns
			.filter((c) =>
				direction < 0 ? c.column < here.column : c.column > here.column
			)
			.sort((a, b) =>
				direction < 0 ? b.column - a.column : a.column - b.column
			)
		return beyond.length > 0 ? beyond[0].id : undefined
	}

	function setEnd(lineId: number | null, date: StoryDate) {
		draft = { remembersAsOf: { branchId: lineId, date } }
	}
	function setBar(date: StoryDate) {
		draft = { nothingBefore: date }
	}

	function onkey(kind: "end" | "bar", event: KeyboardEvent) {
		const m = openedMember
		if (props.part !== "drawing" || !m) return
		if (event.key === "Escape") {
			if (!draft) return
			draft = null
			event.stopPropagation()
			event.preventDefault()
			return
		}
		if (event.key === "Enter") {
			event.preventDefault()
			void commit()
			return
		}
		const earlier = vertical ? "ArrowUp" : "ArrowLeft"
		const later = vertical ? "ArrowDown" : "ArrowRight"
		const lower = vertical ? "ArrowLeft" : "ArrowUp"
		const higher = vertical ? "ArrowRight" : "ArrowDown"
		const current =
			kind === "end" ? (m.bands.end?.date ?? null) : m.bands.nothingBefore
		if (!current) return
		if (event.key === earlier || event.key === later) {
			event.preventDefault()
			const next = tickDate(current, event.key === earlier ? -1 : 1)
			if (!next) return
			if (kind === "bar") setBar(next)
			else if (m.bands.end) setEnd(m.bands.end.lineId, next)
			return
		}
		if (kind === "end" && (event.key === lower || event.key === higher)) {
			event.preventDefault()
			if (!m.bands.end) return
			const next = neighbourLine(
				m.bands.end.lineId,
				event.key === lower ? -1 : 1
			)
			if (next !== undefined) setEnd(next, m.bands.end.date)
		}
	}

	interface Drag {
		kind: "end" | "bar"
		startX: number
		startY: number
		along: number
		across: number
		offset: number
		/** The stored date lies past the line's drawing, so the handle is held at its end. */
		held: boolean
		/** The pointer has travelled past the threshold: only then does a drag begin. */
		active: boolean
	}
	let drag: Drag | null = null

	function down(kind: "end" | "bar", event: PointerEvent) {
		const m = openedMember
		const point = m ? (kind === "end" ? m.handleEnd : m.handleBar) : null
		if (!m || !point || props.part !== "drawing") return
		;(event.currentTarget as HTMLElement).setPointerCapture?.(
			event.pointerId
		)
		const stored = m.bands.end
		const endLine = stored
			? props.model.columns.find((c) => c.id === stored.lineId)
			: undefined
		drag = {
			kind,
			startX: event.clientX,
			startY: event.clientY,
			along: vertical ? point.y : point.x,
			across: vertical ? point.x : point.y,
			offset: m.offset,
			held:
				kind === "end" &&
				!!stored &&
				!!endLine &&
				compareDates(dayOnly(stored.date), dayOnly(endLine.endDate)) > 0,
			active: false
		}
	}

	function move(event: PointerEvent) {
		if (!drag || props.part !== "drawing") return
		if (!drag.active) {
			const rawX = event.clientX - drag.startX
			const rawY = event.clientY - drag.startY
			if (Math.hypot(rawX, rawY) <= SNAP_PX) return
			// A handle held at the end moves only when the pointer goes inward.
			if (drag.held && (vertical ? -rawY : -rawX) <= SNAP_PX) return
			drag.active = true
		}
		const z = zoom()
		const dx = (event.clientX - drag.startX) / z
		const dy = (event.clientY - drag.startY) / z
		const alongPx = drag.along + (vertical ? dy : dx)
		const acrossPx = drag.across + (vertical ? dx : dy)
		const axis = props.model.axis
		const near = axis.find(
			(t) => Math.abs(t.along * ALONG_PX - alongPx) * z <= SNAP_PX
		)
		const date = near ? dayOnly(near.date) : dateAtAlong(axis, alongPx / ALONG_PX)
		if (!date) return
		if (drag.kind === "bar") {
			setBar(date)
			return
		}
		const size = vertical ? DRAWING_COLUMN_PX : ROW_PX
		let best: { id: number | null; gap: number } | null = null
		for (const c of props.model.columns) {
			const gap = Math.abs(acrossPx - (c.column * size + RAIL_INSET + drag.offset))
			if (!best || gap < best.gap) best = { id: c.id, gap }
		}
		const lineId = best ? best.id : (openedMember?.bands.end?.lineId ?? null)
		setEnd(lineId, date)
	}

	function up() {
		if (!drag) return
		const moved = drag.active
		drag = null
		if (moved) void commit()
	}

	/** An unsaved move never outlives the handle's focus. */
	function blur() {
		if (drag?.active) return
		draft = null
	}

	/** The 1-based index of the latest tick at or before the date, for the slider's value. */
	function tickIndex(date: StoryDate | null): number {
		if (props.part !== "drawing" || !date) return 1
		let found = 0
		props.model.axis.forEach((t, i) => {
			if (compareDates(dayOnly(t.date), dayOnly(date)) <= 0) found = i
		})
		return found + 1
	}

	// List part.
	const rows = $derived.by(() => {
		if (props.part !== "list") return []
		const p = props
		return [p.drawing.opened, ...p.drawing.others].map((m) => {
			const parts = castMemoryBands(p.branches, p.drawing.reading, m.memory)
				.parts
			let words = m.name
			if (parts.remembersAsOf)
				words += ` · remembers ${p.lineName(parts.remembersAsOf.lineId)} as of ${formatDate(parts.remembersAsOf.date, p.calendar)}`
			else if (parts.here) words += " · remembers up to here"
			else words += " · remembers as the lorebook reads"
			if (parts.nothingBefore)
				words += ` · nothing before ${formatDate(parts.nothingBefore, p.calendar)}`
			if (parts.here)
				words += ` · here on ${formatDate(parts.here, p.calendar)}`
			return { castId: m.castId, name: m.name, words }
		})
	})
	const here = $derived(
		props.part === "list" && props.drawing.reading.present
			? dayOnly(props.drawing.reading.present)
			: null
	)
</script>

{#if props.part === "drawing"}
	<div
		aria-hidden="true"
		class="pointer-events-none"
		data-testid="memory-bands"
	>
		<svg
			class="absolute top-0 left-0"
			width="1"
			height="1"
			style="overflow: visible; pointer-events: none;"
			aria-hidden="true"
		>
			{#each members as m (m.castId)}
				{@const colour = colourOf(m.opened)}
				{@const arrow =
					m.bands.travelled && m.geo.end && m.geo.body
						? memoryArrow(m.geo.end, m.geo.body)
						: null}
				<g data-testid="memory-band" data-cast-id={m.castId}>
					<polyline
						points={m.geo.points.map((p) => `${p.x},${p.y}`).join(" ")}
						data-cast-id={m.castId}
						style="fill: none; stroke: {colour}; stroke-width: {props.chosen ===
						m.castId
							? BAND_CHOSEN_PX
							: BAND_PX}; stroke-linejoin: round; stroke-linecap: round;"
					/>
					{#if m.geo.bar}
						<line
							data-testid="memory-bar"
							data-cast-id={m.castId}
							x1={vertical ? m.geo.bar.x - BAR_PX / 2 : m.geo.bar.x}
							x2={vertical ? m.geo.bar.x + BAR_PX / 2 : m.geo.bar.x}
							y1={vertical ? m.geo.bar.y : m.geo.bar.y - BAR_PX / 2}
							y2={vertical ? m.geo.bar.y : m.geo.bar.y + BAR_PX / 2}
							style="stroke: {colour}; stroke-width: 3;"
						/>
					{/if}
					{#if m.geo.body}
						<circle
							data-testid="memory-ring"
							data-cast-id={m.castId}
							cx={m.geo.body.x}
							cy={m.geo.body.y}
							r={RING_PX / 2}
							style="fill: none; stroke: {colour}; stroke-width: 2;"
						/>
					{/if}
					{#if arrow}
						<g data-testid="memory-arrow" data-cast-id={m.castId}>
							<line
								x1={arrow.x1}
								y1={arrow.y1}
								x2={arrow.x2}
								y2={arrow.y2}
								style="stroke: {colour}; stroke-width: 1.5; stroke-dasharray: 4 3;"
							/>
							<polygon points={arrow.head} style="fill: {colour};" />
						</g>
					{/if}
				</g>
			{/each}
		</svg>
		{#each members as m (m.castId)}
			{#if m.geo.end}
				<button
					type="button"
					tabindex="-1"
					aria-hidden="true"
					data-testid="memory-label"
					data-cast-id={m.castId}
					class="nodrag nopan text-meta bg-surface-50-950 pointer-events-auto absolute rounded-sm border px-1 whitespace-nowrap {props.chosen ===
					m.castId
						? 'font-semibold'
						: ''}"
					style="left: {m.geo.end.x + 10}px; top: {m.geo.end.y -
						9}px; border-color: {colourOf(m.opened)};"
					onclick={() => props.onchoose(m.castId)}
				>
					{m.name}
				</button>
			{/if}
		{/each}
	</div>
	{#if props.onsave && openedMember}
		{@const pe = props}
		{#if openedMember.handleEnd && openedMember.bands.end}
			{@const end = openedMember.handleEnd}
			{@const at = openedMember.bands.end}
			<div
				role="slider"
				tabindex="0"
				data-testid="memory-handle-end"
				aria-label="Remembers as of"
				aria-valuemin={1}
				aria-valuemax={Math.max(1, pe.model.axis.length)}
				aria-valuenow={tickIndex(at.date)}
				aria-valuetext="{formatDate(at.date, pe.calendar)} on {pe.lineName(
					at.lineId
				)}"
				class="nodrag nopan focus-visible:outline-primary-500 pointer-events-auto absolute flex size-6 cursor-grab touch-none items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
				style="left: {end.x - 12}px; top: {end.y - 12}px;"
				data-memory-draft={draft ? "" : undefined}
				onblur={blur}
				onkeydown={(e) => onkey("end", e)}
				onpointerdown={(e) => down("end", e)}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
			>
				<span
					class="border-primary-500 bg-surface-50-950 size-3 rounded-full border-2"
					aria-hidden="true"
				></span>
			</div>
		{/if}
		{#if openedMember.handleBar && openedMember.bands.nothingBefore}
			{@const bar = openedMember.handleBar}
			{@const at = openedMember.bands.nothingBefore}
			<div
				role="slider"
				tabindex="0"
				data-testid="memory-handle-bar"
				aria-label="Nothing before"
				aria-valuemin={1}
				aria-valuemax={Math.max(1, pe.model.axis.length)}
				aria-valuenow={tickIndex(at)}
				aria-valuetext={formatDate(at, pe.calendar)}
				class="nodrag nopan focus-visible:outline-primary-500 pointer-events-auto absolute flex size-6 cursor-grab touch-none items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2"
				style="left: {bar.x - 12}px; top: {bar.y - 12}px;"
				data-memory-draft={draft ? "" : undefined}
				onblur={blur}
				onkeydown={(e) => onkey("bar", e)}
				onpointerdown={(e) => down("bar", e)}
				onpointermove={move}
				onpointerup={up}
				onpointercancel={up}
			>
				<span
					class="bg-primary-500 h-1 w-4 rounded-full {vertical
						? ''
						: 'rotate-90'}"
					aria-hidden="true"
				></span>
			</div>
		{/if}
	{/if}
{:else}
	{@const p = props}
	<!-- 🚧 Copy on this view is provisional. -->
	<section
		aria-label="Memory"
		class="flex shrink-0 flex-col gap-1"
		data-testid="memory-drawing-list"
	>
		<ListGroupLabel label="Memory" />
		<p class="text-surface-600-400 px-3 text-xs">
			{#if here}
				Here is the present of {p.lineName(p.drawing.reading.branchId)}: {formatDate(
					here,
					p.calendar
				)}. A band is what a character remembers; the ring is where they
				are.
			{:else}
				{p.lineName(p.drawing.reading.branchId)} has nothing dated, so no
				ring is drawn.
			{/if}
		</p>
		{#each rows as row (row.castId)}
			{@const isOpened = row.castId === p.drawing.opened.castId}
			<div class="flex items-center gap-1">
				<button
					type="button"
					class="hover:preset-tonal focus-visible:outline-primary-500 flex min-h-11 min-w-0 flex-1 items-center rounded-md px-3 py-1 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 {p.chosen ===
					row.castId
						? 'sidebar-row-active font-semibold'
						: ''}"
					data-testid="memory-row"
					data-cast-id={row.castId}
					aria-current={p.chosen === row.castId ? "true" : undefined}
					onclick={() => p.onchoose?.(row.castId)}
				>
					{row.words}
				</button>
				{#if p.toggles && !isOpened}
					{@const on = p.drawn?.includes(row.castId) ?? false}
					<button
						type="button"
						class="btn btn-sm min-h-11 shrink-0 {on
							? 'preset-pressed'
							: 'preset-tonal-surface'}"
						data-testid="memory-toggle"
						data-cast-id={row.castId}
						aria-pressed={on}
						aria-label="Draw {row.name} on the lines"
						onclick={() => p.ontoggle?.(row.castId)}
					>
						Draw
					</button>
				{/if}
			</div>
		{/each}
		{#if p.refusal}
			<InlineError class="px-3" data-testid="memory-drawing-refusal">
				{p.refusal}
			</InlineError>
		{/if}
	</section>
{/if}
