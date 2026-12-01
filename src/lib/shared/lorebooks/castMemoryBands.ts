/**
 * `castMemoryBands` — a cast member's **Memory** as the line navigator draws
 * it: the **memory band** (the stretch of the story the character remembers)
 * and where their body is (the present of the line the workspace reads). Pure:
 * no DOM, no Svelte, no I/O, and no geometry: the output names lines and story
 * dates only, so a vertical and a horizontal drawing read the same output.
 *
 * Rules:
 * - The band's end is *Remembers as of* (its line and date) when set, else the
 *   reading: the line the workspace reads, at that line's present.
 * - The band runs along the end's line and its ancestors, main first: each
 *   line from its own fork date (main, and a fork with no date, from the start
 *   of what is drawn: `from` null) to the cut its child reads it up to
 *   (`lineOf`'s cut, earlier than the end's date when it is earlier); the end's
 *   own line runs to the end's date. A stretch that would end before it starts
 *   is left out.
 * - *Nothing before* starts the band at that date: earlier stretches are left
 *   out, and a stretch it falls inside starts there.
 * - With no *Remembers as of* and a reading line with no present, there is no
 *   band.
 * - *Travelled*: *Remembers as of* is set and its line differs from the
 *   reading's, or its day differs from the reading's present (`compareDates`,
 *   by day), or the reading has no present.
 * - A *Remembers as of* past the line's present stays as it is: the drawing
 *   ends the band where the line's drawing ends, and the words carry the date.
 * - *Remembers as of* on a line the list does not hold (deleted since) reads as
 *   `memoryOffDeletedLine` reads it with what is known of that line (nothing:
 *   no fork date), so on main with its date kept.
 * - Dates are days: hour and minute are dropped.
 */
import { memoryOffDeletedLine, type CastMemory } from "./castMemory"
import { earlierCut, forkDateOf, lineOf, type LineBranch } from "./lineReading"
import {
	compareDates,
	dateFromValue,
	dateValue,
	dayOnly,
	type StoryDate
} from "./storyDate"
import type { AxisTick } from "./lineColumns"

/** Where the workspace reads: its line (null is main) and that line's present (null when it has none). */
export interface MemoryReading {
	branchId: number | null
	present: StoryDate | null
}

/** One stretch of a memory band on one line (null is main); `from` null is the start of what is drawn for that line. */
export interface MemoryStretch {
	lineId: number | null
	from: StoryDate | null
	to: StoryDate
}

export interface MemoryBands {
	/** Main first, the band's end last; empty when there is no band. */
	band: MemoryStretch[]
	/** The band's end: *Remembers as of* resolved, else the reading; null when there is no band. */
	end: { lineId: number | null; date: StoryDate } | null
	/** Where the body is: the reading's line at its present; null when that line has no present. */
	body: { lineId: number | null; date: StoryDate } | null
	travelled: boolean
	/** Where the *Nothing before* bar sits, or null. */
	nothingBefore: StoryDate | null
	/** The words of the member's sentence, without names: the caller spells lines and dates. */
	parts: {
		remembersAsOf: { lineId: number | null; date: StoryDate } | null
		nothingBefore: StoryDate | null
		here: StoryDate | null
	}
}

/** One cast member the drawing can show. */
export interface MemoryMember {
	castId: number
	name: string
	memory: CastMemory
}

/** What the cast workspace hands the line picker: the member whose Memory fold opened it, the other members with a Memory, and the fold's own save. */
export interface MemoryDrawingIn {
	opened: MemoryMember
	others: readonly MemoryMember[]
	/** The fold's save for the opened member's version; absent where nothing may be saved. */
	onSave?: (memory: Partial<CastMemory>) => Promise<unknown>
}

/** The same, with the reading the body sits at. */
export interface MemoryDrawing extends MemoryDrawingIn {
	reading: MemoryReading
}

const later = (a: StoryDate | null, b: StoryDate | null): StoryDate | null =>
	a == null ? b : b == null ? a : compareDates(a, b) >= 0 ? a : b

export function castMemoryBands(
	lines: readonly LineBranch[],
	reading: MemoryReading,
	memory: CastMemory
): MemoryBands {
	const known = new Set(lines.map((l) => l.id))
	let remembers = memory.remembersAsOf
	if (
		remembers &&
		remembers.branchId != null &&
		!known.has(remembers.branchId)
	) {
		remembers =
			memoryOffDeletedLine(memory, { id: remembers.branchId }, null)
				?.memory.remembersAsOf ?? remembers
	}
	const as = remembers
		? { lineId: remembers.branchId, date: dayOnly(remembers.date) }
		: null
	const here = reading.present ? dayOnly(reading.present) : null
	const bar = memory.nothingBefore ? dayOnly(memory.nothingBefore) : null
	const body = here ? { lineId: reading.branchId, date: here } : null
	const end = as ?? (here ? { lineId: reading.branchId, date: here } : null)
	const travelled =
		!!as &&
		(as.lineId !== reading.branchId ||
			!here ||
			compareDates(as.date, here) !== 0)
	const parts = { remembersAsOf: as, nothingBefore: bar, here }
	if (!end) return { band: [], end: null, body, travelled, nothingBefore: bar, parts }

	const byId = new Map(lines.map((l) => [l.id, l]))
	const steps = lineOf(end.lineId, lines).steps
	const band: MemoryStretch[] = []
	for (let i = steps.length - 1; i >= 0; i--) {
		const step = steps[i]
		const own =
			step.branchId == null ? null : forkDateOf(byId.get(step.branchId))
		const from = later(own ? dayOnly(own) : null, bar)
		const to = dayOnly(earlierCut(step.cut, end.date) ?? end.date)
		if (from && compareDates(from, to) > 0) continue
		band.push({ lineId: step.branchId, from, to })
	}
	return { band, end, body, travelled, nothingBefore: bar, parts }
}

/**
 * The story day at a place along the axis (`along` in the axis's own units, as
 * `AxisTick.along`): the inverse of the date cursor's rule. On a tick, its
 * day; between two ticks, in proportion by `dateValue`, reduced to a day; before
 * the first tick or after the last, that tick's day; none on an empty axis.
 */
export function dateAtAlong(
	axis: readonly AxisTick[],
	along: number
): StoryDate | null {
	if (axis.length === 0) return null
	if (along <= axis[0].along) return dayOnly(axis[0].date)
	const last = axis[axis.length - 1]
	if (along >= last.along) return dayOnly(last.date)
	for (let i = 1; i < axis.length; i++) {
		const b = axis[i]
		if (along > b.along) continue
		const a = axis[i - 1]
		if (along === b.along || !(b.along > a.along)) return dayOnly(b.date)
		const t = (along - a.along) / (b.along - a.along)
		const value =
			dateValue(dayOnly(a.date)) +
			t * (dateValue(dayOnly(b.date)) - dateValue(dayOnly(a.date)))
		// A whole unit is a day.
		const d = dayOnly(dateFromValue(Math.round(value)))
		// Rounding can step outside the two ticks; the result stays between them.
		if (compareDates(d, dayOnly(a.date)) < 0) return dayOnly(a.date)
		if (compareDates(d, dayOnly(b.date)) > 0) return dayOnly(b.date)
		return d
	}
	return dayOnly(last.date)
}
