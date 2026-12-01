/**
 * 🚧 **Which registration summarizes** (programme 3.8): the one reader every summary path asks — a world or
 * character summary, a scene's, the close-out — so the registration a summary kind runs is found by what a genre
 * *registers* on a summarize action, never by a spec id typed in core. It is not the entry provenance value
 * `summarizer`, nor the `utils/summarizer` module.
 */
import { closeOutAction } from "@serene-pub/core-catalog"
import { minAgeOf, parseActionIdentity, type EffectiveRegistration } from "@serene-pub/sdk"
import { effectiveRegistrations } from "$lib/server/pipelines/registrations/resolve"
import { RULES_ACTION_SPEC } from "$lib/server/rulesets/rulesActions"

/** What a summary registration summarizes: world lore, character lore, a scene, or a close-out. */
export type SummaryRegistrationKind = "world" | "character" | "scene" | "close-out"

export interface SummaryRegistration {
	registration: EffectiveRegistration
	/** The spec the registration runs. */
	spec: string
	/** The registration's key. */
	key: string
	/** The registration's summary depth (`minAgeOf`). */
	minAge: number
}

/** Core's own action identity per kind: the exact identity a registration on core's action carries. */
const CORE_IDENTITY: Record<SummaryRegistrationKind, string> = {
	world: "core:spec/summarize-world#summarize-world",
	character: "core:spec/summarize-character#summarize-character",
	scene: "core:spec/summarize-scene#summarize-scene",
	"close-out": `core:spec/summarize-scene#${closeOutAction.key}`
}

/**
 * **The pick rule.** Candidates are the `action` registrations whose action key is `summarize-<kind>` (or
 * `closeOutAction.key`), except those on the rules-action spec (a ruleset is not a genre); a close-out candidate
 * must also have a mode other than "off" (applied before the pick, so a switched-off one never shadows a live one),
 * while a summarize candidate is kept whatever its mode. Of the candidates, a registration on core's own action for
 * the kind wins wherever it sits; otherwise the first in effective order (a genre's registration on its own spec's
 * action). Null when none.
 */
export function summaryRegistrationIn(
	regs: readonly EffectiveRegistration[],
	kind: SummaryRegistrationKind
): SummaryRegistration | null {
	const key = kind === "close-out" ? closeOutAction.key : `summarize-${kind}`
	const candidates: { reg: EffectiveRegistration; identity: string }[] = []
	for (const r of regs) {
		if (r.trigger.family !== "action") continue
		const action = (r.trigger as { action?: unknown }).action
		const parsed = parseActionIdentity(action)
		if (!parsed || parsed.key !== key || parsed.specSlug === RULES_ACTION_SPEC) continue
		if (kind === "close-out" && r.mode === "off") continue
		candidates.push({ reg: r, identity: action as string })
	}
	const core = CORE_IDENTITY[kind]
	const found = (candidates.find((c) => c.identity === core) ?? candidates[0])?.reg
	return found ? { registration: found, spec: found.pipeline, key: found.key, minAge: minAgeOf(found) } : null
}

/** Is `r` a candidate of the pick rule for `kind`, whatever its mode? */
function isCandidate(r: EffectiveRegistration, kind: SummaryRegistrationKind): boolean {
	if (r.trigger.family !== "action") return false
	const parsed = parseActionIdentity((r.trigger as { action?: unknown }).action)
	const key = kind === "close-out" ? closeOutAction.key : `summarize-${kind}`
	return !!parsed && parsed.key === key && parsed.specSlug !== RULES_ACTION_SPEC
}

/** Where a summarizer is switched off: its registration's own mode, the session's own row, or the preset's rows (an administrator's). */
export type SummarySwitchedOffBy = "mode" | "session" | "preset"

export type SummaryRegistrationState =
	| { state: "found"; found: SummaryRegistration }
	| { state: "switchedOff"; by: SummarySwitchedOffBy }
	| { state: "none" }

/**
 * 🚧 **Is the summarizer on?** (CP6; names provisional.) The pick rule of `summaryRegistrationIn` over the
 * `effective` candidates whose mode is not "off" gives `found`. Otherwise it is `switchedOff` when a candidate sits in
 * `effective` with mode "off" (`by: "mode"`), or is offered by the session's preset but absent from `effective`
 * (`by: "session"`: the session's own row dropped it), or only in the genre's `defaults` (`by: "preset"`: the preset
 * dropped it); `none` when no layer has one.
 */
export function summaryRegistrationStateIn(
	lists: {
		effective: readonly EffectiveRegistration[]
		offered: readonly EffectiveRegistration[]
		defaults: readonly EffectiveRegistration[]
	},
	kind: SummaryRegistrationKind
): SummaryRegistrationState {
	const found = summaryRegistrationIn(
		lists.effective.filter((r) => r.mode !== "off"),
		kind
	)
	if (found) return { state: "found", found }
	if (lists.effective.some((r) => isCandidate(r, kind))) return { state: "switchedOff", by: "mode" }
	if (lists.offered.some((r) => isCandidate(r, kind))) return { state: "switchedOff", by: "session" }
	if (lists.defaults.some((r) => isCandidate(r, kind))) return { state: "switchedOff", by: "preset" }
	return { state: "none" }
}

/** The session's summarizer state of `kind` (🚧): one `effectiveRegistrations` read. */
export async function summaryRegistrationStateOf(
	db: Db,
	sessionId: number,
	kind: SummaryRegistrationKind
): Promise<SummaryRegistrationState> {
	const resolved = await effectiveRegistrations(db, sessionId)
	return summaryRegistrationStateIn(
		{ effective: resolved?.effective ?? [], offered: resolved?.offered ?? [], defaults: resolved?.defaults ?? [] },
		kind
	)
}

/**
 * The refusal sentences of a switched-off summarizer (server-only words; the client draws the text it receives).
 * Nothing on a session's own settings switches a summarizer: the only control is a preset's *Actions* list in the
 * administrator's Session presets page, so only the administrator's reading of a preset-level switch-off gets the
 * full sentence (where to switch it back on); everyone else gets the short one.
 */
export const SUMMARIZER_OFF = Object.freeze({
	short: Object.freeze({
		scene: "This session's scene summaries are switched off.",
		world: "This session's world summary is switched off.",
		character: "This session's character summary is switched off.",
		"close-out": "This session's close-out is switched off."
	} satisfies Record<SummaryRegistrationKind, string>),
	full: Object.freeze({
		scene:
			"This session's scene summaries are switched off. Switch the summarize-scene action back on under Actions in the session preset (Admin, Session presets, \"What this preset runs\").",
		world:
			"This session's world summary is switched off. Switch the summarize-world action back on under Actions in the session preset (Admin, Session presets, \"What this preset runs\").",
		character:
			"This session's character summary is switched off. Switch the summarize-character action back on under Actions in the session preset (Admin, Session presets, \"What this preset runs\").",
		"close-out":
			"This session's close-out is switched off. Switch the close-out action back on under Actions in the session preset (Admin, Session presets, \"What this preset runs\")."
	} satisfies Record<SummaryRegistrationKind, string>)
})

/** The sentence a reader gets for a switched-off summarizer of `kind`: the full one for an administrator when a preset switched it off, else the short one. */
export function summarizerOffSentence(
	kind: SummaryRegistrationKind,
	by: SummarySwitchedOffBy,
	reader: { isAdmin?: boolean }
): string {
	return reader.isAdmin === true && by === "preset" ? SUMMARIZER_OFF.full[kind] : SUMMARIZER_OFF.short[kind]
}

/** The session's summary registration of `kind` over its effective registrations; null when it has none. */
export async function summaryRegistrationOf(
	db: Db,
	sessionId: number,
	kind: SummaryRegistrationKind
): Promise<SummaryRegistration | null> {
	return summaryRegistrationIn((await effectiveRegistrations(db, sessionId))?.effective ?? [], kind)
}
