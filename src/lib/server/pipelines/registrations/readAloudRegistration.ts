/**
 * 🚧 **Which registration reads aloud automatically**: a settled reply is read aloud by itself only in a session whose
 * effective registrations hold an `action` registration on the `read-aloud-on-settle` action (any spec) and one on
 * the *Read aloud* verb. It is found by what a genre registers, never by a spec id typed in core. The session's
 * *Read aloud* setting stays the person's on and off; this registration says the genre has the feature.
 */
import { SPEAK_MESSAGE_ACTION_KEYS, SPEAK_MESSAGE_SPEC_ID } from "@serene-pub/core-catalog"
import { parseActionIdentity, type EffectiveRegistration } from "@serene-pub/sdk"
import { effectiveRegistrations, onAction } from "$lib/server/pipelines/registrations/resolve"
import { sessionSpeechSettings } from "$lib/server/pipelines/speech/sessionSpeech"
import type { ReadAloudMode } from "$lib/shared/sessions/speechSettings"

/** The identity of the *Read aloud* verb: `<spec slug>#<key>`. */
const READ_ALOUD_VERB = `${SPEAK_MESSAGE_SPEC_ID}#${SPEAK_MESSAGE_ACTION_KEYS.readAloud}`

/** Is `r` an `action` registration on the `read-aloud-on-settle` action, whatever its spec and mode? */
function isOnSettle(r: EffectiveRegistration): boolean {
	if (r.trigger.family !== "action") return false
	return parseActionIdentity((r.trigger as { action?: unknown }).action)?.key === SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle
}

/** True when `effective` holds a live `read-aloud-on-settle` registration and a live *Read aloud* verb registration. */
export function readAloudOnSettleIn(effective: readonly EffectiveRegistration[]): boolean {
	const verb = onAction(effective, READ_ALOUD_VERB)
	return !!verb && verb.mode !== "off" && effective.some((r) => isOnSettle(r) && r.mode !== "off")
}

/**
 * A session's Read aloud as it applies: the setting cascade (session, then preset, then genre) and `off` wherever the
 * session has no live read-aloud registration. The one decision both the settle listener and the session payload read.
 * Reads the settings first and returns before the registrations when they say `off`.
 */
export async function sessionReadAloudMode(db: Db, sessionId: number): Promise<ReadAloudMode> {
	const settings = await sessionSpeechSettings(db, sessionId)
	if (settings.readAloud === "off") return "off"
	const resolved = await effectiveRegistrations(db, sessionId)
	if (!readAloudOnSettleIn(resolved?.effective ?? [])) return "off"
	return settings.readAloud
}

/** Where automatic read aloud is switched off: the registration's own mode, the session's own row, or the preset's rows (an administrator's). */
export type ReadAloudSwitchedOffBy = "mode" | "session" | "preset"

export type ReadAloudRegistrationState =
	| { state: "found" }
	| { state: "switchedOff"; by: ReadAloudSwitchedOffBy }
	| { state: "none" }

/**
 * 🚧 **Is automatic read aloud registered?** `found` when `readAloudOnSettleIn(effective)`. Otherwise `switchedOff`
 * when an on-settle candidate sits in `effective` with mode "off" (`by: "mode"`), or is offered by the session's preset
 * but absent from `effective` (`by: "session"`), or only in the genre's `defaults` (`by: "preset"`); `none` when no
 * layer has one.
 */
export function readAloudRegistrationStateIn(lists: {
	effective: readonly EffectiveRegistration[]
	offered: readonly EffectiveRegistration[]
	defaults: readonly EffectiveRegistration[]
}): ReadAloudRegistrationState {
	if (readAloudOnSettleIn(lists.effective)) return { state: "found" }
	if (lists.effective.some(isOnSettle)) return { state: "switchedOff", by: "mode" }
	if (lists.offered.some(isOnSettle)) return { state: "switchedOff", by: "session" }
	if (lists.defaults.some(isOnSettle)) return { state: "switchedOff", by: "preset" }
	return { state: "none" }
}

/** The sentences of a session whose replies are not read aloud by themselves (server-only words; the client draws the text it receives). */
export const READ_ALOUD_ABSENT = Object.freeze({
	short: "Replies are not read aloud by themselves in this session. Read aloud on a message still works.",
	full: "Replies are not read aloud by themselves in this session. Switch \"Read replies aloud\" back on under Actions in the session preset (Admin, Session presets, \"What this preset runs\"). Read aloud on a message still works."
})

/** The sentence a reader gets: the full one for an administrator when a preset left it out, else the short one. */
export function readAloudAbsentSentence(
	state: Exclude<ReadAloudRegistrationState, { state: "found" }>,
	reader: { isAdmin?: boolean }
): string {
	return reader.isAdmin === true && state.state === "switchedOff" && state.by === "preset"
		? READ_ALOUD_ABSENT.full
		: READ_ALOUD_ABSENT.short
}
