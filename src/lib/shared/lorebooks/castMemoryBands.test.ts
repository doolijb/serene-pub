/**
 * `castMemoryBands` and `dateAtAlong`: a cast member's Memory as the line
 * navigator draws it, in lines and story dates only.
 *
 * Lines: main <- A (id 1, forked at Year 3) <- B (id 2, forked at Year 5),
 * and C (id 3), a fork with no fork date.
 */
import { describe, expect, test } from "vitest"
import { castMemoryBands, dateAtAlong } from "./castMemoryBands"
import type { CastMemory } from "./castMemory"
import type { LineBranch } from "./lineReading"
import type { AxisTick } from "./lineColumns"
import type { StoryDate } from "./storyDate"

const d = (
	year: number,
	month: number | null = null,
	day: number | null = null
): StoryDate => ({ year, month, day })

const LINES: LineBranch[] = [
	{ id: 1, forkedFromBranchId: null, forkYear: 3 },
	{ id: 2, forkedFromBranchId: 1, forkYear: 5 },
	{ id: 3, forkedFromBranchId: null }
]
const NONE: CastMemory = { remembersAsOf: null, nothingBefore: null }

describe("castMemoryBands", () => {
	test("ordinary: no Memory, the band runs to the reading's present and the body is there", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 1, present: d(6) },
			NONE
		)
		expect(out.band).toEqual([
			{ lineId: null, from: null, to: d(3) },
			{ lineId: 1, from: d(3), to: d(6) }
		])
		expect(out.end).toEqual({ lineId: 1, date: d(6) })
		expect(out.body).toEqual({ lineId: 1, date: d(6) })
		expect(out.travelled).toBe(false)
		expect(out.nothingBefore).toBeNull()
		expect(out.parts).toEqual({
			remembersAsOf: null,
			nothingBefore: null,
			here: d(6)
		})
	})

	test("a fork of a fork: three stretches, main first, each to the cut", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 2, present: d(8) },
			NONE
		)
		expect(out.band).toEqual([
			{ lineId: null, from: null, to: d(3) },
			{ lineId: 1, from: d(3), to: d(5) },
			{ lineId: 2, from: d(5), to: d(8) }
		])
	})

	test("Remembers as of on another line: the band runs along that line's chain, travelled", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: null, present: d(6) },
			{ remembersAsOf: { branchId: 2, date: d(7) }, nothingBefore: null }
		)
		expect(out.band.map((s) => s.lineId)).toEqual([null, 1, 2])
		expect(out.end).toEqual({ lineId: 2, date: d(7) })
		expect(out.body).toEqual({ lineId: null, date: d(6) })
		expect(out.travelled).toBe(true)
	})

	test("Remembers as of on the same line, another day: travelled", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: null, present: d(6) },
			{ remembersAsOf: { branchId: null, date: d(4) }, nothingBefore: null }
		)
		expect(out.band).toEqual([{ lineId: null, from: null, to: d(4) }])
		expect(out.travelled).toBe(true)
	})

	test("the same day with a time of day on the present is not travelled: days", () => {
		const present = { ...d(6, 1, 2), hour: 9, minute: 30 }
		const out = castMemoryBands(
			LINES,
			{ branchId: null, present },
			{
				remembersAsOf: { branchId: null, date: d(6, 1, 2) },
				nothingBefore: null
			}
		)
		expect(out.travelled).toBe(false)
		expect(out.body).toEqual({ lineId: null, date: d(6, 1, 2) })
	})

	test("a date past the line's present is kept as it is in end and parts", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 1, present: d(6) },
			{ remembersAsOf: { branchId: 1, date: d(9) }, nothingBefore: null }
		)
		expect(out.end).toEqual({ lineId: 1, date: d(9) })
		expect(out.parts.remembersAsOf).toEqual({ lineId: 1, date: d(9) })
		expect(out.band[out.band.length - 1]).toEqual({
			lineId: 1,
			from: d(3),
			to: d(9)
		})
		expect(out.travelled).toBe(true)
	})

	test("Nothing before later than a fork date leaves main's stretch out; the fork's starts at it", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 1, present: d(6) },
			{ remembersAsOf: null, nothingBefore: d(4) }
		)
		expect(out.band).toEqual([{ lineId: 1, from: d(4), to: d(6) }])
		expect(out.nothingBefore).toEqual(d(4))
	})

	test("Nothing before inside main's stretch starts main's stretch there", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 1, present: d(6) },
			{ remembersAsOf: null, nothingBefore: d(2) }
		)
		expect(out.band).toEqual([
			{ lineId: null, from: d(2), to: d(3) },
			{ lineId: 1, from: d(3), to: d(6) }
		])
	})

	test("an undated reading line with no Memory has no band, no body and no end", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 1, present: null },
			NONE
		)
		expect(out.band).toEqual([])
		expect(out.end).toBeNull()
		expect(out.body).toBeNull()
		expect(out.travelled).toBe(false)
	})

	test("a fork with no fork date: its stretch starts at null and the parent's ends at the end date", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: 3, present: d(6) },
			NONE
		)
		expect(out.band).toEqual([
			{ lineId: null, from: null, to: d(6) },
			{ lineId: 3, from: null, to: d(6) }
		])
	})

	test("a Memory on a deleted line reads on main with its date kept", () => {
		const out = castMemoryBands(
			LINES,
			{ branchId: null, present: d(5) },
			{ remembersAsOf: { branchId: 99, date: d(4) }, nothingBefore: null }
		)
		expect(out.end).toEqual({ lineId: null, date: d(4) })
		expect(out.band).toEqual([{ lineId: null, from: null, to: d(4) }])
		expect(out.parts.remembersAsOf).toEqual({ lineId: null, date: d(4) })
	})

	test("is deterministic and carries no pixel or orientation field", () => {
		const reading = { branchId: 2, present: d(8) }
		const memory: CastMemory = {
			remembersAsOf: { branchId: 1, date: d(4) },
			nothingBefore: d(2)
		}
		const a = castMemoryBands(LINES, reading, memory)
		const b = castMemoryBands(LINES, reading, memory)
		expect(a).toEqual(b)
		expect(Object.keys(a).sort()).toEqual([
			"band",
			"body",
			"end",
			"nothingBefore",
			"parts",
			"travelled"
		])
		const json = JSON.stringify(a)
		for (const word of ["x", "y", "px", "orientation", "along", "column"])
			expect(json.includes(`"${word}"`)).toBe(false)
	})
})

describe("dateAtAlong", () => {
	const axis: AxisTick[] = [
		{ date: d(2, 1, 1), along: 1, label: "a" },
		{ date: d(2, 1, 3), along: 3, label: "b" },
		{ date: d(4), along: 6, label: "c" }
	]

	test("on a tick is that tick's day", () => {
		expect(dateAtAlong(axis, 3)).toEqual(d(2, 1, 3))
		expect(dateAtAlong(axis, 1)).toEqual(d(2, 1, 1))
	})

	test("between two ticks is the day between them", () => {
		expect(dateAtAlong(axis, 2)).toEqual(d(2, 1, 2))
	})

	test("before the first and after the last is that tick's day", () => {
		expect(dateAtAlong(axis, -5)).toEqual(d(2, 1, 1))
		expect(dateAtAlong(axis, 99)).toEqual(d(4))
	})

	test("an empty axis is none", () => {
		expect(dateAtAlong([], 2)).toBeNull()
	})

	test("a place a float's noise short of a tick returns a day", () => {
		const at = dateAtAlong(axis, 5.999999999999989)!
		expect(at.year).toBeLessThanOrEqual(4)
	})

	test("rounding never leaves the two ticks", () => {
		for (let along = 3; along < 6; along += 0.05) {
			const at = dateAtAlong(axis, along)!
			expect(at.year * 10000 + (at.month ?? 0) * 100 + (at.day ?? 0))
				.toBeGreaterThanOrEqual(20103)
			expect(at.year).toBeLessThanOrEqual(4)
		}
	})
})
