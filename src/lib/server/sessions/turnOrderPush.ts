/**
 * The `sessions:turnOrder` push (PLAN-turn-order §4.7): the order, to every
 * client watching the session, the moment it is written.
 *
 * Its own module rather than a line inside `emitSessionEvent`, for the
 * reason every other push has one: the socket layer is where a frame's
 * shape and its interest gate live, and the emitter should not have to know
 * either. `emitSessionEvent` calls this on `turn-order-changed`; the view
 * does not: `sessions:view` sends `turnOrderFrameOf` to the viewer
 * alone (pr-6 A9).
 *
 * ⚠ **Page load is not an event** (§3). Nothing here recomputes: the push
 * carries what is stored, and a session that has never had an event yet
 * pushes the empty order, which the UI renders as "nothing prepared". The
 * order arrives on that session's first event — no backfill (§4.1).
 */

import { readTurnOrder, type TurnOrderV1 } from "@serene-pub/sdk"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { db } from "$lib/server/db"
import type { SessionIo } from "$lib/server/pipelines/runtime/liveRow"
import { broadcastToSessionUsers } from "$lib/server/sockets/utils/broadcastHelpers"

/**
 * The `sessions:turnOrder` frame for one session, as the push sends it; null
 * when the session is gone. `turnOrder` is the document when the caller has
 * it; otherwise it is read off the row, the same value by construction.
 */
export async function turnOrderFrameOf(
	sessionId: number,
	turnOrder?: unknown
): Promise<{ sessionId: number; turnOrder: TurnOrderV1 } | null> {
	if (turnOrder && typeof turnOrder === "object")
		return { sessionId, turnOrder: readTurnOrder({ turnOrder }) }
	const [row] = await db
		.select({ turnOrder: schema.sessions.turnOrder })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!row) return null
	return { sessionId, turnOrder: readTurnOrder(row) }
}

/**
 * What the view sends the viewer: the same frame as `turnOrderFrameOf`, with
 * the session row's settings columns from the one read, for the standstill
 * (so that reading adds no read of the row). Null when the session is gone.
 */
export async function turnOrderViewOf(sessionId: number): Promise<{
	frame: { sessionId: number; turnOrder: TurnOrderV1 }
	session: { genreId: string | null; presetId: number | null; genreFields: unknown }
} | null> {
	const [row] = await db
		.select({
			turnOrder: schema.sessions.turnOrder,
			genreId: schema.sessions.genreId,
			presetId: schema.sessions.presetId,
			genreFields: schema.sessions.genreFields
		})
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!row) return null
	return { frame: { sessionId, turnOrder: readTurnOrder(row) }, session: row }
}

/** Why nothing starts by itself in a session, as the owner's turn frame states it. */
export type TurnStandstill = NonNullable<Sockets.Sessions.TurnOrder.Push["standstill"]>

/**
 * **The session's standstill**, for its owner alone: the first that holds of
 * `no-turn-order` (no registration on Turn order asked), `no-auto-advance`
 * (the genre declares no Auto-advance field) and `no-extent` (Auto-advance
 * reads on and nothing says how far, the reading `autoAdvance.ts` makes);
 * else null. Auto-advance switched off is null: nothing is wrong. The
 * extent is read through the same functions the auto-advance decision uses.
 * `opts.genre` is the session's genre when the caller has read it (the view
 * has), so it is not read twice; `opts.session` is the session's own row
 * columns when the caller has read them (the view has, with the order).
 *
 * The turn order cannot be ruled out from what a view holds: a stored order
 * outlives the registration that made it, so the registrations are always
 * resolved (one statement, a cache hit past the session row). The rest costs
 * nothing in hand: the genre's declared fields, the session row's
 * `genreFields`; only a preset's layer is read, and only when one is set.
 */
export async function turnStandstillOf(
	sessionId: number,
	opts: {
		genre?: Awaited<ReturnType<typeof import("$lib/server/pipelines/entities/sessionGenres").getSessionGenre>>
		session?: { genreId: string | null; presetId: number | null; genreFields: unknown }
	} = {}
): Promise<TurnStandstill | null> {
	const [{ effectiveRegistrations, onEvent }, { coreEvents, eventIdOf }] = await Promise.all([
		import("$lib/server/pipelines/registrations/resolve"),
		import("@serene-pub/sdk")
	])
	const resolved = await effectiveRegistrations(db, sessionId)
	if (!resolved) return null
	if (!onEvent(resolved.effective, eventIdOf(coreEvents.turnOrderAsked)).length) return "no-turn-order"
	const { getSessionGenre } = await import("$lib/server/pipelines/entities/sessionGenres")
	const genre = opts.genre !== undefined ? opts.genre : await getSessionGenre(db, resolved.genreId)
	const declared = (genre?.shape as { fields?: Record<string, unknown> } | undefined)?.fields ?? {}
	if (!("autoAdvance" in declared)) return "no-auto-advance"
	try {
		// The cascaded fields as the settings document carries them (`cascadeSessionFields`), read through `autoAdvanceOf`.
		const [{ cascadeSessionFields }, { autoAdvanceOf, oldManualOf }] = await Promise.all([
			import("$lib/server/pipelines/entities/sessionGenres"),
			import("$lib/server/sessions/turnControlsMapping")
		])
		const row =
			opts.session ??
			(
				await db
					.select({ genreId: schema.sessions.genreId, presetId: schema.sessions.presetId, genreFields: schema.sessions.genreFields })
					.from(schema.sessions)
					.where(eq(schema.sessions.id, sessionId))
					.limit(1)
			)[0]
		if (!row) return null
		const fields = await cascadeSessionFields(db, row, genre)
		// An old Manual turn order reads Auto-advance off whatever it says, so it is asked only when the reading is on with no extent.
		const setting = autoAdvanceOf(fields.autoAdvance, fields.autoAdvanceRuns)
		if (!setting.on || setting.runs !== null) return null
		return (await oldManualOf(db, { sessionId, genreId: resolved.genreId })) ? null : "no-extent"
	} catch (err) {
		console.warn("[turnStandstill] the session's settings could not be read:", err)
		return null
	}
}

/**
 * The owner's turn frame after a change that can move the standstill: the
 * order as stored and the standstill stated, to the owner alone and through
 * the lane scoping the view's frame has. Never sent on a push; a no-op with
 * no socket server.
 */
export async function sendOwnerTurnStandstill(io: SessionIo, sessionId: number): Promise<void> {
	if (!io) return
	const [row] = await db
		.select({ userId: schema.sessions.userId, turnOrder: schema.sessions.turnOrder })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!row) return
	const frame = { sessionId, turnOrder: readTurnOrder(row) }
	const standstill = await turnStandstillOf(sessionId)
	const [{ laneScopedRecipients }, { emitToUserRedacted }] = await Promise.all([
		import("$lib/server/channels/lanePush"),
		import("$lib/server/sockets/utils/broadcastHelpers")
	])
	const [mine] = await laneScopedRecipients(db, sessionId, "sessions:turnOrder", { ...frame, standstill }, [row.userId])
	if (mine) await emitToUserRedacted(io, row.userId, "sessions:turnOrder", mine.data)
}

/**
 * Push a session's turn order. `turnOrder` is the document when the caller
 * has it (the event carries it); otherwise it is read off the row, which is
 * the same value by construction — `set-turn-order` is the one writer.
 *
 * A no-op with no socket server, exactly as the message announcements are:
 * a run started by a test or a CLI has nobody to tell.
 */
export async function pushTurnOrder(
	io: SessionIo,
	sessionId: number,
	turnOrder?: unknown,
	/**
	 * Whether auto-advance is about to fire the head (lair pass B9) — set
	 * only by the push that answers a write, never by the view's.
	 */
	opts?: { autoAdvancing?: boolean }
): Promise<void> {
	if (!io) return
	const frame = await turnOrderFrameOf(sessionId, turnOrder)
	if (!frame) return
	await broadcastToSessionUsers(io, sessionId, "sessions:turnOrder", {
		...frame,
		...(opts?.autoAdvancing !== undefined
			? { autoAdvancing: opts.autoAdvancing }
			: {})
	})
}
