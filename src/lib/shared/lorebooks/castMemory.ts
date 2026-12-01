/**
 * A cast version's **Memory**: *Remembers as of* (a line of the lorebook and a
 * story date on it) and *Nothing before* (a story date). Both are optional;
 * with neither, the character reads exactly as the session does. Stored as
 * seven nullable columns on `character_versions`.
 */
import { compareDates, type StoryDate } from "./storyDate"
import { clockPastDeleted, type LineBranch } from "./lineReading"

export type CastMemory = {
	remembersAsOf: { branchId: number | null; date: StoryDate } | null
	nothingBefore: StoryDate | null
}

/** The seven Memory columns, by their TS keys. */
export const MEMORY_COLUMN_KEYS = [
	"remembersAsOfBranchId",
	"remembersAsOfYear",
	"remembersAsOfMonth",
	"remembersAsOfDay",
	"nothingBeforeYear",
	"nothingBeforeMonth",
	"nothingBeforeDay"
] as const

type MemoryRow = {
	[K in (typeof MEMORY_COLUMN_KEYS)[number]]: number | null
}

/** The Memory of a row carrying the seven columns: a null year is no value, and the line rides only with a year. */
export function castMemoryOf(row: MemoryRow): CastMemory {
	return {
		remembersAsOf:
			row.remembersAsOfYear == null
				? null
				: {
						branchId: row.remembersAsOfBranchId,
						date: {
							year: row.remembersAsOfYear,
							month: row.remembersAsOfMonth,
							day: row.remembersAsOfDay
						}
					},
		nothingBefore:
			row.nothingBeforeYear == null
				? null
				: {
						year: row.nothingBeforeYear,
						month: row.nothingBeforeMonth,
						day: row.nothingBeforeDay
					}
	}
}

/** The seven columns for a Memory; a null value is nulls. */
export function castMemoryColumns(memory: CastMemory): MemoryRow {
	const as = memory.remembersAsOf
	const bar = memory.nothingBefore
	return {
		remembersAsOfBranchId: as ? as.branchId : null,
		remembersAsOfYear: as ? as.date.year : null,
		remembersAsOfMonth: as ? (as.date.month ?? null) : null,
		remembersAsOfDay: as ? (as.date.day ?? null) : null,
		nothingBeforeYear: bar ? bar.year : null,
		nothingBeforeMonth: bar ? (bar.month ?? null) : null,
		nothingBeforeDay: bar ? (bar.day ?? null) : null
	}
}

/** The sentence a person's save is refused with, or null when the Memory stands. */
export function castMemoryRefusal(memory: CastMemory): string | null {
	const as = memory.remembersAsOf
	if (as && !Number.isFinite(as.date?.year))
		return "Remembers as of needs a date: a year at least."
	if (
		as &&
		memory.nothingBefore &&
		compareDates(memory.nothingBefore, as.date) > 0
	)
		return "Nothing before can't be later than Remembers as of."
	return null
}

/**
 * A Memory that sits on the `deleted` line, as it reads once the line is gone:
 * *Remembers as of* moves to the line it left (`movedTo`, from
 * `survivingLineOf`; null is main), and a date later than the fork date goes
 * back to it (`clockPastDeleted`, the rule a session's clock follows).
 * *Nothing before* is clamped to the new date when the move left it later.
 * `null` when the Memory is not on the deleted line. `goesBack` says a date
 * went back to the fork date.
 */
export function memoryOffDeletedLine(
	memory: CastMemory,
	deleted: LineBranch,
	movedTo: number | null
): { memory: CastMemory; goesBack: boolean } | null {
	const as = memory.remembersAsOf
	if (!as || as.branchId !== deleted.id) return null
	const kept = clockPastDeleted({ ...as.date }, deleted)
	const goesBack = !sameDate(kept, as.date)
	const date: StoryDate = goesBack
		? { year: kept.year, month: kept.month ?? null, day: kept.day ?? null }
		: as.date
	const bar = memory.nothingBefore
	return {
		goesBack,
		memory: {
			remembersAsOf: { branchId: movedTo, date },
			nothingBefore:
				goesBack && bar && compareDates(bar, date) > 0 ? date : bar
		}
	}
}

function sameDate(a: StoryDate, b: StoryDate): boolean {
	return (
		a.year === b.year &&
		(a.month ?? null) === (b.month ?? null) &&
		(a.day ?? null) === (b.day ?? null)
	)
}
