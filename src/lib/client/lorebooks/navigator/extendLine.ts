import {
	compareDates,
	dayOnly,
	formatDate,
	type StoryCalendar,
	type StoryDate
} from "$lib/shared/lorebooks/storyDate"

export type ExtendKind = "forward" | "backward" | "none"
export interface ExtendResult {
	kind: ExtendKind
	reason?: string
}

/** Days compare by day: hour and minute are dropped on both sides. */
const byDay = (a: StoryDate, b: StoryDate) =>
	compareDates(dayOnly(a), dayOnly(b))

/**
 * What Extend does with a date on a line. Later than the line's present moves
 * the present forwards; earlier than main's first dated point starts an empty
 * day before it; anything else does nothing and says why. A fork never extends
 * backwards.
 */
export function extendLine(o: {
	/** The line being extended; null is main. */
	line: number | null
	/** The line's present (its stored clock, else its newest history day); null when it has none. */
	present: StoryDate | null
	/** Main's first dated point from the workspace's stored rows; null when unknown or nothing is dated. Ignored on a fork. */
	first: StoryDate | null
	calendar: StoryCalendar | null
	date: StoryDate
}): ExtendResult {
	const { line, present, first, calendar, date } = o
	const spell = (d: StoryDate) => formatDate(d, calendar)
	const isMain = line === null

	if (present && byDay(date, present) > 0) return { kind: "forward" }
	if (isMain && first && byDay(date, first) < 0) return { kind: "backward" }

	if (!present) {
		return {
			kind: "none",
			reason: "Nothing on this line is dated yet, so it has no end to extend."
		}
	}
	if (byDay(date, present) === 0) {
		return {
			kind: "none",
			reason: `${spell(date)} is already this line's present.`
		}
	}
	if (!isMain) {
		return {
			kind: "none",
			reason: `A fork extends only forwards: pick a date after ${spell(present)}.`
		}
	}
	if (first && byDay(date, first) === 0) {
		return {
			kind: "none",
			reason: `${spell(date)} is already this line's first day.`
		}
	}
	if (first) {
		return {
			kind: "none",
			reason: `${spell(date)} is already inside this line, between ${spell(first)} and ${spell(present)}.`
		}
	}
	return { kind: "none", reason: `Pick a date after ${spell(present)}.` }
}

export function extendWords(
	kind: "forward" | "backward",
	date: StoryDate,
	calendar: StoryCalendar | null
): string {
	const when = formatDate(date, calendar)
	return kind === "forward"
		? `Moves the line's present to ${when}; nothing is written.`
		: `Starts an empty day at ${when}.`
}
