/**
 * A lorebook's calendar and clock, over the wire (DESIGN-story-time P5 + the
 * lorebook clock). Storage and reads are `$lib/server/state/storyTime.ts`.
 *
 * Four events, one reply shape. Every reply is the book's WHOLE story time —
 * calendar, every line's clock and every line's present (`storyTimeReply`) —
 * with `lorebookId` top-level, so one extractor scopes the family and a
 * partial reply can never be merged wrong.
 *
 *  - `lorebooks:storyTime`    — read.
 *  - `lorebooks:checkCalendar` — the preflight: what a proposed calendar would
 *    strand. Writes nothing.
 *  - `lorebooks:setCalendar`   — declare, change, or clear (`null` = free-form).
 *    Refused while the preflight lists anything.
 *  - `lorebooks:setClock`      — set or clear (`null`) one line's clock.
 *
 * And beside them, `lorebooks:lines` (plan B6): the book's lines alone — id,
 * name, the line it forked from and the fork date — for a surface that reads
 * a line's ancestor chain or names its lines and has no use for every
 * amendment in the book (the session tabs asked `amendments:list` for that).
 * Re-sent by the three branch writes (fork, rename, delete).
 *
 * ⚠ Ownership is checked on the BOOK, and a branch id must be one of its lines.
 */
import { primerRowEditProblem } from "$lib/server/plugins/providedMarks"
import { and, desc, eq, isNull, or, sql } from "drizzle-orm"
import {
	memoryCharactersOf,
	memoryRowsOnLines
} from "$lib/server/characters/versions"
import { castMemoryOf } from "$lib/shared/lorebooks/castMemory"
import { clockPastDeleted } from "$lib/shared/lorebooks/lineReading"
import { db } from "$lib/server/db"
import * as schema from "$lib/server/db/schema"
import type { Handler } from "$lib/shared/events"
import { refusable } from "./refusable"
import {
	TIMELINE_OFF_SENTENCES,
	timelineOfBook
} from "$lib/server/lorebooks/timeline"
import { relayToBookReaders } from "./utils/bookReaders"
import {
	compareDates,
	datesThatDoNotLand,
	readStoryCalendar,
	type StoryClock
} from "$lib/shared/lorebooks/storyDate"
import { parseStoryCalendar, storyCalendarProblems } from "@serene-pub/sdk"
import {
	clockColumns,
	clockOfNow,
	clockProblem,
	datedRowsOf,
	forkAtNowOf,
	lockBookCalendar,
	ownerTimeZoneOf,
	readBookStoryTime,
	storyNowOf,
	storyStartOf
} from "$lib/server/state/storyTime"
import { mostRecentBranchOf } from "$lib/server/state/reading"
import { rawRows } from "$lib/server/db/rawRows"
import { historyDateColumns } from "$lib/server/state/lineSql"
import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
import {
	assertOwnedBook,
	assertReadableBook
} from "$lib/server/utils/ownedBook"

/**
 * The family's reply: the stored story time plus each line's present as
 * `storyNowOf` reads it — what a session following the line stands at
 * (DESIGN-story-time P3), so session settings can show it and start from it.
 */
async function storyTimeReply(
	lorebookId: number,
	userId: number
): Promise<Sockets.Lorebooks.BookStoryTime> {
	const time = await readBookStoryTime(db, lorebookId)
	const presentOn = async (branchId: number | null) => {
		const now = await storyNowOf(db, lorebookId, branchId)
		return now ? clockOfNow(now) : null
	}
	// 🚧 Where a new session starts: on the line it follows by default; `today`
	// is today in this user's zone (a relay carries the actor's).
	const startBranch = await mostRecentBranchOf(db, lorebookId)
	// The book's dated rows load once for the start and the fork dates.
	const shared: NonNullable<Parameters<typeof storyStartOf>[1]["shared"]> = {}
	const started = await storyStartOf(db, {
		lorebookId,
		branchId: startBranch,
		shared,
		timeZone: await ownerTimeZoneOf(db, userId)
	})
	const presents = {
		main: await presentOn(null),
		branches: await Promise.all(
			time.clocks.branches.map(async (b) => ({
				branchId: b.branchId,
				present: await presentOn(b.branchId)
			}))
		)
	}
	return {
		...time,
		start: {
			branchId: startBranch,
			date: "clock" in started ? started.clock : null,
			cause: started.cause
		},
		presents,
		forkAtNow: await forkAtNowOf(db, lorebookId, presents, shared)
	}
}

/**
 * The book's story time, to the people it is shared with: their open book
 * spells its dates through this calendar and reads its present off this
 * clock. Sent as the READ (`lorebooks:storyTime`), the one event every
 * reader's view listens to; the payload is the book's, the same for anyone.
 */
async function relayStoryTime(
	socket: { io?: unknown; user?: { id: number } | null },
	lorebookId: number,
	res: Sockets.Lorebooks.BookStoryTime
) {
	await relayToBookReaders(socket, lorebookId, "lorebooks:storyTime", async () => res)
}

export const lorebookStoryTimeHandler: Handler<
	Sockets.Lorebooks.StoryTime.Params,
	Sockets.Lorebooks.StoryTime.Response
> = refusable(
	"lorebooks:storyTime",
	async (socket, params: Sockets.Lorebooks.StoryTime.Params, emitToUser) => {
		// A read: owner, share recipient or admin (lane A3).
		await assertReadableBook(db, socket.user!.id, params.lorebookId, {
			isAdmin: !!socket.user?.isAdmin
		})
		const res = await storyTimeReply(params.lorebookId, socket.user!.id)
		emitToUser("lorebooks:storyTime", res)
		return res
	},
	"The book's story time could not be read."
)

/**
 * What each of `lines` carries about the Memories on it, from one
 * `memoryRowsOnLines` statement: how many characters (`memoryCharactersOf`:
 * those with a version not retired), and whether one is dated later than the
 * line's fork date (`clockPastDeleted`'s rule).
 */
export async function memoryOfLines(
	h: Db,
	lines: readonly {
		id: number
		forkedFromBranchId?: number | null
		forkYear?: number | null
		forkMonth?: number | null
		forkDay?: number | null
	}[]
): Promise<
	(id: number) => { memoryCharacters: number; memoryLaterThanFork: boolean }
> {
	const remembered = await memoryRowsOnLines(
		h,
		lines.map((l) => l.id)
	)
	return (id) => {
		const line = lines.find((l) => l.id === id)!
		const rows = remembered.filter((r) => r.remembersAsOfBranchId === id)
		return {
			memoryCharacters: memoryCharactersOf(rows),
			memoryLaterThanFork: rows.some((r) => {
				if (r.retiredOrder != null) return false
				const clock = { ...castMemoryOf(r).remembersAsOf!.date }
				return clockPastDeleted(clock, line) !== clock
			})
		}
	}
}

/**
 * The book's lines (plan B6, contract E-6): main first (`id` null, named
 * "main"), then every branch in the order it was made. Each line carries what
 * `memoryOfLines` says of the Memories on it.
 */
export async function bookLinesReply(
	lorebookId: number
): Promise<Sockets.Lorebooks.Lines.Response> {
	const branches = await db
		.select({
			id: schema.lorebookBranches.id,
			name: schema.lorebookBranches.name,
			forkedFromBranchId: schema.lorebookBranches.forkedFromBranchId,
			forkYear: schema.lorebookBranches.forkYear,
			forkMonth: schema.lorebookBranches.forkMonth,
			forkDay: schema.lorebookBranches.forkDay
		})
		.from(schema.lorebookBranches)
		.where(eq(schema.lorebookBranches.lorebookId, lorebookId))
		.orderBy(schema.lorebookBranches.id)
	const memoryOf = await memoryOfLines(db, branches)
	return {
		lorebookId,
		lines: [
			{
				id: null,
				name: "main",
				forkedFromBranchId: null,
				forkYear: null,
				forkMonth: null,
				forkDay: null,
				memoryCharacters: 0,
				memoryLaterThanFork: false
			},
			...branches.map((b) => ({
				id: b.id,
				name: b.name,
				forkedFromBranchId: b.forkedFromBranchId ?? null,
				forkYear: b.forkYear ?? null,
				forkMonth: b.forkMonth ?? null,
				forkDay: b.forkDay ?? null,
				...memoryOf(b.id)
			}))
		]
	}
}

export const lorebookLinesHandler: Handler<
	Sockets.Lorebooks.Lines.Params,
	Sockets.Lorebooks.Lines.Response
> = refusable(
	"lorebooks:lines",
	async (socket, params: Sockets.Lorebooks.Lines.Params, emitToUser) => {
		// A read: owner, share recipient or admin (lane A3).
		await assertReadableBook(db, socket.user!.id, params.lorebookId, {
			isAdmin: !!socket.user?.isAdmin
		})
		const res = await bookLinesReply(params.lorebookId)
		emitToUser("lorebooks:lines", res)
		return res
	},
	"The book's lines could not be read."
)

/** The most points one line of a `lorebooks:lineSpans` reply holds. */
export const LINE_SPAN_POINTS_PER_LINE = 200
/** The most points a whole `lorebooks:lineSpans` reply holds, however many lines. */
export const LINE_SPAN_POINTS_PER_REPLY = 1000

const POINT_KIND_RANK = { history: 0, amendment: 1, version: 2 } as const

type Found = {
	year: number
	month: number | null
	day: number | null
	kind: Sockets.Lorebooks.LineSpans.Point["kind"]
	label: string
}

/** One line's kept date, as the database returns it. */
export type LineSpanRow = {
	branchId: number | null
	year: number
	month: number | null
	day: number | null
	rank: number
	/** The history entry's title, the amendment's entry title, or the cast member's name. */
	title: string | null
	/** The amended entry's id (amendments only). */
	ref: number | null
	/** Every distinct date on the row's line, before the cap. */
	pointCount: number
}

/**
 * The capped rows behind `bookLineSpansReply`, in one statement: the three
 * sources as one union, one row per (line, distinct date) — the first by rank,
 * then id — and each line's latest `perLine` dates. The cap is the query's.
 */
export async function lineSpanRows(
	lorebookId: number,
	lineIds: Array<number | null>,
	perLine: number
): Promise<LineSpanRow[]> {
	const E = schema.lorebookEntries
	const A = schema.entryAmendments
	const V = schema.characterVersions
	const B = schema.lorebookBindings
	const date = historyDateColumns(E.fields)
	const branches = lineIds.filter((id): id is number => id !== null)
	const onLines = lineIds.includes(null)
		? branches.length
			? sql`(u.branch_id is null or u.branch_id in (${sql.join(
					branches.map((id) => sql`${id}`),
					sql`, `
				)}))`
			: sql`u.branch_id is null`
		: branches.length
			? sql`u.branch_id in (${sql.join(
					branches.map((id) => sql`${id}`),
					sql`, `
				)})`
			: sql`false`
	const result = await db.execute(sql`
		select d.branch_id as "branchId", d.year, d.month, d.day, d.rank, d.title, d.ref,
			d.point_count::int as "pointCount"
		from (
			select e.*,
				count(*) over (partition by e.branch_id) as point_count,
				row_number() over (
					partition by e.branch_id
					order by e.year desc, e.month desc nulls last, e.day desc nulls last
				) as n
			from (
				select distinct on (u.branch_id, u.year, u.month, u.day)
					u.branch_id, u.year, u.month, u.day, u.rank, u.id, u.title, u.ref
				from (
					select ${E.branchId} as branch_id, ${date.year}::int as year,
						${date.month}::int as month, ${date.day}::int as day,
						${POINT_KIND_RANK.history}::int as rank, ${E.id} as id,
						${E.title}::text as title, null::int as ref
					from ${E}
					where ${E.lorebookId} = ${lorebookId}
						and ${E.typeId} = ${HISTORY_TYPE_ID}
						and ${date.year} is not null
					union all
					select ${A.branchId}, ${A.year}, ${A.month}, ${A.day},
						${POINT_KIND_RANK.amendment}::int, ${A.id},
						${E.title}::text, ${A.entryId}
					from ${A}
					left join ${E} on ${E.id} = ${A.entryId}
					where ${A.lorebookId} = ${lorebookId}
						and ${A.base} is null
						and ${A.year} is not null
					union all
					select ${V.branchId}, ${V.year}, ${V.month}, ${V.day},
						${POINT_KIND_RANK.version}::int, ${V.id},
						${B.name}::text, null::int
					from ${V}
					left join ${B} on ${B.id} = ${V.castMemberId}
					where ${V.lorebookId} = ${lorebookId}
						and ${V.castMemberId} is not null
						and ${V.year} is not null
				) u
				where ${onLines}
				order by u.branch_id, u.year, u.month, u.day, u.rank, u.id
			) e
		) d
		where d.n <= ${perLine}
	`)
	return rawRows<LineSpanRow>(result)
}

/**
 * Each line's dated points and the asker's own sessions that read it.
 *
 * A point is one distinct date (year, month, day) among the line's OWN rows:
 * dated history entries, entry amendments that are not held, and cast
 * versions. A date's kind is its first row's, history before amendment before
 * version, and its label that row's (lowest id). Points run oldest first; each
 * line keeps its latest `min(LINE_SPAN_POINTS_PER_LINE,
 * floor(LINE_SPAN_POINTS_PER_REPLY / lines))`, and `pointCount` counts every
 * date. A book with its timeline off has no points. Sessions are only the
 * asker's, read by lorebook and line (a session's notes are read by their
 * session), most recently updated first.
 */
export async function bookLineSpansReply(
	lorebookId: number,
	userId: number
): Promise<Sockets.Lorebooks.LineSpans.Response> {
	const { lines } = await bookLinesReply(lorebookId)
	const lineIds = lines.map((l) => l.id)
	const perLine = Math.min(
		LINE_SPAN_POINTS_PER_LINE,
		Math.floor(LINE_SPAN_POINTS_PER_REPLY / lines.length)
	)

	const byLine = new Map<number | null, Found[]>(
		lineIds.map((id) => [id, []])
	)
	const counts = new Map<number | null, number>(lineIds.map((id) => [id, 0]))

	if (await timelineOfBook(db, lorebookId)) {
		for (const r of await lineSpanRows(lorebookId, lineIds, perLine)) {
			const found = byLine.get(r.branchId)
			if (!found) continue
			counts.set(r.branchId, r.pointCount)
			const kind =
				r.rank === POINT_KIND_RANK.history
					? "history"
					: r.rank === POINT_KIND_RANK.amendment
						? "amendment"
						: "version"
			found.push({
				year: r.year,
				month: r.month,
				day: r.day,
				kind,
				label:
					kind === "history"
						? r.title || "History entry"
						: kind === "amendment"
							? `Amendment to “${r.title || `entry ${r.ref}`}”`
							: `Amendment to ${r.title || "a cast member"}`
			})
		}
	}

	// The asker's sessions on this book, or reading it as their own notes.
	const [book] = await db
		.select({ sessionId: schema.lorebooks.sessionId })
		.from(schema.lorebooks)
		.where(eq(schema.lorebooks.id, lorebookId))
		.limit(1)
	const readers = await db
		.select({
			id: schema.sessions.id,
			name: schema.sessions.name,
			branchId: schema.sessions.lorebookBranchId
		})
		.from(schema.sessions)
		.where(
			and(
				eq(schema.sessions.userId, userId),
				book?.sessionId != null
					? or(
							eq(schema.sessions.lorebookId, lorebookId),
							and(
								eq(schema.sessions.id, book.sessionId),
								isNull(schema.sessions.lorebookId)
							)
						)
					: eq(schema.sessions.lorebookId, lorebookId)
			)
		)
		.orderBy(desc(schema.sessions.updatedAt))

	return {
		lorebookId,
		lines: lineIds.map((id) => {
			const kept = byLine.get(id)!.sort(compareDates)
			return {
				id,
				points: kept.map((p) => ({
					year: p.year,
					month: p.month,
					day: p.day,
					kind: p.kind,
					label: p.label
				})),
				pointCount: counts.get(id)!,
				sessions: readers
					.filter((r) => (r.branchId ?? null) === id)
					.map((r) => ({ id: r.id, name: r.name ?? null }))
			}
		})
	}
}

export const lorebookLineSpansHandler: Handler<
	Sockets.Lorebooks.LineSpans.Params,
	Sockets.Lorebooks.LineSpans.Response
> = refusable(
	"lorebooks:lineSpans",
	async (socket, params: Sockets.Lorebooks.LineSpans.Params, emitToUser) => {
		// A read: owner, share recipient or admin; a session's notes only for its owner.
		await assertReadableBook(db, socket.user!.id, params.lorebookId, {
			isAdmin: !!socket.user?.isAdmin
		})
		const res = await bookLineSpansReply(params.lorebookId, socket.user!.id)
		emitToUser("lorebooks:lineSpans", res)
		return res
	},
	"The book's lines could not be read."
)

/** The preflight's answer, for a proposed calendar, read through `handle`. */
async function preflight(handle: Db, lorebookId: number, calendar: unknown) {
	const problems = calendar === null ? [] : storyCalendarProblems(calendar)
	const stranded = problems.length
		? []
		: datesThatDoNotLand(
				await datedRowsOf(handle, lorebookId),
				readStoryCalendar(calendar)
			)
	return { problems, stranded }
}

export const lorebookCheckCalendarHandler: Handler<
	Sockets.Lorebooks.CheckCalendar.Params,
	Sockets.Lorebooks.CheckCalendar.Response
> = refusable(
	"lorebooks:checkCalendar",
	async (socket, params: Sockets.Lorebooks.CheckCalendar.Params, emitToUser) => {
		await assertOwnedBook(db, socket.user!.id, params.lorebookId)
		const { problems, stranded } = await preflight(
			db,
			params.lorebookId,
			params.calendar ?? null
		)
		const res: Sockets.Lorebooks.CheckCalendar.Response = {
			lorebookId: params.lorebookId,
			problems,
			stranded
		}
		emitToUser("lorebooks:checkCalendar", res)
		return res
	},
	"The calendar could not be checked."
)

/**
 * Declare, change or clear the book's calendar.
 *
 * ⚠ **Refused while any dated row would not land** (§0, "Climbing a rung").
 * The author fixes them in place from the preflight list; the calendar never
 * re-dates a row on their behalf. Going back to free-form (`null`) always
 * passes: it keeps every part the author typed and only stops spelling and
 * stepping by the calendar — nothing stored is derived from it yet (no
 * `day_index`, no schedules; P2 and P4 are not built).
 *
 * ⚠ The preflight and the write are one transaction under the book's lock
 * (`lockBookCalendar`, A18(d)), which every dated write takes around its own
 * check and row: a date written between the two could not be listed and would
 * land outside the calendar.
 */
export const lorebookSetCalendarHandler: Handler<
	Sockets.Lorebooks.SetCalendar.Params,
	Sockets.Lorebooks.SetCalendar.Response
> = refusable(
	"lorebooks:setCalendar",
	async (socket, params: Sockets.Lorebooks.SetCalendar.Params, emitToUser) => {
		await assertOwnedBook(db, socket.user!.id, params.lorebookId)
		const primerProblem = await primerRowEditProblem(db, params.lorebookId)
		if (primerProblem) throw new Error(primerProblem)
		if (!(await timelineOfBook(db, params.lorebookId)))
			throw new Error(TIMELINE_OFF_SENTENCES.dated)
		// Throws with every fault named; a malformed calendar is never repaired.
		const calendar = parseStoryCalendar(params.calendar ?? null)
		await db.transaction(async (tx) => {
			await lockBookCalendar(tx, params.lorebookId)
			const { stranded } = await preflight(tx, params.lorebookId, calendar)
			if (stranded.length)
				throw new Error(
					`${stranded.length} dated ${stranded.length === 1 ? "row does" : "rows do"} not fit this calendar: ` +
						stranded
							.slice(0, 5)
							.map((s) => `${s.label} (${s.problem})`)
							.join("; ") +
						(stranded.length > 5 ? "; …" : "")
				)
			await tx
				.update(schema.lorebooks)
				.set({ storyCalendar: calendar })
				.where(eq(schema.lorebooks.id, params.lorebookId))
		})
		const res = await storyTimeReply(params.lorebookId, socket.user!.id)
		emitToUser("lorebooks:setCalendar", res)
		await relayStoryTime(socket, params.lorebookId, res)
		return res
	},
	"The calendar could not be saved."
)

/**
 * Set or clear one line's clock. `branchId` null is main; `clock` null clears
 * it, and the line's now falls back to its newest history entry.
 */
export const lorebookSetClockHandler: Handler<
	Sockets.Lorebooks.SetClock.Params,
	Sockets.Lorebooks.SetClock.Response
> = refusable(
	"lorebooks:setClock",
	async (socket, params: Sockets.Lorebooks.SetClock.Params, emitToUser) => {
		await assertOwnedBook(db, socket.user!.id, params.lorebookId)
		const primerProblem = await primerRowEditProblem(db, params.lorebookId)
		if (primerProblem) throw new Error(primerProblem)
		if (!(await timelineOfBook(db, params.lorebookId)))
			throw new Error(TIMELINE_OFF_SENTENCES.clock)
		const branchId = params.branchId ?? null
		if (branchId !== null) {
			const [line] = await db
				.select({ id: schema.lorebookBranches.id })
				.from(schema.lorebookBranches)
				.where(
					and(
						eq(schema.lorebookBranches.id, branchId),
						eq(schema.lorebookBranches.lorebookId, params.lorebookId)
					)
				)
			if (!line) throw new Error("That branch is not a line of this book.")
		}
		const clock: StoryClock | null = params.clock ?? null
		const columns = clockColumns(clock)
		// Checked and written under the book's lock, as every dated write is
		// (`lockBookCalendar`).
		await db.transaction(async (tx) => {
			await lockBookCalendar(tx, params.lorebookId)
			if (clock) {
				const time = await readBookStoryTime(tx, params.lorebookId)
				const problem = clockProblem(clock, time.calendar)
				if (problem) throw new Error(problem)
			}
			if (branchId === null)
				await tx
					.update(schema.lorebooks)
					.set(columns)
					.where(eq(schema.lorebooks.id, params.lorebookId))
			else
				await tx
					.update(schema.lorebookBranches)
					.set(columns)
					.where(eq(schema.lorebookBranches.id, branchId))
		})
		const res = await storyTimeReply(params.lorebookId, socket.user!.id)
		emitToUser("lorebooks:setClock", res)
		await relayStoryTime(socket, params.lorebookId, res)
		return res
	},
	"The clock could not be set."
)

export function registerLorebookStoryTimeHandlers(
	socket: any,
	emitToUser: (event: string, data: any) => void,
	register: (
		socket: any,
		handler: Handler<any, any>,
		emitToUser: (event: string, data: any) => void
	) => void
) {
	register(socket, lorebookStoryTimeHandler, emitToUser)
	register(socket, lorebookCheckCalendarHandler, emitToUser)
	register(socket, lorebookSetCalendarHandler, emitToUser)
	register(socket, lorebookSetClockHandler, emitToUser)
	register(socket, lorebookLinesHandler, emitToUser)
	register(socket, lorebookLineSpansHandler, emitToUser)
}
