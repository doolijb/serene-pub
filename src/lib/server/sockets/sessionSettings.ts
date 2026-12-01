/**
 * 🚧 `sessions:settingsForm` / `sessions:updateSetting` (PLAN-layering A9,
 * A10, R1, R32, R36, R37; lane 5b, 2026-10-20): the session's settings form,
 * derived from its genre and registrations, and the one write through it.
 * What the form holds and who may change what is
 * `server/sessions/settingsForm.ts`'s; this file only asks and answers.
 *
 * Replies on the same event, a refusal as its `error` (never an `:error`
 * event, so no toast: the form says it where it was asked). A genre field's
 * change is the owner's setting change — a `session-updated` naming
 * `genreFields` under the person's `settings` cause, an interaction (R21) —
 * and the session's participants are told the session changed.
 */
import { db } from "$lib/server/db"
import type { Handler } from "$lib/shared/events"
import { sessionEvents, type EventCause } from "@serene-pub/sdk"

type FormResponse = Sockets.Sessions.SettingsForm.Response
type UpdateResponse = Sockets.Sessions.UpdateSetting.Response

/** The session's derived settings form, for the asker. A guest is answered with no groups and why. */
export const sessionsSettingsFormHandler: Handler<Sockets.Sessions.SettingsForm.Params, FormResponse> = {
	event: "sessions:settingsForm",
	handler: async (socket, params, emitToUser) => {
		const sessionId = Number(params?.sessionId)
		let res: FormResponse = { sessionId, groups: [] }
		try {
			const { settingsForm } = await import("$lib/server/sessions/settingsForm")
			res = await settingsForm(db, sessionId, { userId: socket.user!.id, isAdmin: !!socket.user!.isAdmin })
		} catch (error) {
			console.warn("[settingsForm] read failed:", error)
			res = { sessionId, groups: [], error: "The session's settings could not be read." }
		}
		emitToUser("sessions:settingsForm", res)
		return res
	}
}

/** The writes in flight per session, so the next write on that session queues behind them. */
const writeChains = new Map<number, Promise<unknown>>()

/**
 * Run `fn` after every write already queued on this session, in arrival
 * order: a row that shows only while another setting holds is judged against
 * the form after that setting's write. A failure in an earlier link does not
 * fail this one; the chain only orders.
 */
export function inSessionWriteOrder<T>(sessionId: number, fn: () => Promise<T>): Promise<T> {
	const prior = writeChains.get(sessionId) ?? Promise.resolve()
	const next = prior.catch(() => {}).then(fn)
	writeChains.set(sessionId, next)
	void next
		.catch(() => {})
		.finally(() => {
			if (writeChains.get(sessionId) === next) writeChains.delete(sessionId)
		})
	return next
}

/** Change one setting through the cascade; answered with the form after. Writes to one session run one after another. */
export const sessionsUpdateSettingHandler: Handler<Sockets.Sessions.UpdateSetting.Params, UpdateResponse> = {
	event: "sessions:updateSetting",
	handler: (socket, params, emitToUser) =>
		inSessionWriteOrder(Number(params?.sessionId), () => updateOneSetting(socket, params, emitToUser))
}

async function updateOneSetting(
	socket: Parameters<Handler<Sockets.Sessions.UpdateSetting.Params, UpdateResponse>["handler"]>[0],
	params: Sockets.Sessions.UpdateSetting.Params,
	emitToUser: Parameters<Handler<Sockets.Sessions.UpdateSetting.Params, UpdateResponse>["handler"]>[2]
): Promise<UpdateResponse> {
	{
		const userId = socket.user!.id
		const viewer = { userId, isAdmin: !!socket.user!.isAdmin }
		const sessionId = Number(params?.sessionId)
		const base: UpdateResponse = {
			sessionId,
			...(typeof params?.requestId === "string" ? { requestId: params.requestId } : {}),
			address: params?.address
		}
		const reply = (res: UpdateResponse) => {
			emitToUser("sessions:updateSetting", res)
			return res
		}
		const { updateSetting, SettingRefusal } = await import("$lib/server/sessions/settingsForm")
		let changes: "genreFields" | "registrations" | "rigour" | "turnOrderOption" | "idleRun"
		try {
			;({ changes } = await updateSetting(db, sessionId, viewer, params?.address, params?.value ?? null))
		} catch (error) {
			if (error instanceof SettingRefusal) return reply({ ...base, error: error.message })
			console.warn("[settingsForm] write failed:", error)
			return reply({ ...base, error: "The setting could not be saved." })
		}
		// 🚧 An owner's setting change is an interaction (R11, R21; lane 6).
		{
			const { noteInteraction } = await import("$lib/server/pipelines/routines/interaction")
			await noteInteraction(db, sessionId, "setting")
		}
		const form = await tellSettingChanged({
			db,
			io: socket.io,
			sessionId,
			userId,
			changes,
			cause: { kind: "settings", userId },
			viewer,
			pushForm: (f) => emitToUser("sessions:settingsForm", f)
		})
		return reply({ ...base, form })
	}
}

/**
 * Tell everyone what a settled setting change moved, in this order: the
 * `session-updated` event under `cause`, the settings form for `viewer` (handed
 * to `pushForm`), the owner's turn frame restated when the change can move why
 * nothing starts by itself, the participants told when the session itself
 * changed. Each step is best-effort: the write has landed. A person's change
 * and the system's (a withdrawn plugin option) go the same road.
 */
export async function tellSettingChanged(o: {
	db: Db
	io: unknown
	sessionId: number
	/** The event's user: the asker; for a system change, the session's owner. */
	userId: number
	changes: "genreFields" | "registrations" | "rigour" | "turnOrderOption" | "idleRun"
	cause: EventCause
	viewer: { userId: number; isAdmin: boolean }
	pushForm: (form: FormResponse) => void
}): Promise<FormResponse> {
	const { db, io, sessionId, userId, changes, cause, viewer } = o
	// `session-updated`, under the given cause. Best-effort — the write has landed.
	try {
		const { emitSessionEvent } = await import("$lib/server/pipelines/runtime/sessionEvents")
		await emitSessionEvent(db, {
			sessionId,
			userId,
			event: sessionEvents.sessionUpdated,
			payload: {
				sessionId,
				changed: [changes],
				cause
			},
			io: io as never
		})
	} catch (err) {
		console.warn("[settingsForm] session-updated emit failed:", err)
	}
	const { settingsForm } = await import("$lib/server/sessions/settingsForm")
	const form = await settingsForm(db, sessionId, viewer)
	o.pushForm(form)
	// A change that can move why nothing starts by itself: the owner's turn frame states it again.
	if (changes === "genreFields" || changes === "registrations" || changes === "turnOrderOption")
		try {
			const { sendOwnerTurnStandstill } = await import("$lib/server/sessions/turnOrderPush")
			await sendOwnerTurnStandstill(io as never, sessionId)
		} catch (err) {
			console.warn("[settingsForm] the standstill was not restated:", err)
		}
	if (changes === "genreFields" || changes === "rigour")
		try {
			const { pushSessionToParticipants } = await import("$lib/server/sockets/sessions")
			await pushSessionToParticipants(io as never, sessionId, userId)
		} catch (err) {
			console.warn("[settingsForm] participants not told:", err)
		}
	return form
}

export function registerSessionSettingsHandlers(
	socket: any,
	emitToUser: (event: string, data: any) => void,
	register: (socket: any, handler: Handler<any, any>, emitToUser: (event: string, data: any) => void) => void
) {
	register(socket, sessionsSettingsFormHandler, emitToUser)
	register(socket, sessionsUpdateSettingHandler, emitToUser)
}
