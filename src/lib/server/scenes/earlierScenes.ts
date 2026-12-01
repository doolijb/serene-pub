/**
 * 🚧 **Earlier in the story** — the scenes read for the reply prompt's
 * `core:var/earlier-scenes@1` block (names provisional).
 *
 * The rule: a reply's prompt gains one block holding the summaries of this
 * session's closed scenes of ONE story lane (default `main`) that have lost a
 * line from the prompt, oldest first, each under its scene's name. A summary
 * of one story channel never enters another channel's block (CP8). A scene is eligible
 * only with a usable summary (`summaryStatus = 'done'`, a person's or the
 * routine's, not blank) that has not been compiled into a history entry
 * (`history_entry_id IS NULL`) — unless the session's lorebook keeps no
 * timeline: there no history day carries the compiled scene, so it is
 * eligible again with its own summary (owner 2026-11-16, D60; dates null) —
 * and only when it is closed (a range scene) or
 * a tick selection. An open scene is never eligible. Which of them show —
 * those that lost a line to the cut, and fit the block's share of the
 * budget — is the fit's call (`transcriptFit.earlierScenesShown`); this read
 * only says which scenes could.
 *
 * Read-only, on the plain `db`. ⚠ Not `sceneSummaryDueOf` (the scene
 * summaries routine's look at which scene to summarize next), not
 * `scenesToSummarize` (*Summarize all*, a person's press), not the history
 * read (the compiled entries).
 */
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { StoryClock } from "$lib/shared/lorebooks/storyDate"
import { MAIN_STORY_LANE } from "$lib/server/channels/storyChannels"
import { sceneStartOf } from "$lib/server/scenes/historyEntryOfDate"
import { sessionTimelineSql, timelineOf } from "$lib/server/lorebooks/timeline"

/** 🚧 The most eligible scenes the read returns: the newest 200. */
export const EARLIER_SCENES_MOST = 200

export interface EarlierScene {
	sceneId: number
	/** The name as shown (`sceneDisplayNames`); "" when the scene has none. */
	name: string
	/** Trimmed. */
	summary: string
	/** Where the scene starts (`sceneStartOf`). */
	firstLineId: number
	/** The scene's story clock when it opened (`opened_story_clock_*`); null when it recorded none, and always null when the session's lorebook keeps no timeline (a stale stored clock never reaches a run). */
	openedStoryClock: StoryClock | null
}

/** The session's eligible scenes, oldest first by start (ties by scene id), at most the newest {@link EARLIER_SCENES_MOST}. */
export async function earlierScenesOf(
	db: Db,
	sessionId: number,
	lane: string = MAIN_STORY_LANE
): Promise<EarlierScene[]> {
	const s = schema.scenes
	const candidates = await db
		.select({
			id: s.id,
			openedAtMessageId: s.openedAtMessageId,
			selectedMessageIds: s.selectedMessageIds
		})
		.from(s)
		.where(
			and(
				eq(s.sessionId, sessionId),
				eq(s.channel, lane),
				eq(s.summaryStatus, "done"),
				// A compiled scene is out (its day arrives as history) only while the timeline is on; a null switch reads as on.
				sql`(${isNull(s.historyEntryId)} OR NOT coalesce((select ${sessionTimelineSql()} from sessions where sessions.id = ${sessionId}), true))`,
				sql`btrim(coalesce(${s.summary}, '')) <> ''`,
				sql`(${isNotNull(s.closedAtMessageId)} OR (${isNull(s.openedAtMessageId)} AND coalesce(json_array_length(${s.selectedMessageIds}), 0) > 0))`
			)
		)
	const started = candidates
		.map((c) => ({ id: c.id, start: sceneStartOf(c) }))
		.filter((c): c is { id: number; start: number } => c.start != null)
		.sort((a, b) => a.start - b.start || a.id - b.id)
		.slice(-EARLIER_SCENES_MOST)
	if (!started.length) return []

	const rows = await db
		.select({
			id: s.id,
			sessionId: s.sessionId,
			channel: s.channel,
			name: s.name,
			nameIsDefault: s.nameIsDefault,
			openedAtMessageId: s.openedAtMessageId,
			selectedMessageIds: s.selectedMessageIds,
			summary: s.summary,
			openedStoryClockYear: s.openedStoryClockYear,
			openedStoryClockMonth: s.openedStoryClockMonth,
			openedStoryClockDay: s.openedStoryClockDay,
			openedStoryClockHour: s.openedStoryClockHour,
			openedStoryClockMinute: s.openedStoryClockMinute,
			// The governing book's switch, folded into this select: no extra statement.
			timelineEnabled: sql<boolean | null>`(select ${sessionTimelineSql()} from sessions where sessions.id = ${sessionId})`
		})
		.from(s)
		.where(
			inArray(
				s.id,
				started.map((c) => c.id)
			)
		)
	const { sceneDisplayNames, sceneClockOf } = await import("$lib/server/scenes/liveScenes")
	const { timelessNull } = await import("$lib/server/state/storyTime")
	const names = await sceneDisplayNames(db, rows)
	const byId = new Map(rows.map((r) => [r.id, r]))
	return started.map((c) => ({
		sceneId: c.id,
		name: names.get(c.id) ?? "",
		summary: (byId.get(c.id)?.summary ?? "").trim(),
		firstLineId: c.start,
		openedStoryClock: timelessNull(
			!timelineOf(byId.get(c.id) as { timelineEnabled: boolean | null }),
			sceneClockOf(byId.get(c.id) as never, "opened")
		)
	}))
}
