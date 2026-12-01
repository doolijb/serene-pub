/**
 * 🚧 **Close out's reads** (pr-6, R-d and pass 9 S4; shapes §B-6): which registration closes a session out, what a
 * close-out would summarize, and the catch-up offer. The orchestration that files and summarizes the scenes needs
 * `emitToUser` and so lives in `sockets/sessionArchive.ts` — a domain module never imports sockets/.
 */
import { and, desc, eq, gt, isNotNull, ne, sql } from "drizzle-orm"
import type { EffectiveRegistration } from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { MAIN_STORY_LANE } from "$lib/server/channels/storyChannels"
import { liveMessageWhere } from "$lib/server/messages/store"
import { summaryRegistrationOf } from "$lib/server/pipelines/registrations/summaryRegistration"
import { settledLineOf, settledLinesOf } from "$lib/server/sessions/settle"
import { playHasWritten } from "$lib/server/sessions/bookLock"
import type { CatchUpOffer } from "$lib/shared/sessions/archive"

/** The session's close-out registration: its summarizer of kind "close-out" (the effective `action` registration on `closeOutAction`'s key, mode not "off"); null when none. */
export async function closeOutRegistrationOf(
	db: Db,
	sessionId: number
): Promise<EffectiveRegistration | null> {
	return (await summaryRegistrationOf(db, sessionId, "close-out"))?.registration ?? null
}

type Stretch = { fromMessageId: number; throughMessageId: number; lines: number }

/**
 * One lane's stretch: the live lines on `lane` with id > max(`settled`, the newest closed scene's close on that lane);
 * null when none. `settled` is that lane's own settle point.
 */
async function stretchOnLane(
	db: Db,
	sessionId: number,
	lane: string,
	settled: number
): Promise<Stretch | null> {
	const [closed] = await db
		.select({
			at: sql<number | null>`max(${schema.scenes.closedAtMessageId})`
		})
		.from(schema.scenes)
		.where(
			and(
				eq(schema.scenes.sessionId, sessionId),
				eq(schema.scenes.channel, lane),
				isNotNull(schema.scenes.closedAtMessageId)
			)
		)
	const after = Math.max(settled, closed?.at ?? 0)
	const m = schema.sessionMessages
	const [row] = await db
		.select({
			from: sql<number | null>`min(${m.id})`,
			through: sql<number | null>`max(${m.id})`,
			lines: sql<number>`count(*)::int`
		})
		.from(m)
		.where(
			and(
				eq(m.sessionId, sessionId),
				eq(m.channel, lane),
				liveMessageWhere(m.rewindOrdinal),
				gt(m.id, after)
			)
		)
	if (!row || row.from == null || row.through == null || !row.lines) return null
	return { fromMessageId: Number(row.from), throughMessageId: Number(row.through), lines: Number(row.lines) }
}

/** What a close-out would summarize on one story lane (`main` by default): the live lines on it with id > max(that lane's settle point, the newest closed scene's close on that lane); null when none. */
export async function closeOutStretchOf(
	db: Db,
	sessionId: number,
	lane: string = MAIN_STORY_LANE
): Promise<Stretch | null> {
	const settled = (await settledLineOf(db, sessionId, lane)) ?? 0
	return stretchOnLane(db, sessionId, lane, settled)
}

/**
 * Every story lane's stretch, `main` first then the genre's order; lanes without one are left out. Each lane starts
 * after its own settle point (CP10: a summary settles only its own channel's lines). The settle points are read once;
 * a genre with only `main` costs the same statements as `closeOutStretchOf`, and the other lanes' selects run only
 * when the genre has more than one.
 */
export async function closeOutStretchesOf(
	db: Db,
	sessionId: number
): Promise<Array<{ channel: string } & Stretch>> {
	const lines = await settledLinesOf(db, sessionId)
	const out: Array<{ channel: string } & Stretch> = []
	for (const lane of lines.lanes) {
		const stretch = await stretchOnLane(db, sessionId, lane, lines.byLane[lane] ?? 0)
		if (stretch) out.push({ channel: lane, ...stretch })
	}
	return out
}

/** §B-6: non-null only when this session reads a shared book, has not played, and the newest OTHER session of the same owner on the same line has a close-out registration and a stretch on some story lane; `lines` counts the unfiled lines of every story lane (each past its own settle point, CP10), the owner closing them all out. */
export async function catchUpOfferFor(db: Db, sessionId: number): Promise<CatchUpOffer | null> {
	const s = schema.sessions
	const [me] = await db
		.select({ userId: s.userId, lorebookId: s.lorebookId, branchId: s.lorebookBranchId })
		.from(s)
		.where(eq(s.id, sessionId))
		.limit(1)
	if (!me || me.lorebookId == null) return null
	if (await playHasWritten(db, sessionId)) return null
	const [older] = await db
		.select({ id: s.id, name: s.name })
		.from(s)
		.where(
			and(
				eq(s.userId, me.userId),
				ne(s.id, sessionId),
				eq(s.lorebookId, me.lorebookId),
				sql`${s.lorebookBranchId} IS NOT DISTINCT FROM ${me.branchId}`
			)
		)
		.orderBy(desc(s.updatedAt), desc(s.id))
		.limit(1)
	if (!older) return null
	if (!(await closeOutRegistrationOf(db, older.id))) return null
	const stretches = await closeOutStretchesOf(db, older.id)
	if (!stretches.length) return null
	return {
		fromSessionId: older.id,
		fromSessionName: older.name?.trim() || "Untitled session",
		lines: stretches.reduce((sum, st) => sum + st.lines, 0)
	}
}
