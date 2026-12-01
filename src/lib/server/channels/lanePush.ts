/**
 * 🚧 The push half of personal channel lanes (owner ruling 2026-10-17): a
 * broadcast to a session's members that carries message rows is narrowed per
 * member, so a personal lane's rows reach its person and the session's owner
 * and nobody else (`./lanes.ts`).
 *
 * Two payload shapes carry rows to members:
 *
 *  - `sessionMessage` — `{ sessionMessage: row }`, one row (the live row,
 *    every stream chunk, every edit): the members who may not read its lane
 *    are dropped from the recipients;
 *  - `sessions:get` and `sessions:refresh` — the whole session,
 *    `{ session: { sessionMessages }, messages }`: each member is sent their own copy with the rows they may
 *    not read taken out, and their own channels view (`SessionV1.channels`).
 *
 * Every other event passes through untouched. The common case — a row on
 * `main`, or a session whose genre declares no personal channel — costs no
 * query beyond the one session read the genre check needs, and `main` costs
 * none at all.
 */

import { DEFAULT_CHANNEL, parseChannel } from "@serene-pub/sdk"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import * as runRegistry from "$lib/server/pipelines/runtime/runRegistry"
import type { RunStatusFrame } from "$lib/server/pipelines/runtime/runStatus"
import { HIDDEN_RUN_WORDS, runHoldsReruns } from "$lib/shared/sessions/runsInProgress"
import { filterRowsForView, laneReadersOf, laneViewAllows, laneViewFor, sessionLaneFacts, type LaneView } from "./lanes"

type Recipient = { userId: number; data: any }

const nonMain = (row: unknown): boolean => {
	const ch = (row as { channel?: unknown } | null)?.channel
	return typeof ch === "string" && parseChannel(ch).slug !== DEFAULT_CHANNEL
}

/**
 * The channels a run-status frame is about. The run's own channel
 * (`RunHandle.aboutChannel`, found by the frame's `runId`) decides, so every
 * frame of one run is heard by the same people. A run with no recorded channel
 * is read from what the frame names: its reply's channel, the channel of the
 * line that woke it (`readsMessageId`) and of the row it fills (`liveRow`);
 * the row's channel is looked up once and kept on the handle.
 */
export async function runFrameChannels(
	db: Db,
	frame:
		| { runId?: string; reply?: { channel?: unknown }; readsMessageId?: unknown; liveRow?: unknown }
		| null
		| undefined
): Promise<string[]> {
	const handle =
		typeof frame?.runId === "string" ? runRegistry.active().find((h) => h.runId === frame.runId) : undefined
	if (handle?.aboutChannel !== undefined) return [handle.aboutChannel].filter((ch) => nonMain({ channel: ch }))
	const out: string[] = []
	if (typeof frame?.reply?.channel === "string") out.push(frame.reply.channel)
	let fromRow: string | undefined
	for (const id of [frame?.readsMessageId ?? handle?.readsMessageId, frame?.liveRow ?? handle?.liveRow]) {
		if (typeof id !== "number") continue
		const [row] = await db
			.select({ channel: schema.sessionMessages.channel })
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.id, id))
			.limit(1)
		if (row?.channel) {
			out.push(row.channel)
			fromRow ??= row.channel
		}
	}
	if (handle && fromRow !== undefined) handle.aboutChannel = fromRow
	return out.filter((ch) => nonMain({ channel: ch }))
}

/**
 * What a person who cannot read a run's channel is told of it, whatever the
 * run's kind: an action with the neutral words and nothing else, so it shows
 * as busy and names no one, no channel and no line. An end frame stays an end
 * frame. Null for a routine's mid-run clear (an end frame of kind `routine`
 * with no `routine`, which the page ignores for a routine): such a person is
 * sent nothing, or the neutral entry would vanish mid-run. A line-bound run's
 * end is sent nothing either: it never had an entry.
 *
 * Only a run that holds the door (`runHoldsReruns`, the rule the door's refusal
 * reads) is told at all: any other run (parked, line-bound, not registered)
 * is nothing to this person. A run that parks is sent the end frame, which
 * clears the entry it had while it held the door.
 */
export function neutralRunFrame(frame: RunStatusFrame): RunStatusFrame | null {
	if (frame.status === null) {
		if (frame.lineBound || (frame.kind === "routine" && !frame.routine)) return null
		return { sessionId: frame.sessionId, runId: frame.runId, kind: "action", status: null, mayStop: false }
	}
	if (!runHoldsReruns(frame))
		return frame.parked && !frame.lineBound
			? { sessionId: frame.sessionId, runId: frame.runId, kind: "action", status: null, mayStop: false }
			: null
	return {
		sessionId: frame.sessionId,
		runId: frame.runId,
		kind: "action",
		status: { i18n: { en: HIDDEN_RUN_WORDS } },
		name: HIDDEN_RUN_WORDS,
		...(frame.since !== undefined ? { since: frame.since } : {}),
		mayStop: false
	}
}

/** Whether `view` may hear a run-status frame whose named channels are `channels`. */
export const viewHearsRunFrame = (view: LaneView | null, channels: string[]): boolean =>
	channels.every((ch) => laneViewAllows(view, ch))

/** The composer-state document (channel → who → closure) without the channels the viewer cannot read; `*` is everyone's. */
export const composerStatesFor = (view: LaneView, states: Record<string, unknown>): Record<string, unknown> =>
	Object.fromEntries(Object.entries(states).filter(([key]) => key === "*" || laneViewAllows(view, key)))

/** The scene exits narrowed per reader (CP8). */
export const SCENE_EVENTS = new Set(["scenes:list", "scenes:cues", "scenes:scenedMessageIds", "scenes:openScenes"])

/**
 * The server-side key a scened payload built for a broadcast carries when a
 * scene of the session is on a channel other than `main`:
 * `{ [canonicalChannel]: number[] }`, the ids of the lines of that channel's
 * scenes. `laneScopedRecipients` strips it for every recipient; it is never sent.
 */
export const SCENED_LANES = "scenedLanes"

const SCENE_ROWS_KEY: Record<string, string> = {
	"scenes:list": "sceneList",
	"scenes:cues": "cues",
	"scenes:openScenes": "scenes"
}

/**
 * A scene exit's payload as `view` may read it: scene and cue rows on a channel
 * or lane the view cannot read are taken out, and so are the ids of their
 * lines (`SCENED_LANES`). Returns `payload` itself when nothing is removed and
 * it carries no `SCENED_LANES` key.
 */
export function scenePayloadFor(view: LaneView | null, event: string, payload: any): any {
	if (!payload || typeof payload !== "object") return payload
	if (event === "scenes:scenedMessageIds") {
		if (!(SCENED_LANES in payload)) return payload
		const { [SCENED_LANES]: lanes, ...rest } = payload
		const hidden = new Set<number>()
		for (const [channel, ids] of Object.entries((lanes ?? {}) as Record<string, number[]>))
			if (!laneViewAllows(view, channel)) for (const id of ids) hidden.add(id)
		if (!hidden.size || !Array.isArray(rest.scenedMessageIds)) return rest
		return { ...rest, scenedMessageIds: rest.scenedMessageIds.filter((id: number) => !hidden.has(id)) }
	}
	const key = SCENE_ROWS_KEY[event]
	const rows = key ? payload[key] : undefined
	if (!key || !Array.isArray(rows)) return payload
	const kept = rows.filter((row: { channel?: string | null }) => laneViewAllows(view, row?.channel))
	return kept.length === rows.length ? payload : { ...payload, [key]: kept }
}

/** The non-`main` channels a scene exit's payload names. */
const sceneChannelsNamed = (event: string, payload: any): string[] => {
	if (event === "scenes:scenedMessageIds") return Object.keys(payload?.[SCENED_LANES] ?? {})
	const rows = payload?.[SCENE_ROWS_KEY[event]]
	return Array.isArray(rows) ? rows.filter(nonMain).map((r: { channel: string }) => r.channel) : []
}

/**
 * The recipients of one broadcast, narrowed by lane. `payload` is what every
 * member would have been sent; the answer may drop members or vary the
 * payload per member. Never throws for a payload it does not understand.
 */
export async function laneScopedRecipients(
	db: Db,
	sessionId: number,
	event: string,
	payload: any,
	userIds: number[]
): Promise<Recipient[]> {
	const everyone = userIds.map((userId) => ({ userId, data: payload }))
	if (!payload || typeof payload !== "object") return everyone
	if (event === "sessionMessage") {
		const row = payload.sessionMessage
		if (!nonMain(row)) return everyone
		const readers = await laneReadersOf(db, sessionId, row.channel)
		return readers ? everyone.filter((r) => readers.has(r.userId)) : everyone
	}
	/**
	 * 🚧 A channel for the owner alone (Lair rewrite D6): the turn order's
	 * entries on it, and any other frame that names it (`channel`), reach
	 * the owner alone — a guest learns nothing of the Sanctum, not even that
	 * the Castellan is about to answer there.
	 */
	if (event === "sessions:turnOrder" && Array.isArray(payload.turnOrder?.order)) {
		const facts = await sessionLaneFacts(db, sessionId)
		if (!facts) return everyone
		const channelsOf = [
			...new Set<string>(
				payload.turnOrder.order
					.map((e: unknown) => (e as { channel?: unknown } | null)?.channel)
					.filter((ch: unknown): ch is string => typeof ch === "string" && nonMain({ channel: ch }))
			)
		]
		const readers = new Map<string, Set<number> | null>()
		for (const ch of channelsOf) readers.set(ch, await laneReadersOf(db, sessionId, ch))
		if (![...readers.values()].some((r) => r)) return everyone
		return userIds.map((userId) => {
			const order = payload.turnOrder.order.filter((e: unknown) => {
				const ch = (e as { channel?: unknown } | null)?.channel
				const r = typeof ch === "string" ? readers.get(ch) : null
				return !r || r.has(userId)
			})
			return { userId, data: order.length === payload.turnOrder.order.length ? payload : { ...payload, turnOrder: { ...payload.turnOrder, order } } }
		})
	}
	/**
	 * A run on a channel or lane a member cannot read sends that member the
	 * neutral frame (`neutralRunFrame`): neither the channel, nor who is
	 * answering, nor the line it reads (`runFrameChannels`). The readers of
	 * each named channel are asked once per frame, and the neutral frame is
	 * built once.
	 */
	if (event === "sessions:runStatus") {
		const named = await runFrameChannels(db, payload)
		if (!named.length) return everyone
		const readerSets: Set<number>[] = []
		for (const ch of named) {
			const readers = await laneReadersOf(db, sessionId, ch)
			if (readers) readerSets.push(readers)
		}
		if (!readerSets.length) return everyone
		const neutral = neutralRunFrame(payload)
		const out: Recipient[] = []
		for (const r of everyone) {
			if (readerSets.every((set) => set.has(r.userId))) out.push(r)
			else if (neutral) out.push({ userId: r.userId, data: neutral })
		}
		return out
	}
	/** CP8: a scene or cue on a channel or lane a member cannot read reaches that member as nothing. */
	if (SCENE_EVENTS.has(event)) {
		if (!sceneChannelsNamed(event, payload).length) return everyone
		const ownerId = (await sessionLaneFacts(db, sessionId))?.ownerUserId
		const out: Recipient[] = []
		for (const userId of userIds)
			out.push({
				userId,
				data: scenePayloadFor(userId === ownerId ? null : await laneViewFor(db, sessionId, userId), event, payload)
			})
		return out
	}
	if (event !== "sessions:get" && event !== "sessions:refresh" && typeof payload.channel === "string" && nonMain({ channel: payload.channel })) {
		const readers = await laneReadersOf(db, sessionId, payload.channel)
		if (readers) return everyone.filter((r) => readers.has(r.userId))
	}
	if (event === "sessions:get" || event === "sessions:refresh") {
		const rows: unknown[] = [
			...(Array.isArray(payload.messages) ? payload.messages : []),
			...(Array.isArray(payload.session?.sessionMessages) ? payload.session.sessionMessages : [])
		]
		const { sessionChannelsFor } = await import("./attention")
		const out: Recipient[] = []
		for (const userId of userIds) {
			const view = await laneViewFor(db, sessionId, userId)
			const channels = view ? await sessionChannelsFor(db, view) : undefined
			if (!view || (view.all && !channels)) {
				out.push({ userId, data: payload })
				continue
			}
			const narrowed = rows.some(nonMain) && !view.all
			out.push({
				userId,
				data: {
					...payload,
					...(Array.isArray(payload.messages) && narrowed
						? { messages: filterRowsForView(view, payload.messages) }
						: {}),
					...(payload.session
						? {
								session: {
									...payload.session,
									...(Array.isArray(payload.session.sessionMessages) && narrowed
										? { sessionMessages: filterRowsForView(view, payload.session.sessionMessages) }
										: {}),
									...(!view.all && payload.session.composerStates && typeof payload.session.composerStates === "object"
										? { composerStates: composerStatesFor(view, payload.session.composerStates) }
										: {}),
									...(channels ? { channels } : {})
								}
							}
						: {})
				}
			})
		}
		return out
	}
	return everyone
}
