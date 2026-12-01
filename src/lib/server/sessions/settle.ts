/**
 * 🚧 **The settle line** (pr-6 B4, rulings 2026-10-24; shapes:
 * ~/.claude/plans/briefs/pr6-A-shapes.md §A-3).
 *
 * `sessions.settled_message_id` is the newest message Back and every
 * retraction may not reach: what is at or before it is in the lorebook now
 * ("This part of the story is in the lorebook now."). It moves forward only —
 * at a generated write (one with `sources`, R-a: the NEWEST attributed
 * message fixes the line), a person's touch, or an Apply to the lorebook
 * (through the newest applied anchor, never past the message before the oldest
 * item still held; a take-back leaves the line where it is) — and as it moves, what lies
 * below it is compacted: each attribute slot folds to one timeline-anchored
 * row (the anchor swap, pass 12), decided proposals and old zone snapshots
 * drop, standing imprints (lore and session) settle, and consumed session changes
 * go. A genre that says `history.settle: 'on-write'` settles every line as it
 * lands (G2, R-m): Back is refused there with its own sentence; Hide and
 * Branch still work.
 *
 * ⚠ `settleThrough` takes the writer's `tx`; nothing here imports
 * `$lib/server/db`, and nothing emits inside a transaction.
 *
 * One settle point per story lane (🚧 cpl-D3, CP10): a summary settles only
 * its own channel's lines. `settled_message_id` is the floor every lane is
 * settled through; `settled_by_lane` holds a lane's point where it is ahead
 * (only in a genre with more than one story lane). `history-settled@1` is
 * announced per lane that moved, not for the floor.
 */

import { and, eq, gt, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"
import {
	getGenre,
	historySettleOf,
	sessionEvents,
	type EventCause,
	type HistorySettle
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import type { SessionIo } from "$lib/server/pipelines/runtime/liveRow"
import {
	MAIN_STORY_LANE,
	isStoryLane,
	laneOf,
	sharedStoryChannelsOf,
	storyLanesOfGenre
} from "$lib/server/channels/storyChannels"
import { liveMessageWhere } from "$lib/server/messages/liveHistory"
import { STANDARD_GENRE_ID } from "$lib/shared/sessions/standardGenre"
import { sessionGenreOf } from "$lib/server/sessions/annexFields"
import { settleSessionImprints } from "$lib/server/sessions/sessionImprints"
import { REWIND_REFUSALS } from "$lib/shared/sessions/rewind"

/** Back's sentence below the line, and every retraction's (pass 4, ruled) — spelled once, in `REWIND_REFUSALS`. */
export const SETTLED_SENTENCE = REWIND_REFUSALS.settled

/** Back's sentence in a genre whose history settles as it is written (`history.settle: 'on-write'`, G2). */
export const EVERY_TURN_KEPT_SENTENCE = REWIND_REFUSALS.everyTurnKept

/**
 * Thrown by `assertRetractable` when a retraction would reach the settled
 * stretch. A caller that catches `StoryClockRefusal` catches this beside it
 * and answers with `.message`.
 */
export class SettledRefusal extends Error {
	constructor(
		readonly messageId: number,
		readonly settledMessageId: number | null,
		sentence: string = SETTLED_SENTENCE as string
	) {
		super(sentence)
		this.name = "SettledRefusal"
	}
}

/** Where one settle goes. `cap`: no lane past this message. */
export type SettleTarget =
	/** Every story lane through this message: the session-wide line. */
	| number
	/** Each named lane through its own message (a name that is not a story lane is `main`). */
	| { lanes: Readonly<Record<string, number>>; cap?: number }
	/** Each lane through its newest source line on it (a source on no story lane is `main`'s); with `lane`, that lane alone, through its newest source line on that lane. */
	| { sources: readonly number[]; lane?: string; cap?: number }

/** One story lane's settle point that moved. */
export interface SettledLaneMove {
	lane: string
	settledMessageId: number
	previousSettledMessageId: number | null
}

export interface SettleResult {
	moved: boolean
	/** The session-wide line (`settled_message_id`) after the write, and before it. */
	settledMessageId: number | null
	previousSettledMessageId: number | null
	/** Only in a genre with more than one story lane: each lane a target named whose point moved, story-lane order (`main` first). */
	lanes?: SettledLaneMove[]
}

/** Every story lane's settle point, as read. */
export interface SettledLines {
	genreId: string | null
	/** The genre's story lanes, `main` first. */
	lanes: string[]
	/** `settled_message_id`: every lane is settled through it, and compaction has folded through it. */
	floor: number | null
	/** Every story lane's point, `main` included. */
	byLane: Record<string, number | null>
	/** The point of the lane a line on `channel` belongs to (a channel on no story lane: `main`'s). */
	of(channel: string | null | undefined): number | null
}

/** The story lane a line on `channel` belongs to: its own channel when that is a story lane, else `main`'s (lane 2 and up of any channel included). */
function laneIn(lanes: readonly string[], channel: string | null | undefined): string {
	const lane = laneOf(channel)
	return isStoryLane(lanes, lane) ? lane : MAIN_STORY_LANE
}

const raise = (n: number | null, to: number | null | undefined): number | null =>
	typeof to === "number" && (n == null || to > n) ? to : n

/**
 * Each story lane's settle point: the greater of `sessions.settled_message_id`
 * (the floor), the lane's entry in `sessions.settled_by_lane`, and the newest
 * message an applied scene summary on that lane was written from (its close, or
 * the greatest id of its selection that is itself a line on that lane, over
 * scenes whose summary is `done` and was not saved by the scene summaries
 * routine: that summary is not yet the record, `summary_origin` NULL or
 * `person` counts). A summary settles only its own lane's lines (CP10).
 *
 * A genre with one story lane keeps the one-line rule: the greater of the
 * floor and every done scene's close and selection, two statements, the map
 * never read. A genre with more reads the map, and one more statement (the
 * channels of the selected lines) when a done scene selected any.
 */
export async function settledLinesOf(db: Db, sessionId: number): Promise<SettledLines> {
	const [session] = await db
		.select({
			settled: schema.sessions.settledMessageId,
			byLane: schema.sessions.settledByLane,
			genreId: schema.sessions.genreId
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	const floor = session?.settled ?? null
	const lanes = storyLanesOfGenre(session?.genreId)
	const done = await db
		.select({
			closed: schema.scenes.closedAtMessageId,
			selected: schema.scenes.selectedMessageIds,
			channel: schema.scenes.channel
		})
		.from(schema.scenes)
		.where(
			and(
				eq(schema.scenes.sessionId, sessionId),
				eq(schema.scenes.summaryStatus, "done"),
				or(isNull(schema.scenes.summaryOrigin), ne(schema.scenes.summaryOrigin, "routine"))
			)
		)
	const idsOf = (scene: (typeof done)[number]): number[] =>
		[scene.closed, ...((scene.selected as number[] | null) ?? [])].filter(
			(n): n is number => typeof n === "number"
		)
	const genreId = session?.genreId ?? null

	if (lanes.length === 1) {
		let line = floor
		for (const scene of done) for (const n of idsOf(scene)) line = raise(line, n)
		return { genreId, lanes, floor, byLane: { [MAIN_STORY_LANE]: line }, of: () => line }
	}

	const map = (session?.byLane ?? {}) as Record<string, number>
	const byLane: Record<string, number | null> = {}
	for (const lane of lanes) byLane[lane] = raise(floor, map[lane])
	const selectedIds = done.flatMap((scene) => ((scene.selected as number[] | null) ?? []).filter((n) => typeof n === "number"))
	const channelOf = new Map<number, string>()
	if (selectedIds.length) {
		const rows = await db
			.select({ id: schema.sessionMessages.id, channel: schema.sessionMessages.channel })
			.from(schema.sessionMessages)
			.where(inArray(schema.sessionMessages.id, selectedIds))
		for (const r of rows) channelOf.set(r.id, r.channel)
	}
	for (const scene of done) {
		const lane = laneIn(lanes, scene.channel)
		byLane[lane] = raise(byLane[lane] ?? null, scene.closed)
		for (const n of (scene.selected as number[] | null) ?? []) {
			// A selected line missing from the session counts for the scene's own lane.
			const own = channelOf.has(n) ? laneIn(lanes, channelOf.get(n)) : lane
			if (own === lane) byLane[lane] = raise(byLane[lane] ?? null, n)
		}
	}
	return { genreId, lanes, floor, byLane, of: (channel) => byLane[laneIn(lanes, channel)] ?? null }
}

/**
 * The settle point of one story lane (`main` by default): `settledLinesOf`'s
 * answer for it. Null when nothing is settled there.
 */
export async function settledLineOf(
	db: Db,
	sessionId: number,
	lane: string = MAIN_STORY_LANE
): Promise<number | null> {
	return (await settledLinesOf(db, sessionId)).of(lane)
}

/**
 * SQL for the settle point of the lane a line on `channel` belongs to: a
 * `CASE` over the further story lanes (a null point is `0`), `main`'s point
 * for every other channel. With one story lane it is `main`'s point alone.
 */
export function settledPointSql(lines: SettledLines, channel: SQL | AnyPgColumn): SQL {
	const main = sql`${lines.byLane[MAIN_STORY_LANE] ?? 0}::int`
	const further = lines.lanes.filter((l) => l !== MAIN_STORY_LANE)
	if (!further.length) return main
	const whens = further.map((l) => sql`WHEN ${l}::text THEN ${lines.byLane[l] ?? 0}::int`)
	return sql`(CASE ${channel} ${sql.join(whens, sql` `)} ELSE ${main} END)`
}

/** Two settle results as one: the greater line, `a`'s starting point, each lane's greater point. Null when both are. */
export function mergeSettleResults(a: SettleResult | null, b: SettleResult | null): SettleResult | null {
	if (!a && !b) return null
	if (!a || !b) return (a ?? b)!
	const merged: SettleResult = {
		moved: a.moved || b.moved,
		settledMessageId: raise(a.settledMessageId, b.settledMessageId),
		previousSettledMessageId: a.previousSettledMessageId
	}
	if (a.lanes || b.lanes) {
		const out = new Map<string, SettledLaneMove>()
		for (const l of [...(a.lanes ?? []), ...(b.lanes ?? [])]) {
			const had = out.get(l.lane)
			if (!had) out.set(l.lane, { ...l })
			else had.settledMessageId = Math.max(had.settledMessageId, l.settledMessageId)
		}
		merged.lanes = [...out.values()]
	}
	return merged
}

/**
 * The settle point the session payload carries: `settledLine` is `main`'s;
 * `settledLineBy` names each further story lane everyone at the table reads
 * (`sharedStoryChannelsOf`: a story channel only some members read is never
 * named) and is present only when there is one.
 */
export async function settledLinePayloadOf(
	db: Db,
	sessionId: number
): Promise<{ settledLine: number | null; settledLineBy?: Record<string, number | null> }> {
	const lines = await settledLinesOf(db, sessionId)
	const settledLine = lines.byLane[MAIN_STORY_LANE] ?? null
	const shared = sharedStoryChannelsOf(getGenre(lines.genreId ?? STANDARD_GENRE_ID)?.shape)
	if (shared.length <= 1) return { settledLine }
	const settledLineBy: Record<string, number | null> = {}
	for (const lane of shared) if (lane !== MAIN_STORY_LANE) settledLineBy[lane] = lines.byLane[lane] ?? null
	return { settledLine, settledLineBy }
}

/**
 * The session's genre's settle mode — the genre's alone, never a preset's
 * (`historySettleOf(getGenre(<the session's genre>))`); a genre the registry
 * does not know settles `on-commit`.
 */
export async function sessionHistorySettle(db: Db, sessionId: number): Promise<HistorySettle> {
	return historySettleOf(getGenre(await sessionGenreOf(db, sessionId)))
}

/**
 * The one guard the retraction entry points call: throws `SettledRefusal`
 * when `messageId` is at or before the settle point of the story lane its
 * line is on, and resolves otherwise (a message that does not exist resolves).
 */
export async function assertRetractable(db: Db, messageId: number): Promise<void> {
	const [row] = await db
		.select({ sessionId: schema.sessionMessages.sessionId, channel: schema.sessionMessages.channel })
		.from(schema.sessionMessages)
		.where(eq(schema.sessionMessages.id, messageId))
		.limit(1)
	if (!row) return
	const line = (await settledLinesOf(db, row.sessionId)).of(row.channel)
	if (line == null || messageId > line) return
	const sentence =
		(await sessionHistorySettle(db, row.sessionId)) === "on-write"
			? EVERY_TURN_KEPT_SENTENCE
			: SETTLED_SENTENCE
	throw new SettledRefusal(messageId, line, sentence as string)
}

/**
 * A generated write (one with `sources`) landed, or a person touched the
 * story: inside the writer's transaction, move the settle point to the target
 * — never past the forward stack (below its lowest rewound row) and never
 * backwards — and compact what lies at or before the floor. Never emits: the
 * writer calls `announceHistorySettled` once its transaction has committed.
 *
 * A genre with one story lane has one line, `settled_message_id`; the target
 * collapses to one message and the map is never written. A genre with more
 * keeps a point per story lane (CP10): a lane's point is held in
 * `settled_by_lane` where it is ahead of the floor, and the floor follows: it
 * rises to the newest message below the oldest live line not yet settled on
 * its own lane, and no further than the highest lane point. Compaction stays
 * session-wide, through the floor only: `state/resolve.ts` prefers a
 * message-anchored row over a folded one, so folding one lane ahead would let
 * an older value win.
 *
 * The points read here are the stored ones (the floor and the map); the
 * contribution of an applied scene summary is added only by the readers
 * (`settledLinesOf`).
 */
export async function settleThrough(
	tx: Db,
	sessionId: number,
	target: SettleTarget,
	_cause: { runId?: string; userId?: number }
): Promise<SettleResult> {
	await tx.execute(sql`select pg_advisory_xact_lock(hashtext('settle'), ${sessionId})`)
	const [rewound] = await tx
		.select({ lowest: sql<number | null>`min(${schema.sessionMessages.id})` })
		.from(schema.sessionMessages)
		.where(
			and(
				eq(schema.sessionMessages.sessionId, sessionId),
				isNotNull(schema.sessionMessages.rewindOrdinal)
			)
		)
	const lowestRewound = rewound?.lowest ?? null
	const [session] = await tx
		.select({
			settled: schema.sessions.settledMessageId,
			byLane: schema.sessions.settledByLane,
			genreId: schema.sessions.genreId
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	const previous = session?.settled ?? null
	const lanes = storyLanesOfGenre(session?.genreId)

	if (lanes.length === 1) {
		let through =
			typeof target === "number"
				? target
				: "lanes" in target
					? Math.max(0, ...Object.values(target.lanes))
					: Math.max(0, ...target.sources)
		if (typeof target !== "number" && target.cap != null) through = Math.min(through, target.cap)
		if (lowestRewound != null) through = Math.min(through, lowestRewound - 1)
		if (through <= (previous ?? 0))
			return { moved: false, settledMessageId: previous, previousSettledMessageId: previous }
		await tx
			.update(schema.sessions)
			.set({ settledMessageId: through })
			.where(eq(schema.sessions.id, sessionId))
		await compactThrough(tx, sessionId, through, lanes)
		return { moved: true, settledMessageId: through, previousSettledMessageId: previous }
	}

	// 1. The target of each story lane.
	const want = new Map<string, number>()
	const aim = (lane: string, n: number) => want.set(lane, Math.max(want.get(lane) ?? 0, n))
	if (typeof target === "number") for (const lane of lanes) aim(lane, target)
	else if ("lanes" in target) for (const [k, n] of Object.entries(target.lanes)) aim(laneIn(lanes, k), n)
	else if (target.sources.length) {
		const rows = await tx
			.select({ id: schema.sessionMessages.id, channel: schema.sessionMessages.channel })
			.from(schema.sessionMessages)
			.where(
				and(
					eq(schema.sessionMessages.sessionId, sessionId),
					inArray(schema.sessionMessages.id, [...target.sources])
				)
			)
		const only = target.lane != null ? laneIn(lanes, target.lane) : null
		for (const r of rows) {
			const lane = laneIn(lanes, r.channel)
			if (only == null || lane === only) aim(lane, r.id)
		}
	}
	if (typeof target !== "number" && target.cap != null) {
		const cap = target.cap
		for (const [lane, n] of want) want.set(lane, Math.min(n, cap))
	}

	// 2. The forward stack: no lane past its own lowest rewound row.
	if (lowestRewound != null) {
		const rewoundRows = await tx
			.select({
				channel: schema.sessionMessages.channel,
				lowest: sql<number>`min(${schema.sessionMessages.id})`
			})
			.from(schema.sessionMessages)
			.where(
				and(
					eq(schema.sessionMessages.sessionId, sessionId),
					isNotNull(schema.sessionMessages.rewindOrdinal)
				)
			)
			.groupBy(schema.sessionMessages.channel)
		const lowestOn = new Map<string, number>()
		for (const r of rewoundRows) {
			const lane = laneIn(lanes, r.channel)
			lowestOn.set(lane, Math.min(lowestOn.get(lane) ?? r.lowest, r.lowest))
		}
		for (const [lane, n] of want) {
			const stop = lowestOn.get(lane)
			if (stop != null) want.set(lane, Math.min(n, stop - 1))
		}
	}

	// 3. Which lanes move.
	const stored = (session?.byLane ?? {}) as Record<string, number>
	const old = (lane: string) => Math.max(previous ?? 0, stored[lane] ?? 0)
	const moved = lanes.filter((lane) => (want.get(lane) ?? 0) > old(lane))
	// 4.
	if (!moved.length) return { moved: false, settledMessageId: previous, previousSettledMessageId: previous }
	const map: Record<string, number> = { ...stored }
	for (const lane of moved) map[lane] = want.get(lane)!

	// 5. The floor follows the oldest live line not yet settled on its own lane.
	const points: Record<string, number | null> = {}
	for (const lane of lanes) points[lane] = Math.max(previous ?? 0, map[lane] ?? 0)
	const topPoint = Math.max(...Object.values(points).map((n) => n ?? 0))
	const m = schema.sessionMessages
	const pointSql = settledPointSql({ lanes, byLane: points } as SettledLines, m.channel)
	const [oldest] = await tx
		.select({
			first: sql<number | null>`min(${m.id})`,
			unsettled: sql<number | null>`min(${m.id}) filter (where ${m.id} > ${pointSql})`
		})
		.from(m)
		.where(and(eq(m.sessionId, sessionId), liveMessageWhere(), gt(m.id, previous ?? 0)))
	let floor = oldest?.unsettled != null ? Math.min(topPoint, oldest.unsettled - 1) : topPoint
	if (lowestRewound != null) floor = Math.min(floor, lowestRewound - 1)
	// A floor below the session's oldest live line settles nothing it holds.
	const rose = floor > (previous ?? 0) && (oldest?.first == null || floor >= oldest.first)
	const newFloor = rose ? floor : previous

	// 6. An entry at or below the floor is the floor's.
	for (const lane of Object.keys(map)) if (map[lane]! <= (newFloor ?? 0)) delete map[lane]
	await tx
		.update(schema.sessions)
		.set({
			settledMessageId: newFloor,
			settledByLane: Object.keys(map).length ? map : null
		})
		.where(eq(schema.sessions.id, sessionId))
	// 7.
	if (rose) await compactThrough(tx, sessionId, newFloor!, lanes)
	// 8.
	return {
		moved: true,
		settledMessageId: newFloor,
		previousSettledMessageId: previous,
		lanes: moved.map((lane) => ({
			lane,
			settledMessageId: Math.max(newFloor ?? 0, want.get(lane)!),
			previousSettledMessageId: old(lane) || null
		}))
	}
}

/** The history entry the anchor swap files a folded row under: the scene holding `line` on the line's own story lane (`main` when the line is on none), else the newest scene's. */
async function historyEntryAt(
	tx: Db,
	sessionId: number,
	line: number,
	storyLanes: string[]
): Promise<number | null> {
	const scenes = await tx
		.select({
			scene: schema.scenes,
			lineChannel: sql<string | null>`(select channel from session_messages where id = ${line})`
		})
		.from(schema.scenes)
		.where(and(eq(schema.scenes.sessionId, sessionId), inArray(schema.scenes.channel, storyLanes)))
	const lineLane = laneOf(scenes[0]?.lineChannel)
	const lane = isStoryLane(storyLanes, lineLane) ? lineLane : MAIN_STORY_LANE
	let best: (typeof schema.scenes.$inferSelect) | undefined
	for (const { scene } of scenes) {
		if (laneOf(scene.channel) !== lane) continue
		const opened = scene.openedAtMessageId
		const inRange =
			opened != null &&
			opened <= line &&
			(scene.closedAtMessageId == null || line <= scene.closedAtMessageId)
		const selected = ((scene.selectedMessageIds as number[] | null) ?? []).includes(line)
		if ((inRange || selected) && (!best || scene.id > best.id)) best = scene
	}
	if (best?.historyEntryId != null) return best.historyEntryId
	const { newestHistoryEntryOf } = await import("$lib/server/state/durable")
	return (await newestHistoryEntryOf(tx, sessionId)).historyEntryId
}

/** What lies at or before the new line, folded (A-3 compaction), in the listed order. `tx` only. */
async function compactThrough(tx: Db, sessionId: number, line: number, storyLanes: string[]): Promise<void> {
	const { inForce } = await import("$lib/server/state/resolve")
	const { sessionReadingOf, loadEntryDates } = await import("$lib/server/state/reading")
	const reading = await sessionReadingOf(tx, sessionId)
	const entryId = await historyEntryAt(tx, sessionId, line, storyLanes)

	for (const table of [schema.attributeValues, schema.attributeConfigs] as const) {
		const rows = await tx
			.select()
			.from(table)
			.where(eq(table.sessionId, sessionId))
		const groups = new Map<string, typeof rows>()
		for (const row of rows) {
			if (row.validFromMessageId != null && row.validFromMessageId > line) continue
			const key = `${row.ownerKind}\u0000${row.ownerId}\u0000${row.slotId}`
			const g = groups.get(key)
			if (g) g.push(row)
			else groups.set(key, [row])
		}
		for (const group of groups.values()) {
			if (!group.some((r) => r.validFromMessageId != null)) continue
			const dates = reading
				? await loadEntryDates(
						tx,
						reading,
						group.map((r) => r.historyEntryId).filter((n): n is number => n != null)
					)
				: undefined
			const keep = inForce(group, dates)!
			await tx
				.update(table)
				.set({
					validFromMessageId: null,
					historyEntryId: entryId ?? keep.historyEntryId,
					branchId: reading?.branchId ?? keep.branchId,
					sourceSessionId: sessionId,
					sourceMessageId: keep.sourceMessageId ?? keep.validFromMessageId
				})
				.where(eq(table.id, keep.id))
			const drop = group.filter((r) => r.id !== keep.id).map((r) => r.id)
			if (drop.length) await tx.delete(table).where(inArray(table.id, drop))
		}
	}

	await tx
		.delete(schema.stateProposals)
		.where(
			and(
				eq(schema.stateProposals.sessionId, sessionId),
				lte(schema.stateProposals.messageId, line),
				ne(schema.stateProposals.status, "pending")
			)
		)

	const zones = await tx
		.select()
		.from(schema.zoneContents)
		.where(
			and(
				eq(schema.zoneContents.sessionId, sessionId),
				lte(schema.zoneContents.validFromMessageId, line)
			)
		)
	const newest = new Map<string, number>()
	for (const z of zones) {
		const key = [z.rulesetId, z.ownerKind, z.ownerId, z.zoneType].join("\u0000")
		if ((newest.get(key) ?? 0) < z.id) newest.set(key, z.id)
	}
	const dropZones = zones
		.filter(
			(z) =>
				newest.get([z.rulesetId, z.ownerKind, z.ownerId, z.zoneType].join("\u0000")) !== z.id
		)
		.map((z) => z.id)
	if (dropZones.length)
		await tx.delete(schema.zoneContents).where(inArray(schema.zoneContents.id, dropZones))

	// Imprints above the floor stay `standing` on purpose: a lane settled ahead of the floor keeps its imprints
	// standing until the floor passes them (`sessions/sessionImprints.ts` decides a revert by a later `standing`
	// row of the same subject, and this is the only move to `settled`). Back and every retraction still refuse
	// them by the lane's point.
	await tx
		.update(schema.loreImprints)
		.set({ before: null, status: "settled" })
		.where(
			and(
				eq(schema.loreImprints.sessionId, sessionId),
				lte(schema.loreImprints.messageId, line),
				eq(schema.loreImprints.status, "standing"),
				// An applied change is the lorebook's ("Only Apply settles"): its record keeps `before` for take-back.
				ne(schema.loreImprints.origin, "apply")
			)
		)
	await settleSessionImprints(tx, sessionId, line)
	await tx
		.delete(schema.sessionChanges)
		.where(
			and(
				eq(schema.sessionChanges.sessionId, sessionId),
				lte(schema.sessionChanges.messageId, line),
				isNotNull(schema.sessionChanges.consumedByRunId)
			)
		)
}

/**
 * After the writer's transaction committed: `core:event/history-settled@1`
 * (`messageId` = where the line stands now, `previousSettledMessageId`).
 * Nothing when `moved` is false. A moved line also re-sends the session
 * (`sessions:refresh`, to every member) unless `refresh` is false: the strip's
 * Back and the settle line ride that payload.
 *
 * With `lanes` (a genre with more than one story lane, CP10): one event per
 * lane whose point moved, in order, carrying that lane's point and the `lane`
 * (absent for `main`); nothing is emitted for the floor itself.
 */
export async function announceHistorySettled(
	db: Db,
	opts: {
		sessionId: number
		userId: number
		moved: boolean
		settledMessageId: number | null
		previousSettledMessageId: number | null
		/** Each story lane whose point moved (`SettleResult.lanes`): one event per entry. */
		lanes?: SettledLaneMove[]
		cause?: EventCause
		io?: SessionIo
		/** Re-send the session to every member (default true). */
		refresh?: boolean
	}
): Promise<void> {
	if (!opts.moved) return
	const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
	const cause = opts.cause ?? { kind: "edit", userId: opts.userId }
	if (opts.lanes) {
		for (const entry of opts.lanes)
			await emitSessionEvent(db, {
				sessionId: opts.sessionId,
				userId: opts.userId,
				event: sessionEvents.historySettled,
				payload: {
					sessionId: opts.sessionId,
					messageId: entry.settledMessageId,
					previousSettledMessageId: entry.previousSettledMessageId,
					...(entry.lane !== MAIN_STORY_LANE ? { lane: entry.lane } : {}),
					cause
				},
				io: opts.io
			})
	} else
		await emitSessionEvent(db, {
			sessionId: opts.sessionId,
			userId: opts.userId,
			event: sessionEvents.historySettled,
			payload: {
				sessionId: opts.sessionId,
				messageId: opts.settledMessageId,
				previousSettledMessageId: opts.previousSettledMessageId,
				cause
			},
			io: opts.io
		})
	if (opts.refresh !== false && opts.io) {
		try {
			const { pushSessionToParticipants } = await import("$lib/server/sockets/sessions")
			await pushSessionToParticipants(opts.io, opts.sessionId, opts.userId)
		} catch (e) {
			console.warn("[settle] the session re-send after a moved line failed:", e)
		}
	}
}

/**
 * A line landed (`noteLineLanded`): in a genre whose history settles
 * `on-write`, settle through it (its own transaction, then the announcement).
 * Nothing for `on-commit`. Never throws.
 */
export async function settleOnWrite(
	db: Db,
	opts: { sessionId: number; messageId: number; userId: number; io?: SessionIo }
): Promise<void> {
	try {
		if ((await sessionHistorySettle(db, opts.sessionId)) !== "on-write") return
		const moved = await db.transaction((tx) =>
			settleThrough(tx, opts.sessionId, { sources: [opts.messageId] }, { userId: opts.userId })
		)
		await announceHistorySettled(db, { ...opts, ...moved, refresh: false })
	} catch (e) {
		console.warn("[settle] settleOnWrite failed:", e)
	}
}
