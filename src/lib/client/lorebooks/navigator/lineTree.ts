/**
 * The lorebook's lines as one tree, for the line picker: main at the root,
 * each line's own dated points and its forks merged in date order beneath it.
 *
 * Pure. The same lines in any order make the same tree. A branch whose parent
 * is missing, or which sits in a cycle of parents, hangs under main.
 *
 * ⚠ Ordering is `compareDates`; nothing here packs a date into a number.
 */
import {
	forkDateOf,
	lineOf,
	rowReadsOnLine
} from "$lib/shared/lorebooks/lineReading"
import { parentsOf } from "$lib/shared/lorebooks/lineColumns"
import {
	compareDates,
	type StoryClock,
	type StoryDate
} from "$lib/shared/lorebooks/storyDate"

type Branch = Sockets.Amendments.Branch
type Presents = Sockets.Lorebooks.BookStoryTime["presents"]
type Spans = Sockets.Lorebooks.LineSpans.Response

export interface LinePointNode {
	type: "point"
	/** `point:<main|id>:<y>-<m or _>-<d or _>` */
	value: string
	branchId: number | null
	date: StoryDate
	kind: "history" | "amendment" | "version"
	label: string
}

export interface LineNode {
	type: "line"
	/** `line:main` or `line:<id>` */
	value: string
	/** Null is main. */
	branchId: number | null
	name: string
	parentId: number | null
	/** Fork depth: main is 0. */
	depth: number
	forkDate: StoryDate | null
	present: StoryClock | null
	sessions: { id: number; name: string | null }[]
	/** The line's own points; the latest only when the server capped them. */
	points: LinePointNode[]
	pointCount: number
	children: LineTreeNode[]
}

export type LineTreeNode = LineNode | LinePointNode

export const lineValueOf = (branchId: number | null): string =>
	`line:${branchId ?? "main"}`

const part = (n: number | null | undefined) => (n == null ? "_" : String(n))

export const pointValueOf = (
	branchId: number | null,
	date: StoryDate
): string =>
	`point:${branchId ?? "main"}:${date.year}-${part(date.month)}-${part(date.day)}`

export function lineTreeOf(input: {
	branches: readonly Branch[]
	presents: Presents | null
	spans: Spans | null
}): LineNode {
	const { branches, presents, spans } = input
	const parents = parentsOf(branches)
	const spanOf = (id: number | null) =>
		spans?.lines.find((l) => l.id === id) ?? null
	const presentOf = (id: number | null): StoryClock | null => {
		if (!presents) return null
		if (id == null) return presents.main ?? null
		return presents.branches.find((b) => b.branchId === id)?.present ?? null
	}

	const make = (
		branch: Branch | null,
		depth: number,
		parentId: number | null
	): LineNode => {
		const id = branch?.id ?? null
		const span = spanOf(id)
		const points: LinePointNode[] = (span?.points ?? []).map((p) => {
			const date: StoryDate = { year: p.year, month: p.month, day: p.day }
			return {
				type: "point",
				value: pointValueOf(id, date),
				branchId: id,
				date,
				kind: p.kind,
				label: p.label
			}
		})
		const forks = branches
			.filter((b) => (parents.get(b.id) ?? null) === id && b.id !== id)
			.map((b) => ({ branch: b, date: forkDateOf(b) }))
		type Item =
			| { rank: 0; date: StoryDate; point: LinePointNode }
			| { rank: 1; date: StoryDate | null; branch: Branch }
		const items: Item[] = [
			...points.map(
				(point): Item => ({ rank: 0, date: point.date, point })
			),
			...forks.map(
				({ branch: b, date }): Item => ({
					rank: 1,
					date,
					branch: b
				})
			)
		]
		items.sort((a, b) => {
			if (a.date && b.date) {
				const byDate = compareDates(a.date, b.date)
				if (byDate) return byDate
				if (a.rank !== b.rank) return a.rank - b.rank
			} else if (a.date || b.date) {
				return a.date ? -1 : 1
			}
			if (a.rank === 1 && b.rank === 1) return a.branch.id - b.branch.id
			return a.rank - b.rank
		})
		return {
			type: "line",
			value: lineValueOf(id),
			branchId: id,
			name: branch?.name ?? "Main",
			parentId,
			depth,
			forkDate: branch ? forkDateOf(branch) : null,
			present: presentOf(id),
			sessions: span?.sessions ?? [],
			points,
			pointCount: span?.pointCount ?? 0,
			children: items.map((item) =>
				item.rank === 0 ? item.point : make(item.branch, depth + 1, id)
			)
		}
	}
	return make(null, 0, null)
}

/** Every line node under `root` (and `root`), parents before children. */
export function linesOf(root: LineNode): LineNode[] {
	const out: LineNode[] = []
	const walk = (node: LineNode) => {
		out.push(node)
		for (const child of node.children)
			if (child.type === "line") walk(child)
	}
	walk(root)
	return out
}

export function findLine(
	root: LineNode,
	branchId: number | null
): LineNode | null {
	return linesOf(root).find((l) => l.branchId === branchId) ?? null
}

/** A line the drawing cannot place, and the name of the line it forked from (null for main). */
export interface UndatedLine {
	line: LineNode
	parentName: string | null
}

/**
 * The lines named by `ids` (the undated ids `lineColumns` answers), each with
 * its parent's name, in the order of `ids`. Ids with no line in `tree` are
 * left out.
 */
export function undatedLines(
	ids: readonly (number | null)[],
	tree: LineNode
): UndatedLine[] {
	const all = linesOf(tree)
	return ids.flatMap((id) => {
		const line = all.find((l) => l.branchId === id)
		if (!line) return []
		const parent =
			line.branchId == null
				? null
				: (all.find((l) => l.branchId === line.parentId)?.name ??
					"Main")
		return [{ line, parentName: parent }]
	})
}

/** The values of the lines from main down to `branchId`, inclusive. */
export function chainValuesTo(
	root: LineNode,
	branchId: number | null
): string[] {
	const byId = new Map(linesOf(root).map((l) => [l.branchId, l]))
	const chain: string[] = []
	let cursor = byId.get(branchId) ?? root
	for (;;) {
		chain.unshift(cursor.value)
		if (cursor.parentId == null && cursor.branchId == null) break
		cursor = byId.get(cursor.parentId) ?? root
		if (chain.length > byId.size) break
	}
	return chain
}

/**
 * The dates the scrubber snaps to on a line as it is read: its own points and
 * each ancestor's that read on it, one per distinct date, oldest first.
 */
export function pointsAsRead(
	root: LineNode,
	branches: readonly Branch[],
	branchId: number | null
): StoryDate[] {
	const line = lineOf(branchId, branches)
	const byId = new Map(linesOf(root).map((l) => [l.branchId, l]))
	const dates: StoryDate[] = []
	for (const step of line.steps) {
		for (const point of byId.get(step.branchId)?.points ?? []) {
			if (!rowReadsOnLine({ branchId: step.branchId }, line, point.date))
				continue
			if (!dates.some((d) => compareDates(d, point.date) === 0))
				dates.push(point.date)
		}
	}
	return dates.sort(compareDates)
}

/** Lines whose name contains the query, with their ancestors for context. */
export function filterLineTree(
	root: LineNode,
	query: string
): { root: LineNode | null; matched: number; total: number } {
	const needle = query.trim().toLowerCase()
	const total = linesOf(root).length
	if (!needle) return { root, matched: total, total }
	let matched = 0
	const keep = (node: LineNode): LineNode | null => {
		const own = node.name.toLowerCase().includes(needle)
		if (own) matched += 1
		const children: LineTreeNode[] = []
		let below = false
		for (const child of node.children) {
			if (child.type === "point") {
				children.push(child)
				continue
			}
			const kept = keep(child)
			if (kept) {
				children.push(kept)
				below = true
			}
		}
		if (!own && !below) return null
		return { ...node, children }
	}
	return { root: keep(root), matched, total }
}

/** The tree with every point dropped: a lorebook with no timeline has no dates. */
export function withoutPoints(root: LineNode): LineNode {
	return {
		...root,
		points: [],
		children: root.children
			.filter((c): c is LineNode => c.type === "line")
			.map(withoutPoints)
	}
}
