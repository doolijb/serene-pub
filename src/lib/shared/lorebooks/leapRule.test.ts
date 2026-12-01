import { describe, expect, test } from "vitest"
import {
	MAX_LEAP_ROWS,
	leapRowProblems,
	leapRowsOf,
	leapRuleOfRows,
	leapRuleWords
} from "./leapRule"

describe("rows and rule", () => {
	test("rows of a rule, 0 to 3", () => {
		expect(leapRowsOf(null)).toEqual([])
		expect(leapRowsOf(undefined)).toEqual([])
		expect(leapRowsOf({ every: 4, month: 2 })).toEqual([4])
		expect(leapRowsOf({ every: 4, month: 2, skipEvery: 100 })).toEqual([4, 100])
		expect(
			leapRowsOf({ every: 4, month: 2, skipEvery: 100, keepEvery: 400 })
		).toEqual([4, 100, 400])
	})

	test("the rule of rows keeps the key order and leaves absent keys out", () => {
		expect(leapRuleOfRows([], 2)).toBeNull()
		expect(JSON.stringify(leapRuleOfRows([4], 2))).toBe('{"every":4,"month":2}')
		expect(JSON.stringify(leapRuleOfRows([4, 100], 2))).toBe(
			'{"every":4,"month":2,"skipEvery":100}'
		)
		expect(JSON.stringify(leapRuleOfRows([4, 100, 400], 2))).toBe(
			'{"every":4,"month":2,"skipEvery":100,"keepEvery":400}'
		)
	})

	test("an emptied row is written as 0", () => {
		expect(leapRuleOfRows([null], 1)).toEqual({ every: 0, month: 1 })
		expect(leapRuleOfRows([4, null, null], 1)).toEqual({
			every: 4,
			month: 1,
			skipEvery: 0,
			keepEvery: 0
		})
	})

	test("eight rows at most", () => {
		expect(MAX_LEAP_ROWS).toBe(8)
	})

	test("rows from the fourth go into more, in key order", () => {
		expect(JSON.stringify(leapRuleOfRows([4, 100, 400, 2000], 2))).toBe(
			'{"every":4,"month":2,"skipEvery":100,"keepEvery":400,"more":[2000]}'
		)
		expect(JSON.stringify(leapRuleOfRows([4, 100, 400, 2000, 4000], 2))).toBe(
			'{"every":4,"month":2,"skipEvery":100,"keepEvery":400,"more":[2000,4000]}'
		)
		const eight = [1, 2, 4, 8, 16, 32, 64, 128]
		const rule = leapRuleOfRows(eight, 1)!
		expect(rule.more).toEqual([8, 16, 32, 64, 128])
		expect(leapRowsOf(rule)).toEqual(eight)
	})

	test("rows of a five-level rule; more is read only after keepEvery", () => {
		expect(
			leapRowsOf({ every: 4, month: 2, skipEvery: 100, keepEvery: 400, more: [2000, 4000] })
		).toEqual([4, 100, 400, 2000, 4000])
		expect(leapRowsOf({ every: 4, month: 2, skipEvery: 100, more: [2000] })).toEqual([4, 100])
	})

	test("an emptied row 5 is written as 0", () => {
		expect(leapRuleOfRows([4, 100, 400, 2000, null], 1)).toEqual({
			every: 4,
			month: 1,
			skipEvery: 100,
			keepEvery: 400,
			more: [2000, 0]
		})
	})
})

describe("problems", () => {
	test("row 0 must be a whole number, 1 or more", () => {
		const said = "A leap rule needs a whole number of years, 1 or more."
		expect(leapRowProblems([null])).toEqual([said])
		expect(leapRowProblems([0])).toEqual([said])
		expect(leapRowProblems([1.5])).toEqual([said])
		expect(leapRowProblems([4])).toEqual([null])
	})

	test("a later row must be a multiple of the one before", () => {
		expect(leapRowProblems([4, 150])).toEqual([null, "This must be a multiple of 4."])
		expect(leapRowProblems([4, 100, 250])).toEqual([
			null,
			null,
			"This must be a multiple of 100."
		])
		expect(leapRowProblems([4, null])).toEqual([null, "This must be a multiple of 4."])
	})

	test("equal levels are accepted", () => {
		expect(leapRowProblems([4, 4, 4])).toEqual([null, null, null])
	})

	test("a row under an invalid row gets no problem of its own", () => {
		expect(leapRowProblems([null, 3, 7])).toEqual([
			"A leap rule needs a whole number of years, 1 or more.",
			null,
			null
		])
		expect(leapRowProblems([4, 150, 7])).toEqual([
			null,
			"This must be a multiple of 4.",
			null
		])
	})
})

const FEB = [{ name: "January" }, { name: "February" }]

describe("words", () => {
	test("one, two and three rows", () => {
		expect(leapRuleWords({ every: 4, month: 2 }, FEB)).toBe(
			"A leap day in February every 4 years."
		)
		expect(leapRuleWords({ every: 4, month: 2, skipEvery: 100 }, FEB)).toBe(
			"A leap day in February every 4 years, except every 100 years."
		)
		expect(
			leapRuleWords({ every: 4, month: 2, skipEvery: 100, keepEvery: 400 }, FEB)
		).toBe(
			"A leap day in February every 4 years, except every 100 years, unless the year is also a 400th."
		)
	})

	test("five levels alternate except and unless", () => {
		expect(
			leapRuleWords(
				{ every: 4, month: 2, skipEvery: 100, keepEvery: 400, more: [2000, 4000] },
				FEB
			)
		).toBe(
			"A leap day in February every 4 years, except every 100 years, unless the year is also a 400th, except every 2000 years, unless the year is also a 4000th."
		)
	})

	test("an unnamed month is called by its number", () => {
		expect(leapRuleWords({ every: 4, month: 2 }, [{ name: "A" }, { name: "" }])).toBe(
			"A leap day in Month 2 every 4 years."
		)
	})

	test("1 reads every year", () => {
		expect(leapRuleWords({ every: 1, month: 1 }, [{ name: "Frost" }])).toBe(
			"A leap day in Frost every year."
		)
	})

	test("ordinals", () => {
		const th = (n: number) =>
			leapRuleWords({ every: 1, month: 1, skipEvery: 1, keepEvery: n }, [{ name: "M" }]).split(
				"also a "
			)[1]
		const got = [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 400].map(th)
		expect(got).toEqual([
			"1st.",
			"2nd.",
			"3rd.",
			"4th.",
			"11th.",
			"12th.",
			"13th.",
			"21st.",
			"22nd.",
			"23rd.",
			"101st.",
			"111th.",
			"400th."
		])
	})
})
