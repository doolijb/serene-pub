/**
 * The line drawing's geometry: model to nodes, edges and ticks in both
 * orientations, the row label, the dot merge and the tick thinning.
 *
 * Lines: main (points Year 1, Year 6) <- A (forked Year 3, present Year 5)
 * <- C (forked Year 4); B (forked Year 2) off main.
 */
import { describe, expect, test } from "vitest"
import { lineColumns } from "$lib/shared/lorebooks/lineColumns"
import { formatDate, type StoryDate } from "$lib/shared/lorebooks/storyDate"
import { lineTreeOf, linesOf, type LineNode } from "./lineTree"
import {
	ALONG_PX,
	DRAWING_COLUMN_PX,
	LABEL_GAP,
	LABEL_MAX_PX,
	LABEL_X,
	IN_USE_CHIP_PX,
	NAME_MIN_PX,
	horizontalLabelSpan,
	labelMinRoom,
	type ForkEdgeData,
	OPENING_FLOOR,
	PAD,
	RAIL_INSET,
	ROW_PX,
	TAIL_PX,
	boundsOf,
	cursorAt,
	stickyLabelLeft,
	drawingFits,
	fitPadding,
	focusPointOf,
	fullViewFits,
	lineDrawing,
	localAt,
	MINIMAP_HEIGHT,
	PANEL_MARGIN,
	mergeDots,
	minimapNodeClass,
	openingViewport,
	railTextClass,
	rowLabel,
	thinTicks,
	labelColumns,
	labelRoomAt
} from "./lineDrawing"

describe("the rail and minimap colour by fork depth", () => {
	test("depth picks the family; selected takes the stronger stop", () => {
		expect(railTextClass(0, false)).toBe("text-surface-600-400")
		expect(railTextClass(0, true)).toBe("text-surface-800-200")
		expect(railTextClass(1, false)).toBe("text-secondary-800-200")
		expect(railTextClass(1, true)).toBe("text-secondary-900-100")
		expect(railTextClass(2, false)).toBe("text-tertiary-700-300")
		expect(railTextClass(3, true)).toBe("text-secondary-900-100")
		expect(railTextClass(4, true)).toBe("text-tertiary-900-100")
	})

	test("a minimap node fills with the rail's stop", () => {
		expect(minimapNodeClass(1, false)).toBe(
			"text-secondary-800-200 fill-current!"
		)
	})
})

const spell = (d: StoryDate) => formatDate(d, null)
const year = (y: number) => ({ year: y, month: null, day: null })

const branches = [
	{ id: 1, name: "A", forkedFromBranchId: null, forkYear: 3 },
	{ id: 2, name: "B", forkedFromBranchId: null, forkYear: 2 },
	{ id: 3, name: "C", forkedFromBranchId: 1, forkYear: 4 }
]
const spans = [
	{
		id: null,
		points: [
			{ ...year(1), kind: "history" as const, label: "one" },
			{ ...year(6), kind: "history" as const, label: "six" }
		]
	}
]
const presents = {
	main: null,
	branches: [{ branchId: 1, present: year(5) }]
}
const model = lineColumns(branches, spans, presents, null)
const tree = lineTreeOf({
	branches: branches as never,
	presents: presents as never,
	spans: {
		lines: spans.map((s) => ({
			id: s.id,
			sessions: [],
			pointCount: s.points.length,
			points: s.points.map((p) => ({
				year: p.year,
				month: null,
				day: null,
				kind: p.kind,
				label: p.label
			}))
		}))
	} as never
})
const lines = linesOf(tree)

const draw = (orientation: "vertical" | "horizontal", inUse = null) =>
	lineDrawing(model, { orientation, lines, inUse, spell })
const col = (id: number | null) => model.columns.find((c) => c.id === id)!

describe("lineDrawing nodes", () => {
	for (const orientation of ["vertical", "horizontal"] as const) {
		const vertical = orientation === "vertical"
		test(`${orientation}: one node per placed line, in placement order`, () => {
			const { nodes } = draw(orientation)
			expect(nodes.length).toBe(4)
			expect(nodes.map((n) => n.id)).toEqual(
				model.columns.map((c) => `line:${c.id ?? "main"}`)
			)
			expect(nodes.every((n) => n.type === "line")).toBe(true)
		})

		test(`${orientation}: no node is focusable, selectable, draggable or connectable`, () => {
			const { nodes } = draw(orientation)
			for (const n of nodes) {
				expect(n.focusable).toBe(false)
				expect(n.selectable).toBe(false)
				expect(n.draggable).toBe(false)
				expect(n.connectable).toBe(false)
				expect(n.ariaRole).toBe("presentation")
			}
		})

		test(`${orientation}: positions and sizes follow the model`, () => {
			const { nodes } = draw(orientation)
			for (const drawn of model.columns) {
				const n = nodes.find(
					(x) => x.id === `line:${drawn.id ?? "main"}`
				)!
				const length = (drawn.end - drawn.start) * ALONG_PX
				const box = PAD + length + TAIL_PX + PAD
				const along = drawn.start * ALONG_PX - PAD
				if (vertical) {
					expect(n.position).toEqual({
						x: drawn.column * DRAWING_COLUMN_PX,
						y: along
					})
					expect(n.width).toBe(DRAWING_COLUMN_PX - 24)
					expect(n.height).toBe(box)
				} else {
					expect(n.position).toEqual({
						x: along,
						y: drawn.column * ROW_PX
					})
					expect(n.width).toBe(box)
					expect(n.height).toBe(ROW_PX - 16)
				}
				expect(n.data.length).toBe(length)
				expect(n.data.depth).toBe(drawn.depth)
				expect(n.data.orientation).toBe(orientation)
			}
		})

		test(`${orientation}: points and present are px from the rail's start`, () => {
			const { nodes } = draw(orientation)
			const main = nodes.find((n) => n.id === "line:main")!
			const d = col(null)
			expect(main.data.points).toEqual(
				d.points.map((p) => ({
					offset: (p.along - d.start) * ALONG_PX,
					label: p.label
				}))
			)
			expect(main.data.points[0].offset).toBe(0)
			expect(main.data.present).toBe(null)
			const a = nodes.find((n) => n.id === "line:1")!
			expect(a.data.present).toBe(
				(col(1).present!.along - col(1).start) * ALONG_PX
			)
			expect(a.data.present).toBe(a.data.length)
		})

		test(`${orientation}: a fork edge runs from the parent's rail to the child's start`, () => {
			const { edges } = draw(orientation)
			expect(edges.map((e) => e.id).sort()).toEqual([
				"fork:1",
				"fork:2",
				"fork:3"
			])
			const c = edges.find((e) => e.id === "fork:3")!
			expect(c.type).toBe("fork")
			expect(c.source).toBe("line:1")
			expect(c.target).toBe("line:3")
			expect(c.focusable).toBe(false)
			expect(c.selectable).toBe(false)
			expect(
				edges.every(
					(e) =>
						e.ariaRole === "presentation" &&
						e.domAttributes?.["aria-hidden"] === "true"
				)
			).toBe(true)
			const along = col(3).start * ALONG_PX
			const across = (column: number) =>
				column * (vertical ? DRAWING_COLUMN_PX : ROW_PX) + RAIL_INSET
			if (vertical) {
				expect(c.data!.from).toEqual({
					x: across(col(1).column),
					y: along
				})
				expect(c.data!.to).toEqual({
					x: across(col(3).column),
					y: along
				})
			} else {
				expect(c.data!.from).toEqual({
					x: along,
					y: across(col(1).column)
				})
				expect(c.data!.to).toEqual({
					x: along,
					y: across(col(3).column)
				})
			}
			const toMain = edges.find((e) => e.id === "fork:2")!
			expect(toMain.source).toBe("line:main")
		})

		test(`${orientation}: ticks are the axis in px`, () => {
			const { ticks } = draw(orientation)
			expect(ticks.map((t) => t.at)).toEqual(
				model.axis.map((t) => t.along * ALONG_PX)
			)
			expect(ticks.map((t) => t.label)).toEqual(
				model.axis.map((t) => t.label)
			)
		})
	}

	test("the line in use is marked", () => {
		const { nodes } = draw("vertical", 1 as never)
		expect(nodes.map((n) => n.data.inUse)).toEqual(
			model.columns.map((c) => c.id === 1)
		)
	})
})

describe("rowLabel", () => {
	const line = (over: Partial<LineNode>): LineNode => ({
		type: "line",
		value: "line:1",
		branchId: 1,
		name: "A",
		parentId: null,
		depth: 1,
		forkDate: null,
		present: null,
		sessions: [],
		points: [],
		pointCount: 0,
		children: [],
		...over
	})
	const opts = { inUse: null, timeline: true, spell }
	test("the name alone", () => {
		expect(rowLabel(line({}), opts)).toBe("A")
	})
	test("in use", () => {
		expect(rowLabel(line({}), { ...opts, inUse: 1 })).toBe("A, In use")
	})
	test("present wins over forked", () => {
		const l = line({ forkDate: year(3), present: year(5) })
		expect(rowLabel(l, opts)).toBe(`A, present ${spell(year(5))}`)
		expect(rowLabel(line({ forkDate: year(3) }), opts)).toBe(
			`A, forked ${spell(year(3))}`
		)
	})
	test("no dates without the timeline", () => {
		const l = line({ forkDate: year(3), present: year(5) })
		expect(rowLabel(l, { ...opts, timeline: false })).toBe("A")
	})
	test("sessions, with Untitled session for a blank name", () => {
		const l = line({
			sessions: [
				{ id: 1, name: " Dawn " },
				{ id: 2, name: "  " },
				{ id: 3, name: null }
			]
		})
		expect(rowLabel(l, { ...opts, inUse: 1 })).toBe(
			"A, In use, Your session Dawn reads this line, Your session Untitled session reads this line, Your session Untitled session reads this line"
		)
	})
})

describe("localAt", () => {
	test("vertical", () => {
		expect(localAt({ orientation: "vertical" }, 40)).toEqual({
			x: RAIL_INSET,
			y: PAD + 40
		})
	})
	test("horizontal", () => {
		expect(localAt({ orientation: "horizontal" }, 40)).toEqual({
			x: PAD + 40,
			y: RAIL_INSET
		})
	})
})

describe("mergeDots", () => {
	test("far apart dots stay separate", () => {
		const g = mergeDots([0, 30, 60], 14)
		expect(g.map((x) => x.count)).toEqual([1, 1, 1])
		expect(g.map((x) => x.offset)).toEqual([0, 30, 60])
	})
	test("a cluster of three is one group at the midpoint", () => {
		expect(mergeDots([0, 5, 10, 50], 14)).toEqual([
			{ offset: 5, count: 3, first: 0, last: 2 },
			{ offset: 50, count: 1, first: 3, last: 3 }
		])
	})
	test("a chain longer than the distance splits from the group's first", () => {
		const g = mergeDots([0, 8, 16, 24], 14)
		expect(g).toEqual([
			{ offset: 4, count: 2, first: 0, last: 1 },
			{ offset: 20, count: 2, first: 2, last: 3 }
		])
	})
	test("zoomed out merges more", () => {
		const offsets = [0, 20, 40]
		expect(mergeDots(offsets, 14 / 1).length).toBe(3)
		expect(mergeDots(offsets, 14 / 0.25).length).toBe(1)
	})
	test("nothing gives nothing", () => {
		expect(mergeDots([], 14)).toEqual([])
	})
})

describe("thinTicks", () => {
	test("keeps the first and drops close ones", () => {
		expect(thinTicks([0, 10, 22, 30, 50], 22)).toEqual([0, 2, 4])
	})
	test("is deterministic", () => {
		const a = thinTicks([0, 28, 56, 84], 40)
		expect(a).toEqual([0, 2])
		expect(thinTicks([0, 28, 56, 84], 40)).toEqual(a)
	})
	test("nothing gives nothing", () => {
		expect(thinTicks([], 22)).toEqual([])
	})
	const wide = "Wednesday, 10 June" // 18 chars, about 123 flow px
	test("with labels, a label that would overlap the kept one is dropped", () => {
		expect(thinTicks([0, 60], 22, [wide, wide])).toEqual([0])
	})
	test("with labels, far-apart ticks keep both", () => {
		expect(thinTicks([0, 300], 22, [wide, wide])).toEqual([0, 1])
	})
	test("with labels the oldest tick is kept first", () => {
		expect(thinTicks([0, 60, 400], 22, [wide, wide, wide])).toEqual([0, 2])
	})
	test("with labels it is deterministic, and still honours the minimum distance", () => {
		const a = thinTicks([0, 5, 300], 40, ["a", "b", "c"])
		expect(thinTicks([0, 5, 300], 40, ["a", "b", "c"])).toEqual(a)
		expect(a).toEqual([0, 2])
	})
	test("a wide glyph counts double and a surrogate pair counts once", () => {
		expect(labelColumns("abc")).toBe(3)
		expect(labelColumns("一月")).toBe(4)
		expect(labelColumns("１２")).toBe(4)
		expect(labelColumns("한")).toBe(2)
		expect(labelColumns("\u{20000}")).toBe(2)
		expect(labelColumns("😀")).toBe(1)
		// 5 columns need about 42 px between centres, 10 columns about 76 px.
		const ascii = "abcde"
		const wideGlyphs = "一二三四五"
		expect(thinTicks([0, 60], 22, [ascii, ascii])).toEqual([0, 1])
		expect(thinTicks([0, 60], 22, [wideGlyphs, wideGlyphs])).toEqual([0])
	})
})

describe("label room", () => {
	test("a label stops at the rail of a later column that meets its row, else at the cap", () => {
		const { nodes } = draw("vertical")
		for (const n of nodes) {
			const me = col(n.data.lineId)
			const mine = n.position
			const row = [mine.y, mine.y + (n.height ?? 0)]
			let expected = LABEL_MAX_PX
			for (const other of nodes) {
				const o = col(other.data.lineId)
				if (o.column <= me.column) continue
				if (
					other.position.y > row[1] ||
					other.position.y + (other.height ?? 0) < row[0]
				)
					continue
				expected = Math.min(
					expected,
					other.position.x +
						RAIL_INSET -
						LABEL_GAP -
						(mine.x + LABEL_X)
				)
			}
			expect(labelRoomAt(n.data.labelRooms!, 0, n.height ?? 0)).toBe(
				Math.max(expected, 0)
			)
		}
	})

	test("a line with no neighbour beside it gets the cap, not its node box", () => {
		const lone = lineColumns(
			[{ id: 1, forkedFromBranchId: null, forkYear: 3 } as never],
			null,
			null,
			null
		)
		const { nodes } = lineDrawing(lone, {
			orientation: "vertical",
			lines: [],
			inUse: null,
			spell
		})
		const n = nodes.find((x) => x.data.lineId === 1)!
		expect(n.data.labelRooms).toEqual([{ from: 0, room: LABEL_MAX_PX }])
		expect(LABEL_MAX_PX).toBeGreaterThan(DRAWING_COLUMN_PX - 24)
	})

	test("an occupied neighbour column stops the label at its rail", () => {
		const two = lineColumns(
			[
				{ id: 1, forkedFromBranchId: null, forkYear: 3 } as never,
				{ id: 2, forkedFromBranchId: 1, forkYear: 3 } as never
			],
			[{ id: 1, points: [{ ...year(9), kind: "history", label: "x" }] }],
			null,
			null
		)
		const { nodes } = lineDrawing(two, {
			orientation: "vertical",
			lines: [],
			inUse: null,
			spell
		})
		const a = nodes.find((x) => x.data.lineId === 1)!
		expect(labelRoomAt(a.data.labelRooms!, 0, 20)).toBe(
			DRAWING_COLUMN_PX - LABEL_GAP - LABEL_X + RAIL_INSET
		)
	})

	test("a later-column line that meets the box lower down stops the label too", () => {
		const two = lineColumns(
			[
				{ id: 1, forkedFromBranchId: null, forkYear: 3 } as never,
				{ id: 2, forkedFromBranchId: 1, forkYear: 7 } as never
			],
			[{ id: 1, points: [{ ...year(12), kind: "history", label: "x" }] }],
			null,
			null
		)
		const { nodes } = lineDrawing(two, {
			orientation: "vertical",
			lines: [],
			inUse: null,
			spell
		})
		const a = nodes.find((x) => x.data.lineId === 1)!
		const b = nodes.find((x) => x.data.lineId === 2)!
		expect(b.position.y).toBeGreaterThan(a.position.y + PAD - 4 + 28)
		const capped = DRAWING_COLUMN_PX - LABEL_GAP - LABEL_X + RAIL_INSET
		const rooms = a.data.labelRooms!
		const labelHeight = 20
		const forkTop = b.position.y - a.position.y
		// Where no fork runs beside the name it has the full room; where one does, the capped room.
		expect(labelRoomAt(rooms, 0, labelHeight)).toBe(LABEL_MAX_PX)
		expect(labelRoomAt(rooms, forkTop - labelHeight - 1, labelHeight)).toBe(
			LABEL_MAX_PX
		)
		expect(labelRoomAt(rooms, forkTop + 1, labelHeight)).toBe(capped)
		expect(labelRoomAt(rooms, forkTop - 5, labelHeight)).toBe(capped)
	})

	test("horizontal gives no per-stretch rooms, and no edge positions top to bottom", () => {
		for (const n of draw("horizontal").nodes)
			expect(n.data.labelRooms).toBeNull()
		for (const n of draw("vertical").nodes) expect(n.data.forkXs).toBeNull()
	})
})

describe("openingViewport", () => {
	const padding = fitPadding("vertical")
	const bounds = { x: 0, y: 0, width: 600, height: 400 }

	test("the floor is the smallest text size over the smallest drawn text", () => {
		expect(OPENING_FLOOR).toBe(1)
	})

	test("a drawing that fits opens fitted, never past 1:1, centred", () => {
		const v = openingViewport({
			bounds,
			box: { width: 1600, height: 1000 },
			padding,
			focus: { x: 10, y: 10 }
		})
		expect(v.zoom).toBe(1)
		expect(v.x).toBe(120 + (1600 - 120 - 24 - 600) / 2)
		expect(v.y).toBe(24 + (1000 - 24 - padding.bottom - 400) / 2)
	})

	test("the fit keeps the minimap's corner clear of the drawing", () => {
		for (const orientation of ["vertical", "horizontal"] as const) {
			const p = fitPadding(orientation)
			expect(p.bottom).toBeGreaterThanOrEqual(
				MINIMAP_HEIGHT + PANEL_MARGIN
			)
			const box = { width: 1000, height: 700 }
			const big = { x: 0, y: 0, width: 400, height: 500 }
			const v = openingViewport({
				bounds: big,
				box,
				padding: p,
				focus: null
			})
			const bottom = v.y + big.height * v.zoom
			expect(bottom).toBeLessThanOrEqual(
				box.height - MINIMAP_HEIGHT - PANEL_MARGIN
			)
		}
	})

	test("a drawing that does not fit opens at the floor, centred on the selected present", () => {
		const big = { x: 0, y: 0, width: 4000, height: 3000 }
		const v = openingViewport({
			bounds: big,
			box: { width: 1000, height: 800 },
			padding,
			focus: { x: 1200, y: 900 }
		})
		expect(v.zoom).toBe(OPENING_FLOOR)
		expect(v.x).toBe(500 - 1200 * OPENING_FLOOR)
		expect(v.y).toBe(400 - 900 * OPENING_FLOOR)
	})

	test("nothing selected centres on main's present", () => {
		const { nodes } = draw("vertical")
		const main = focusPointOf(nodes, undefined)!
		expect(focusPointOf(nodes, null)).toEqual(main)
		const mainNode = nodes.find((n) => n.data.lineId === null)!
		expect(main.x).toBe(mainNode.position.x + RAIL_INSET)
		expect(main.y).toBe(
			mainNode.position.y + PAD + (mainNode.data.present ?? 0)
		)
		const a = nodes.find((n) => n.data.lineId === 1)!
		expect(focusPointOf(nodes, 1)).toEqual({
			x: a.position.x + RAIL_INSET,
			y: a.position.y + PAD + a.data.present!
		})
	})

	test("a selected line with no present is focused at its start", () => {
		const b = draw("vertical").nodes.find((n) => n.data.lineId === 2)!
		expect(b.data.present).toBeNull()
		expect(focusPointOf(draw("vertical").nodes, 2)).toEqual({
			x: b.position.x + RAIL_INSET,
			y: b.position.y + PAD
		})
	})

	test("bounds cover every node", () => {
		const { nodes } = draw("vertical")
		const b = boundsOf(nodes)
		for (const n of nodes) {
			expect(n.position.x).toBeGreaterThanOrEqual(b.x)
			expect(n.position.y + (n.height ?? 0)).toBeLessThanOrEqual(
				b.y + b.height
			)
		}
		expect(boundsOf([])).toEqual({ x: 0, y: 0, width: 0, height: 0 })
	})
})

describe("the drawing's one condition", () => {
	test("an 880 window cannot show it; 1000 and 1600 can", () => {
		expect(fullViewFits(880, 16)).toBe(false)
		expect(fullViewFits(1000, 16)).toBe(true)
		expect(fullViewFits(1600, 16)).toBe(true)
	})
	test("the window's decision and the box's are the same function", () => {
		expect(drawingFits(879, 16)).toBe(false)
		expect(drawingFits(880, 16)).toBe(true)
	})
	test("a larger root font size needs a wider window", () => {
		expect(fullViewFits(1000, 20)).toBe(false)
	})
})

describe("cursorAt", () => {
	const axis = [
		{ date: { year: 1 }, along: 0, label: "1" },
		{ date: { year: 3 }, along: 4, label: "3" },
		{ date: { year: 5 }, along: 6, label: "5" }
	]
	test("no date is no cursor", () => {
		expect(cursorAt(axis, null)).toBeNull()
		expect(cursorAt(axis, undefined)).toBeNull()
		expect(cursorAt([], { year: 2 })).toBeNull()
	})
	test("a date on a tick sits on it", () => {
		expect(cursorAt(axis, { year: 3 })).toBe(4 * ALONG_PX)
	})
	test("a date between two ticks sits in proportion", () => {
		expect(cursorAt(axis, { year: 2 })).toBe(2 * ALONG_PX)
		expect(cursorAt(axis, { year: 4 })).toBe(5 * ALONG_PX)
	})
	test("a date before the first tick is no cursor", () => {
		expect(cursorAt(axis, { year: 0 })).toBeNull()
	})
	test("a date after the last tick is no cursor", () => {
		expect(cursorAt(axis, { year: 6 })).toBeNull()
	})
	test("a clock's hour and minute are dropped", () => {
		const clock = { year: 3, hour: 9, minute: 30 }
		expect(cursorAt(axis, clock)).toBe(4 * ALONG_PX)
	})
	// A present is a full clock and reaches the axis typed as a date: a tick can carry a time.
	const clock = (
		c: StoryDate & { hour?: number; minute?: number }
	): StoryDate => c
	const timed = [
		{ date: clock({ year: 1, hour: 9, minute: 30 }), along: 0, label: "1" },
		{ date: { year: 3 }, along: 4, label: "3" },
		{ date: clock({ year: 5, hour: 18, minute: 15 }), along: 6, label: "5" }
	]
	test("a cursor on a timed first tick's day sits on it, with or without a time", () => {
		expect(cursorAt(timed, { year: 1 })).toBe(0)
		expect(cursorAt(timed, clock({ year: 1, hour: 2, minute: 0 }))).toBe(0)
	})
	test("a cursor on a timed last tick's day sits on it, with or without a time", () => {
		expect(cursorAt(timed, { year: 5 })).toBe(6 * ALONG_PX)
		expect(cursorAt(timed, clock({ year: 5, hour: 23, minute: 0 }))).toBe(
			6 * ALONG_PX
		)
	})
	test("a cursor one day before a timed first tick is no cursor", () => {
		expect(cursorAt(timed, { year: 0 })).toBeNull()
	})
})

describe("horizontalLabelSpan", () => {
	const minRoom = labelMinRoom(false)
	test("with no edge crossing the row the label runs to the reach, past its own box", () => {
		expect(
			horizontalLabelSpan({ left: PAD, reach: 900, forks: [], minRoom })
		).toEqual({ left: PAD, room: 900 - PAD })
	})
	test("an edge ahead of the label stops it a gap short", () => {
		expect(
			horizontalLabelSpan({ left: PAD, reach: 900, forks: [300], minRoom })
		).toEqual({ left: PAD, room: 300 - LABEL_GAP - PAD })
	})
	test("an edge too close for the name moves the label past it", () => {
		expect(
			horizontalLabelSpan({ left: PAD, reach: 900, forks: [40], minRoom })
		).toEqual({ left: 40 + LABEL_GAP, room: 900 - 40 - LABEL_GAP })
	})
	test("an in-use line keeps room for its chip", () => {
		expect(labelMinRoom(true)).toBe(NAME_MIN_PX + IN_USE_CHIP_PX)
	})
	test("the drawing gives a row every edge that crosses it, from its parent's row to above its child's", () => {
		const { nodes, edges } = draw("horizontal")
		for (const n of nodes)
			expect(n.data.reach).toBeGreaterThanOrEqual(LABEL_MAX_PX)
		const parent = nodes.find((n) => n.data.lineId === null)!
		for (const e of edges) {
			const at = (e.data as ForkEdgeData).from.x - parent.position.x
			if (e.source === parent.id)
				expect(parent.data.forkXs).toContain(at)
		}
	})
})

describe("stickyLabelLeft", () => {
	const base = { nodeX: 100, boxWidth: 400, labelWidth: 80, zoom: 1 }
	test("a box fully in view keeps the label at PAD", () => {
		expect(stickyLabelLeft({ ...base, viewportX: 0 })).toBe(PAD)
	})
	test("a box partly scrolled off the left pins to the edge", () => {
		// edge at flow x 150, box at 100: 50 in
		expect(stickyLabelLeft({ ...base, viewportX: -150 })).toBe(50)
	})
	test("a box nearly gone keeps the label inside its box", () => {
		expect(stickyLabelLeft({ ...base, viewportX: -480 })).toBe(
			400 - 80 - PAD
		)
	})
	test("a label wider than the room stays at PAD", () => {
		expect(
			stickyLabelLeft({ ...base, labelWidth: 390, viewportX: -300 })
		).toBe(PAD)
	})
	test("zoom scales the edge", () => {
		// edge = 300 / 2 - 100 = 50
		expect(stickyLabelLeft({ ...base, zoom: 2, viewportX: -300 })).toBe(50)
	})
})
