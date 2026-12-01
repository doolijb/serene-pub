import { describe, expect, it } from "vitest"
import type { StoryCalendar } from "./storyDate"
import {
	emptyStoryDateDraft,
	NEEDS_MONTH_AND_DAY_SENTENCE,
	NEEDS_YEAR_SENTENCE,
	storyClockOfDraft,
	storyDateDraftOf,
	storyDateFieldProblem
} from "./storyDateField"
import { dateProblem } from "./storyDate"

// Twelve months of thirty days: month 13 and day 31 do not exist.
const CALENDAR = {
	months: Array.from({ length: 12 }, (_, i) => ({ name: `Month${i + 1}`, days: 30 }))
} as unknown as StoryCalendar

const draft = (o: Partial<ReturnType<typeof emptyStoryDateDraft>>) => ({
	...emptyStoryDateDraft(),
	...o
})

describe("storyClockOfDraft", () => {
	it("is null while there is no year, and never invents one", () => {
		expect(storyClockOfDraft(emptyStoryDateDraft())).toBeNull()
		expect(storyClockOfDraft(draft({ month: 3, day: 4 }))).toBeNull()
		expect(storyClockOfDraft(draft({ year: Number.NaN }))).toBeNull()
	})

	it("truncs a float and reads NaN as nothing", () => {
		expect(
			storyClockOfDraft(draft({ year: 3.9, month: Number.NaN, day: 2 }))
		).toEqual({ year: 3, month: null, day: null, hour: null, minute: null })
		expect(storyClockOfDraft(draft({ year: -4.5 }))?.year).toBe(-4)
	})

	it("leaves a day with no month out, and keeps all five keys", () => {
		expect(storyClockOfDraft(draft({ year: 3, day: 4 }))).toEqual({
			year: 3,
			month: null,
			day: null,
			hour: null,
			minute: null
		})
		expect(storyClockOfDraft(draft({ year: 3, month: 2, day: 4 }))?.day).toBe(4)
	})

	it("leaves a minute with no hour out, stores minute 0 for an hour alone", () => {
		expect(storyClockOfDraft(draft({ year: 3, minute: 5 }), "clock")).toEqual({
			year: 3,
			month: null,
			day: null,
			hour: null,
			minute: null
		})
		expect(
			storyClockOfDraft(draft({ year: 3, month: 1, hour: 9 }), "clock")
		).toEqual({ year: 3, month: 1, day: null, hour: 9, minute: 0 })
		expect(
			storyClockOfDraft(draft({ year: 3, month: 1, hour: 9, minute: 15 }), "clock")?.minute
		).toBe(15)
	})

	it("leaves an hour with no month out; the draft keeps it, and a month brings it back", () => {
		const d = draft({ year: 3, hour: 9, minute: 15 })
		expect(storyClockOfDraft(d, "clock")).toEqual({
			year: 3,
			month: null,
			day: null,
			hour: null,
			minute: null
		})
		expect(d.hour).toBe(9)
		d.month = 2
		expect(storyClockOfDraft(d, "clock")).toMatchObject({ month: 2, hour: 9, minute: 15 })
	})

	it("drops hour and minute for parts: date", () => {
		expect(
			storyClockOfDraft(draft({ year: 3, month: 1, day: 1, hour: 9, minute: 5 }), "date")
		).toEqual({ year: 3, month: 1, day: 1, hour: null, minute: null })
	})
})

describe("storyDateDraftOf", () => {
	it("is empty for no clock and honours parts", () => {
		expect(storyDateDraftOf(null)).toEqual(emptyStoryDateDraft())
		const clock = { year: 2, month: 3, day: 4, hour: 5, minute: 6 }
		expect(storyDateDraftOf(clock, "date")).toEqual(
			draft({ year: 2, month: 3, day: 4 })
		)
		expect(storyDateDraftOf(clock, "clock")).toEqual(clock)
	})
})

describe("storyDateFieldProblem", () => {
	it("refuses a typed fraction with the shared rule's sentence, never rounds it away", () => {
		expect(storyDateFieldProblem(draft({ year: 2026.5 }), CALENDAR)).toEqual({
			sentence: "A date needs a whole year.",
			part: "year"
		})
		expect(storyDateFieldProblem(draft({ year: 2026, month: 1.5 }), CALENDAR)?.part).toBe("month")
		expect(storyDateFieldProblem(draft({ year: 2026 }), CALENDAR)).toBeNull()
	})

	it("needs a year first", () => {
		expect(storyDateFieldProblem(draft({ month: 1 }), null)).toEqual({
			sentence: NEEDS_YEAR_SENTENCE,
			part: "year"
		})
	})

	it("require day names the missing part", () => {
		expect(storyDateFieldProblem(draft({ year: 1 }), null, "day")).toEqual({
			sentence: NEEDS_MONTH_AND_DAY_SENTENCE,
			part: "month"
		})
		expect(storyDateFieldProblem(draft({ year: 1, month: 2 }), null, "day")).toEqual({
			sentence: NEEDS_MONTH_AND_DAY_SENTENCE,
			part: "day"
		})
		expect(
			storyDateFieldProblem(draft({ year: 1, month: 2, day: 3 }), null, "day")
		).toBeNull()
	})

	it("a left-out day or minute is never an error", () => {
		expect(storyDateFieldProblem(draft({ year: 1, day: 400 }), CALENDAR)).toBeNull()
		expect(
			storyDateFieldProblem(draft({ year: 1, minute: 99 }), null, "year", "clock")
		).toBeNull()
		// It comes back when the month is set.
		expect(
			storyDateFieldProblem(draft({ year: 1, month: 2, day: 31 }), CALENDAR)?.part
		).toBe("day")
	})

	it("says the SDK's sentence verbatim, about the right part", () => {
		const month = draft({ year: 1, month: 13 })
		expect(storyDateFieldProblem(month, CALENDAR)).toEqual({
			sentence: dateProblem(storyClockOfDraft(month)!, CALENDAR),
			part: "month"
		})
		const day = draft({ year: 1, month: 2, day: 31 })
		expect(storyDateFieldProblem(day, CALENDAR)).toEqual({
			sentence: dateProblem(storyClockOfDraft(day)!, CALENDAR),
			part: "day"
		})
		const hour = draft({ year: 1, month: 1, hour: 24 })
		expect(storyDateFieldProblem(hour, null, "year", "clock")).toEqual({
			sentence: dateProblem(storyClockOfDraft(hour, "clock")!, null),
			part: "hour"
		})
		const minute = draft({ year: 1, month: 1, hour: 3, minute: 60 })
		expect(storyDateFieldProblem(minute, null, "year", "clock")).toEqual({
			sentence: dateProblem(storyClockOfDraft(minute, "clock")!, null),
			part: "minute"
		})
	})

	it("month 13 and hour 24 together give the full clock's sentence and part", () => {
		const both = draft({ year: 1, month: 13, hour: 24 })
		const found = storyDateFieldProblem(both, CALENDAR, "year", "clock")
		expect(found?.sentence).toBe(
			dateProblem(storyClockOfDraft(both, "clock")!, CALENDAR)
		)
		expect(found?.sentence).toContain("An hour")
		expect(found?.part).toBe("hour")
	})

	it("parts: date ignores hour and minute", () => {
		expect(
			storyDateFieldProblem(draft({ year: 1, hour: 24, minute: 99 }), null, "year", "date")
		).toBeNull()
	})
})
