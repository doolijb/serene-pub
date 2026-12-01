import { describe, expect, test } from "vitest"
import {
	chainValuesTo,
	filterLineTree,
	lineTreeOf,
	pointsAsRead,
	undatedLines,
	type LineNode
} from "./lineTree"

const branch = (
	id: number,
	name: string,
	from: number | null,
	forkYear: number | null
): Sockets.Amendments.Branch => ({
	id,
	lorebookId: 1,
	name,
	forkedFromBranchId: from,
	forkYear,
	forkMonth: null,
	forkDay: null
})
const point = (year: number, label = `p${year}`) => ({
	year,
	month: null,
	day: null,
	kind: "history" as const,
	label
})
const spansOf = (
	lines: { id: number | null; points: Sockets.Lorebooks.LineSpans.Point[] }[]
): Sockets.Lorebooks.LineSpans.Response => ({
	lorebookId: 1,
	lines: lines.map((l) => ({
		...l,
		pointCount: l.points.length,
		sessions: []
	}))
})

/** The tree as text: `line` / `@point` per child, nested by parentheses. */
const shape = (node: LineNode): string =>
	`${node.name}(${node.children
		.map((c) => (c.type === "point" ? `@${c.label}` : shape(c)))
		.join(",")})`

const BRANCHES = [
	branch(1, "A", null, 3),
	branch(2, "B", 1, 5),
	branch(3, "C", null, null),
	branch(4, "D", null, 3)
]
const SPANS = spansOf([
	{ id: null, points: [point(2), point(3, "p3main"), point(5)] },
	{ id: 1, points: [point(4)] }
])

describe("lineTreeOf", () => {
	test("is the same tree for the same input in any order", () => {
		const a = lineTreeOf({
			branches: BRANCHES,
			presents: null,
			spans: SPANS
		})
		const reversed = lineTreeOf({
			branches: [...BRANCHES].reverse(),
			presents: null,
			spans: { ...SPANS, lines: [...SPANS.lines].reverse() }
		})
		const shuffled = lineTreeOf({
			branches: [BRANCHES[2], BRANCHES[0], BRANCHES[3], BRANCHES[1]],
			presents: null,
			spans: SPANS
		})
		expect(JSON.stringify(reversed)).toBe(JSON.stringify(a))
		expect(JSON.stringify(shuffled)).toBe(JSON.stringify(a))
	})

	test("merges points and forks by date: a point before a fork at the same date, undated forks last", () => {
		const root = lineTreeOf({
			branches: BRANCHES,
			presents: null,
			spans: SPANS
		})
		expect(shape(root)).toBe("Main(@p2,@p3main,A(@p4,B()),D(),@p5,C())")
	})

	test("a branch whose parent is missing hangs under main", () => {
		const root = lineTreeOf({
			branches: [branch(1, "A", 99, 3)],
			presents: null,
			spans: null
		})
		expect(shape(root)).toBe("Main(A())")
	})

	test("a cycle of parents hangs under main and ends", () => {
		const root = lineTreeOf({
			branches: [
				branch(1, "A", 2, 3),
				branch(2, "B", 1, 4),
				branch(3, "C", 1, 5)
			],
			presents: null,
			spans: null
		})
		expect(shape(root)).toBe("Main(A(C()),B())")
	})

	test("carries depth, fork date, present and a point's value", () => {
		const root = lineTreeOf({
			branches: BRANCHES,
			presents: {
				main: { year: 6 },
				branches: [{ branchId: 2, present: { year: 7 } }]
			} as never,
			spans: SPANS
		})
		const a = root.children.find(
			(c) => c.type === "line" && c.name === "A"
		) as LineNode
		const b = a.children.find((c) => c.type === "line") as LineNode
		expect(root.value).toBe("line:main")
		expect([a.depth, b.depth]).toEqual([1, 2])
		expect(b.forkDate?.year).toBe(5)
		expect(root.present?.year).toBe(6)
		expect(b.present?.year).toBe(7)
		expect(root.points[0].value).toBe("point:main:2-_-_")
	})
})

describe("chainValuesTo", () => {
	test("is the lines from main down to the line", () => {
		const root = lineTreeOf({
			branches: BRANCHES,
			presents: null,
			spans: null
		})
		expect(chainValuesTo(root, 2)).toEqual([
			"line:main",
			"line:1",
			"line:2"
		])
		expect(chainValuesTo(root, null)).toEqual(["line:main"])
		expect(chainValuesTo(root, 99)).toEqual(["line:main"])
	})
})

describe("pointsAsRead", () => {
	const root = lineTreeOf({
		branches: BRANCHES,
		presents: null,
		spans: SPANS
	})
	const years = (id: number | null) =>
		pointsAsRead(root, BRANCHES, id).map((d) => d.year)

	test("main reads its own points", () => {
		expect(years(null)).toEqual([2, 3, 5])
	})
	test("a branch forked at Year 3 sees main's Year 2 point, not Year 5", () => {
		expect(years(1)).toEqual([2, 3, 4])
	})
	test("a grandchild takes the earlier cut", () => {
		expect(years(2)).toEqual([2, 3, 4])
	})
	test("an undated fork keeps following main", () => {
		expect(years(3)).toEqual([2, 3, 5])
	})
	test("one entry per distinct date", () => {
		const twice = lineTreeOf({
			branches: [branch(1, "A", null, 9)],
			presents: null,
			spans: spansOf([
				{ id: null, points: [point(2)] },
				{ id: 1, points: [point(2)] }
			])
		})
		expect(pointsAsRead(twice, [branch(1, "A", null, 9)], 1).length).toBe(1)
	})
})

describe("filterLineTree", () => {
	const root = lineTreeOf({ branches: BRANCHES, presents: null, spans: null })

	test("an empty query is the whole tree", () => {
		const r = filterLineTree(root, "  ")
		expect([r.matched, r.total]).toEqual([5, 5])
		expect(r.root === root).toBe(true)
	})
	test("keeps matches and their ancestors, counting lines", () => {
		const r = filterLineTree(root, "b")
		expect(shape(r.root!)).toBe("Main(A(B()))")
		expect([r.matched, r.total]).toEqual([1, 5])
	})
	test("is case-insensitive and may match nothing", () => {
		expect(filterLineTree(root, "c").matched).toBe(1)
		const none = filterLineTree(root, "zzz")
		expect([none.root === null, none.matched]).toEqual([true, 0])
	})
})

describe("undatedLines", () => {
	const root = lineTreeOf({ branches: BRANCHES, presents: null, spans: SPANS })

	test("names each line's parent, main none, and keeps the order given", () => {
		const got = undatedLines([3, 2, null, 99], root).map((u) => [
			u.line.name,
			u.parentName
		])
		expect(got).toEqual([
			["C", "Main"],
			["B", "A"],
			["Main", null]
		])
	})
})
