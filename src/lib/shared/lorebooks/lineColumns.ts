/**
 * `lineColumns` — the line navigator's date-placed model: where each line of a
 * lorebook sits on a date axis and in which drawing column. Pure: no DOM, no
 * Svelte, no I/O. The output is abstract (`along` a distance on the axis,
 * `column` an integer), never pixels, so a vertical and a horizontal drawing
 * read the same model.
 *
 * Rules:
 * - Dates are days: a clock or a point contributes `{ year, month, day }` only
 *   (a day without a month is dropped). Order and equality are `compareDates`;
 *   `dateValue` only measures the gap between two neighbouring ticks.
 * - A branch's fork date is its own first cut (`lineOf`'s first step); main
 *   has none. A branch with a fork date starts at it: its points dated before
 *   it belong to the parent's axis only, and a present before it is drawn at
 *   the fork (the present keeps its own date). Otherwise a line's span runs
 *   from the earliest to the latest of its present and its own points. An end
 *   is never before a start.
 * - A line with none of those dates that has dated forks is placed: it spans
 *   from the earliest to the latest fork date (a dated line with no fork date
 *   counts at its start) among its nearest dated descendants, reached through
 *   dateless children. It has no present and no points.
 * - A line with none of those dates and no dated descendant is undated: it is
 *   listed in `undated`, never placed, never given a placeholder date.
 * - Extra dates (the played dates, while Played order is on), each reduced to
 *   its day, join the axis as ticks. They never place, extend, start, end or
 *   column a line, and never touch `undated`.
 * - The axis has one tick per distinct date among the placed lines; the first
 *   is at 0 and each next is the previous plus `clamp(log2(1 + days apart),
 *   MIN_GAP, MAX_GAP)`. Every `along` in the output is a tick's `along`.
 * - A branch hangs under its fork parent, or under main when that parent is
 *   missing or the branch sits in a cycle of parents (the line tree's rule).
 *   A fork leaves from the nearest placed line up that chain; with none placed
 *   the branch has no fork record. When its fork date is before that line's
 *   first date, it leaves from the nearest line up the chain whose span covers
 *   the date (the nearest placed line when none does). A fork is drawn at its
 *   fork date; a fork with no date is drawn at its start.
 * - Main, when placed, takes drawing column 0 and no other line ever does.
 *   The rest are placed by start date then id, each only after the line it
 *   forks from; each takes the lowest free column beyond that line's column.
 *   A column is free when no occupant's span meets the line's span; spans that
 *   only touch meet, so one line's dashed tail never runs onto another's rail.
 * - The same input in any order gives a deep-equal result: every sort has a
 *   total key. Points of one date on one line collapse to the first by date,
 *   kind (history, amendment, version), then label.
 * - Points are never merged here; that belongs to the drawing at its scale.
 */
import { lineOf, type LineBranch } from "./lineReading"
import {
	compareDates,
	dateValue,
	formatDate,
	type StoryCalendar,
	type StoryClock,
	type StoryDate
} from "./storyDate"

export type PointKind = "history" | "amendment" | "version"
/** One dated point as the read sends it. */
export interface DrawingColumnPointIn {
	year: number
	month: number | null
	day: number | null
	kind: PointKind
	label: string
}
/** One line's points as `lorebooks:lineSpans` sends them (null id is main). */
export interface DrawingColumnSpanIn {
	id: number | null
	points: readonly DrawingColumnPointIn[]
}
export interface DrawingColumnPresentsIn {
	main: StoryClock | null
	branches: readonly { branchId: number; present: StoryClock | null }[]
}

export interface AxisTick {
	date: StoryDate
	along: number
	label: string
}
export interface DrawnPoint {
	date: StoryDate
	along: number
	kind: PointKind
	label: string
}
export interface DrawnLine {
	/** Null is main. */
	id: number | null
	/** The line it hangs under (main is null); for main itself also null. */
	parentId: number | null
	/** Fork depth: main 0. */
	depth: number
	column: number
	start: number
	end: number
	startDate: StoryDate
	endDate: StoryDate
	present: { date: StoryDate; along: number } | null
	/** The line's own points, oldest first. */
	points: DrawnPoint[]
}
export interface DrawnFork {
	/** The nearest positioned line up the chain the fork leaves from (null is main). */
	fromId: number | null
	childId: number
	fromColumn: number
	toColumn: number
	/** The child's fork date, or its start when it has no fork date. */
	along: number
	date: StoryDate
}
export interface LineColumns {
	/** Placement order (see the column rule above). */
	columns: DrawnLine[]
	axis: AxisTick[]
	forks: DrawnFork[]
	/** Lines with nothing dated, main first then by id. */
	undated: (number | null)[]
	/** 1 + the highest column used (0 when nothing is placed). */
	columnCount: number
}

export const MIN_GAP = 1
export const MAX_GAP = 8

const KIND_ORDER: Record<PointKind, number> = {
	history: 0,
	amendment: 1,
	version: 2
}

const dayOf = (d: {
	year: number
	month?: number | null
	day?: number | null
}): StoryDate => {
	const month = d.month ?? null
	return { year: d.year, month, day: month == null ? null : (d.day ?? null) }
}

const byLabel = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

interface Pending {
	id: number | null
	parentId: number | null
	depth: number
	anchorId: number | null | undefined // undefined: no placed line up the chain
	forkDate: StoryDate | null
	startDate: StoryDate
	endDate: StoryDate
	present: StoryDate | null
	/** Where the present is drawn: the present, or the fork date when the present is before it. */
	presentAt: StoryDate | null
	points: { date: StoryDate; kind: PointKind; label: string }[]
}

/** The line each branch hangs under: its fork parent, or main (null) when that parent is missing or the branch is in a cycle of parents. */
export function parentsOf(
	branches: readonly LineBranch[]
): Map<number, number | null> {
	const byId = new Map(branches.map((b) => [b.id, b]))
	const parents = new Map<number, number | null>()
	for (const b of branches) {
		const first = b.forkedFromBranchId ?? null
		let parent = first != null && byId.has(first) ? first : null
		const seen = new Set<number>()
		let cursor = parent
		while (cursor != null && !seen.has(cursor)) {
			if (cursor === b.id) {
				parent = null
				break
			}
			seen.add(cursor)
			cursor = byId.get(cursor)?.forkedFromBranchId ?? null
		}
		parents.set(b.id, parent)
	}
	return parents
}

export function lineColumns(
	lines: readonly LineBranch[],
	spans: readonly DrawingColumnSpanIn[] | null,
	presents: DrawingColumnPresentsIn | null,
	calendar: StoryCalendar | null,
	extraDates?: readonly StoryDate[] | null
): LineColumns {
	const branches = [...lines].sort((a, b) => a.id - b.id)
	const parents = parentsOf(branches)
	const ids: (number | null)[] = [null, ...branches.map((b) => b.id)]

	const pointsOf = new Map<number | null, DrawingColumnPointIn[]>()
	for (const s of spans ?? []) {
		const list = pointsOf.get(s.id) ?? []
		list.push(...s.points)
		pointsOf.set(s.id, list)
	}
	const presentOf = (id: number | null): StoryDate | null => {
		if (!presents) return null
		const clocks =
			id == null
				? [presents.main]
				: presents.branches
						.filter((p) => p.branchId === id)
						.map((p) => p.present)
		let best: StoryDate | null = null
		for (const c of clocks) {
			if (!c) continue
			const d = dayOf(c)
			if (!best || compareDates(d, best) > 0) best = d
		}
		return best
	}

	const depthOf = (id: number | null): number => {
		let depth = 0
		for (let c = id; c != null; c = parents.get(c) ?? null) depth++
		return depth
	}

	// Each line's own dates; a line with none is undated.
	const dated = new Map<number | null, Pending>()
	const undated: (number | null)[] = []
	for (const id of ids) {
		const cut =
			id == null ? null : (lineOf(id, branches).steps[1]?.cut ?? null)
		const present = presentOf(id)
		const raw = (pointsOf.get(id) ?? []).map((p) => ({
			date: dayOf(p),
			kind: p.kind,
			label: p.label
		}))
		raw.sort(
			(a, b) =>
				compareDates(a.date, b.date) ||
				KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
				byLabel(a.label, b.label)
		)
		const points: Pending["points"] = []
		for (const p of raw) {
			if (cut && compareDates(p.date, dayOf(cut)) < 0) continue
			const last = points[points.length - 1]
			if (last && compareDates(last.date, p.date) === 0) continue
			points.push(p)
		}
		const presentAt =
			present && cut && compareDates(present, dayOf(cut)) < 0
				? dayOf(cut)
				: present
		const all: StoryDate[] = [
			...(cut ? [dayOf(cut)] : []),
			...(presentAt ? [presentAt] : []),
			...points.map((p) => p.date)
		]
		if (all.length === 0) {
			undated.push(id)
			continue
		}
		all.sort(compareDates)
		dated.set(id, {
			id,
			parentId: id == null ? null : (parents.get(id) ?? null),
			depth: depthOf(id),
			anchorId: undefined,
			forkDate: cut ? dayOf(cut) : null,
			startDate: all[0],
			endDate: all[all.length - 1],
			present,
			presentAt,
			points
		})
	}

	// A line with no dates of its own is placed when forks of it are dated: it
	// spans the fork dates of its nearest dated descendants, reached through
	// dateless children.
	const childrenOf = new Map<number | null, number[]>()
	for (const b of branches) {
		const parent = parents.get(b.id) ?? null
		childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), b.id])
	}
	const undatedSet = new Set(undated)
	const reachedDates = (id: number | null): StoryDate[] =>
		(childrenOf.get(id) ?? []).flatMap((child) => {
			const own = dated.get(child)
			if (own) return [own.forkDate ?? own.startDate]
			return undatedSet.has(child) ? reachedDates(child) : []
		})
	for (const id of undated) {
		const reached = reachedDates(id).sort(compareDates)
		if (reached.length === 0) continue
		dated.set(id, {
			id,
			parentId: id == null ? null : (parents.get(id) ?? null),
			depth: depthOf(id),
			anchorId: undefined,
			forkDate: null,
			startDate: reached[0],
			endDate: reached[reached.length - 1],
			present: null,
			presentAt: null,
			points: []
		})
	}
	const unplaced = undated.filter((id) => !dated.has(id))

	// The nearest placed line up each branch's parent chain; a fork dated before
	// that line's first date leaves from the nearest line whose span covers it.
	for (const p of dated.values()) {
		if (p.id == null) continue
		const chain: Pending[] = []
		let cursor: number | null = p.parentId
		for (;;) {
			const up = dated.get(cursor)
			if (up) chain.push(up)
			if (cursor == null) break
			cursor = parents.get(cursor) ?? null
		}
		const nearest = chain[0]
		if (!nearest) continue
		const fork = p.forkDate
		const covering =
			fork && compareDates(fork, nearest.startDate) < 0
				? chain.find(
						(c) =>
							compareDates(c.startDate, fork) <= 0 &&
							compareDates(fork, c.endDate) <= 0
					)
				: undefined
		p.anchorId = (covering ?? nearest).id
	}

	// The axis.
	const every: StoryDate[] = []
	for (const p of dated.values()) {
		every.push(p.startDate, p.endDate)
		if (p.presentAt) every.push(p.presentAt)
		for (const pt of p.points) every.push(pt.date)
	}
	for (const d of extraDates ?? []) every.push(dayOf(d))
	every.sort(compareDates)
	const axis: AxisTick[] = []
	for (const d of every) {
		const last = axis[axis.length - 1]
		if (last && compareDates(last.date, d) === 0) continue
		const along = last
			? last.along +
				Math.min(
					MAX_GAP,
					Math.max(
						MIN_GAP,
						Math.log2(1 + (dateValue(d) - dateValue(last.date)))
					)
				)
			: 0
		axis.push({ date: d, along, label: formatDate(d, calendar) })
	}
	const alongOf = (d: StoryDate): number => {
		let lo = 0
		let hi = axis.length - 1
		while (lo < hi) {
			const mid = (lo + hi) >> 1
			if (compareDates(axis[mid].date, d) < 0) lo = mid + 1
			else hi = mid
		}
		return axis[lo].along
	}

	// Placement order, then columns.
	const order = [...dated.values()]
		.filter((p) => p.id != null)
		.sort(
			(a, b) =>
				compareDates(a.startDate, b.startDate) ||
				(a.id as number) - (b.id as number)
		)
	const placed = new Map<number | null, DrawnLine>()
	const occupants = new Map<number, DrawnLine[]>()
	const columns: DrawnLine[] = []
	const place = (p: Pending, column: number) => {
		const line: DrawnLine = {
			id: p.id,
			parentId: p.parentId,
			depth: p.depth,
			column,
			start: alongOf(p.startDate),
			end: alongOf(p.endDate),
			startDate: p.startDate,
			endDate: p.endDate,
			present: p.present
				? { date: p.present, along: alongOf(p.presentAt ?? p.present) }
				: null,
			points: p.points.map((pt) => ({ ...pt, along: alongOf(pt.date) }))
		}
		placed.set(p.id, line)
		const list = occupants.get(column) ?? []
		list.push(line)
		occupants.set(column, list)
		columns.push(line)
	}
	const mainPending = dated.get(null)
	if (mainPending) place(mainPending, 0)
	const waiting = [...order]
	while (waiting.length > 0) {
		const at = waiting.findIndex(
			(p) => p.anchorId === undefined || placed.has(p.anchorId)
		)
		const p = waiting.splice(at, 1)[0]
		const base =
			p.anchorId === undefined ? 0 : placed.get(p.anchorId)!.column
		const start = alongOf(p.startDate)
		const end = alongOf(p.endDate)
		let column = base + 1
		while (
			(occupants.get(column) ?? []).some(
				(o) => o.start <= end && start <= o.end
			)
		)
			column++
		place(p, column)
	}

	const forks: DrawnFork[] = []
	for (const line of columns) {
		if (line.id == null) continue
		const { anchorId, forkDate } = dated.get(line.id)!
		if (anchorId === undefined) continue
		forks.push({
			fromId: anchorId,
			childId: line.id,
			fromColumn: placed.get(anchorId)!.column,
			toColumn: line.column,
			along: forkDate ? alongOf(forkDate) : line.start,
			date: forkDate ?? line.startDate
		})
	}

	return {
		columns,
		axis,
		forks,
		undated: unplaced,
		columnCount: columns.reduce((m, l) => Math.max(m, l.column + 1), 0)
	}
}
