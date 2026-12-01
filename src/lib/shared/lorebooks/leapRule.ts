/**
 * The leap rule as a chain of rows: every N years, except every N, unless
 * every N, except every N, and so on. The stored shape is the SDK's `leap`
 * (every, month, skipEvery?, keepEvery?, more?); these functions only
 * translate between it and the rows the calendar editor draws, and say it in
 * words.
 */
import { STORY_LEAP_MAX_LEVELS, type StoryLeapRule } from "@serene-pub/sdk"

/** The most rows a rule has: the SDK's most leap levels. */
export const MAX_LEAP_ROWS = STORY_LEAP_MAX_LEVELS

/**
 * The rows' numbers, top to bottom: every, skipEvery, keepEvery, then `more`;
 * [] for none. A level whose key is present is a row, even at 0.
 */
export function leapRowsOf(rule: StoryLeapRule | null | undefined): (number | null)[] {
	if (!rule) return []
	const rows: (number | null)[] = [rule.every]
	if (rule.skipEvery !== undefined) {
		rows.push(rule.skipEvery)
		if (rule.keepEvery !== undefined) {
			rows.push(rule.keepEvery)
			if (Array.isArray(rule.more)) rows.push(...rule.more)
		}
	}
	return rows
}

/**
 * The rule the rows say, keys in `parseStoryCalendar`'s order: every, month,
 * skipEvery, keepEvery, more (absent keys left out; `more` holds rows 4 on).
 * [] → null. An emptied row is written as 0 so the SDK check refuses it.
 */
export function leapRuleOfRows(
	rows: readonly (number | null)[],
	month: number
): StoryLeapRule | null {
	if (!rows.length) return null
	const rule: StoryLeapRule = { every: rows[0] ?? 0, month }
	if (rows.length > 1) rule.skipEvery = rows[1] ?? 0
	if (rows.length > 2) rule.keepEvery = rows[2] ?? 0
	if (rows.length > 3) rule.more = rows.slice(3).map((n) => n ?? 0)
	return rule
}

const isWhole = (n: number | null): n is number =>
	n !== null && Number.isInteger(n) && n >= 1

/** One problem per row, or null. */
export function leapRowProblems(rows: readonly (number | null)[]): (string | null)[] {
	const out: (string | null)[] = []
	let previous: number | null = null
	for (let i = 0; i < rows.length; i++) {
		const n = rows[i]
		if (i === 0) {
			const ok = isWhole(n)
			out.push(ok ? null : "A leap rule needs a whole number of years, 1 or more.")
			previous = ok ? n : null
		} else if (previous === null) {
			out.push(null)
		} else {
			const ok: boolean = isWhole(n) && n % previous === 0
			out.push(ok ? null : `This must be a multiple of ${previous}.`)
			previous = ok ? (n as number) : null
		}
	}
	return out
}

function ordinal(n: number): string {
	const rest = n % 100
	if (rest >= 11 && rest <= 13) return `${n}th`
	switch (n % 10) {
		case 1:
			return `${n}st`
		case 2:
			return `${n}nd`
		case 3:
			return `${n}rd`
		default:
			return `${n}th`
	}
}

const years = (n: number) => (n === 1 ? "year" : `${n} years`)

/** A month's name; an unnamed month is called by its number. */
const monthNameOf = (months: readonly { name: string }[], month: number) =>
	months[month - 1]?.name || `Month ${month}`

/** The rule in words, in the calendar's own month name. */
export function leapRuleWords(
	rule: StoryLeapRule,
	months: readonly { name: string }[]
): string {
	let words = `A leap day in ${monthNameOf(months, rule.month)} every ${years(rule.every)}`
	const levels = leapRowsOf(rule)
	for (let i = 1; i < levels.length; i++) {
		const n = levels[i] as number
		words +=
			i % 2 === 1
				? `, except every ${years(n)}`
				: `, unless the year is also a ${ordinal(n)}`
	}
	return `${words}.`
}
