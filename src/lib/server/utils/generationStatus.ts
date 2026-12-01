import { ADMINISTRATOR_SUGGESTION } from "./administratorSuggestion"
import { db } from "$lib/server/db"
import * as schema from "$lib/server/db/schema"
import {
	isFailedQuery,
	QUERY_FAILED_SENTENCE,
	sqlStateOf,
	withoutQueryText
} from "$lib/server/db/errors"
import { updateLegacyWhere } from "$lib/server/messages/store"
import { and, eq } from "drizzle-orm"
import { broadcastToSessionUsers } from "../sockets/utils/broadcastHelpers"
import { broadcastSessionRow } from "$lib/server/sessions/rowPush"
import {
	ComposedError,
	type ConnectionIdentity
} from "$lib/server/connections/visibility"
import {
	plainReplyFailure,
	plainReplySentence
} from "$lib/server/pipelines/runtime/haltExplanation"
import { peopleSentenceOf } from "$lib/server/pipelines/runtime/host.types"
import type { StatusText } from "@serene-pub/sdk"
import {
	clearNotifications,
	raiseNotification
} from "$lib/server/notifications/store"
import {
	REPLY_FAILED,
	regardingFor,
	sessionHref
} from "$lib/shared/notifications/kinds"

/**
 * What a failure says when its own words cannot be shown.
 *
 * The axis is administrator-vs-everyone, not owner-vs-guest: under the 0.6
 * ruling a non-admin owner has no more relationship to the instance's compute
 * than a guest does, so this is what BOTH of them read. It never sends a member
 * to connection settings, because a non-admin owner has none to check.
 */
const OPAQUE_GENERATION_SENTENCE = "Generation failed — the service reported an error."
const OPAQUE_GENERATION_ERROR_MESSAGE = `${OPAQUE_GENERATION_SENTENCE} ${ADMINISTRATOR_SUGGESTION}`

/**
 * The sentence for a model server that could not be reached at all, and the two
 * full texts a row carries for it: everyone who is not an administrator reads
 * the first (it names no connection, address or Admin page), an administrator
 * reads the second, which points at Admin › Connections. Neither carries the
 * service's own words.
 */
export const UNREACHABLE_SENTENCE = "Could not reach the model. It may not be running."
export const UNREACHABLE_MEMBER_MESSAGE = `${UNREACHABLE_SENTENCE} Let whoever runs this pub know.`
export const UNREACHABLE_ADMIN_MESSAGE = `${UNREACHABLE_SENTENCE} Check its connection in Admin › Connections.`

/** Codes that mean no server answered: nothing is listening, or nothing is routable. */
const UNREACHABLE_CODES = new Set([
	"ECONNREFUSED",
	"ENOTFOUND",
	"EHOSTUNREACH",
	"ENETUNREACH",
	"EAI_AGAIN",
	"UND_ERR_CONNECT_TIMEOUT"
])

const UNREACHABLE_TEXT = /\b(ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN)\b/

/**
 * Whether an error says the model server could not be reached. Reads the error
 * and its `cause` chain (four levels at most). A code in the unreachable set is
 * a yes; any other network code (a reset, a dropped socket) is a no, because the
 * server answered and then went away. With no code anywhere, a message that is
 * exactly `fetch failed` or that names an unreachable code is a yes. Never throws.
 */
export function isUnreachableError(err: unknown): boolean {
	try {
		const levels: unknown[] = []
		let at: unknown = err
		for (let i = 0; i < 4 && at != null; i++) {
			levels.push(at)
			at = (at as { cause?: unknown }).cause
		}
		let otherCode = false
		for (const level of levels) {
			const code = (level as { code?: unknown }).code
			if (typeof code !== "string") continue
			if (UNREACHABLE_CODES.has(code)) return true
			otherCode = true
		}
		if (otherCode) return false
		for (const level of levels) {
			const message = (level as { message?: unknown }).message
			if (typeof message !== "string") continue
			if (message.trim().toLowerCase() === "fetch failed") return true
			if (UNREACHABLE_TEXT.test(message)) return true
		}
		return false
	} catch {
		return false
	}
}

export function friendlyErrorFromUnknown(err: unknown): {
	message: string
	code?: string
	unreachable?: true
} {
	// A failed query's message is its SQL and the values it wrote — the
	// reply's own text among them. The row says the plain sentence and keeps
	// the SQLSTATE as its code; the whole error is in the server log.
	if (isFailedQuery(err))
		return { message: QUERY_FAILED_SENTENCE, code: sqlStateOf(err) }
	const text = err instanceof Error ? err.message : String(err)
	// …and so does a message that QUOTES one: a halted run's reason carried in
	// a `ComposedError` (`LiveRow.finish`), a wrapper's `${label}: ${e.message}`.
	// Its own words stay; no code is read out of what was the SQL.
	const raw = withoutQueryText(text)
	if (raw !== text) return { message: raw }
	// Pull a leading HTTP-status-looking token out of adapter error messages
	// (e.g. "KoboldCPP API error: 500 ...") so it can be shown as a code.
	const statusMatch = raw.match(/\b([1-5]\d{2})\b/)
	const code = statusMatch
		? statusMatch[1]
		: (err as any)?.code || (err as any)?.name
	const message =
		raw && raw !== "[object Object]"
			? raw
			: "Generation failed for an unknown reason."
	return {
		message,
		code: code ? String(code) : undefined,
		...(isUnreachableError(err) ? { unreachable: true as const } : {})
	}
}

/**
 * The run's status onto the row it is filling (R-19), and the row announced.
 *
 * Replaces `persistGenerationStage` and the `queued · loading · generating`
 * enum it wrote (2026-09-16, U5h): what the row shows while it generates is
 * now the status the pipeline's nodes set — *{speaker} is thinking*,
 * *{speaker} is typing* — and the queue's two waits said in the same voice
 * (`runStatus.ts`). A locale map with its variables filled; the client
 * resolves the language.
 *
 * Fenced on the row still generating and, where the caller holds one, on the
 * queue item this run put on the row — a status landing after a Stop must
 * not resurrect the row, and a superseded run's status must not label the
 * run that replaced it. Through the run's `db`, like every other write the
 * live row makes.
 */
export async function persistGenerationStatus(
	runDb: Db,
	generatingMessageId: number,
	sessionId: number,
	socketIo: any,
	status: StatusText | null,
	queueItemId?: string
) {
	const [updated] = await updateLegacyWhere(
		runDb,
		and(
			eq(schema.sessionMessages.id, generatingMessageId),
			eq(schema.sessionMessages.isGenerating, true),
			...(queueItemId
				? [eq(schema.sessionMessages.queueItemId, queueItemId)]
				: [])
		),
		{ generationStatus: status }
	)
	// No socket server means nobody to tell — a run with no client behind it,
	// a test — and the row is still the record.
	if (updated && socketIo) {
		await broadcastToSessionUsers(socketIo, sessionId, "sessionMessage", {
			sessionMessage: updated
		})
		// The placeholder this status sits on counts towards the list row's
		// `messageCount`, so the cards are told even though a generating row
		// is never the line they quote.
		broadcastSessionRow(socketIo, sessionId)
	}
}

/**
 * Fail a generating message, and say why — to whoever is allowed to be told.
 *
 * ## Why redacting the broadcast was never enough
 *
 * A Round-12 fix sent guests a generic sentence while the owner got the raw
 * service text. It was right about the danger and wrong about two things.
 *
 * It was wrong about the AXIS: under the 0.6 ruling connections are invisible to
 * everyone who is not an administrator, and a non-admin OWNER is on the wrong
 * side of that line. `managedPreflight` fills these errors with the model file
 * path and the base URL, and the owner was being handed them verbatim.
 *
 * And it was wrong about the MOMENT. This row is stored. `projectLegacy` re-serves
 * it on every reload, so a redaction applied to the broadcast is undone by the
 * next page load — the leak is not in the emit, it is in the column.
 *
 * ## So the shape of the row is the fix
 *
 * The message is the part everyone may read; the identity is a FIELD beside it,
 * under the one key `withoutConnectionIdentity` removes. Every read path already
 * runs that walk — `broadcastToSessionUsers` per recipient, `emitToUser` for the
 * session load — so redaction happens on every serving of the row, first and
 * thousandth alike, and nothing here has to know who is listening. The
 * administrator keeps the whole diagnostic, which is what storing pre-redacted
 * text would have destroyed forever.
 *
 * ⚠ A `ComposedError`'s words are ours and name nobody, so they are shown as
 * written; anything else came back from a service and is moved into the field.
 * Unmarked therefore degrades to a duller sentence, never to a leak — see
 * `ComposedError`.
 *
 * A non-composed error that says the model server could not be reached is the
 * one exception: it is said in plain words (`UNREACHABLE_*`), carries no
 * `connection` and no code, and the service's text is only in the server log.
 */
export async function persistGenerationErrorRow(
	socketIo: any,
	sessionId: number,
	generatingMessageId: number,
	err: unknown,
	opts: {
		/**
		 * The queue item this failure belongs to, where the caller holds one.
		 *
		 * ⚠ A run may only fail the row it still owns. `isGenerating` alone is
		 * true again the moment a regenerate starts, so a late failure from a
		 * detached or superseded run would stop the generation that replaced it
		 * and show its error instead. A caller with no queue item — a refusal
		 * raised before one exists — passes nothing and fences on
		 * `isGenerating` as before.
		 */
		queueItemId?: string
		/**
		 * Who pressed for this reply — told by a `reply-failed` notification
		 * when THIS call is the one that failed the row. Absent (a run nobody
		 * asked for), the row still fails and nobody is notified.
		 */
		userId?: number
	} = {}
) {
	const { queueItemId, userId } = opts
	const raw = friendlyErrorFromUnknown(err)
	// The server log is the administrator's, and always has been.
	console.error("[generationStatus] generation failed:", err)

	const composed = err instanceof ComposedError
	// A composed sentence is the row's text only when its raise site marked it
	// for people; every other composed sentence (dispatch, capability, loadout
	// wording) names model plumbing, so the row says the plain sentence and the
	// composed words ride in `connection.detail`, which only an administrator
	// receives.
	const people = composed ? peopleSentenceOf(err) : undefined
	const forPeopleRow = people !== undefined
	// A marked error whose words are not the sentence for people (its message is
	// an administrator's detail) shows the sentence, and its words ride in the detail.
	const sentenceIsMessage = composed && people === err.message
	// `detail` is free text too, and an administrator reads it on the row: a
	// failed query in it becomes the plain sentence like everywhere else.
	const unreachable = !composed && raw.unreachable === true
	const connection: ConnectionIdentity | undefined = unreachable
		? undefined
		: composed
		? sentenceIsMessage
			? err.connection && typeof err.connection.detail === "string"
				? { ...err.connection, detail: withoutQueryText(err.connection.detail) }
				: err.connection
			: {
					...err.connection,
					detail: [err.message, err.connection?.detail]
						.filter((t): t is string => typeof t === "string" && t !== "")
						.map(withoutQueryText)
						.join("\n")
				}
		: { detail: raw.message }

	// The code goes with the message it was extracted from, and only when that
	// message is ours and for people. `friendlyErrorFromUnknown` reads any
	// three-digit run as a status, so on `http://192.168.1.5:5001/…` it returns
	// "192" — an octet of a private address, not an HTTP status, and no more
	// shareable than the sentence it came out of. An administrator reads it
	// inside `detail` below, where the whole service message is.
	const error = {
		message: unreachable
			? UNREACHABLE_MEMBER_MESSAGE
			: forPeopleRow
				? sentenceIsMessage
					? raw.message
					: people
				: composed
					? plainReplyFailure()
					: OPAQUE_GENERATION_ERROR_MESSAGE,
		...(sentenceIsMessage && raw.code ? { code: raw.code } : {}),
		...(connection ? { connection } : {})
	}
	// The stored message is one text for every reader; a message that ends with
	// the suggestion to ask an administrator also carries the sentence without
	// it, which an administrator is shown instead (`withoutAdministratorSuggestion`).
	const plainMessage = unreachable
		? UNREACHABLE_ADMIN_MESSAGE
		: error.message === plainReplyFailure()
			? plainReplySentence()
			: error.message === OPAQUE_GENERATION_ERROR_MESSAGE
				? OPAQUE_GENERATION_SENTENCE
				: undefined
	const stored = plainMessage ? { ...error, plainMessage } : error

	const [updated] = await updateLegacyWhere(
		db,
		and(
			eq(schema.sessionMessages.id, generatingMessageId),
			eq(schema.sessionMessages.isGenerating, true),
			...(queueItemId
				? [eq(schema.sessionMessages.queueItemId, queueItemId)]
				: [])
		),
		{
			isGenerating: false,
			generationStatus: null,
			queueItemId: null,
			error: stored
		}
	)
	// One payload for everybody. The difference between what an administrator
	// and a guest receive is made by the walk inside `broadcastToSessionUsers`,
	// per recipient — the same rule, in the same place, as every other emit on
	// the server.
	if (updated && socketIo) {
		await broadcastToSessionUsers(socketIo, sessionId, "sessionMessage", {
			sessionMessage: updated
		})
		// The row leaves the generating state here, so whatever text arrived
		// before the failure is visible from this moment and may be the line
		// the session's cards quote.
		broadcastSessionRow(socketIo, sessionId)
	}
	/**
	 * 🚧 A **failed reply** (an error, and no words) changed nothing (the
	 * 100-turn walk, B7: a Dungeon Crawler turn that failed at the Narrator
	 * kept the clock it had moved, 08:00 → 08:10, for good): what the failed
	 * run filed at this row — values, configurations, proposals, clock
	 * moves — is taken back here. A row that kept a partial keeps its world:
	 * those words were shown. A swipe's own put-back (`restoreRetractedState`)
	 * runs after this, and takes back the failed run's writes the same way
	 * before it restores. Never able to throw into the failure path.
	 */
	if (updated && !String((updated as { content?: unknown }).content ?? "").trim()) {
		try {
			const { retractStateAnchoredTo } = await import("$lib/server/state/write")
			// "replaced": the failed run replaced nothing; the message stays.
			const taken = await retractStateAnchoredTo(db, generatingMessageId, "replaced")
			if (taken.changed && socketIo) {
				if (taken.clockMoved) broadcastSessionRow(socketIo, sessionId)
				await broadcastToSessionUsers(socketIo, sessionId, "state:changed", { sessionId })
			}
			if (socketIo && taken.seatChanges.length) {
				let seatUserId = userId
				if (seatUserId == null) {
					const [owner] = await db
						.select({ userId: schema.sessions.userId })
						.from(schema.sessions)
						.where(eq(schema.sessions.id, sessionId))
						.limit(1)
					seatUserId = owner?.userId
				}
				if (seatUserId != null) {
					const { announceSeatChanges } = await import("$lib/server/sessions/seats")
					await announceSeatChanges(
						db,
						socketIo,
						{ sessionId, userId: seatUserId },
						taken.seatChanges
					)
				}
			}
		} catch (e) {
			console.warn("[generationStatus] a failed reply's changes could not be taken back:", e)
		}
	}
	// `updated` is the once-only fact: the fence lets exactly one failure
	// through per generation, so a second call for the same row raises
	// nothing. After the row write, outside any transaction, and never able
	// to throw into the failure path it reports on.
	if (updated && userId != null)
		await raiseReplyFailed(
			userId,
			sessionId,
			generatingMessageId,
			error.message,
			plainMessage
		)
}

/**
 * The message a reply failed on was regenerated, swiped or deleted: its
 * `reply-failed` notification is superseded, for everyone it was raised for.
 * Never throws (the store swallows).
 */
export async function clearReplyFailed(
	sessionId: number,
	messageId: number
): Promise<void> {
	await clearNotifications(
		{ regarding: regardingFor.replyFailed(sessionId, messageId) },
		"superseded"
	)
}

/** Longest `{error}` a reply-failed notification carries. */
const REPLY_FAILED_ERROR_MAX = 160

async function raiseReplyFailed(
	userId: number,
	sessionId: number,
	messageId: number,
	message: string,
	plainMessage?: string
): Promise<void> {
	try {
		const [session] = await db
			.select({ name: schema.sessions.name })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, sessionId))
			.limit(1)
		// The notification is raised for the presser: an administrator is told the
		// sentence without the suggestion to ask one.
		const [presser] = plainMessage
			? await db
					.select({ isAdmin: schema.users.isAdmin })
					.from(schema.users)
					.where(eq(schema.users.id, userId))
					.limit(1)
			: []
		const text = (presser?.isAdmin && plainMessage ? plainMessage : message).trim()
		const errorText =
			text.length > REPLY_FAILED_ERROR_MAX
				? `${text.slice(0, REPLY_FAILED_ERROR_MAX - 1).trimEnd()}…`
				: text
		await raiseNotification({
			userIds: [userId],
			kind: REPLY_FAILED.id,
			regarding: regardingFor.replyFailed(sessionId, messageId),
			href: sessionHref(sessionId, messageId),
			vars: {
				session: session?.name?.trim() || "Untitled session",
				error: errorText
			}
		})
	} catch (err) {
		console.error("[generationStatus] could not raise reply-failed:", err)
	}
}
