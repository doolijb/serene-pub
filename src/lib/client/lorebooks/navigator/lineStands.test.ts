import { describe, expect, test } from "vitest"
import { standsSentence } from "./lineStands"

const spell = (d: { year: number }) => `Year ${d.year}`
const base = {
	loaded: true,
	followed: { year: 1205 },
	moving: false,
	draft: { year: 1204 },
	problem: null,
	spell
}

describe("standsSentence", () => {
	test("following says the line's present only", () => {
		const s = standsSentence(base)
		expect(s.followed).toBe(
			"Stands at Year 1205, the line's present. It moves as the lorebook does."
		)
		expect(s.clock).toBe("")
	})

	test("a clock or a moved date says that date only", () => {
		const s = standsSentence({ ...base, moving: true })
		expect(s.followed).toBe("")
		expect(s.clock).toBe(
			"Stands at Year 1204. Moving it never moves the lorebook's present."
		)
	})

	test("a date the field objects to says neither", () => {
		const s = standsSentence({ ...base, moving: true, problem: "bad" })
		expect(s).toEqual({ followed: "", clock: "" })
	})

	test("nothing dated is said only once the presents have arrived", () => {
		const none = { ...base, followed: null }
		expect(standsSentence({ ...none, loaded: false }).followed).toBe("")
		expect(standsSentence(none).followed).toBe(
			"Nothing on this line is dated yet, and no clock is set on it."
		)
	})

	test("a clock on an undated line does not say no clock is set", () => {
		const s = standsSentence({ ...base, followed: null, moving: true })
		expect(s.followed).toBe("")
	})
})
