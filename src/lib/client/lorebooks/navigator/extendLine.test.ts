import { describe, expect, it } from "vitest"
import { extendLine, extendWords } from "./extendLine"

const y = (
	year: number,
	month: number | null = null,
	day: number | null = null
) => ({
	year,
	month,
	day
})

describe("extendLine", () => {
	it("moves main's present forward", () => {
		const r = extendLine({
			line: null,
			present: y(900),
			first: y(1),
			calendar: null,
			date: y(901)
		})
		expect(r.kind).toBe("forward")
	})

	it("moves a fork's present forward", () => {
		const r = extendLine({
			line: 4,
			present: y(10, 2, 3),
			first: null,
			calendar: null,
			date: y(10, 2, 4)
		})
		expect(r.kind).toBe("forward")
	})

	it("starts a day before main's first dated point", () => {
		const r = extendLine({
			line: null,
			present: y(900),
			first: y(5),
			calendar: null,
			date: y(2)
		})
		expect(r.kind).toBe("backward")
	})

	it("never extends a fork backwards", () => {
		const r = extendLine({
			line: 4,
			present: y(10),
			first: y(5),
			calendar: null,
			date: y(1)
		})
		expect(r.kind).toBe("none")
		expect(r.reason).toBe(
			"A fork extends only forwards: pick a date after Year 10."
		)
	})

	it("does nothing on the present's own day, even when the present has a time", () => {
		const r = extendLine({
			line: null,
			present: { year: 3, month: 2, day: 1, hour: 14, minute: 5 } as any,
			first: y(1),
			calendar: null,
			date: y(3, 2, 1)
		})
		expect(r.kind).toBe("none")
		expect(r.reason).toBe(
			"Year 3, Mo. 2, Day 1 is already this line's present."
		)
	})

	it("does nothing inside main's span", () => {
		const r = extendLine({
			line: null,
			present: y(900),
			first: y(1),
			calendar: null,
			date: y(450)
		})
		expect(r.kind).toBe("none")
		expect(r.reason).toBe(
			"Year 450 is already inside this line, between Year 1 and Year 900."
		)
	})

	it("names main's first day as such, even for a timed date on it", () => {
		for (const [date, spelled] of [
			[y(1, 2, 3), "Year 1, Mo. 2, Day 3"],
			[
				{ year: 1, month: 2, day: 3, hour: 9, minute: 0 } as any,
				"Year 1, Mo. 2, Day 3, 09:00"
			]
		] as const) {
			const r = extendLine({
				line: null,
				present: y(900),
				first: y(1, 2, 3),
				calendar: null,
				date
			})
			expect(r.kind).toBe("none")
			expect(r.reason).toBe(
				`${spelled} is already this line's first day.`
			)
		}
	})

	it("offers no backward on main when the first point is unknown", () => {
		const r = extendLine({
			line: null,
			present: y(900),
			first: null,
			calendar: null,
			date: y(2)
		})
		expect(r.kind).toBe("none")
		expect(r.reason).toBe("Pick a date after Year 900.")
	})

	it("says so when the line has no present", () => {
		const r = extendLine({
			line: 7,
			present: null,
			first: null,
			calendar: null,
			date: y(2)
		})
		expect(r.kind).toBe("none")
		expect(r.reason).toBe(
			"Nothing on this line is dated yet, so it has no end to extend."
		)
	})
})

describe("extendWords", () => {
	it("says what forward does", () => {
		expect(extendWords("forward", y(5), null)).toBe(
			"Moves the line's present to Year 5; nothing is written."
		)
	})
	it("says what backward does", () => {
		expect(extendWords("backward", y(5, 1, 2), null)).toBe(
			"Starts an empty day at Year 5, Mo. 1, Day 2."
		)
	})
})
