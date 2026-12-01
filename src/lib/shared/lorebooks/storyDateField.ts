import { dateProblem, type StoryCalendar, type StoryClock } from "./storyDate"

/**
 * The model of the shared story date field: what its inputs hold, the stored
 * value they make, and the one sentence that says why a draft is not a date.
 * Nothing here invents a date: no default year, month or day.
 */
export type StoryDateFieldPart = "year" | "month" | "day" | "hour" | "minute"

/** What the inputs hold; a number input yields a number or null. */
export interface StoryDateDraft {
	year: number | null
	month: number | null
	day: number | null
	hour: number | null
	minute: number | null
}

export const NEEDS_YEAR_SENTENCE = "A date needs a year."
export const NEEDS_MONTH_AND_DAY_SENTENCE = "A date here needs a month and a day."

const PARTS: readonly StoryDateFieldPart[] = ["year", "month", "day", "hour", "minute"]

/** A finite number is its whole part; anything else is nothing. */
const whole = (n: unknown): number | null =>
	typeof n === "number" && Number.isFinite(n) ? Math.trunc(n) : null

export function emptyStoryDateDraft(): StoryDateDraft {
	return { year: null, month: null, day: null, hour: null, minute: null }
}

/** The draft a clock fills in (null → empty). `parts: 'date'` leaves hour and minute null. */
export function storyDateDraftOf(
	clock: StoryClock | null | undefined,
	parts: "date" | "clock" = "date"
): StoryDateDraft {
	if (!clock) return emptyStoryDateDraft()
	return {
		year: whole(clock.year),
		month: whole(clock.month),
		day: whole(clock.day),
		hour: parts === "clock" ? whole(clock.hour) : null,
		minute: parts === "clock" ? whole(clock.minute) : null
	}
}

/**
 * The stored value of a draft, or null while it has no year. A day or an
 * hour with no month, and a minute with no hour, are left out (the draft
 * keeps them); an hour with no minute stores minute 0.
 */
export function storyClockOfDraft(
	draft: StoryDateDraft,
	parts: "date" | "clock" = "date"
): StoryClock | null {
	const year = whole(draft.year)
	if (year === null) return null
	const month = whole(draft.month)
	const day = month === null ? null : whole(draft.day)
	const hour = parts === "clock" && month !== null ? whole(draft.hour) : null
	const minute =
		parts === "clock" && hour !== null ? (whole(draft.minute) ?? 0) : null
	return { year, month, day, hour, minute }
}

/** One sentence at a time, and the part it is about; null when the date stands. */
export function storyDateFieldProblem(
	draft: StoryDateDraft,
	calendar: StoryCalendar | null | undefined,
	require: "year" | "day" = "year",
	parts: "date" | "clock" = "date"
): { sentence: string; part: StoryDateFieldPart } | null {
	const clock = storyClockOfDraft(draft, parts)
	if (!clock) return { sentence: NEEDS_YEAR_SENTENCE, part: "year" }
	// A typed fraction is never rounded away: the shared date rule judges the
	// number as typed, so "2026.5" is refused as it is anywhere else.
	for (const part of PARTS) {
		const typed = draft[part]
		if (typed === null || !Number.isFinite(typed) || Number.isInteger(typed))
			continue
		if (clock[part] == null) continue
		const sentence = dateProblem({ ...clock, [part]: typed }, calendar)
		if (sentence) return { sentence, part }
	}
	if (require === "day" && (clock.month == null || clock.day == null))
		return {
			sentence: NEEDS_MONTH_AND_DAY_SENTENCE,
			part: clock.month == null ? "month" : "day"
		}
	const sentence = dateProblem(clock, calendar)
	if (!sentence) return null
	for (let i = 0; i < PARTS.length; i++) {
		const prefix = emptyStoryDateDraft()
		for (const part of PARTS.slice(0, i + 1)) prefix[part] = draft[part]
		const prefixClock = storyClockOfDraft(prefix, parts)
		if (prefixClock && dateProblem(prefixClock, calendar) === sentence)
			return { sentence, part: PARTS[i] }
	}
	return { sentence, part: "year" }
}
