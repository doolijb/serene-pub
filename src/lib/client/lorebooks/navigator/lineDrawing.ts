/**
 * `lineDrawing` — the line navigator's geometry: `lineColumns`' abstract model
 * turned into flow nodes, edges and ruler ticks, in pixels. Pure: no Svelte, no
 * DOM; the flow library is imported for types only.
 *
 * Rules:
 * - One node per placed line, in placement order, so Tab follows the drawing
 *   in date order (top to bottom, or left to right). A node is a box around its rail: the rail starts `PAD` in
 *   from the box's leading edge and `RAIL_INSET` in from its side; the dashed
 *   tail and `PAD` follow the rail's end.
 * - Positions come from the model's `along` (a date's place on the axis)
 *   times `ALONG_PX`, and its drawing column times `DRAWING_COLUMN_PX` (vertical) or
 *   `ROW_PX` (horizontal). Nothing here reads a date; the dates are the
 *   model's. The one exception is `cursorAt`, which places the cursor's date
 *   against the model's axis ticks (ordering by `compareDates` only).
 * - The date cursor (Left to right only) sits at its date's day on the axis:
 *   on a tick's place when the day is a tick's, in proportion between two
 *   ticks, and nowhere (`null`) with no date, no axis, or a date before the
 *   first tick or after the last. A clock's hour and minute are dropped.
 * - A line's name sticks to the drawing's left edge while its box is in view,
 *   kept inside its box, `PAD` from each end (`stickyLabelLeft`).
 * - A fork edge leaves the parent's rail at the fork date and turns into the
 *   child's rail start; its coordinates are in the data, never read from the
 *   node handles.
 * - Dots merge at the drawn scale (`mergeDots`) and ruler labels thin out
 *   (`thinTicks`); the model never merges.
 * - The row label is the line list's row text, joined; the list and the
 *   drawing speak with one voice.
 * - A label truncates only where the next drawn thing is: its room runs from
 *   its start to the rail of the nearest later-column line whose box meets any
 *   part of the label's own box (Top to bottom, where the name slides down it:
 *   the room is given per stretch of the box and read at the label's place,
 *   `labelRoomAt`), or to `LABEL_MAX_PX` when none does. Left to right, a label's row holds
 *   only the fork edges that cross it: the label keeps clear of them and otherwise runs to
 *   `LABEL_MAX_PX` past the drawing's end (`horizontalLabelSpan`).
 * - Left to right, ruler labels also never overlap: ticks are kept oldest
 *   first, each dropped when its estimated label width (plus `LABEL_GAP`)
 *   would touch a kept one. The kept labels never depend on the date cursor;
 *   the cursor's date has its own label. A label's width counts code points,
 *   wide glyphs double.
 * - The opening view never draws text under the style guide's smallest size:
 *   its zoom is at least `OPENING_FLOOR` (the smallest size over the size of
 *   the smallest text the drawing scales). When the whole drawing does not
 *   fit at the floor it opens at the floor, centred on the selected line's
 *   present (main's when none is selected; the line's start without one).
 * - One condition decides whether the drawing can show (`drawingFits`), for
 *   the view's own layout and for the control that offers it
 *   (`fullViewFits`).
 */
import type { Edge, Node } from "@xyflow/svelte"
import type { AxisTick, LineColumns } from "$lib/shared/lorebooks/lineColumns"
import {
	compareDates,
	dateValue,
	dayOnly,
	type StoryDate
} from "$lib/shared/lorebooks/storyDate"
import { lineValueOf, type LineNode as TreeLine } from "./lineTree"

export type DrawingOrientation = "vertical" | "horizontal"

/** px per axis unit (`lineColumns`' MIN_GAP is 1 unit). */
export const ALONG_PX = 28
/** Vertical: px between drawing columns. */
export const DRAWING_COLUMN_PX = 168
/** Horizontal: px between drawing columns. */
export const ROW_PX = 64
/** The rail's distance from the node box's leading edge. */
export const RAIL_INSET = 14
/** Room before a rail's start and after its tail. */
export const PAD = 12
/** The dashed tail. */
export const TAIL_PX = 28
/** Dots closer than this on screen merge. */
export const MERGE_PX = 14
/** Ruler labels closer than this on screen thin out. */
export const TICK_PX = 22

/** Room for a label beyond the next drawn thing's absence. */
export const LABEL_MAX_PX = 320
/** The label's distance from the node box's leading edge (vertical). */
export const LABEL_X = RAIL_INSET + 16
/** Space kept between a label and the rail it stops short of. */
export const LABEL_GAP = 8
/** The least width a name keeps (Left to right) before it is shortened; about a dozen characters. */
export const NAME_MIN_PX = 96
/** The *In use* chip and the gap before it. */
export const IN_USE_CHIP_PX = 64
/** The label's height (the chip is the tallest thing in it). */
export const LABEL_ROW_PX = 28

/** STYLE-GUIDE §3.2's smallest text size, px. */
export const SMALLEST_TEXT_PX = 11
/** The smallest text the drawing scales (the ruler's `text-meta`), px at zoom 1. */
export const DRAWN_TEXT_PX = 11
/** The least zoom the drawing opens at. */
export const OPENING_FLOOR = SMALLEST_TEXT_PX / DRAWN_TEXT_PX
/** The most zoom the drawing opens (or fits) at. */
export const OPENING_CEILING = 1

/** The side column, the gap and the drawing's own least width of the full view. */
export const DRAWING_MIN_PX = 480
export const SIDE_REM = 24
export const GAP_REM = 1

/** The reactive seam: nodes read selection, in-use and zoom through it, so a click never rebuilds them. */
export const DRAWING_CONTEXT_KEY = "serene-pub:line-drawing"

/**
 * The rail's colour by fork depth (main, odd forks, even forks): the weaker light/dark stop for an
 * unselected line, the stronger for the selected one (never opacity). Each stop measures 3:1 or more
 * on the dialog's `surface-100-900` ground in both modes. Whole class strings, for Tailwind to see.
 */
export function railTextClass(depth: number, selected: boolean): string {
	if (depth === 0)
		return selected ? "text-surface-800-200" : "text-surface-600-400"
	if (depth % 2 === 1)
		return selected ? "text-secondary-900-100" : "text-secondary-800-200"
	return selected ? "text-tertiary-900-100" : "text-tertiary-700-300"
}

/** A minimap node's class: the rail's stop as its fill (`!` outranks the flow library's unlayered fill rule). */
export const minimapNodeClass = (depth: number, selected: boolean): string =>
	`${railTextClass(depth, selected)} fill-current!`

export interface LineDrawingContext {
	/** The selected line's id (null is main); undefined when none. */
	readonly selected: number | null | undefined
	readonly inUse: number | null
	readonly zoom: number
	/** The flow viewport's x translate, screen px. */
	readonly viewportX: number
	/** The flow viewport's y translate, screen px. */
	readonly viewportY: number
	onselect(id: number | null): void
}

export interface LineNodeData {
	lineId: number | null
	/** `lineValueOf` */
	value: string
	name: string
	label: string
	depth: number
	inUse: boolean
	orientation: DrawingOrientation
	/** px, end - start */
	length: number
	tail: number
	/** px from the rail's start */
	points: { offset: number; label: string }[]
	/** px from the rail's start */
	present: number | null
	/** Top to bottom: the room per stretch of the box (`labelRoomAt` picks one); null leaves it to the node box (horizontal). */
	labelRooms: LabelRoomStretch[] | null
	/** Left to right: where fork edges cross this row, px from the box's leading edge; null top to bottom. */
	forkXs: number[] | null
	/** Left to right: px from the box's leading edge to the drawing's end; 0 top to bottom. */
	reach: number
	[key: string]: unknown
}

/** From `from` px down the node's box until the next stretch's `from`, the label may fill `room` px before the next drawn thing. */
export interface LabelRoomStretch {
	from: number
	room: number
}

/** The room for a label whose top is `top` px down the box and that is `height` px tall: the least room of the stretches it touches. */
export function labelRoomAt(
	stretches: readonly LabelRoomStretch[],
	top: number,
	height: number
): number {
	let room = LABEL_MAX_PX
	stretches.forEach((s, i) => {
		const to = stretches[i + 1]?.from ?? Infinity
		if (s.from <= top + height && to >= top) room = Math.min(room, s.room)
	})
	return room
}

export interface ForkEdgeData {
	from: { x: number; y: number }
	to: { x: number; y: number }
	orientation: DrawingOrientation
	[key: string]: unknown
}

export interface DrawingTick {
	label: string
	/** px along the axis, in flow coordinates */
	at: number
}

const untitled = (name: string | null) => name?.trim() || "Untitled session"

export function rowLabel(
	line: TreeLine,
	opts: {
		inUse: number | null
		timeline: boolean
		spell: (d: StoryDate) => string
	}
): string {
	const parts: string[] = [line.name]
	if (line.branchId === opts.inUse) parts.push("In use")
	if (opts.timeline && line.present) {
		parts.push(`present ${opts.spell(line.present)}`)
	} else if (opts.timeline && line.forkDate) {
		parts.push(`forked ${opts.spell(line.forkDate)}`)
	}
	for (const s of line.sessions) {
		parts.push(`Your session ${untitled(s.name)} reads this line`)
	}
	return parts.join(", ")
}

export function localAt(
	data: Pick<LineNodeData, "orientation">,
	offset: number
): { x: number; y: number } {
	return data.orientation === "vertical"
		? { x: RAIL_INSET, y: PAD + offset }
		: { x: PAD + offset, y: RAIL_INSET }
}

export function lineDrawing(
	model: LineColumns,
	opts: {
		orientation: DrawingOrientation
		lines: readonly TreeLine[]
		inUse: number | null
		spell: (d: StoryDate) => string
	}
): {
	nodes: Node<LineNodeData, "line">[]
	edges: Edge<ForkEdgeData, "fork">[]
	ticks: DrawingTick[]
} {
	const { orientation } = opts
	const vertical = orientation === "vertical"
	const byId = new Map(opts.lines.map((l) => [l.branchId, l]))
	const across = vertical ? DRAWING_COLUMN_PX : ROW_PX

	const boxes = model.columns.map((drawn) => {
		const length = (drawn.end - drawn.start) * ALONG_PX
		const box = PAD + length + TAIL_PX + PAD
		return {
			column: drawn.column,
			x: drawn.column * across,
			y: drawn.start * ALONG_PX - PAD,
			h: box
		}
	})
	const labelRoomsOf = (i: number): LabelRoomStretch[] | null => {
		if (!vertical) return null
		const me = boxes[i]
		const top = me.y
		const bottom = me.y + me.h
		const later = boxes.filter(
			(o) => o.column > me.column && o.y <= bottom && o.y + o.h >= top
		)
		const cuts = [
			...new Set([
				top,
				bottom,
				...later
					.flatMap((o) => [o.y, o.y + o.h])
					.map((y) => Math.min(Math.max(y, top), bottom))
			])
		].sort((a, b) => a - b)
		const stretches: LabelRoomStretch[] = []
		for (let k = 0; k < cuts.length - 1; k++) {
			let room = LABEL_MAX_PX
			for (const o of later) {
				if (o.y >= cuts[k + 1] || o.y + o.h <= cuts[k]) continue
				room = Math.min(
					room,
					o.x + RAIL_INSET - LABEL_GAP - (me.x + LABEL_X)
				)
			}
			room = Math.max(room, 0)
			if (stretches[stretches.length - 1]?.room !== room)
				stretches.push({ from: cuts[k] - top, room })
		}
		return stretches.length > 0
			? stretches
			: [{ from: 0, room: LABEL_MAX_PX }]
	}

	/** Left to right: where the last box ends along the axis, and `LABEL_MAX_PX` beyond it for a name. */
	const drawingEnd =
		Math.max(
			0,
			...model.columns.map(
				(d) => d.start * ALONG_PX + (d.end - d.start) * ALONG_PX + TAIL_PX + PAD
			)
		) + LABEL_MAX_PX

	const nodes = model.columns.map((drawn, i): Node<LineNodeData, "line"> => {
		const tree = byId.get(drawn.id)
		const length = (drawn.end - drawn.start) * ALONG_PX
		const box = PAD + length + TAIL_PX + PAD
		const along = drawn.start * ALONG_PX - PAD
		const name =
			tree?.name ?? (drawn.id == null ? "Main" : `Line ${drawn.id}`)
		return {
			id: lineValueOf(drawn.id),
			type: "line",
			position: vertical
				? { x: drawn.column * across, y: along }
				: { x: along, y: drawn.column * across },
			width: vertical ? DRAWING_COLUMN_PX - 24 : box,
			height: vertical ? box : ROW_PX - 16,
			focusable: false,
			selectable: false,
			draggable: false,
			connectable: false,
			ariaRole: "presentation",
			domAttributes: { "aria-roledescription": undefined },
			data: {
				lineId: drawn.id,
				value: lineValueOf(drawn.id),
				name,
				label: tree
					? rowLabel(tree, {
							inUse: opts.inUse,
							timeline: true,
							spell: opts.spell
						})
					: name,
				depth: drawn.depth,
				inUse: drawn.id === opts.inUse,
				orientation,
				length,
				tail: TAIL_PX,
				points: drawn.points.map((p) => ({
					offset: (p.along - drawn.start) * ALONG_PX,
					label: p.label
				})),
				present: drawn.present
					? (drawn.present.along - drawn.start) * ALONG_PX
					: null,
				labelRooms: labelRoomsOf(i),
				forkXs: vertical
					? null
					: model.forks
							.filter(
								(f) =>
									f.fromColumn <= drawn.column &&
									drawn.column < f.toColumn
							)
							.map((f) => f.along * ALONG_PX - along),
				reach: vertical ? 0 : drawingEnd - along
			}
		}
	})

	const railAt = (column: number, along: number) =>
		vertical
			? { x: column * across + RAIL_INSET, y: along * ALONG_PX }
			: { x: along * ALONG_PX, y: column * across + RAIL_INSET }

	const edges = model.forks.map(
		(fork): Edge<ForkEdgeData, "fork"> => ({
			id: `fork:${fork.childId}`,
			type: "fork",
			source: lineValueOf(fork.fromId),
			target: lineValueOf(fork.childId),
			focusable: false,
			selectable: false,
			ariaRole: "presentation",
			domAttributes: { "aria-hidden": "true" },
			data: {
				from: railAt(fork.fromColumn, fork.along),
				to: railAt(fork.toColumn, fork.along),
				orientation
			}
		})
	)

	const ticks = model.axis.map((t) => ({
		label: t.label,
		at: t.along * ALONG_PX
	}))

	return { nodes, edges, ticks }
}

export function mergeDots(
	offsets: readonly number[],
	minDistance: number
): { offset: number; count: number; first: number; last: number }[] {
	const groups: {
		offset: number
		count: number
		first: number
		last: number
	}[] = []
	let i = 0
	while (i < offsets.length) {
		let last = i
		while (
			last + 1 < offsets.length &&
			offsets[last + 1] - offsets[i] < minDistance
		)
			last++
		groups.push({
			offset: (offsets[i] + offsets[last]) / 2,
			count: last - i + 1,
			first: i,
			last
		})
		i = last + 1
	}
	return groups
}

/** A monospace character's width over its font size. */
const MONO_CHAR_EM = 0.62

/**
 * A label's width in monospace columns: one per code point, two for a wide glyph. Wide is East Asian
 * Wide or Fullwidth: Hangul Jamo 1100-115F, CJK radicals to Yi 2E80-A4CF (less 303F), Hangul syllables
 * AC00-D7A3, compatibility ideographs F900-FAFF, vertical forms and CJK compatibility FE30-FE6F,
 * fullwidth forms FF00-FF60 and FFE0-FFE6, and the supplementary ideographic planes 20000-3FFFD.
 */
export function labelColumns(label: string): number {
	let columns = 0
	for (const ch of label) {
		const c = ch.codePointAt(0) ?? 0
		const wide =
			(c >= 0x1100 && c <= 0x115f) ||
			(c >= 0x2e80 && c <= 0xa4cf && c !== 0x303f) ||
			(c >= 0xac00 && c <= 0xd7a3) ||
			(c >= 0xf900 && c <= 0xfaff) ||
			(c >= 0xfe30 && c <= 0xfe6f) ||
			(c >= 0xff00 && c <= 0xff60) ||
			(c >= 0xffe0 && c <= 0xffe6) ||
			(c >= 0x20000 && c <= 0x3fffd)
		columns += wide ? 2 : 1
	}
	return columns
}

/**
 * Which ruler ticks keep their label, as indices in `offsets` order. Without `labels`, a tick is kept
 * when it is `minDistance` or more past the last kept one. With `labels` (Left to right, where each
 * label is centred on its tick), two kept labels' centres are also at least half the two estimated
 * widths plus `LABEL_GAP` apart; ticks are taken oldest first, each dropped (never shortened) when
 * it does not clear every kept label. The result never depends on the date cursor.
 */
export function thinTicks(
	offsets: readonly number[],
	minDistance: number,
	labels?: readonly string[]
): number[] {
	if (labels) {
		const width = (i: number) =>
			labelColumns(labels[i] ?? "") * DRAWN_TEXT_PX * MONO_CHAR_EM
		const keep: number[] = []
		for (let i = 0; i < offsets.length; i++) {
			const clear = keep.every(
				(k) =>
					Math.abs(offsets[i] - offsets[k]) >=
					Math.max(minDistance, (width(i) + width(k)) / 2 + LABEL_GAP)
			)
			if (clear) keep.push(i)
		}
		return keep.sort((a, b) => a - b)
	}
	const kept: number[] = []
	for (let i = 0; i < offsets.length; i++) {
		if (
			kept.length === 0 ||
			offsets[i] - offsets[kept[kept.length - 1]] >= minDistance
		)
			kept.push(i)
	}
	return kept
}

export interface FitPadding {
	top: number
	right: number
	bottom: number
	left: number
}

/** The minimap's box and the flow panel's margin around it (bottom right). */
export const MINIMAP_WIDTH = 140
export const MINIMAP_HEIGHT = 100
export const PANEL_MARGIN = 15

/**
 * The fit leaves room for the ruler's labels, which sit outside the nodes,
 * and keeps the bottom strip the minimap and the controls occupy clear of
 * content.
 */
export function fitPadding(orientation: DrawingOrientation): FitPadding {
	const bottom = 24 + MINIMAP_HEIGHT + PANEL_MARGIN
	return orientation === "vertical"
		? { top: 24, right: 24, bottom, left: 120 }
		: { top: 40, right: 24, bottom, left: 24 }
}

export interface Bounds {
	x: number
	y: number
	width: number
	height: number
}

export function boundsOf(nodes: readonly Node<LineNodeData, "line">[]): Bounds {
	if (nodes.length === 0) return { x: 0, y: 0, width: 0, height: 0 }
	let x1 = Infinity
	let y1 = Infinity
	let x2 = -Infinity
	let y2 = -Infinity
	for (const n of nodes) {
		x1 = Math.min(x1, n.position.x)
		y1 = Math.min(y1, n.position.y)
		x2 = Math.max(x2, n.position.x + (n.width ?? 0))
		y2 = Math.max(y2, n.position.y + (n.height ?? 0))
	}
	return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 }
}

/** The selected line's present, in flow coordinates: main's when none is selected or drawn; the line's start when it has no present. */
export function focusPointOf(
	nodes: readonly Node<LineNodeData, "line">[],
	selected: number | null | undefined
): { x: number; y: number } | null {
	const node =
		nodes.find((n) => n.data.lineId === (selected ?? null)) ??
		nodes.find((n) => n.data.lineId === null) ??
		nodes[0]
	if (!node) return null
	const local = localAt(node.data, node.data.present ?? 0)
	return { x: node.position.x + local.x, y: node.position.y + local.y }
}

/**
 * The view the drawing opens at. The whole drawing when it fits at no less
 * than `OPENING_FLOOR` (zoom at most `OPENING_CEILING`); else the floor,
 * centred on `focus` (the box's middle on it).
 */
export function openingViewport(o: {
	bounds: Bounds
	box: { width: number; height: number }
	padding: FitPadding
	focus: { x: number; y: number } | null
}): { x: number; y: number; zoom: number } {
	const { bounds, box, padding } = o
	const room = {
		width: Math.max(box.width - padding.left - padding.right, 1),
		height: Math.max(box.height - padding.top - padding.bottom, 1)
	}
	const fit = Math.min(
		bounds.width > 0 ? room.width / bounds.width : Infinity,
		bounds.height > 0 ? room.height / bounds.height : Infinity
	)
	if (fit >= OPENING_FLOOR || !o.focus) {
		const zoom = Math.min(
			Math.max(
				Number.isFinite(fit) ? fit : OPENING_CEILING,
				OPENING_FLOOR
			),
			OPENING_CEILING
		)
		return {
			zoom,
			x:
				padding.left +
				(room.width - bounds.width * zoom) / 2 -
				bounds.x * zoom,
			y:
				padding.top +
				(room.height - bounds.height * zoom) / 2 -
				bounds.y * zoom
		}
	}
	return {
		zoom: OPENING_FLOOR,
		x: box.width / 2 - o.focus.x * OPENING_FLOOR,
		y: box.height / 2 - o.focus.y * OPENING_FLOOR
	}
}

/** Whether a box this wide holds the full view's side column, the gap and the drawing's least width. */
export function drawingFits(boxWidth: number, rem: number): boolean {
	return boxWidth >= (SIDE_REM + GAP_REM) * rem + DRAWING_MIN_PX
}

/**
 * The full view's box width predicted from the window's: the dialog's
 * positioner pads 1rem each side, the card pads 1.5rem each side and stops at
 * `max-w-7xl` (80rem, padding included).
 */
export function fullViewWidth(windowWidth: number, rem: number): number {
	return Math.min(windowWidth - 2 * rem, 80 * rem) - 3 * rem
}

/** Whether the picker's full view can show its drawing at this window width. */
export function fullViewFits(windowWidth: number, rem: number): boolean {
	return drawingFits(fullViewWidth(windowWidth, rem), rem)
}

/**
 * Where the date cursor sits, px along the axis in flow coordinates (as `DrawingTick.at`); null when
 * there is no cursor. Rules: no date or an empty axis is null; the cursor reads the date's day (a
 * clock's hour and minute are dropped, from the ticks' dates too, so every comparison is day against day); order is `compareDates` only; before the first tick or after
 * the last is null; on a tick is that tick's place; between two ticks it is in proportion by
 * `dateValue`, and the earlier tick's place when that span is not positive.
 */
export function cursorAt(
	axis: readonly AxisTick[],
	date: StoryDate | null | undefined
): number | null {
	if (!date || axis.length === 0) return null
	const d = dayOnly(date)
	const first = axis[0]
	const last = axis[axis.length - 1]
	if (
		compareDates(d, dayOnly(first.date)) < 0 ||
		compareDates(d, dayOnly(last.date)) > 0
	)
		return null
	for (let i = 0; i < axis.length; i++) {
		const c = compareDates(d, dayOnly(axis[i].date))
		if (c === 0) return axis[i].along * ALONG_PX
		if (c < 0) {
			const a = axis[i - 1]
			const b = axis[i]
			const span = dateValue(b.date) - dateValue(a.date)
			if (!(span > 0)) return a.along * ALONG_PX
			const along =
				a.along +
				((b.along - a.along) * (dateValue(d) - dateValue(a.date))) /
					span
			return along * ALONG_PX
		}
	}
	return null
}

/**
 * Where a label starts and how wide it may be (Left to right). The label sits under its own rail in
 * its own row, which holds nothing else, so only a fork edge can meet it: an edge runs down the
 * drawing at its fork date through every row from its parent's to just above its child's. The label
 * keeps `LABEL_GAP` clear of each edge (`forks`, px from the box's leading edge) and runs to
 * `reach`, the drawing's end, so a name is never cut by its own box. From the sticky start `left`
 * it takes the first clear stretch that holds `minRoom` (the name's least width plus, for a line in
 * use, its chip); when none does, the widest stretch.
 */
export function horizontalLabelSpan(p: {
	left: number
	reach: number
	forks: readonly number[]
	minRoom: number
}): { left: number; room: number } {
	const forks = [...p.forks].sort((a, b) => a - b)
	const stretches = [-Infinity, ...forks.map((f) => f + LABEL_GAP)].map(
		(from, i) => ({ from, to: i < forks.length ? forks[i] - LABEL_GAP : p.reach })
	)
	const fits = stretches
		.map((s) => {
			const left = Math.max(p.left, s.from)
			return { left, room: s.to - left }
		})
		.filter((s) => s.room > 0)
	return (
		fits.find((s) => s.room >= p.minRoom) ??
		fits.sort((a, b) => b.room - a.room)[0] ?? { left: p.left, room: p.minRoom }
	)
}

/** The least room a name keeps beside its rail (Left to right): the name's minimum and, in use, the chip. */
export const labelMinRoom = (inUse: boolean): number =>
	NAME_MIN_PX + (inUse ? IN_USE_CHIP_PX : 0)

/**
 * Where a line's name starts inside its box (Left to right): at the drawing's left edge while the
 * box is in view, kept inside the box, `PAD` from each end; `PAD` when the room is smaller than the
 * name. All lengths are flow px; `viewportX` is screen px. Top to bottom the same rule runs down the
 * box with the y values (the viewport's y, the node's y, the box's height, the name's height).
 */
export function stickyLabelLeft(p: {
	viewportX: number
	zoom: number
	nodeX: number
	boxWidth: number
	labelWidth: number
}): number {
	const edge = -p.viewportX / (p.zoom || 1) - p.nodeX
	const upper = p.boxWidth - p.labelWidth - PAD
	if (upper < PAD) return PAD
	return Math.min(Math.max(edge, PAD), upper)
}
