/**
 * A session's **played dates**: the order the session actually played its
 * story dates in. Pure: no DB, no Svelte, no I/O.
 *
 * Rules:
 * - Items are ordered by `place`, then `id`. The key is total, so any input
 *   order gives a deep-equal result.
 * - An item with no `date`, or a date with no year, is skipped and counted in
 *   `undated`. It never splits a run.
 * - Each date is reduced to its day (`dayOnly`: hour and minute dropped).
 *   Consecutive dated items whose days compare equal are one played date; any
 *   other day starts a new one, so a return to an earlier date is a new played
 *   date.
 * - A played date's `sceneName` is the first non-empty `sceneName` among its
 *   items; absent when none has one.
 * - `n` runs 1..total in played order. When there are more than `cap` played
 *   dates, the LAST `cap` are kept (the newest play), each with its true `n`.
 */

import { compareDates, dayOnly, type StoryDate } from "./storyDate"

/** One message as the played-order read sees it. */
export interface PlayedItem {
	id: number
	/** Its place in play: the id of the message it copies (`metadata.copyOf`) for a branched session's copy, else its own id. */
	place: number
	/** Its stamped story clock (any of year/month/day/hour/minute); null when unstamped. */
	date: StoryDate | null
	/** The name of the scene it falls in, when any. */
	sceneName?: string | null
}

/** 🚧 One played date: a run of consecutive messages on one day. */
export interface PlayedDate {
	/** 1-based, in played order, counted before any cap. */
	n: number
	/** The day only (`dayOnly`). */
	date: { year: number; month: number | null; day: number | null }
	/** The dated messages in the run. */
	count: number
	firstMessageId: number
	sceneName?: string
}

export interface PlayedOrder {
	/** In played order; the newest `cap` when there are more. */
	dates: PlayedDate[]
	/** Played dates before the cap. */
	total: number
	/** Messages with no date, left out. */
	undated: number
}

export const PLAYED_DATES_CAP = 200

export function playedOrder(
	items: readonly PlayedItem[],
	cap: number = PLAYED_DATES_CAP
): PlayedOrder {
	const ordered = [...items].sort((a, b) => a.place - b.place || a.id - b.id)
	const runs: PlayedDate[] = []
	let undated = 0
	for (const item of ordered) {
		if (!item.date || typeof item.date.year !== "number") {
			undated++
			continue
		}
		const day = dayOnly(item.date)
		const last = runs[runs.length - 1]
		const name = item.sceneName?.trim() ? item.sceneName : undefined
		if (last && compareDates(last.date as StoryDate, day) === 0) {
			last.count++
			if (name && last.sceneName === undefined) last.sceneName = name
			continue
		}
		runs.push({
			n: runs.length + 1,
			date: {
				year: day.year,
				month: day.month ?? null,
				day: day.day ?? null
			},
			count: 1,
			firstMessageId: item.id,
			...(name ? { sceneName: name } : {})
		})
	}
	const total = runs.length
	return {
		dates: total > cap ? runs.slice(total - cap) : runs,
		total,
		undated
	}
}
