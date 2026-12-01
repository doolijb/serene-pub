/**
 * 🚧 **Forks with no fork date on a lorebook that keeps a timeline** (owner,
 * 2026-11-20: NV6 "Forks on a dated lorebook should always have a start
 * date", NV7 "give each old fork the date of the newest thing it could
 * already see", NV8 "Switching the timeline on dates its forks in the same
 * step").
 *
 * A fork with no fork date reads every dated row of the lines it came from,
 * whenever it is dated (`rowReadsOnLine`: no cut). It is given the date a
 * fork made at now from its parent gets — `forkDateFor`'s rule, answered by
 * the same function (`forkAtNowWithBlocksOf`): the later of the parent line's
 * present and its newest dated row, where every row the reading rule cuts by
 * date counts (entries with a numeric `year`, history, unfiled scenes). Every
 * dated row of the parent's line is at or before that date, so the fork reads
 * exactly the rows it read before, on the day it is dated; afterwards the
 * parent's later rows stop reaching it, as for any dated fork.
 *
 * Where the parent's line holds nothing dated and has no present, a fork that
 * holds dated rows of its own is given the latest storable date strictly
 * before its earliest own dated row (`dayBefore`), so it owns every day it
 * wrote. A line's reading is cut only for the rows of the lines it left, and
 * those hold nothing dated, so every line reads the same rows before and
 * after; only the days the fork owns for history change.
 *
 * A fork is left as it is, and counted as left, when its parent's line holds
 * nothing dated and has no present and the fork holds no storable dated row
 * of its own (no date is made up: never today's date), or when no date can be
 * stored (a part out of the stored range, or a date off the book's calendar)
 * or an unstorable row of the parent's line is dated after the date chosen;
 * it keeps following its parent. A lorebook that keeps no timeline is never
 * touched.
 */
import { asc, eq, and, isNull, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { bookTimelineSql, timelineOfBook } from "$lib/server/lorebooks/timeline"
import {
	bookCalendarOf,
	forkAtNowWithBlocksOf,
	lockBookCalendar,
	placeableDate,
	readBookStoryTime
} from "$lib/server/state/storyTime"
import { lineOf } from "$lib/shared/lorebooks/lineReading"
import {
	compareDates,
	dateProblem,
	dayOnly,
	type StoryClock,
	type StoryDate
} from "$lib/shared/lorebooks/storyDate"

/** 🚧 The date one fork with no fork date would be given; `date` null = left as it is (`blocked`: a row no fork date can express). */
interface PlannedForkDate {
	branchId: number
	/** The line it left; null is main. */
	parentId: number | null
	date: StoryDate | null
	blocked?: true
	/** The date is the day before the fork's own first dated row (the line it left holds nothing dated). */
	own?: true
}

/** The range of the `integer` columns that store a date part. */
const DATE_PART_MAX = 2147483647
const DATE_PART_MIN = -2147483648

type Calendar = Parameters<typeof dateProblem>[1]

/**
 * The latest storable date strictly earlier than `e` in `compareDates` order,
 * a missing month or day counting as 0: a day steps to the day before, the
 * first day to its month, a month to the month before, the first month to its
 * year, a year to the year before. No calendar is asked to step; null when the
 * result is out of the stored range or off the book's calendar.
 */
function dayBefore(e: StoryDate, calendar: Calendar): StoryDate | null {
	const { year, month, day } = e
	const before: StoryDate =
		month == null
			? { year: year - 1, month: null, day: null }
			: day == null
				? month > 1
					? { year, month: month - 1, day: null }
					: { year, month: null, day: null }
				: day > 1
					? { year, month, day: day - 1 }
					: { year, month, day: null }
	if (before.year < DATE_PART_MIN || before.year > DATE_PART_MAX) return null
	return dateProblem({ ...before, hour: null, minute: null }, calendar) == null ? before : null
}

const dayOfClock = (c: StoryClock | null | undefined): StoryDate | null =>
	c ? dayOnly({ year: c.year, month: c.month ?? null, day: c.day ?? null }) : null

/**
 * 🚧 What date each fork with no fork date on the lorebook would be given,
 * parents before children (by depth, then id). Reads only; writes nothing.
 * Empty when the lorebook keeps no timeline or has no such fork. The book's
 * dated rows are loaded once (`forkAtNowOf`), whatever the number of forks.
 */
export async function plannedForkDates(
	db: Db,
	lorebookId: number
): Promise<PlannedForkDate[]> {
	if (!(await timelineOfBook(db, lorebookId))) return []
	const branches = await db
		.select({
			id: schema.lorebookBranches.id,
			forkedFromBranchId: schema.lorebookBranches.forkedFromBranchId,
			forkYear: schema.lorebookBranches.forkYear,
			forkMonth: schema.lorebookBranches.forkMonth,
			forkDay: schema.lorebookBranches.forkDay
		})
		.from(schema.lorebookBranches)
		.where(eq(schema.lorebookBranches.lorebookId, lorebookId))
		.orderBy(asc(schema.lorebookBranches.id))
	const dateless = branches.filter((b) => b.forkYear == null)
	if (!dateless.length) return []

	// A line's present is its stored clock, else its newest history day; the
	// history day is one of the dated rows `forkAtNowWithBlocksOf` already
	// weighs, so the stored clock alone gives the same date.
	const time = await readBookStoryTime(db, lorebookId)
	// The book's dated rows, as the one load `forkAtNowWithBlocksOf` makes for
	// the parents' answers; a fork's own first dated day is read from them.
	const shared: { rows?: { branchId: number | null; date: StoryDate }[] } = {}
	const parents = [...new Set(dateless.map((b) => b.forkedFromBranchId ?? null))]
	const branchParents = parents.filter((p): p is number => p != null)
	const atNow = await forkAtNowWithBlocksOf(db, lorebookId, {
		main: parents.includes(null) ? time.clocks.main : null,
		branches: branchParents.map((id) => ({
			branchId: id,
			present: time.clocks.branches.find((c) => c.branchId === id)?.clock ?? null
		}))
	}, shared)

	// The date a new fork of the parent gets (`forkDateFor`'s rule, the same
	// function). A row the parent reads that no fork date can express and that
	// is dated after it would be cut: the fork is left.
	const answerOfParent = new Map<
		number | null,
		{ date: StoryDate | null; blocked: boolean; unstorable: StoryDate | null }
	>()
	for (const parent of parents) {
		const read =
			parent == null ? atNow.main : atNow.branches.find((b) => b.branchId === parent)!
		const date = dayOfClock(read.date)
		answerOfParent.set(parent, {
			date,
			blocked: read.blocked != null && (date == null || compareDates(read.blocked, date) > 0),
			unstorable: read.blocked
		})
	}

	// Rule (b), for a fork whose parent's line gives nothing: the day before
	// its own earliest storable dated row.
	const needsOwn = dateless.some((b) => answerOfParent.get(b.forkedFromBranchId ?? null)!.date == null)
	const calendar = needsOwn ? await bookCalendarOf(db, lorebookId) : null
	// `first` is the earliest of the fork's own rows as `placeableDate` places
	// them; `held` is true when it has any own dated row at all.
	const ownFirstDay = (branchId: number): { first: StoryDate | null; held: boolean } => {
		let first: StoryDate | null = null
		let held = false
		for (const row of shared.rows ?? []) {
			if (row.branchId !== branchId) continue
			held = true
			const day = placeableDate(row.date, calendar)
			if (day && (!first || compareDates(day, first) < 0)) first = day
		}
		return { first, held }
	}

	const depth = (id: number) => lineOf(id, branches).steps.length
	return dateless
		.map((b): PlannedForkDate => {
			const parentId = b.forkedFromBranchId ?? null
			const answer = answerOfParent.get(parentId)!
			if (answer.date == null) {
				const { first, held } = ownFirstDay(b.id)
				if (held && !first) return { branchId: b.id, parentId, date: null, blocked: true }
				if (first) {
					const date = dayBefore(first, calendar)
					const blocked =
						date == null || (answer.unstorable != null && compareDates(answer.unstorable, date) > 0)
					return blocked
						? { branchId: b.id, parentId, date: null, blocked: true }
						: { branchId: b.id, parentId, date, own: true }
				}
			}
			return {
				branchId: b.id,
				parentId,
				date: answer.blocked ? null : answer.date,
				...(answer.blocked && { blocked: true })
			}
		})
		.sort((a, b) => depth(a.branchId) - depth(b.branchId) || a.branchId - b.branchId)
}

/** 🚧 Gives every fork with no fork date on a lorebook that keeps a timeline the date `plannedForkDates` plans; one caller's transaction, under the book's lock. */
export async function dateDatelessForks(
	tx: Db,
	lorebookId: number
): Promise<{ dated: number; left: number; blocked: number; own?: number }> {
	await lockBookCalendar(tx, lorebookId)
	const planned = await plannedForkDates(tx, lorebookId)
	let own = 0
	let dated = 0
	let left = 0
	let blocked = 0
	for (const p of planned) {
		if (!p.date) {
			left++
			if (p.blocked) blocked++
			continue
		}
		const month = p.date.month ?? null
		await tx
			.update(schema.lorebookBranches)
			.set({
				forkYear: p.date.year,
				forkMonth: month,
				forkDay: month == null ? null : (p.date.day ?? null)
			})
			.where(
				and(
					eq(schema.lorebookBranches.id, p.branchId),
					isNull(schema.lorebookBranches.forkYear)
				)
			)
		dated++
		if (p.own) own++
	}
	return { dated, left, blocked, ...(own > 0 && { own }) }
}

/**
 * 🚧 The boot pass: `dateDatelessForks` for each lorebook that keeps a
 * timeline and holds a fork with no fork date, one transaction per book. One
 * select finds them; with none, nothing else runs. It runs at every start (the
 * boot task names no marker): a fork left this time is looked at again the
 * next. A book that fails is logged and the rest go on; the pass then throws,
 * the startup runner logs it, and the next start retries (a book already dated
 * has nothing left to do).
 */
export async function dateDatelessForksAtBoot(
	db: Db
): Promise<{ books: number; dated: number; left: number }> {
	const books = await db
		.select({ id: schema.lorebooks.id, name: schema.lorebooks.name })
		.from(schema.lorebooks)
		.where(
			and(
				bookTimelineSql(),
				sql`exists (select 1 from lorebook_branches b where b.lorebook_id = "lorebooks"."id" and b.fork_year is null)`
			)
		)
		.orderBy(asc(schema.lorebooks.id))
	let dated = 0
	let left = 0
	let booksLeft = 0
	let failed = 0
	for (const book of books) {
		try {
			const r = await db.transaction(async (tx) =>
				dateDatelessForks(tx as unknown as Db, book.id)
			)
			dated += r.dated
			left += r.left
			if (r.left > 0) booksLeft++
			if (r.dated > 0)
				console.log(
					`[fork-dates] "${book.name}" (#${book.id}): ${r.dated} line(s) given the date they start, ${r.left - r.blocked} left (nothing on them is dated yet)`
				)
			if (r.own)
				console.log(
					`[fork-dates] "${book.name}" (#${book.id}): ${r.own} of them from the day before the first dated thing written on the line itself`
				)
			if (r.blocked > 0)
				console.log(
					`[fork-dates] "${book.name}" (#${book.id}): ${r.blocked} line(s) left as they are: a row they read has a date no fork date can hold (out of range, or off the calendar)`
				)
		} catch (e) {
			failed++
			console.warn(`[fork-dates] "${book.name}" (#${book.id}) failed:`, e)
		}
	}
	if (left > 0)
		console.log(
			`[fork-dates] ${left} line(s) on ${booksLeft} lorebook(s) left without a date`
		)
	if (failed > 0) throw new Error(`[fork-dates] ${failed} lorebook(s) failed; the next start retries`)
	return { books: books.length, dated, left }
}
