import { describe, expect, it } from "vitest"
import {
	lineColumns,
	MAX_GAP,
	MIN_GAP,
	type DrawingColumnPointIn,
	type DrawingColumnPresentsIn,
	type DrawingColumnSpanIn,
	type DrawnLine,
	type LineColumns
} from "./lineColumns"
import type { LineBranch } from "./lineReading"
import { compareDates } from "./storyDate"

const fork = (
	id: number,
	from: number | null,
	year: number | null,
	month: number | null = null,
	day: number | null = null
): LineBranch => ({
	id,
	forkedFromBranchId: from,
	forkYear: year,
	forkMonth: month,
	forkDay: day
})

const point = (
	year: number,
	month: number | null = null,
	day: number | null = null,
	kind: DrawingColumnPointIn["kind"] = "history",
	label = "p"
): DrawingColumnPointIn => ({ year, month, day, kind, label })

const byId = (r: LineColumns, id: number | null): DrawnLine =>
	r.columns.find((c) => c.id === id)!

const overlaps = (a: DrawnLine, b: DrawnLine) =>
	a.start < b.end && b.start < a.end

function expectInvariants(r: LineColumns) {
	let bad = 0
	for (const c of r.columns) {
		if (c.start > c.end) bad++
		if (c.id != null && c.column < 1) bad++
		if (c.id == null && c.column !== 0) bad++
	}
	for (let i = 0; i < r.columns.length; i++)
		for (let j = i + 1; j < r.columns.length; j++) {
			const a = r.columns[i]
			const b = r.columns[j]
			if (a.column === b.column && overlaps(a, b)) bad++
		}
	for (const f of r.forks) {
		const child = byId(r, f.childId)
		const from = byId(r, f.fromId)
		if (child.column <= from.column) bad++
		if (f.fromColumn !== from.column || f.toColumn !== child.column) bad++
		if (from.depth >= child.depth) bad++
	}
	expect(bad).toBe(0)
}

function rng(seed: number) {
	let a = seed >>> 0
	return () => {
		a = (a + 0x6d2b79f5) >>> 0
		let t = a
		t = Math.imul(t ^ (t >>> 15), t | 1)
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

function shuffled<T>(items: readonly T[], next: () => number): T[] {
	const out = [...items]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(next() * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

function fixture(count: number, seed: number) {
	const next = rng(seed)
	const lines: LineBranch[] = []
	const spans: DrawingColumnSpanIn[] = []
	const presents: {
		main: DrawingColumnPresentsIn["main"]
		branches: DrawingColumnPresentsIn["branches"][number][]
	} = { main: null, branches: [] }
	const kinds: DrawingColumnPointIn["kind"][] = [
		"history",
		"amendment",
		"version"
	]
	for (let id = 1; id <= count; id++) {
		const from =
			id === 1 || next() < 0.2 ? null : 1 + Math.floor(next() * (id - 1))
		const dated = next() < 0.9
		const month = next() < 0.7 ? 1 + Math.floor(next() * 12) : null
		const day =
			month != null && next() < 0.7 ? 1 + Math.floor(next() * 28) : null
		lines.push(
			fork(
				id,
				from,
				dated ? 1 + Math.floor(next() * 6) : null,
				month,
				day
			)
		)
		if (next() < 0.6) {
			const points: DrawingColumnPointIn[] = []
			const n = 1 + Math.floor(next() * 3)
			for (let k = 0; k < n; k++)
				points.push(
					point(
						1 + Math.floor(next() * 7),
						1 + Math.floor(next() * 12),
						null,
						kinds[Math.floor(next() * 3)],
						"l" + Math.floor(next() * 4)
					)
				)
			spans.push({ id, points })
		}
		if (next() < 0.3)
			presents.branches.push({
				branchId: id,
				present: {
					year: 1 + Math.floor(next() * 7),
					month: 1 + Math.floor(next() * 12)
				}
			})
	}
	spans.push({
		id: null,
		points: [point(1, 1, 1), point(7, 12, 1, "version", "v")]
	})
	presents.main = { year: 7, month: 6, hour: 3 }
	return { lines, spans, presents }
}

describe("lineColumns", () => {
	it("gives a deep-equal result for the same input in any order", () => {
		const { lines, spans, presents } = fixture(25, 7)
		const base = lineColumns(lines, spans, presents, null)
		for (let seed = 1; seed <= 5; seed++) {
			const next = rng(seed)
			const result = lineColumns(
				shuffled(lines, next),
				shuffled(spans, next).map((s) => ({
					id: s.id,
					points: shuffled(s.points, next)
				})),
				{
					main: presents.main,
					branches: shuffled(presents.branches, next)
				},
				null
			)
			expect(result).toEqual(base)
		}
	})

	it("never lets two overlapping spans share a drawing column", () => {
		for (const [n, seed] of [
			[20, 3],
			[20, 11],
			[60, 5]
		]) {
			const { lines, spans, presents } = fixture(n, seed)
			expectInvariants(lineColumns(lines, spans, presents, null))
		}
	})

	it("puts a child beyond its parent at every depth", () => {
		const r = lineColumns(
			[fork(1, null, 2), fork(2, 1, 3), fork(3, 2, 4), fork(4, 3, 5)],
			null,
			null,
			null
		)
		expect(byId(r, 1).column).toBeGreaterThan(0)
		expect(byId(r, 2).column).toBeGreaterThan(byId(r, 1).column)
		expect(byId(r, 3).column).toBeGreaterThan(byId(r, 2).column)
		expect(byId(r, 4).column).toBeGreaterThan(byId(r, 3).column)
		expect(byId(r, 4).depth).toBe(4)
	})

	it("starts a child forked before its parent's first date at its own fork date", () => {
		const r = lineColumns(
			[fork(1, null, 5), fork(2, 1, 3)],
			[{ id: 1, points: [point(6)] }],
			null,
			null
		)
		const parent = byId(r, 1)
		const child = byId(r, 2)
		expect(child.startDate.year).toBe(3)
		expect(parent.startDate.year).toBe(5)
		expect(child.start).toBeLessThan(parent.start)
		expect(child.start).toBeLessThanOrEqual(child.end)
		expect(child.column).toBeGreaterThan(parent.column)
	})

	it("starts a line at its fork and draws a present before the fork there", () => {
		const r = lineColumns(
			[fork(1, null, 5)],
			null,
			{
				main: null,
				branches: [{ branchId: 1, present: { year: 2, month: 3 } }]
			},
			null
		)
		const line = byId(r, 1)
		expect(line.startDate.year).toBe(5)
		expect(line.endDate.year).toBe(5)
		expect(line.present?.date).toEqual({ year: 2, month: 3, day: null })
		expect(line.present?.along).toBe(line.start)
		expect(r.axis.map((t) => t.date.year)).toEqual([5])
	})

	it("drops a point dated before the fork from the child's points", () => {
		const r = lineColumns(
			[fork(1, null, 10)],
			[{ id: 1, points: [point(3), point(12)] }],
			null,
			null
		)
		expect(byId(r, 1).points.map((p) => p.date.year)).toEqual([12])
		expect(byId(r, 1).startDate.year).toBe(10)
	})

	it("treats equal dates as one tick and gives touching spans their own columns", () => {
		const r = lineColumns(
			[
				fork(1, null, 1, 1, 1),
				fork(2, null, 1, 3, 1),
				fork(3, null, 1, 3, 1)
			],
			[{ id: 1, points: [point(1, 3, 1)] }],
			null,
			null
		)
		// Line 1 ends on the date line 2 starts: line 2 takes another column.
		expect(byId(r, 1).column).toBe(1)
		expect(byId(r, 2).column).not.toBe(byId(r, 1).column)
		expect(byId(r, 1).end).toBe(byId(r, 2).start)
		// Lines 2 and 3 start on one date from main: ordered by id.
		expect(r.columns.findIndex((c) => c.id === 2)).toBeLessThan(
			r.columns.findIndex((c) => c.id === 3)
		)
		expect(byId(r, 3).column).toBeGreaterThanOrEqual(1)
		// Two lines starting on one date are never drawn on one spot.
		expect(byId(r, 3).column).not.toBe(byId(r, 2).column)
		expect(r.axis.length).toBe(2)
	})

	it("draws a fork at its fork date and starts the line there, not at its earlier points", () => {
		const r = lineColumns(
			[fork(1, null, 10)],
			[
				{ id: null, points: [point(1), point(20)] },
				{ id: 1, points: [point(3)] }
			],
			null,
			null
		)
		const line = byId(r, 1)
		expect(line.startDate.year).toBe(10)
		const f = r.forks[0]
		expect(f.date.year).toBe(10)
		expect(f.along).toBe(r.axis.find((t) => t.date.year === 10)!.along)
		expect(f.along).toBe(line.start)
	})

	it("anchors a fork dated before its parent's first date to the line that covers it", () => {
		const r = lineColumns(
			[fork(1, null, 10), fork(2, 1, 5)],
			[{ id: null, points: [point(1), point(20)] }],
			null,
			null
		)
		expect(byId(r, 1).startDate.year).toBe(10)
		const f = r.forks.find((x) => x.childId === 2)!
		expect(f.fromId).toBeNull()
		expect(f.fromColumn).toBe(0)
		expect(byId(r, 2).column).toBeGreaterThanOrEqual(1)
	})

	it("breaks a start-date tie by id even when the lines are given reversed", () => {
		const a = lineColumns(
			[fork(9, null, 2), fork(4, null, 2)],
			[
				{ id: null, points: [point(1), point(5)] },
				{ id: 4, points: [point(3)] },
				{ id: 9, points: [point(3)] }
			],
			null,
			null
		)
		expect(a.columns.map((c) => c.id)).toEqual([null, 4, 9])
		expect(byId(a, 4).column).toBe(1)
		expect(byId(a, 9).column).toBe(2)
	})

	it("lists a line with nothing dated and no dated fork as undated", () => {
		const r = lineColumns(
			[fork(1, null, null), fork(2, 1, 4), fork(3, null, null)],
			[{ id: null, points: [point(1), point(3)] }],
			null,
			null
		)
		expect(r.undated).toEqual([3])
		expect(r.columns.some((c) => c.id === 3)).toBe(false)
		expect(r.axis.map((t) => t.date.year)).toEqual([1, 3, 4])
		expect(byId(r, 1).startDate.year).toBe(4)
		expect(r.forks.map((f) => [f.fromId, f.childId])).toEqual([
			[null, 1],
			[1, 2]
		])
	})

	it("places a dateless line over its dated fork, at the fork's date", () => {
		const r = lineColumns([fork(1, null, 2)], null, null, null)
		expect(r.undated).toEqual([])
		expect(byId(r, null).column).toBe(0)
		expect(byId(r, null).startDate).toEqual({ year: 2, month: null, day: null })
		expect(byId(r, null).endDate).toEqual({ year: 2, month: null, day: null })
		expect(byId(r, null).present).toBeNull()
		expect(byId(r, null).points).toEqual([])
		expect(byId(r, 1).column).toBe(1)
		expect(r.forks).toHaveLength(1)
		expect(r.forks[0].fromId).toBeNull()
		expect(r.forks[0].along).toBe(byId(r, null).start)
		expect(r.columnCount).toBe(2)
		expectInvariants(r)
	})

	it("spans a dateless main from the earliest to the latest of three forks", () => {
		const r = lineColumns(
			[fork(1, null, 5), fork(2, null, 2), fork(3, null, 9)],
			null,
			null,
			null
		)
		expect(r.undated).toEqual([])
		expect(byId(r, null).startDate.year).toBe(2)
		expect(byId(r, null).endDate.year).toBe(9)
		expect(byId(r, null).column).toBe(0)
		expect(r.forks.map((f) => f.fromId)).toEqual([null, null, null])
		expectInvariants(r)
	})

	it("places a dateless fork between a dateless main and a dated grandchild", () => {
		const r = lineColumns(
			[fork(1, null, null), fork(2, 1, 7)],
			null,
			null,
			null
		)
		expect(r.undated).toEqual([])
		expect(byId(r, null).startDate.year).toBe(7)
		expect(byId(r, null).endDate.year).toBe(7)
		expect(byId(r, 1).startDate.year).toBe(7)
		expect(byId(r, 1).endDate.year).toBe(7)
		expect(r.forks.map((f) => [f.fromId, f.childId])).toEqual([
			[null, 1],
			[1, 2]
		])
		expectInvariants(r)
	})

	it("leaves no forks and no dates as undated", () => {
		const r = lineColumns([], null, null, null)
		expect(r.undated).toEqual([null])
		expect(r.columns).toEqual([])
	})

	it("leaves a line with its own dates as it is", () => {
		const r = lineColumns(
			[fork(1, null, 2026, 11, 19)],
			[{ id: null, points: [point(2026, 1, 1)] }],
			null,
			null
		)
		expect(r.undated).toEqual([])
		expect(byId(r, null).startDate).toEqual({ year: 2026, month: 1, day: 1 })
		expect(byId(r, null).endDate).toEqual({ year: 2026, month: 1, day: 1 })
		expect(byId(r, null).points).toHaveLength(1)
	})

	it("places nothing for an empty book", () => {
		const r = lineColumns([], null, null, null)
		expect(r).toEqual({
			columns: [],
			axis: [],
			forks: [],
			undated: [null],
			columnCount: 0
		})
	})

	it("runs a 60-line tree quickly and keeps every invariant", () => {
		const { lines, spans, presents } = fixture(60, 42)
		const t0 = performance.now()
		const r = lineColumns(lines, spans, presents, null)
		expect(performance.now() - t0).toBeLessThan(1000)
		expectInvariants(r)
		expect(r.columns.length + r.undated.length).toBe(61)
		for (let i = 1; i < r.axis.length; i++)
			expect(
				compareDates(r.axis[i - 1].date, r.axis[i].date)
			).toBeLessThan(0)
	})

	it("clamps the gap between ticks", () => {
		const axisOf = (a: DrawingColumnPointIn, b: DrawingColumnPointIn) =>
			lineColumns([], [{ id: null, points: [a, b] }], null, null).axis
		const day = axisOf(point(2, 1, 1), point(2, 1, 2))
		expect(day[1].along - day[0].along).toBe(MIN_GAP)
		const years = axisOf(point(2, 1, 1), point(12, 1, 1))
		expect(years[1].along - years[0].along).toBe(MAX_GAP)
		const week = axisOf(point(2, 1, 1), point(2, 1, 8))
		expect(week[1].along - week[0].along).toBeCloseTo(3, 5)
		const partial = axisOf(point(2), point(2, 5))
		expect(partial[0].along).toBe(0)
		expect(partial[1].along).toBe(MAX_GAP)
		expect(partial.map((t) => t.label)).toEqual(["Year 2", "Year 2, Mo. 5"])
	})

	it("hangs a missing parent and a cycle of parents under main", () => {
		const r = lineColumns(
			[fork(1, 99, 2), fork(2, 3, 2), fork(3, 2, 3), fork(4, 3, 4)],
			[{ id: null, points: [point(1)] }],
			null,
			null
		)
		expect(byId(r, 1).parentId).toBeNull()
		expect(byId(r, 1).depth).toBe(1)
		expect(byId(r, 2).parentId).toBeNull()
		expect(byId(r, 3).parentId).toBeNull()
		// Line 4 leads into the cycle: it hangs under 3, which hangs under main.
		expect(byId(r, 4).parentId).toBe(3)
		expect(byId(r, 4).depth).toBe(2)
		expectInvariants(r)
		expect(r.forks.filter((f) => f.fromId === null)).toHaveLength(3)
	})
})

describe("lineColumns extra dates", () => {
	const spans = [{ id: null, points: [point(1), point(5)] }]
	const years = (r: LineColumns) => r.axis.map((t) => t.date.year)

	it("makes an extra date past every line the last tick without moving any end", () => {
		const base = lineColumns([], spans, null, null)
		const r = lineColumns([], spans, null, null, [
			{ year: 9, month: null, day: null }
		])
		expect(years(r)).toEqual([1, 5, 9])
		expect(byId(r, null).end).toBe(byId(base, null).end)
		expect(byId(r, null).endDate.year).toBe(5)
	})

	it("makes an extra date between two ticks a tick between them", () => {
		const r = lineColumns([], spans, null, null, [
			{ year: 3, month: 2, day: 4 }
		])
		expect(years(r)).toEqual([1, 3, 5])
		expect(r.axis[1].date).toEqual({ year: 3, month: 2, day: 4 })
	})

	it("adds nothing for a duplicate of a tick date", () => {
		const base = lineColumns([], spans, null, null)
		const r = lineColumns([], spans, null, null, [
			{ year: 1, month: null, day: null },
			{ year: 5, month: null, day: null }
		])
		expect(r).toEqual(base)
	})

	it("is deep-equal to the call without the argument when there are none", () => {
		const lines = [fork(1, null, 3)]
		const base = lineColumns(lines, spans, null, null)
		expect(lineColumns(lines, spans, null, null, [])).toEqual(base)
		expect(lineColumns(lines, spans, null, null, null)).toEqual(base)
	})

	it("places no line from extra dates alone", () => {
		const r = lineColumns([fork(1, null, null)], null, null, null, [
			{ year: 2, month: null, day: null }
		])
		expect(r.columns).toEqual([])
		expect(r.columnCount).toBe(0)
		expect(r.undated).toEqual([null, 1])
	})
})

describe("lineColumns an empty dated fork", () => {
	it("places a fork that has a fork date and no rows of its own, in column 1 at its fork date", () => {
		const spans: DrawingColumnSpanIn[] = [
			{ id: null, points: [point(2000, 3, 5), point(2000, 9, 20)] }
		]
		const r = lineColumns([fork(1, null, 2000, 9, 20)], spans, null, null)
		expect(r.undated).toEqual([])
		const line = byId(r, 1)
		expect(line.column).toBe(1)
		expect(line.points).toEqual([])
		expect(line.startDate).toEqual({ year: 2000, month: 9, day: 20 })
		expect(r.forks).toHaveLength(1)
		expect(r.forks[0]).toMatchObject({
			fromId: null,
			childId: 1,
			date: { year: 2000, month: 9, day: 20 }
		})
		expectInvariants(r)
	})
})
