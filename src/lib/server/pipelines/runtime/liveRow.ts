/**
 * The run's live row — core's half of "the pipeline owns its row" (09-B B4).
 *
 * The executor knows WHICH row a run is currently filling (`RunFacts.liveRow`,
 * the row its placeholder outlet committed) and tells the host on every oracle
 * call and once more when the run ends. Everything that happens TO that row
 * while the run is between its placeholder and its final write is here:
 *
 *  · **streaming** (R-21 (2)) — the oracle publishes its stream and stays blind
 *    to messages; this is where core routes it. The buffer is core's, which is
 *    why Stop can leave the partial text behind: no node holds it. Every frame
 *    is split by `replyView` with the facts the dispatch handed over before the
 *    first token — the same reading the stored reply gets — so reasoning goes
 *    into the row's reasoning fold AS IT ARRIVES and the body starts with the
 *    first token after it, never the other way round and never corrected
 *    after the fact.
 *  · **the phase** — whether the reply is still reasoning or already writing,
 *    off the same split, handed to whoever asked (`onPhase`): the status relay
 *    says *{speaker} is reasoning* through the one and *is typing* through the
 *    other.
 *  · **the queue item and the status** — what the client's Stop cancels by,
 *    and the status the row shows while it waits (R-19): *{speaker} is
 *    typing*, *loading the model* — whatever the run's status relay says
 *    (`runStatus.ts`), written onto `generationStatus`. The retired
 *    `generationStage` enum is written by nothing.
 *  · **the announcement** — each persisted frame goes to the session's users
 *    as `sessionMessageDelta` (`id`, `content`, `reasoning`) once the run's
 *    recipients are known; the first frame, and the row the end settles, go
 *    out as the full `sessionMessage` row.
 *  · **the end** (R-17) — a run that stopped, failed or halted with its row
 *    still generating has nothing left to run, so this finalises it: stopped
 *    with the partial, failed with the reason, released if it merely ended.
 *
 * One object per run, created by `runSpec` and handed to the host through the
 * scope. It never decides which row is live — the executor says — and it never
 * decides which oracle streams: the spec declares it (`expose.stream`, read by
 * `streamingSteps` once — lair pass B3), because a multi-step spec's planner
 * and keeper must not write JSON into the row the narrator is filling.
 *
 * ## Fences
 *
 * Every write here is fenced on `isGenerating = true` and, once one exists, on
 * the queue item this run put on the row. `sessionMessages:cancel` releases the
 * row FIRST and unconditionally — that is the client's guarantee — so a frame
 * that lands after a stop cannot resurrect the row, and the finalisation at the
 * end is a no-op on a row somebody has already released. The cost is the
 * frames the throttle had not persisted yet; the same cost the adapter road
 * always paid, and the price of the client never waiting on the model to stop.
 */

import { randomUUID } from "node:crypto"
import { and, eq, sql } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import { updateLegacyWhere } from "$lib/server/messages/store"
import {
	broadcastToSessionUsers,
	type SessionRecipientsMemo
} from "$lib/server/sockets/utils/broadcastHelpers"
import {
	persistGenerationErrorRow,
	persistGenerationStatus
} from "$lib/server/utils/generationStatus"
import { ComposedError } from "$lib/server/connections/visibility"
import { forPeople, peopleSentenceOf } from "$lib/server/pipelines/runtime/host.types"
import { plainReplyFailure } from "$lib/server/pipelines/runtime/haltExplanation"
import { isParticipantRef, type ParticipantRef, type StatusText } from "@serene-pub/sdk"
import type { ReplyPhase } from "$lib/shared/utils/reasoningDelimiters"
import { replyView, type ReplyFacts } from "$lib/server/messages/replyView"
import { joinContinuation } from "$lib/server/messages/continuation"
import type { AuthenticatedSocket } from "$lib/server/sockets/auth"
import { setLiveRow } from "$lib/server/pipelines/runtime/runRegistry"
import { broadcastSessionRow } from "$lib/server/sessions/rowPush"
import { MessageStreamer } from "$lib/server/rulesets/replies"

// db is the global Db — see db/types.d.ts

/** Where a session's rows are announced. Absent, nothing is broadcast. */
export type SessionIo = AuthenticatedSocket["io"] | undefined

type MessageMetadata = typeof schema.sessionMessages.$inferInsert["metadata"]

/**
 * The write that finishes a reply stores when it was written:
 * `metadata.replyWrittenAt`, an ISO-8601 time, set whenever a row leaves
 * generating with its text, completed or stopped. One row-level time, whichever
 * version is shown. `createdAt` is never touched (it is the row's place in
 * order); the message shows this time when present and its creation time when
 * the row has none. A failure write does not stamp.
 *
 * With the metadata the write already holds, returns it with the key set (other
 * keys kept). Without, returns a SQL expression merging the key into the stored
 * value, so keys a run changed meanwhile are not written over.
 */
export function stampReplyWritten(metadata?: MessageMetadata | null): MessageMetadata {
	const iso = new Date().toISOString()
	if (metadata) return { ...metadata, replyWrittenAt: iso } as MessageMetadata
	return sql`(coalesce(${schema.sessionMessages.metadata}::jsonb, '{}'::jsonb) || jsonb_build_object('replyWrittenAt', ${iso}::text))::json` as unknown as MessageMetadata
}

/** Mid-stream persistence cadence — well below what reads as choppy. */
const STREAM_PERSIST_THROTTLE_MS = 120

export interface LiveRowOptions {
	db: Db
	io?: SessionIo
	sessionId: number
	/**
	 * The run this row belongs to, so the registry learns which row the run
	 * is filling the moment the placeholder commits — what the message's own
	 * Stop matches the released rows against (`runRegistry.cancelSession`).
	 * Absent for a run nobody registered (a preview, a test).
	 */
	runId?: string
	/**
	 * The run's owner — who a stopped row's events are emitted as
	 * (PLAN-turn-order §4.1, A2). Absent, a stop settles the row and emits
	 * nothing: there is nobody to emit as.
	 */
	userId?: number
	/**
	 * The oracles whose stream is the reply's prose, as the spec declared
	 * them — see `streamingSteps`. At most one of them runs in any execution
	 * (W2: exclusive junction branches), so whichever runs streams. Absent or
	 * empty streams nothing: the row fills when the write lands.
	 */
	streamingNodes?: ReadonlySet<string>
	/**
	 * 🚧 Of those, the JSON reply steps (`messageStreamSteps`, D7): their
	 * stream is a JSON answer, and only its `message` reaches the row.
	 */
	messageStreams?: ReadonlySet<string>
}

/** The callbacks an oracle's dispatch streams into, when this call streams. */
export interface LiveStream {
	onChunk: (chunk: string) => void
	/** The service's NATIVE reasoning trace, a chunk at a time. */
	onReasoning: (chunk: string) => void
	/** What the request said about the reply — before the first chunk. */
	onReplyFacts: (facts: ReplyFacts) => void
}

export interface LiveRow {
	/** The row this run is filling, once its placeholder committed. */
	readonly id: number | undefined
	/** The text streamed so far, joined onto the prefill an extend started from. */
	readonly text: string
	/**
	 * What the row held when the placeholder claimed it — an extend's
	 * partial, empty otherwise. The final write joins onto THIS, never onto
	 * the row's current text, which the stream has been rewriting.
	 */
	readonly prefill: string
	/**
	 * Whether the row is narration — the narrator's or a side character's
	 * line — as the placeholder committed it. Undefined until one has. What
	 * the queue's task type is derived from, so a narrator call is filed as
	 * one whatever the oracle's payload says.
	 */
	readonly narration: boolean | undefined
	/**
	 * Whether the row was opened AS a placeholder — generating, waiting on
	 * this run to fill it. A create-message that commits a complete row is
	 * still the run's live row for streaming purposes, but it is not a row a
	 * Stop finalises or a late save is dropped for: it was never open.
	 */
	readonly placeholder: boolean
	/** The placeholder committed: remember the row, and what it already held. */
	opened(row: {
		id: number
		content: string | null
		isGenerating?: boolean | null
		isNarratorResponse?: boolean | null
		characterId?: number | null
		metadata?: unknown
	}): void
	/**
	 * Fence this run's writes on a queue item and put it on the row, so the
	 * client's Stop can cancel by it. Once per call; returns the id.
	 */
	claim(row: number): Promise<string>
	/**
	 * The run's status (R-19), onto the row's `generationStatus` — a no-op
	 * until the placeholder has committed, since there is no row to say it
	 * on. Fenced like every other write here; the row is announced from the
	 * write as the full `sessionMessage` row (`persistGenerationStatus`).
	 */
	status(text: StatusText): Promise<void>
	/**
	 * Where this call's stream goes — into `row` if this is the streaming
	 * oracle, nowhere otherwise. Called by the host per oracle call with the
	 * executor's `run.liveRow`.
	 */
	attach(
		row: number | string | undefined,
		nodeKey: string,
		opts?: {
			/**
			 * The reply's phase changed — `reasoning` while its trace streams,
			 * `writing` from the first body token. Called on change only, off
			 * the persisted frames, so it moves at the stream's cadence.
			 */
			onPhase?: (phase: ReplyPhase) => void
		}
	): LiveStream | undefined
	/** Flush what the throttle held back, once the stream has drained. */
	flush(): Promise<void>
	/**
	 * What an oracle's call threw, kept as the OBJECT. The executor carries
	 * only the message onto the receipt, and the message alone cannot say
	 * whether the words are ours (`ComposedError`, shown as written) or a
	 * service's (moved into the administrator-only field) — that is the
	 * class, and only the host still has it when the run ends.
	 */
	failedWith(err: unknown): void
	/**
	 * The run ended. A row still generating is finalised: stopped with the
	 * partial text, failed with the reason, or released. A row already
	 * settled — by the update, or by a Stop that got there first — is left
	 * exactly as it is.
	 */
	finish(end: {
		kind: "ok" | "halt" | "err" | "cancelled"
		liveRow?: number | string
		reason?: string
	}): Promise<void>
}

export function createLiveRow(opts: LiveRowOptions): LiveRow {
	const { db, io, sessionId } = opts
	let id: number | undefined
	let prefill = ""
	let narration: boolean | undefined
	let placeholder = false
	let queueItemId: string | null = null
	let streamed = ""
	let nativeReasoning = ""
	let facts: ReplyFacts | undefined
	let onPhase: ((phase: ReplyPhase) => void) | undefined
	let phase: ReplyPhase = "waiting"
	let lastPersistedAt = 0
	// One persist at a time: `dirty` says text has arrived since the last
	// persist began, `running` is the loop that is writing it.
	let dirty = false
	let running: Promise<void> | null = null
	let lastError: unknown

	/**
	 * The reply as the reader should see it right now — the body stripped of
	 * reasoning and of the speaker's own label, joined onto an extend's prefill,
	 * and the reasoning beside it. The stored reply is this same reading with
	 * `final` (`dispatch.ts`).
	 */
	const view = () => {
		const live = replyView(streamed, nativeReasoning, facts, {
			final: false
		})
		return {
			content: joinContinuation(prefill, live.content.trim()),
			reasoning: live.reasoning,
			phase: live.phase
		}
	}
	const display = () => view().content

	const fence = (row: number) =>
		and(
			eq(schema.sessionMessages.id, row),
			eq(schema.sessionMessages.isGenerating, true),
			...(queueItemId
				? [eq(schema.sessionMessages.queueItemId, queueItemId)]
				: [])
		)

	/**
	 * Announcements leave in the order their writes landed.
	 *
	 * `broadcastToSessionUsers` awaits a roster lookup before it emits, so two
	 * frames whose writes committed in order could still reach the room out of
	 * order — and a client that painted the later frame first would then paint
	 * the earlier, shorter text over it. One chain rather than a sequence
	 * number: ordering on the server is enough, and the client keeps reading
	 * frames exactly as it does today.
	 */
	let announcing: Promise<void> = Promise.resolve()
	// The frames of one run reach the same people: who they are is read once,
	// on the first frame that passes the interest gate, and reused
	// (`SessionRecipientsMemo`). A failed lookup is forgotten by the helper so
	// it cannot silence the run.
	const frameRecipients: SessionRecipientsMemo = { value: null }
	/**
	 * A frame goes out as `sessionMessageDelta` (`{ sessionId, id, content,
	 * reasoning }`) once the run's recipients are known, and as the full
	 * `sessionMessage` row until then: the full row is what fills the memo, and
	 * it fills it lane-scoped (`laneScopedRecipients` reads the row's channel,
	 * which a delta does not carry — a delta must never be the broadcast that
	 * fills it). The settled row (`fresh`: the release) is always the full row,
	 * asked of the live roster, so a guest added mid-reply sees it as it ended.
	 *
	 * `frame.reasoning` is the reasoning the frame wrote, `null` when it wrote
	 * none (the row's reasoning is then left as it was).
	 */
	const announce = (
		row: typeof schema.sessionMessages.$inferSelect,
		fresh = false,
		frame?: { reasoning: string | null }
	) => {
		if (!io) return Promise.resolve()
		announcing = announcing.then(() => {
			// Decided here, after the previous broadcast has run, so the memo it
			// filled (or failed to fill) is what this frame sees.
			const delta = !fresh && frame && frameRecipients.value !== null
			return (
				delta
					? broadcastToSessionUsers(
							io,
							sessionId,
							"sessionMessageDelta",
							{
								sessionId,
								id: row.id,
								content: row.content,
								reasoning: frame.reasoning
							},
							{ recipients: frameRecipients }
						)
					: broadcastToSessionUsers(
							io,
							sessionId,
							"sessionMessage",
							{ sessionMessage: row },
							fresh ? undefined : { recipients: frameRecipients }
						)
			).catch(() => {})
		})
		// The session's LIST row moved too — the same write, seen from the
		// sidebar. Off the chain and debounced (`sessions/rowPush.ts`): a
		// burst of chunks is one push at the end of it, and the card quotes
		// the row once it is worth quoting rather than mid-token.
		broadcastSessionRow(io, sessionId)
		return announcing
	}

	/** The row's metadata with `reasoning` on its shown swipe (`reasoningMetadata`). */
	const settledReasoning = async (
		row: number,
		partial: { content: string; reasoning: string | undefined }
	) => {
		const [current] = await db
			.select({ metadata: schema.sessionMessages.metadata })
			.from(schema.sessionMessages)
			.where(eq(schema.sessionMessages.id, row))
			.limit(1)
		const { buildReasoningMetadata } = await import(
			"$lib/server/messages/reasoningMetadata"
		)
		return (
			buildReasoningMetadata(
				current?.metadata,
				partial.content,
				partial.reasoning,
				false
			) ?? current?.metadata
		)
	}

	const persist = async () => {
		if (id === undefined) return
		const now = view()
		if (now.phase !== phase && now.phase !== "waiting") {
			phase = now.phase
			try {
				onPhase?.(phase)
			} catch {
				// A status display must never take a stream down.
			}
		}
		// A frame mirrors CONTENT only (`mirror: "content"`): its patch moves
		// `content` and `metadata.reasoning` on a row that stays generating,
		// and the row always settles through a write that mirrors fully — the
		// outlet's update after `flush`, `finish`'s release, or
		// `persistGenerationErrorRow`.
		const [updated] = await updateLegacyWhere(
			db,
			fence(id),
			{
				content: now.content,
				isGenerating: true,
				// The reasoning so far, into the row's fold while it streams —
				// merged into the stored metadata rather than written over it, so
				// nothing else the row carries is replaced by a frame. The final
				// save writes it again with its swipe slot (reasoningMetadata.ts).
				...(now.reasoning !== undefined
					? {
							metadata:
								sql`jsonb_set(coalesce(${schema.sessionMessages.metadata}::jsonb, '{}'::jsonb), '{reasoning}', to_jsonb(${now.reasoning}::text))::json` as unknown as typeof schema.sessionMessages.$inferInsert.metadata
						}
					: {})
			},
			{ mirror: "content" }
		)
		if (updated)
			await announce(updated, false, { reasoning: now.reasoning ?? null })
	}

	/**
	 * Start the frame loop if it is not running and the throttle has passed.
	 * Fenced, and never two persists at once: a chunk that arrives while one
	 * is writing only marks the row dirty, and the loop writes it again when
	 * that persist ends and the throttle allows — otherwise the next chunk, or
	 * `flush`, picks it up. A failed persist is swallowed and never wedges the
	 * loop.
	 */
	const kick = () => {
		if (running || !dirty) return
		if (Date.now() - lastPersistedAt < STREAM_PERSIST_THROTTLE_MS) return
		running = (async () => {
			try {
				while (
					dirty &&
					Date.now() - lastPersistedAt >= STREAM_PERSIST_THROTTLE_MS
				) {
					dirty = false
					lastPersistedAt = Date.now()
					await persist().catch(() => {})
				}
			} finally {
				running = null
			}
		})()
	}

	return {
		get id() {
			return id
		},
		get text() {
			return display()
		},
		get prefill() {
			return prefill
		},
		get narration() {
			return narration
		},
		get placeholder() {
			return placeholder
		},
		opened(row) {
			id = row.id
			prefill = row.content ?? ""
			narration = row.isNarratorResponse === true
			placeholder = row.isGenerating === true
			if (opts.runId) setLiveRow(opts.runId, row.id)
		},
		async claim(row) {
			queueItemId = randomUUID()
			await updateLegacyWhere(
				db,
				and(
					eq(schema.sessionMessages.id, row),
					eq(schema.sessionMessages.isGenerating, true)
				),
				{ queueItemId }
			)
			return queueItemId
		},
		async status(text) {
			if (id === undefined) return
			await persistGenerationStatus(
				db,
				id,
				sessionId,
				io,
				text,
				queueItemId ?? undefined
			)
		},
		attach(row, nodeKey, attachOpts) {
			if (typeof row !== "number" || !opts.streamingNodes?.has(nodeKey))
				return undefined
			if (id === undefined) id = row
			onPhase = attachOpts?.onPhase
			// 🚧 D7: a JSON reply streams its `message` alone — the words, never the document.
			const words = opts.messageStreams?.has(nodeKey) ? new MessageStreamer() : null
			return {
				onChunk: (raw) => {
					const chunk = words ? words.push(raw) : raw
					if (!chunk) return
					streamed += chunk
					dirty = true
					kick()
				},
				onReasoning: (chunk) => {
					nativeReasoning += chunk
					// A native trace streams on its own channel, often for a
					// long while before the first body token: it is a frame
					// worth showing too, on the same throttle.
					dirty = true
					kick()
				},
				onReplyFacts: (given) => {
					facts = given
				}
			}
		},
		async flush() {
			await running
			if (streamed || nativeReasoning) await persist()
		},
		failedWith(err) {
			// An error already marked with this sentence keeps its administrator
			// detail: the run's end restates the sentence, not the detail.
			const said = peopleSentenceOf(err)
			if (said !== undefined && said === peopleSentenceOf(lastError)) return
			lastError = err
		},
		async finish(end) {
			const row = typeof end.liveRow === "number" ? end.liveRow : id
			if (row === undefined) return
			// Before deciding anything: a frame still in flight must land
			// before the release, or it would land after it and be fenced out
			// — which is right — while the text it carried is lost.
			await running
			if (end.kind === "err" || end.kind === "halt") {
				// A run that failed, or halted with its row still open (the
				// model returned nothing, a reviewer rejected the write), owes
				// the person a reason on the row rather than a spinner.
				// `persistGenerationErrorRow` is fenced on the row still
				// generating — a no-op if the update already landed — and it
				// is where the redaction rule lives: the thrown object where
				// the host kept one, else the plain reply sentence. The
				// receipt's reason is a step's or a binding's own words and
				// stays on the run record, never in the row.
				await persistGenerationErrorRow(
					io,
					sessionId,
					row,
					lastError ??
						forPeople(
							new ComposedError(plainReplyFailure()),
							plainReplyFailure()
						),
					{
						queueItemId: queueItemId ?? undefined,
						userId: opts.userId
					}
				)
				return
			}
			// Stopped, or ended without ever filling its row: the row leaves
			// the generating state holding whatever arrived. A stop says so
			// on the row (`generationOutcome: 'stopped'`, R-15) and is
			// recorded as a change for the next reply's inlet — by whichever
			// release won the fence, so the message's own Stop, which
			// releases first when it lands first, records it instead and this
			// write is the no-op the fence makes it.
			const stopped = end.kind === "cancelled"
			const partial = view()
			const [released] = await updateLegacyWhere(db, fence(row), {
				content: partial.content,
				// The partial's reasoning onto its swipe slot as well as the
				// fold — the frames merged only `metadata.reasoning`, and a
				// settled row is drawn from its parts, which read the slot.
				// Stamped with when it was written (`stampReplyWritten`).
				metadata: stampReplyWritten(
					partial.reasoning !== undefined
						? await settledReasoning(row, partial)
						: undefined
				),
				isGenerating: false,
				generationStatus: null,
				queueItemId: null,
				error: null,
				...(stopped ? { generationOutcome: "stopped" } : {})
			})
			if (released) {
				await announce(released, true)
				// A stop is two events (PLAN-turn-order §4.1): the stop
				// itself, and the row LANDING — a stopped reply is a row
				// that is not generating, so the turn-order spec answers it
				// like a finished one. Both under the run's cause: this
				// release is the run's own finalisation, whoever pressed.
				if (stopped && opts.userId != null) {
					const { emitSessionEvent } = await import(
						"$lib/server/pipelines/runtime/sessionEvents"
					)
					// Never `auto` (R34, "a Stop ends the round"): even when
					// auto-advance fired this run, its stopped reply's
					// completion must not fire the next turn.
					const cause = {
						kind: "run" as const,
						...(opts.runId ? { runId: opts.runId } : {})
					}
					await emitSessionEvent(db, {
						sessionId,
						userId: opts.userId,
						event: "core:event/message-stopped@1",
						payload: {
							sessionId,
							messageId: released.id,
							textLength: released.content.length,
							cause
						},
						io
					})
					await emitSessionEvent(db, {
						sessionId,
						userId: opts.userId,
						event: "core:event/message-completed@1",
						// 🚧 A run's live row, stopped: still a reply (`liveRow`).
						payload: { sessionId, messageId: released.id, liveRow: true, cause },
						io
					})
				}
			}
		}
	}
}
