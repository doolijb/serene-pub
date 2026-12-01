/**
 * 🚧 **The session's settings form, derived** (PROPOSAL-layering §5, A9, A10,
 * R1, R32, R36, R37; lane 5b, 2026-10-20). Settings are never declared twice:
 * what a session shows is
 *
 *  · **the genre's fields** — and the rules the session plays (its ruleset
 *    and rigour), fixed at start (R32) — through `exposure.ts`;
 *  · **the settings of every pipeline its registrations run** — each step's
 *    parameters, stored on the session's own registration row under the
 *    registration's key (A9: `registrationKey · step · slot · path`), so a
 *    preset swap leaves the values of a pipeline it stops running dormant
 *    in the table, and they come back with the pipeline;
 *  · **each routine** — its mode (Off · Review · Full), its cadence's
 *    options, Allow stacking and, on the system clock, the cron caps.
 *
 * ## One cascade, every layer may lock (A10)
 *
 * A value resolves declaration (a pipeline's declared defaults: `author`) <
 * the genre's defaults < the preset < the session, through the SDK's
 * `resolveExposure`; a layer may lock a setting for every layer below it.
 *
 * ## Who sees and changes what (R1, R36, R37)
 *
 *  · The session's **owner** sees a setting whose `reach` is `owner` — a
 *    genre's field by default; a pipeline's setting when it declares
 *    `reach: 'owner'`, or (⏳ the step settings folded in here) when its step
 *    is exposed to the session (`expose.session`) and it is a plain value on
 *    a step that calls no model. A setting a layer above locked
 *    (the preset, the genre) is shown too, read-only, with that layer's reason
 *    (owner ruling 2026-11-15, reversing R32's "nothing to the owner"), as is one
 *    fixed at start; plumbing stays out of an owner's form either way.
 *  · An **administrator**, in their own session, sees every setting; locked
 *    and fixed ones read-only.
 *  · Anyone else — a guest — reaches nothing here (R1): what a guest
 *    controls is what a widget or a pipeline offers them.
 *  · **Routines:** anyone with the settings picks each routine's mode (R37);
 *    only an administrator changes its cadence's options, Allow stacking and
 *    caps (R36).
 *  · **Model plumbing** — a connection, sampling, a loadout, templates — is
 *    never in the form, for anyone; the write refuses it too. Prompts are
 *    not plumbing here: the session's owner gets the prompt choice of each
 *    model call that offers a choice (`promptsOffered`; two prompts or more,
 *    or one in force that isn't its default), named after the call, and may
 *    read its wording.
 *
 * The write (`updateSetting`) re-derives the form for the asker and finds
 * the address in it: what the asker cannot see or may not change is refused
 * by construction, in a sentence, never by a second copy of the rules.
 */
import { and, eq, inArray, isNull } from "drizzle-orm"
import { NARRATOR_CADENCE_FIELD_KEY, narratorCadenceKey } from "$lib/shared/sessions/narratorCadence"
import {
	cadenceClock,
	coreCadences,
	eventById,
	getCadence,
	getDefinition,
	i18nText,
	isModelPlumbing,
	isVisible,
	isSettingDecision,
	jsonFieldByteCap,
	jsonFieldFindings,
	registrationKeyOf,
	resolveExposure,
	sessionEvents,
	type CadenceRef,
	type EffectiveRegistration,
	type FieldDecl,
	type RegistrationDecl,
	type RoutineCaps,
	undescribedSettingParts,
	type SettingValue
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { registrationScopeWhere } from "$lib/server/pipelines/registrations/rows"
import {
	readAloudAbsentSentence,
	readAloudRegistrationStateIn
} from "$lib/server/pipelines/registrations/readAloudRegistration"
import {
	SPEECH_FIELD_KEYS,
	parseSpeechEnvoyFieldKey,
	speechEnvoyFieldKey,
	readEnvoySpeech
} from "$lib/shared/sessions/speechSettings"
import { humanizeName, nameInWords } from "$lib/shared/pipelines/nameInWords"
import { checkSessionAccess } from "$lib/server/utils/sessionAccess"
import { writeGenreFields, writeRigour } from "$lib/server/sessions/settingsWrite"
import { autoAdvanceOf, oldManualOf } from "$lib/server/sessions/turnControlsMapping"

type Form = Sockets.Sessions.SettingsForm.Response
type Group = Sockets.Sessions.SettingsForm.Group
type Field = Sockets.Sessions.SettingsForm.Field
type Address = Sockets.Sessions.SettingsForm.Address
type Layer = Sockets.Sessions.SettingsForm.Layer
type Routine = Sockets.Sessions.SettingsForm.Routine
type RoutineGroup = Sockets.Sessions.SettingsForm.RoutineGroup

/** A refusal in a sentence a person can act on. */
export class SettingRefusal extends Error {}

export interface SettingsViewer {
	userId: number
	isAdmin: boolean
}

/** The controls a value may be set through here. */
const PLAIN_CONTROLS = new Set(["integer", "number", "boolean", "enum", "string", "text"])
/** A step whose declarations name one of these runs on a model: its settings tune the call, never a member's. */
const MODEL_SLOTS = new Set(["connection", "sampling", "loadout"])
/** The slots whose fields are a pipeline's settings (`params`, `settings`). */
const SETTING_SLOTS = new Set(["params", "settings"])

const ROUTINE_MODE_LABELS: Record<string, string> = { off: "Off", review: "Review", full: "Full" }

/** The id of an address — the same string for the same address, whatever order its keys arrived in. */
export function addressId(a: Address): string {
	switch (a.kind) {
		case "genre":
			return JSON.stringify(["genre", a.key])
		case "pipeline":
			return JSON.stringify(["pipeline", a.registrationKey, a.nodeKey, a.slot, a.path])
		case "routine":
			return JSON.stringify(["routine", a.registrationKey, a.field])
		case "turnOrderOption":
			return JSON.stringify(["turnOrderOption"])
		case "routineGroup":
			return JSON.stringify(["routineGroup", a.groupKey, a.field])
		case "idleRun":
			return JSON.stringify(["idleRun", a.field])
	}
}

/** What one field writes, and what it checks first. */
interface Located {
	field: Field
	write: (db: Db, value: unknown | null) => Promise<void>
	/** Called before a write is accepted — the door for a routine's own row. */
	check?: (db: Db, value: unknown | null) => Promise<string | null>
	/** Genre fields: the write is a `session-updated` naming `genreFields` (🚧 `rigour`: the column). */
	changes?: "genreFields" | "registrations" | "rigour" | "turnOrderOption" | "idleRun"
}

interface Built {
	form: Form
	located: Map<string, Located>
}

const text = (v: unknown, fallback = ""): string => i18nText(v as never) ?? (typeof v === "string" ? v : fallback)

const humanize = humanizeName
const specHeading = nameInWords

/** A FieldDecl's control, members and bounds, as the form carries them. */
function controlOf(decl: FieldDecl): Pick<Field, "control" | "members" | "min" | "max" | "maxBytes" | "jsonSchema"> {
	const d = decl as FieldDecl & { of?: readonly string[]; members?: ReadonlyArray<{ key: string; label?: unknown; description?: unknown }>; list?: boolean }
	const members = d.members?.length
		? d.members.map((m) => ({
				key: m.key,
				label: text(m.label, m.key),
				...(text(m.description) ? { description: text(m.description) } : {})
			}))
		: d.of?.map((k) => ({ key: k, label: humanize(k) }))
	const bounds = {
		...(typeof d.min === "number" ? { min: d.min } : {}),
		...(typeof d.max === "number" ? { max: d.max } : {})
	}
	// A list that names its choices carries them (lane 7: drawn as ticks, never typed).
	if (d.list) return { control: "list", ...bounds, ...(members ? { members } : {}) }
	switch (d.type) {
		case "boolean":
			return { control: "boolean" }
		case "integer":
			return { control: "integer", ...bounds }
		case "number":
			return { control: "number", ...bounds }
		case "enum":
			return { control: "enum", ...(members ? { members } : {}) }
		case "string":
			return { control: "string" }
		case "text":
			return { control: "text" }
		case "string[]":
			return { control: "list", ...(members ? { members } : {}) }
		case "json":
			// The runtime clamps; the raw declaration is never carried (manifests are stored verbatim).
			return {
				control: "json",
				maxBytes: jsonFieldByteCap(d),
				...(d.jsonSchema ? { jsonSchema: d.jsonSchema as Record<string, unknown> } : {})
			}
		default:
			return { control: "json" }
	}
}

/** The value as its control takes it, or a refusal naming what it wants. */
export function checkedValue(field: Pick<Field, "label" | "control" | "min" | "max" | "members" | "maxBytes" | "jsonSchema">, value: unknown): unknown {
	const say = (what: string) => new SettingRefusal(`${field.label} ${what}. Nothing was saved.`)
	const bounded = (n: number) => {
		if (field.min != null && n < field.min) throw say(`is at least ${field.min}`)
		if (field.max != null && n > field.max) throw say(`is at most ${field.max}`)
		return n
	}
	switch (field.control) {
		case "integer":
			if (typeof value !== "number" || !Number.isInteger(value)) throw say("is a whole number")
			return bounded(value)
		case "number":
			if (typeof value !== "number" || !Number.isFinite(value)) throw say("is a number")
			return bounded(value)
		case "boolean":
			if (typeof value !== "boolean") throw say("is on or off")
			return value
		case "enum":
			if (typeof value !== "string" || !(field.members ?? []).some((m) => m.key === value))
				throw say(`is one of ${(field.members ?? []).map((m) => m.label).join(", ")}`)
			return value
		case "string":
			if (typeof value !== "string" || value.length > 2000) throw say("is a line of text")
			return value
		case "text":
			if (typeof value !== "string" || value.length > 20000) throw say("is text")
			return value
		case "list":
			if (!Array.isArray(value) || value.length > 200 || value.some((v) => typeof v !== "string")) throw say("is a list of words")
			// A list that names its choices takes only those (lane 7).
			if (field.members?.length && value.some((v) => !field.members!.some((m) => m.key === v)))
				throw say(`takes only ${field.members.map((m) => m.label).join(", ")}`)
			return value
		case "json":
			// The `json` field type carries a cap: its value is checked as the SDK checks it.
			if (field.maxBytes != null) {
				const first = jsonFieldFindings(
					{ type: "json", maxBytes: field.maxBytes, ...(field.jsonSchema ? { jsonSchema: field.jsonSchema } : {}) } as FieldDecl,
					value
				)[0]
				if (first) throw new SettingRefusal(`${field.label}: ${first.message.replace(/^'value'/, "the value")}. Nothing was saved.`)
				return value
			}
			try {
				const json = JSON.stringify(value)
				if (json === undefined || json.length > 20000) throw new Error()
			} catch {
				throw say("is not something this form can store")
			}
			return value
	}
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

const sourceOf = (from: string): Layer =>
	from === "declaration" ? "declaration" : (["author", "genre", "preset", "session"].includes(from) ? from : "session") as Layer

/* ── the Turn order control ──────────────────────────────────────────── */

type SessionRegistrationsOf = NonNullable<Awaited<ReturnType<typeof import("$lib/server/pipelines/registrations/resolve").effectiveRegistrations>>>

type TurnOrderState = {
	event: string
	offered: EffectiveRegistration[]
	defaultKey: string | null
	running: EffectiveRegistration | null
	/** Who brought each offered option, by key. */
	bringers: ReadonlyMap<string, import("$lib/server/pipelines/registrations/resolve").TurnOrderOptionBringer>
	/** The display name of each plugin that brought an option, by plugin id; read only when one did. */
	pluginNames: ReadonlyMap<string, string>
}

/** The heading of the options made on this pub: an administrator's preset rows only. A genre's own turn orders carry no heading, whoever made the genre. */
const PUB_TURN_ORDER_GROUP = "Made on this pub"

/** The heading of a plugin's options when its row is gone or it has no display name. 🚧 provisional copy */
const UNKNOWN_PLUGIN_GROUP = "A plugin"

/**
 * The options offered on Turn order asked and the one that runs, read once
 * for the form; null where fewer than two are offered.
 */
async function turnOrderState(
	db: Db,
	sessionId: number,
	resolved: SessionRegistrationsOf | null
): Promise<TurnOrderState | null> {
	if (!resolved) return null
	const [{ onEvent, registrationsOn, turnOrderOptionBringerOf }, { coreEvents, eventIdOf }] = await Promise.all([
		import("$lib/server/pipelines/registrations/resolve"),
		import("@serene-pub/sdk")
	])
	const event = eventIdOf(coreEvents.turnOrderAsked)
	const offered = onEvent(resolved.effective, event)
	if (offered.length < 2) return null
	const defaultKey = offered.find((r) => r.default === true)?.key ?? null
	const { run } = await registrationsOn(db, sessionId, event, { resolved })
	const bringers = new Map(offered.map((r) => [r.key, turnOrderOptionBringerOf(resolved.rows, r.key)] as const))
	const pluginIds = new Set<string>()
	for (const b of bringers.values()) if (b.by === "plugin") pluginIds.add(b.pluginId)
	const pluginNames = new Map<string, string>()
	if (pluginIds.size)
		for (const p of await db
			.select({ pluginId: schema.plugins.pluginId, name: schema.plugins.name })
			.from(schema.plugins)
			.where(inArray(schema.plugins.pluginId, [...pluginIds])))
			// A plugin installed without a display name stores its id as its name: an id is never a heading.
			if (p.name.trim() && p.name !== p.pluginId) pluginNames.set(p.pluginId, p.name)
	return { event, offered, defaultKey, running: run[0] ?? null, bringers, pluginNames }
}

/**
 * **Turn order** — who is prepared to speak next, and in what order: the
 * session's choice among the registrations on Turn order asked. Offered
 * only where there is a choice (two or more), to the owner and to an
 * administrator in their own session, whatever Show advanced controls says.
 * The value is read where the stored choice is read (`registrationsOn`);
 * the default option is what a reset gives. A session left in an old stored
 * shape that reads as an option other than the default (one the stored-data
 * pass leaves and lists at boot, its column null) is offered no control: it
 * runs what it ran.
 */
async function turnOrderField(
	session: typeof schema.sessions.$inferSelect,
	turnOrder: TurnOrderState | null,
	names: ReadonlyMap<string, string>,
	located: Map<string, Located>,
	group: string | undefined
): Promise<Field | null> {
	if (!turnOrder) return null
	const { offered, defaultKey, running, bringers, pluginNames } = turnOrder
	const current = running?.key ?? null
	// Labels fall back by position in registration order, whatever the group.
	const options = offered.map((r, i) => ({
		key: r.key,
		label: text(r.label) || names.get(r.pipeline) || `Turn order ${i + 1}`,
		by: bringers.get(r.key) ?? ({ by: "genre" } as const)
	}))
	const ofGenre = options.filter((o) => o.by.by === "genre").map(({ key, label }) => ({ key, label }))
	const ofPub = options
		.filter((o) => o.by.by === "pub")
		.map(({ key, label }) => ({ key, label, group: PUB_TURN_ORDER_GROUP }))
	const byPlugin = new Map<string, { key: string; label: string }[]>()
	for (const o of options)
		if (o.by.by === "plugin") byPlugin.set(o.by.pluginId, [...(byPlugin.get(o.by.pluginId) ?? []), { key: o.key, label: o.label }])
	const ofPlugins = [...byPlugin]
		.map(([id, list]) => ({ id, heading: pluginNames.get(id) ?? UNKNOWN_PLUGIN_GROUP, list }))
		.sort((a, b) => a.heading.localeCompare(b.heading) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
		.flatMap((g, n) => g.list.map(({ key, label }) => ({ key, label, group: g.heading, groupKey: `plugin-${n + 1}` })))
	const members = [...ofGenre, ...ofPlugins, ...ofPub]
	if (!session.turnOrderOption && current !== defaultKey) return null
	const address: Address = { kind: "turnOrderOption" }
	const field: Field = {
		id: addressId(address),
		address,
		label: "Turn order",
		description: "Who is prepared to speak next, and in what order.",
		...(group ? { group } : {}),
		control: "enum",
		members,
		value: current,
		inherited: defaultKey,
		source: session.turnOrderOption ? "session" : "genre",
		reach: "owner",
		editable: true
	}
	located.set(field.id, {
		field,
		changes: "turnOrderOption",
		write: async (tx, value) => {
			const { setTurnOrderOption } = await import("$lib/server/sessions/settings")
			const { error } = await setTurnOrderOption(tx, session.id, value === null || value === defaultKey ? null : String(value))
			if (error) throw new SettingRefusal(`${error} Nothing was saved.`)
		}
	})
	return field
}

/* ── the genre's group ───────────────────────────────────────────────── */

async function genreGroup(
	db: Db,
	session: typeof schema.sessions.$inferSelect,
	viewer: SettingsViewer,
	located: Map<string, Located>,
	turnOrderState: TurnOrderState | null,
	names: ReadonlyMap<string, string>
): Promise<Group | null> {
	const { getSessionGenre, STANDARD_GENRE_ID } = await import("$lib/server/pipelines/entities/sessionGenres")
	const { genreSettingsCascade } = await import("$lib/server/sessions/exposure")
	const genreId = session.genreId ?? STANDARD_GENRE_ID
	const genre = await getSessionGenre(db, genreId)
	const declared = ((genre?.shape as { fields?: Record<string, FieldDecl> } | undefined)?.fields ?? {}) as Record<string, FieldDecl>
	const stored: Record<string, unknown> = {
		...((session.genreFields ?? {}) as Record<string, unknown>),
		...(session.primaryRuleset ? { ruleset: session.primaryRuleset } : {}),
		...(session.rigour ? { rigour: session.rigour } : {})
	}
	const settings = await genreSettingsCascade(db, {
		genreId,
		declared,
		pins: genre?.settings,
		presetId: session.presetId ?? null,
		stored,
		stage: "session"
	})
	/**
	 * Auto-advance is a switch (`autoAdvance`, a boolean) and, in a genre that
	 * declares it, how far it runs (`autoAdvanceRuns`). The form shows the
	 * stored value through `autoAdvanceOf`, the one reading, so no stored shape
	 * is shown as invalid. ⏳ The old strings `off` · `next` · `round` and an old
	 * Manual turn order are read here for what the stored-data pass never
	 * converts: the sessions it leaves and lists at boot, and a plugin preset's
	 * settings, projected as declared.
	 */
	const aa = settings.find((x) => x.key === "autoAdvance")
	const runs = settings.find((x) => x.key === "autoAdvanceRuns")
	const manual = aa ? await oldManualOf(db, { sessionId: session.id, genreId }) : false
	const nowAA = autoAdvanceOf(aa?.value, runs?.value, { manual })
	const inhAA = autoAdvanceOf(aa?.inherited, runs?.inherited)
	const presented = (s: (typeof settings)[number]): { value: unknown; inherited: unknown } =>
		s.key === "autoAdvance"
			? { value: nowAA.on, inherited: inhAA.on }
			: s.key === "autoAdvanceRuns"
				? { value: nowAA.runs ?? s.value, inherited: inhAA.runs ?? s.inherited }
				: { value: s.value, inherited: s.inherited }
	const shown: Record<string, unknown> = {}
	for (const x of settings) shown[x.key] = presented(x).value
	/** The extent is presented locked only while the switch is locked at an old string; a locked `true` leaves it open. */
	const extentLockedAt =
		aa?.lockedAt && (aa.value === "off" || aa.value === "next" || aa.value === "round") ? (aa.lockedAt as Layer) : undefined
	const turnOrder = await turnOrderField(session, turnOrderState, names, located, (declared.autoAdvance as FieldDecl | undefined)?.group)
	const fields: Field[] = []
	for (const s of settings) {
		const ownerVisible = s.reach === "owner"
		if (!viewer.isAdmin && !ownerVisible) continue
		if (turnOrder && s.key === "autoAdvance") fields.push(turnOrder)
		// A field whose `showIf` is not met is sent marked, so the client can draw it the moment the switch it depends on moves; it is never located, so it cannot be written while hidden.
		const showIfUnmet = !isVisible(s.decl as FieldDecl, shown)
		const { value: shownValue, inherited: shownInherited } = presented(s)
		const extentLocked = s.key === "autoAdvanceRuns" && extentLockedAt !== undefined
		const lockedAt = extentLocked ? extentLockedAt : (s.lockedAt as Layer | undefined)
		const editable = extentLocked ? false : viewer.isAdmin ? !s.lockedAt && !s.fixed : s.ownerSees
		const address: Address = { kind: "genre", key: s.key }
		const field: Field = {
			id: addressId(address),
			address,
			label: text((s.decl as { label?: unknown }).label, humanize(s.key)),
			...((s.decl as { group?: string }).group ? { group: (s.decl as { group?: string }).group } : {}),
			...(text((s.decl as { description?: unknown }).description) ? { description: text((s.decl as { description?: unknown }).description) } : {}),
			...controlOf(s.decl),
			// The narrator's cadence: an older boolean reads as its key (item 7, 2026-11-04).
			value: s.key === NARRATOR_CADENCE_FIELD_KEY ? narratorCadenceKey(shownValue) : shownValue,
			inherited: s.key === NARRATOR_CADENCE_FIELD_KEY ? narratorCadenceKey(shownInherited) : shownInherited,
			source: sourceOf(s.from),
			...(lockedAt ? { lockedAt } : {}),
			reach: s.reach,
			...(s.fixed ? { fixed: true as const } : {}),
			// ★E-2: a declared fold, or a user-facing field without purpose, group or reach (the compiler's warning).
			...((s.decl as { advanced?: boolean }).advanced || undescribedSettingParts(s.decl).length
				? { advanced: true as const }
				: {}),
			editable,
			...(showIfUnmet ? { showIfUnmet: true as const } : {}),
			...(editable
				? {}
				: {
						readOnlyReason: extentLocked
							? `Set by the session's ${extentLockedAt === "preset" ? "preset" : "genre"}.`
							: s.fixed
							? "Chosen when the session started; the rules a session plays do not change."
							: s.lockedAt
								? `Set by the session's ${s.lockedAt === "preset" ? "preset" : "genre"}.`
								: "Only an administrator changes this."
					})
		}
		fields.push(field)
		if (showIfUnmet || !editable) continue
		/**
		 * How strict is a column, changeable mid-session unless a layer locks
		 * it (PLAN-rulesets §21; main-session ruling 2026-10-20): one of the
		 * genre's options, as `sessions:update` takes it; a reset takes the
		 * value the layers above give it.
		 */
		if (s.rules && s.key === "rigour") {
			located.set(field.id, {
				field,
				changes: "rigour",
				check: async (_db, value) => {
					if (value === null) return null
					const { getGenre, getRuleset } = await import("@serene-pub/sdk")
					const { rigoursPlayed } = await import("$lib/shared/rulesets/rulesOffer")
					const { rulesetDecides } = await import("$lib/server/rulesets/methods")
					const options: readonly string[] = (getGenre(genreId) as any)?.rigour?.options ?? ["prose"]
					// The creation narrowing: a ruleset that decides nothing plays Words only.
					const played = rigoursPlayed(rulesetDecides(getRuleset(String(session.primaryRuleset ?? ""))), options) ?? options
					return typeof value === "string" && options.includes(value) && played.includes(value)
						? null
						: "This genre does not play that strictly."
				},
				write: async (tx, value) => {
					const next = typeof value === "string" ? value : typeof s.inherited === "string" ? s.inherited : "prose"
					await writeRigour(tx, session.id, next)
				}
			})
			continue
		}
		if (s.rules) continue
		located.set(field.id, {
			field,
			changes: "genreFields",
			check:
				s.key === SPEECH_FIELD_KEYS.narratorVoice
					? async (cdb, value) => (await import("$lib/server/speech/narratorVoiceCheck")).narratorVoiceRefusal(cdb, value)
					: undefined,
			write: async (tx, value) => {
				// Merge over what is stored, read inside the write (a field saved
				// from its widget meanwhile keeps its value).
				await tx.transaction(async (t: Db) => {
					await writeGenreFields(t, session.id, (cur) => {
						if (s.key === "autoAdvance" || s.key === "autoAdvanceRuns") {
							// The two Auto-advance keys store the new shape, always explicitly: an
							// inherited old string is mapped by the reader, so equality with it
							// means nothing. ⏳ An old string (`next` · `round`) that would win over
							// the extent becomes the boolean it meant (for a session the stored-data
							// pass leaves, or under a plugin preset's declared string).
							const was = aa?.value
							const oldString = was === "next" || was === "round"
							if (s.key === "autoAdvance") {
								if (value === null) delete cur.autoAdvance
								else {
									cur.autoAdvance = value
									if (oldString && runs && cur.autoAdvanceRuns === undefined) cur.autoAdvanceRuns = was
								}
							} else if (value === null) delete cur.autoAdvanceRuns
							else {
								cur.autoAdvanceRuns = value
								if (typeof cur.autoAdvance !== "boolean" || oldString) cur.autoAdvance = nowAA.on
							}
							return cur
						}
						if (value === null || same(value, s.inherited)) delete cur[s.key]
						else cur[s.key] = value
						return cur
					})
				})
			}
		})
	}
	if (turnOrder && !fields.includes(turnOrder)) fields.unshift(turnOrder)
	if (!fields.length) return null
	return { kind: "genre", id: "genre", heading: genre?.name ?? "Genre", fields }
}

/* ── the Read aloud card's envoy voices ──────────────────────────────── */

type SpeechEnvoyFieldKind = "voice" | "narrationVoice"
const ENVOY_FIELD_KINDS: SpeechEnvoyFieldKind[] = ["voice", "narrationVoice"]
const ENVOY_FIELD_WORDS: Record<SpeechEnvoyFieldKind, { label: string; control: "string" | "text" }> = {
	voice: { label: "Voice", control: "string" },
	narrationVoice: { label: "Narration voice", control: "string" }
}

/**
 * 🚧 The keyed family `speechEnvoy*:<envoySlug>` (speech follow-ups B6): one
 * pair of voice fields per envoy the session's genre declares. Not in the
 * genre's declared fields, so the cascade never carries them — they are
 * located here, behind the same who-may rule as the narrator voice (the
 * narrator voice field must be one the asker may change), and checked as it
 * is: a voice must be an enabled voicebank voice, prose is trimmed and
 * capped, blank clears the key. The card lists the SEATED ones.
 */
async function envoyVoices(
	db: Db,
	session: typeof schema.sessions.$inferSelect,
	located: Map<string, Located>
): Promise<Sockets.Sessions.SettingsForm.SpeechEnvoy[]> {
	if (!located.has(addressId({ kind: "genre", key: SPEECH_FIELD_KEYS.narratorVoice }))) return []
	const { sessionDeclaredEnvoys } = await import("$lib/server/pipelines/entities/envoys")
	const declared = await sessionDeclaredEnvoys(db, session.id)
	if (!declared.length) return []
	const seats = await db
		.select({ envoySlug: schema.sessionCharacters.envoySlug })
		.from(schema.sessionCharacters)
		.where(and(eq(schema.sessionCharacters.sessionId, session.id), isNull(schema.sessionCharacters.removedAt)))
	const seated = new Set(seats.map((r) => r.envoySlug).filter(Boolean))
	const out: Sockets.Sessions.SettingsForm.SpeechEnvoy[] = []
	for (const d of declared) {
		const now = readEnvoySpeech(session.genreFields, d.slug)
		const fields = {} as Record<SpeechEnvoyFieldKind, Field>
		for (const kind of ENVOY_FIELD_KINDS) {
			const key = speechEnvoyFieldKey(kind, d.slug)
			const address: Address = { kind: "genre", key }
			const field: Field = {
				id: addressId(address),
				address,
				label: ENVOY_FIELD_WORDS[kind].label,
				control: ENVOY_FIELD_WORDS[kind].control,
				value: now[kind],
				inherited: null,
				source: now[kind] ? "session" : "declaration",
				reach: "owner",
				editable: true
			}
			fields[kind] = field
			located.set(field.id, {
				field,
				changes: "genreFields",
				check: async (cdb, value) => (await import("$lib/server/speech/narratorVoiceCheck")).narratorVoiceRefusal(cdb, value),
				write: async (tx, value) => {
					const v = typeof value === "string" ? value.trim() : ""
					await tx.transaction(async (t: Db) => {
						await writeGenreFields(t, session.id, (cur) => {
							if (v) cur[key] = v
							else delete cur[key]
							return cur
						})
					})
				}
			})
		}
		if (seated.has(d.slug)) {
			const { speakerFallbackVoice } = await import("$lib/server/speech/resolveVoice")
			const { slug: _slug, ...fallback } = await speakerFallbackVoice(db, {
				sessionId: session.id,
				speakerRef: `envoy:${d.slug}`
			})
			out.push({
				slug: d.slug,
				name: text(d.name, d.slug),
				...(d.image ? { avatar: d.image } : {}),
				voice: fields.voice,
				narrationVoice: fields.narrationVoice,
				fallback
			})
		}
	}
	return out
}

/* ── a pipeline's group ──────────────────────────────────────────────── */

/** A session's own row under a registration key, if it has one. */
async function sessionRow(db: Db, sessionId: number, key: string) {
	const [row] = await db
		.select()
		.from(schema.registrations)
		.where(
			and(
				registrationScopeWhere({ kind: "session", sessionId }),
				eq(schema.registrations.key, key)
			)
		)
		.limit(1)
	return row ?? null
}

/**
 * A change row with nothing left to say is removed; a registering row is
 * kept — and so is one holding a routine's runtime state (a cron's next
 * time, lane 6), which is the routine runtime's, not the form's.
 */
const emptyChange = (r: Partial<typeof schema.registrations.$inferSelect>) =>
	!r.triggerFamily &&
	!r.dropped &&
	r.state == null &&
	r.values == null &&
	r.mode == null &&
	r.when == null &&
	r.allowStacking == null &&
	r.caps == null &&
	r.order == null &&
	r.label == null &&
	r.cadenceOptions == null &&
	r.triggerRef == null

/**
 * Write `patch` onto the session's own row for `key` — the registering row
 * when the session has one, else a change row (§11-1) — and remove a change
 * row left with nothing to say.
 */
export async function patchSessionRow(
	db: Db,
	sessionId: number,
	key: string,
	patch: (row: Partial<typeof schema.registrations.$inferSelect>) => Partial<typeof schema.registrations.$inferInsert>,
	origin: string
): Promise<void> {
	const { rowOfChange } = await import("$lib/server/pipelines/registrations/rows")
	const { invalidateRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const row = await sessionRow(db, sessionId, key)
	if (row) {
		const next = { ...row, ...patch(row) }
		if (emptyChange(next)) await db.delete(schema.registrations).where(eq(schema.registrations.id, row.id))
		else
			await db
				.update(schema.registrations)
				.set({ ...patch(row), updatedAt: new Date() })
				.where(eq(schema.registrations.id, row.id))
	} else {
		const fresh = { ...rowOfChange({ key }, { kind: "session", sessionId }, origin) }
		const next = { ...fresh, ...patch(fresh as never) }
		if (!emptyChange(next as never)) await db.insert(schema.registrations).values(next as never)
	}
	invalidateRegistrations()
}

/** Set (or with `null` clear) one address in a registration's values. */
export function valuesWith(
	values: unknown,
	at: { nodeKey: string; slot: string; path: string },
	value: unknown | null
): Record<string, Record<string, unknown>> | null {
	const out: Record<string, Record<string, unknown>> = {}
	for (const [k, v] of Object.entries((values ?? {}) as Record<string, Record<string, unknown>>)) out[k] = { ...v }
	const node = (out[at.nodeKey] ??= {})
	if (at.path === "") {
		if (value === null) delete node[at.slot]
		else node[at.slot] = value
	} else {
		const cur = node[at.slot]
		const slot: Record<string, unknown> =
			cur && typeof cur === "object" && !Array.isArray(cur) ? { ...(cur as Record<string, unknown>) } : cur !== undefined ? { "": cur } : {}
		if (value === null) delete slot[at.path]
		else slot[at.path] = value
		if (Object.keys(slot).length) node[at.slot] = slot
		else delete node[at.slot]
	}
	if (!Object.keys(node).length) delete out[at.nodeKey]
	return Object.keys(out).length ? out : null
}

/** A value a registration states, its layer decision read out only when it is one (`{ value, lock }`). */
const decided = (v: unknown): SettingValue => (isSettingDecision(v) ? v : { value: v })

interface PipelineGroupInput {
	slug: string
	regs: EffectiveRegistration[]
}

async function pipelineGroup(
	db: Db,
	session: typeof schema.sessions.$inferSelect,
	viewer: SettingsViewer,
	input: PipelineGroupInput,
	located: Map<string, Located>
): Promise<Group | null> {
	const { published, declarations } = await import("$lib/server/pipelines/config/panel/declarations")
	const at = await published(db, input.slug)
	if (!at) return null
	const keys = input.regs.map((r) => r.key)
	const firstKey = keys[0]!
	const [decls, nodes] = await Promise.all([
		declarations(db, at.specVersionId),
		db
			.select({
				nodeKey: schema.pipelineNodes.nodeKey,
				definitionId: schema.pipelineNodes.definitionId,
				definitionVersion: schema.pipelineNodes.definitionVersion,
				expose: schema.pipelineNodes.expose,
				// The ganged control's home (`config/panel/ganged.ts`): spine order and params refs.
				position: schema.pipelineNodes.position,
				config: schema.pipelineNodes.config,
				resolvedRefs: schema.pipelineNodes.resolvedRefs
			})
			.from(schema.pipelineNodes)
			.where(eq(schema.pipelineNodes.specVersionId, at.specVersionId))
	])
	const settingDecls = decls.filter((d) => SETTING_SLOTS.has(d.matrixSlot) && PLAIN_CONTROLS.has(d.control))
	const promptDecls = decls.filter((d) => d.control === "prompts-ref" && !!d.nodeDefinitionId)
	if (!settingDecls.length && !promptDecls.length) return null
	const modelCalls = new Set(decls.filter((d) => MODEL_SLOTS.has(d.matrixSlot)).map((d) => d.nodeKey))
	const nodeOf = new Map(nodes.map((n) => [n.nodeKey, n]))

	const { registrationValueLayers, addressedValues } = await import("$lib/server/pipelines/registrations/values")
	const { shippedConfigValuesOf } = await import("$lib/server/pipelines/config/named")
	const layers = await registrationValueLayers(db, {
		specSlug: at.slug,
		specId: at.specId,
		sessionId: session.id,
		registrationKey: firstKey
	})
	// 🚧 R50: the pipeline's instance values sit under the genre layer.
	const instanceValues = addressedValues(layers.instance, decls, { keepDecisions: true })
	const genreValues = addressedValues(layers.genre, decls, { keepDecisions: true })
	const presetValues = addressedValues(layers.preset, decls, { keepDecisions: true })
	const sessionValues = addressedValues(layers.session, decls, { keepDecisions: true })
	const declared = await shippedConfigValuesOf(db, at.specId, at.slug, at.specVersionId, decls).catch(
		() => new Map<string, unknown>()
	)
	// ⏳ The step settings' old home (pipeline_node_overrides, session
	// scope): read beneath the session's registration values, cleared by a write.
	const legacy = new Map<string, unknown>()
	for (const o of await db
		.select()
		.from(schema.pipelineNodeOverrides)
		.where(
			and(
				eq(schema.pipelineNodeOverrides.specId, at.specId),
				eq(schema.pipelineNodeOverrides.scopeKind, "session"),
				eq(schema.pipelineNodeOverrides.scopeId, session.id)
			)
		))
		legacy.set(`${o.nodeKey}\u0000${o.slot}\u0000${o.path ?? ""}`, o.value)

	/** One write to these addresses, on every registration of the pipeline (A9), in the caller's transaction. */
	const writeMembers = async (tx: Db, members: Array<{ nodeKey: string; slot: string; path: string }>, value: unknown | null) => {
		for (const m of members) {
			for (const key of keys)
				await patchSessionRow(
					tx,
					session.id,
					key,
					(row) => ({ values: valuesWith(row.values, m, value) as never }),
					viewer.isAdmin ? "admin" : "owner"
				)
			// ⏳ The old home of a step setting is cleared, so a reset resets.
			await tx
				.delete(schema.pipelineNodeOverrides)
				.where(
					and(
						eq(schema.pipelineNodeOverrides.specId, at.specId),
						eq(schema.pipelineNodeOverrides.scopeKind, "session"),
						eq(schema.pipelineNodeOverrides.scopeId, session.id),
						eq(schema.pipelineNodeOverrides.nodeKey, m.nodeKey),
						eq(schema.pipelineNodeOverrides.slot, m.slot),
						eq(schema.pipelineNodeOverrides.path, m.path)
					)
				)
		}
	}
	const fields: Field[] = []
	// 🚧 The ganged control (`config/panel/ganged.ts`): the members' fields are built as
	// ever and held back; one field at the home read stands in for them.
	const { gangedMembersOf, GANGED_PARAMS, gangedDifferenceWords, gangedReading } = await import(
		"$lib/server/pipelines/config/panel/ganged"
	)
	// One gang per ganged param (`GANGED_PARAMS`), each with its own home.
	const gangNodes = nodes.map((n) => ({
		key: n.nodeKey,
		position: n.position,
		config: n.config as never,
		resolvedRefs: n.resolvedRefs as never
	}))
	const gangs = Object.keys(GANGED_PARAMS).flatMap((path) => {
		const g = gangedMembersOf(decls, gangNodes, path)
		return g ? [{ path, ...g }] : []
	})
	const gangHeld: Array<{
		d: (typeof decls)[number]
		field: Field
		step: NonNullable<ReturnType<typeof stepOfField>>
		r: { value: unknown; lockedAt?: string; fixed?: boolean }
		inherited: unknown
		editable: boolean
		addr: string
	}> = []
	for (const d of settingDecls) {
		const node = nodeOf.get(d.nodeKey)
		if (!node) continue
		const def = getDefinition(`${node.definitionId}@${node.definitionVersion}`) as
			| { slots?: Record<string, { schema?: Record<string, FieldDecl & { list?: boolean }> }> }
			| undefined
		const fdecl = def?.slots?.[d.slot]?.schema?.[d.path]
		// A list is no plain value, whatever its element's control (rule 3).
		if (fdecl?.list === true || Array.isArray(fdecl?.default) || Array.isArray(d.authorDefault)) continue
		const exposed = (node.expose as { session?: boolean } | null)?.session === true
		const modelStep = modelCalls.has(d.nodeKey)
		const plumbing = isModelPlumbing(d.path, fdecl as never)
		const reach: "owner" | "admin" =
			modelStep || plumbing ? "admin" : (fdecl?.reach ?? (exposed ? "owner" : "admin"))
		const addr = `${d.nodeKey}\u0000${d.slot}\u0000${d.path}`
		const author = declared.has(addr) ? declared.get(addr) : d.authorDefault
		const layerOf = (m: Map<string, unknown>): Record<string, SettingValue> =>
			m.has(addr) ? { v: decided(m.get(addr)) } : {}
		const sessionLayer: Record<string, SettingValue> = sessionValues.has(addr)
			? { v: decided(sessionValues.get(addr)) }
			: legacy.has(addr)
				? { v: decided(legacy.get(addr)) }
				: {}
		const decl = { type: "string", default: author, reach, ...(fdecl?.fixedAtStart ? { fixedAtStart: true as const } : {}) } as FieldDecl
		const above = [
			{ layer: "genre", values: genreValues.has(addr) ? layerOf(genreValues) : layerOf(instanceValues) },
			{ layer: "preset", values: layerOf(presetValues) }
		]
		const r = resolveExposure({ v: decl }, [...above, { layer: "session", values: sessionLayer }], { defaultReach: "admin" }).v!
		const inherited = resolveExposure({ v: decl }, above, { defaultReach: "admin" }).v!.value
		// Who sees the row, apart from who may edit it: a locked one is the owner's, read-only (2026-11-15).
		const ownerVisible = reach === "owner" && !plumbing && !modelStep
		if (!viewer.isAdmin && !ownerVisible) continue
		const editable = !r.lockedAt && !r.fixed && (viewer.isAdmin || ownerVisible)
		const address: Address = { kind: "pipeline", registrationKey: firstKey, nodeKey: d.nodeKey, slot: d.slot, path: d.path }
		const field: Field = {
			id: addressId(address),
			address,
			label: d.label,
			...(d.description ? { description: d.description } : {}),
			control: d.control as Field["control"],
			...(d.min != null ? { min: d.min } : {}),
			...(d.max != null ? { max: d.max } : {}),
			...(d.control === "enum"
				? {
						members: (
							(d.members ?? (d.of ?? []).map((k: string) => ({ key: k }))) as ReadonlyArray<{
								key: string
								label?: string
								description?: string
							}>
						).map((m) => ({ key: m.key, label: m.label ?? m.key, ...(m.description ? { description: m.description } : {}) }))
					}
				: {}),
			value: r.value,
			inherited,
			source: r.from === "declaration" ? "author" : sourceOf(r.from),
			...(r.lockedAt ? { lockedAt: r.lockedAt as Layer } : {}),
			reach,
			...(r.fixed ? { fixed: true as const } : {}),
			// ★E-2: also a user-facing field with no sentence of purpose. A pipeline field's group is its step, always
			// given, and its reach is the rule beside it, so only `description` is asked of the predicate here.
			...((!d.quick && !exposed && !fdecl?.reach) ||
			undescribedSettingParts({ description: d.description, group: "step", reach }, { reach: false }).length
				? { advanced: true as const }
				: {}),
			editable,
			...(editable
				? {}
				: {
						readOnlyReason: r.fixed
							? "Chosen when the session started."
							: r.lockedAt
								? `Set by the session's ${r.lockedAt === "preset" ? "preset" : "genre"}.`
								: "Only an administrator changes this."
					})
		}
		const step = {
			spec: at.slug,
			specName: at.name,
			nodeKey: d.nodeKey,
			definitionId: `${node.definitionId}@${node.definitionVersion}`,
			heading: i18nText((node.expose as { label?: unknown } | null)?.label as never) ?? d.stepHeading ?? d.typeLabel,
			exposed: exposed && !modelStep
		}
		if (gangs.some((g) => g.members.includes(d))) {
			gangHeld.push({ d, field, step, r, inherited, editable, addr })
			continue
		}
		fields.push(field)
		stepOf.set(field, step)
		if (!editable) continue
		located.set(field.id, {
			field,
			changes: "registrations",
			write: async (tx, value) => {
				const clear = value === null || same(value, inherited)
				await writeMembers(tx, [d], clear ? null : value)
			}
		})
	}
	// Per gang: all members shown to this viewer → the one field; some hidden → each as it was.
	for (const gang of gangs) {
		const held = gangHeld.filter((h) => gang.members.includes(h.d))
		if (held.length === gang.members.length) {
			const home = held.find((h) => h.d === gang.home)!
			const reading = gangedReading(
				held.map((h) => ({
					value: h.r.value,
					source: h.field.source,
					changed: false,
					overriddenHere: false,
					writable: h.editable
				})),
				gang.home.authorDefault ?? true
			)
			const inheritedHeld = gangedReading(
				held.map((h) => ({ value: h.inherited, source: h.field.source, changed: false, overriddenHere: false, writable: true })),
				gang.home.authorDefault ?? true
			).value
			const editable = held.every((h) => h.editable)
			const locked = held.find((h) => h.r.lockedAt)
			const fixed = held.some((h) => h.r.fixed)
			const field: Field = {
				...home.field,
				label: GANGED_PARAMS[gang.path]!.label,
				description: reading.differing
					? `${GANGED_PARAMS[gang.path]!.description.replace(/\.$/, "")}; ${gangedDifferenceWords(reading.differing).replace(/^S/, "s")}.`
					: GANGED_PARAMS[gang.path]!.description,
				value: reading.value,
				inherited: inheritedHeld,
				source: reading.source as Field["source"],
				...(locked ? { lockedAt: locked.r.lockedAt as Layer } : {}),
				...(fixed ? { fixed: true as const } : {}),
				editable,
				...(editable
					? {}
					: {
							readOnlyReason: fixed
								? "Chosen when the session started."
								: locked
									? `Set by the session's ${locked.r.lockedAt === "preset" ? "preset" : "genre"}.`
									: "Only an administrator changes this."
						})
			}
			fields.push(field)
			stepOf.set(field, home.step)
			if (editable)
				located.set(field.id, {
					field,
					changes: "registrations",
					write: async (tx, value) => {
						// Each read clears on its own inherited value, as the panel's `planWrite` does.
						for (const h of held) await writeMembers(tx, [h.d], value === null || same(value, h.inherited) ? null : value)
					}
				})
		} else
			for (const h of held) {
				fields.push(h.field)
				stepOf.set(h.field, h.step)
				if (!h.editable) continue
				located.set(h.field.id, {
					field: h.field,
					changes: "registrations",
					write: async (tx, value) => {
						const clear = value === null || same(value, h.inherited)
						await writeMembers(tx, [h.d], clear ? null : value)
					}
				})
			}
	}
	// The session's owner gets the prompt choice of each model call that offers
	// a choice (`promptsOffered`: two prompts or more, or one in force that
	// isn't the call's own default), named after the call. Hidden
	// prompts are an administrator's, unless in force; a switched-off plugin's
	// are nobody's, unless in force.
	// The choice, never the text.
	if (promptDecls.length) {
		const { listPrompts, promptsOffered, promptDefaultsOf } = await import("$lib/server/pipelines/entities/prompts")
		const { loadDocument } = await import("$lib/server/pipelines/boot/store")
		const { planGroups, modelCallsOf, callHeadingsOf } = await import("$lib/server/pipelines/config/panel/groups")
		const doc = await loadDocument(db, at.specVersionId)
		const callPlan = planGroups({
			nodes: doc.nodes,
			edges: doc.edges,
			clauses: (doc.clauses ?? []).map((c) => ({
				id: c.id,
				kind: c.kind,
				...(c.clauseId ? { clauseId: c.clauseId } : {}),
				...(c.clauseChain ? { clauseChain: c.clauseChain } : {})
			})),
			modelCalls: modelCallsOf(decls)
		})
		const callHeadings = callHeadingsOf({ plan: callPlan, nodes: doc.nodes, decls })
		const pools = new Map<string, Awaited<ReturnType<typeof listPrompts>>>()
		const promptDefaults = promptDefaultsOf(decls, declared)
		const { disabledPlugins } = await import("$lib/server/plugins/disabledPlugins")
		const pluginsOff = await disabledPlugins(db)
		const plain = (v: unknown) => (isSettingDecision(v) ? v.value : v)
		const { settingLocksOf } = await import("$lib/server/pipelines/registrations/values")
		const locks = settingLocksOf(layers, decls)
		for (const d of promptDecls) {
			const addr = `${d.nodeKey}\u0000${d.slot}\u0000${d.path}`
			const at1 = (m: Map<string, unknown>) => (m.has(addr) ? plain(m.get(addr)) : undefined)
			const declaredDefault = declared.has(addr) ? declared.get(addr) : d.authorDefault
			const inherited = at1(presetValues) ?? at1(genreValues) ?? at1(instanceValues) ?? declaredDefault
			const own = at1(sessionValues) ?? (legacy.has(addr) ? legacy.get(addr) : undefined)
			const lock = locks.get(addr)
			// A layer above locked it: its value holds, the session's own stays stored and unread.
			const value = lock ? (plain(lock.value) ?? declaredDefault) : (own ?? inherited)
			const idOf = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : null)
			const poolKey = `${d.nodeDefinitionId}\u0000${d.slot}`
			if (!pools.has(poolKey)) pools.set(poolKey, await listPrompts(db, d.nodeDefinitionId!, d.slot, at.specId))
			const offered = promptsOffered(pools.get(poolKey)!, {
				specId: at.specId,
				address: addr,
				defaults: promptDefaults,
				inForce: value,
				administrator: viewer.isAdmin,
				pluginsOff
			})
			// A choice of one is not a choice, unless what is in force isn't the call's own default.
			const inForceId = idOf(value)
			const choice =
				offered.length >= 2 || (offered.length === 1 && inForceId === offered[0]!.id && inForceId !== (promptDefaults.get(addr) ?? null))
			if (!choice) continue
			const address: Address = { kind: "pipeline", registrationKey: firstKey, nodeKey: d.nodeKey, slot: d.slot, path: d.path }
			const node = nodeOf.get(d.nodeKey)
			const callIndex = callPlan.ownerOf(d.nodeKey)
			const callName =
				callPlan.calls.length >= 2 && callIndex >= 0
					? callHeadings[callIndex]!
					: i18nText((node?.expose as { label?: unknown } | null)?.label as never) || specHeading(at.name, at.slug)
			const field: Field = {
				id: addressId(address),
				address,
				// A call already named for its prompt (*Scene prompt*) is not named twice.
				label: /\bprompt$/i.test(callName) ? callName : `${callName} prompt`,
				description: "Which prompt this step writes from. Prompts are written in the prompt library; here you choose one.",
				control: "enum",
				members: offered.map((p) => ({
					key: String(p.id),
					label: viewer.isAdmin && p.hidden ? `${p.name} (hidden from owners)` : p.name
				})),
				value: idOf(value) != null ? String(idOf(value)) : null,
				inherited: lock ? (idOf(value) != null ? String(idOf(value)) : null) : idOf(inherited) != null ? String(idOf(inherited)) : null,
				source: lock ? lock.layer : own !== undefined ? "session" : at1(presetValues) !== undefined ? "preset" : at1(genreValues) !== undefined || at1(instanceValues) !== undefined ? "genre" : "author",
				reach: "owner",
				...(lock
					? {
							lockedAt: lock.layer,
							editable: false,
							readOnlyReason: `Set by the session's ${lock.layer === "preset" ? "preset" : "genre"}.`
						}
					: { editable: true })
			}
			fields.push(field)
			stepOf.set(field, {
				spec: at.slug,
				specName: at.name,
				nodeKey: d.nodeKey,
				definitionId: node ? `${node.definitionId}@${node.definitionVersion}` : d.nodeDefinitionId!,
				heading: i18nText((node?.expose as { label?: unknown } | null)?.label as never) ?? d.stepHeading ?? d.typeLabel,
				exposed: true
			})
			if (lock) continue
			located.set(field.id, {
				field,
				changes: "registrations",
				write: async (tx, v) => {
					const id = v === null ? null : idOf(v)
					const clear = id === null || id === idOf(inherited)
					for (const key of keys)
						await patchSessionRow(
							tx,
							session.id,
							key,
							(row) => ({ values: valuesWith(row.values, d, clear ? null : id) as never }),
							viewer.isAdmin ? "admin" : "owner"
						)
					await tx
						.delete(schema.pipelineNodeOverrides)
						.where(
							and(
								eq(schema.pipelineNodeOverrides.specId, at.specId),
								eq(schema.pipelineNodeOverrides.scopeKind, "session"),
								eq(schema.pipelineNodeOverrides.scopeId, session.id),
								eq(schema.pipelineNodeOverrides.nodeKey, d.nodeKey),
								eq(schema.pipelineNodeOverrides.slot, d.slot),
								eq(schema.pipelineNodeOverrides.path, d.path)
							)
						)
				}
			})
		}
	}
	if (!fields.length) return null
	return {
		kind: "registration",
		id: at.slug,
		heading: text(input.regs[0]?.label) || specHeading(at.name, at.slug),
		pipeline: at.slug,
		registrationKeys: keys,
		triggers: [
			...new Set(
				input.regs.map((r) =>
					r.trigger.family === "event"
						? r.trigger.event
						: r.trigger.family === "action"
							? r.trigger.action
							: r.trigger.family === "routine"
								? r.trigger.cadence.id
								: String((r.trigger as { family: string }).family)
				)
			)
		],
		fields
	}
}

/** ⏳ Where each pipeline field came from — the step-settings projection reads it. */
const stepOf = new WeakMap<
	Field,
	{ spec: string; specName: string; nodeKey: string; definitionId: string; heading: string; exposed: boolean }
>()

/** The step a pipeline field belongs to (⏳ for the step-settings projection). */
export const stepOfField = (f: Field) => stepOf.get(f)

/* ── the routines ────────────────────────────────────────────────────── */

/** The session's events as an enum's members: core's, named. */
function sessionEventMembers(): { key: string; label: string }[] {
	return [...new Set(Object.values(sessionEvents))].map((id) => ({
		key: id,
		label: text(eventById(id)?.name, id.replace(/^[^:]+:event\//, "").replace(/@\d+$/, "").replace(/-/g, " "))
	}))
}

/** Which layer of a session's rows states a column for a key (an administrator's genre change is keyed `admin:<key>`). */
function layerStating(
	rows: { genre: ReadonlyArray<{ key: string }>; preset: ReadonlyArray<{ key: string }>; session: ReadonlyArray<{ key: string }> },
	key: string,
	has: (row: Record<string, unknown>) => boolean
): Layer | null {
	const base = (k: string) => (k.startsWith("admin:") ? k.slice("admin:".length) : k)
	const states = (list: ReadonlyArray<{ key: string }>, k: (x: string) => string = (x) => x) =>
		(list as ReadonlyArray<Record<string, unknown>>).some((r) => k(String(r.key)) === key && has(r))
	if (states(rows.session)) return "session"
	if (states(rows.preset)) return "preset"
	if (states(rows.genre, base)) return "genre"
	return null
}

/**
 * What each routine pipeline does, in a sentence (lane 7): the first
 * `expose.purpose` its published version's steps declare — the line the
 * pipeline panel prints under a model call. Absent when none declares one.
 */
export async function routinePurposes(db: Db, slugs: readonly string[]): Promise<Map<string, string>> {
	const out = new Map<string, string>()
	if (!slugs.length) return out
	const rows = await db
		.select({ slug: schema.pipelineSpecs.slug, expose: schema.pipelineNodes.expose, position: schema.pipelineNodes.position })
		.from(schema.pipelineSpecs)
		.innerJoin(schema.pipelineNodes, eq(schema.pipelineNodes.specVersionId, schema.pipelineSpecs.activeVersionId))
		.where(inArray(schema.pipelineSpecs.slug, [...new Set(slugs)]))
	for (const r of [...rows].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
		if (out.has(r.slug)) continue
		const purpose = text((r.expose as { purpose?: unknown } | null)?.purpose)
		if (purpose) out.set(r.slug, purpose)
	}
	return out
}

async function routinesGroup(
	db: Db,
	session: typeof schema.sessions.$inferSelect,
	viewer: SettingsViewer,
	resolved: NonNullable<Awaited<ReturnType<typeof import("$lib/server/pipelines/registrations/resolve").effectiveRegistrations>>>,
	pipelineNames: Map<string, string>,
	located: Map<string, Located>
): Promise<Group | null> {
	const routines: Routine[] = []
	const { systemCronCaps } = await import("$lib/server/pipelines/registrations/door")
	const caps = await systemCronCaps(db)
	const purposes = await routinePurposes(
		db,
		resolved.effective.filter((r) => r.trigger.family === "routine").map((r) => r.pipeline)
	).catch(() => new Map<string, string>())
	// A declared routine group is one unit; a routine in none is a group of one (RG2).
	const { declaredGroupsOf, routineUnitsOf } = await import("$lib/server/pipelines/routines/evaluate")
	const declared = await declaredGroupsOf(db, resolved)
	const units = routineUnitsOf(resolved.effective, declared?.groups)
	const groupOf = new Map((declared?.groups ?? []).map((g) => [g.key, g]))
	for (const r of resolved.effective) {
		if (r.trigger.family !== "routine") continue
		const inGroup = r.group !== undefined ? groupOf.get(r.group) : undefined
		const ref = (inGroup ? inGroup.cadence : r.trigger.cadence) as CadenceRef
		const def = getCadence(ref.id) as
			| { i18n?: { name?: unknown }; options?: Record<string, FieldDecl> }
			| undefined
		const offered = resolved.offered.find((o) => o.key === r.key)
		const offeredRef = offered?.trigger.family === "routine" ? (offered.trigger.cadence as CadenceRef) : ref
		const fields: Field[] = []
		const routineField = (
			field: string,
			label: string,
			control: Pick<Field, "control" | "members" | "min" | "max">,
			value: unknown,
			inherited: unknown,
			source: Layer,
			adminOnly: boolean,
			write: (value: unknown | null) => (row: Partial<typeof schema.registrations.$inferSelect>) => Partial<typeof schema.registrations.$inferInsert>,
			description?: string
		) => {
			if (adminOnly && !viewer.isAdmin) return
			const address: Address = { kind: "routine", registrationKey: r.key, field }
			const f: Field = {
				id: addressId(address),
				address,
				label,
				...(description ? { description } : {}),
				...control,
				value,
				inherited,
				source,
				reach: adminOnly ? "admin" : "owner",
				editable: true
			}
			fields.push(f)
			located.set(f.id, {
				field: f,
				changes: "registrations",
				write: async (tx, v) => {
					const clear = v === null || same(v, inherited)
					await patchSessionRow(tx, session.id, r.key, write(clear ? null : v), viewer.isAdmin ? "admin" : "owner")
				},
				...(adminOnly || field === "cadence"
					? {
							check: async (tx, v) => {
								// The door, on the registration as this write would leave it.
								const next = routineAfter(r, field, v === null ? undefined : v)
								const { registrationDoor, doorSentence } = await import("$lib/server/pipelines/registrations/door")
								const verdict = await registrationDoor(tx, [next], {
									layer: "this session",
									genreId: resolved.genreId,
									sessionId: session.id
								})
								return verdict.errors.length ? doorSentence(verdict.errors) : null
							}
						}
					: {})
			})
		}
		const has = (col: string) => (row: Record<string, unknown>) => row[col] != null
		// 🚧 When it runs — after each turn or after each round (R52): the one
		// cadence choice the owner makes, on a routine its preset runs on one
		// of the two (Story's reckoning). A session change row's `trigger_ref`.
		const { TURN_OR_ROUND_CADENCES } = await import("$lib/server/pipelines/registrations/resolve")
		if (!inGroup && TURN_OR_ROUND_CADENCES.includes(offeredRef.id))
			routineField(
				"cadence",
				"When it runs",
				{
					control: "enum",
					members: TURN_OR_ROUND_CADENCES.map((id) => {
						const d = getCadence(id) as { i18n?: { name?: unknown; description?: unknown } } | undefined
						return {
							key: id,
							label: text(d?.i18n?.name, id),
							...(d?.i18n?.description ? { description: text(d.i18n.description) } : {})
						}
					})
				},
				ref.id,
				offeredRef.id,
				layerStating(resolved.rows, r.key, has("triggerRef")) ?? "declaration",
				false,
				(v) => () => ({ triggerRef: (v as string | null) ?? null })
			)
		// Mode — anyone with the settings (R37).
		routineField(
			"mode",
			"Mode",
			{
				control: "enum",
				members: ["off", "review", "full"].map((k) => ({
					key: k,
					label: ROUTINE_MODE_LABELS[k]!,
					description:
						k === "off"
							? "Does not run."
							: k === "review"
								? "Runs, and holds what it would change for you to accept."
								: "Runs, and applies what it changes."
				}))
			},
			r.mode ?? "full",
			offered?.mode ?? "full",
			layerStating(resolved.rows, r.key, has("mode")) ?? "declaration",
			false,
			(v) => () => ({ mode: (v as string | null) ?? null })
		)
		// The cadence's options, Allow stacking, caps — administrators (R36).
		// A JSON option (`where`, `when`, `at`, the jump ceiling) is shown, not
		// typed; an event to listen to is a choice among the session's events
		// (lane 7: no free-text ids).
		for (const [opt, decl] of Object.entries(inGroup ? {} : (def?.options ?? {}))) {
			const fmt = decl as FieldDecl & { format?: string }
			const control: Pick<Field, "control" | "members" | "min" | "max"> =
				fmt.format === "json" || fmt.type === "object"
					? { control: "json" }
					: opt === "event" && ref.id === coreCadences.onEvent.id
						? { control: "enum", members: sessionEventMembers() }
						: controlOf(decl)
			routineField(
				`cadence.${opt}`,
				text((decl as { label?: unknown }).label, humanize(opt)),
				control,
				ref.options?.[opt] ?? decl.default,
				offeredRef.options?.[opt] ?? decl.default,
				resolved.rows.session.some((s) => s.key === r.key && s.cadenceOptions && opt in (s.cadenceOptions as object))
					? "session"
					: offered?.origin === "preset"
						? "preset"
						: "genre",
				true,
				(v) => (row) => {
					const cur = { ...((row.cadenceOptions ?? {}) as Record<string, unknown>) }
					if (v === null) delete cur[opt]
					else cur[opt] = v
					return { cadenceOptions: (Object.keys(cur).length ? cur : null) as never }
				},
				text((decl as { description?: unknown }).description) || undefined
			)
		}
		if (!inGroup)
			routineField(
				"allowStacking",
				"Allow stacking",
				{ control: "boolean" },
				r.allowStacking ?? false,
				offered?.allowStacking ?? false,
				layerStating(resolved.rows, r.key, has("allowStacking")) ?? "declaration",
				true,
				(v) => () => ({ allowStacking: (v as boolean | null) ?? null }),
				"When on, a firing while this routine already has one waiting queues another; when off, it is skipped."
			)
		if (!inGroup && cadenceClock(ref) === "system") {
			const capField = (k: "idleTimeoutMinutes" | "maxRunsInRow", label: string, description: string) =>
				routineField(
					k,
					label,
					{ control: "integer", min: 1, ...(caps[k] != null ? { max: caps[k] } : {}) },
					r.caps?.[k] ?? caps[k] ?? null,
					offered?.caps?.[k] ?? caps[k] ?? null,
					layerStating(resolved.rows, r.key, (row) => (row.caps as Record<string, unknown> | null)?.[k] != null) ?? "declaration",
					true,
					(v) => (row) => {
						const cur = { ...((row.caps ?? {}) as Record<string, unknown>) }
						if (v === null) delete cur[k]
						else cur[k] = v
						return { caps: (Object.keys(cur).length ? cur : null) as never }
					},
					description
				)
			capField("idleTimeoutMinutes", "Idle cron timeout (minutes)", "How long the session may go without anyone's interaction before this routine stops running.")
			capField("maxRunsInRow", "Most cron runs in a row", "How many runs this routine may have since the last interaction.")
		}
		routines.push({
			registrationKey: r.key,
			pipeline: r.pipeline,
			label: text(r.label) || pipelineNames.get(r.pipeline) || r.pipeline,
			...(purposes.get(r.pipeline) ? { purpose: purposes.get(r.pipeline)! } : {}),
			cadence: { id: ref.id, name: text(def?.i18n?.name, ref.id), options: { ...(ref.options ?? {}) } },
			mode: (r.mode ?? "full") as Routine["mode"],
			...(inGroup ? { group: inGroup.key } : {}),
			fields
		})
	}
	if (!routines.length) return null
	const fields: Field[] = []
	const routineGroups: RoutineGroup[] = []
	for (const unit of units) {
		if (!unit.declared || !unit.members.some((m) => (m.mode ?? "full") !== "off")) continue
		routineGroups.push(await routineGroupRow(db, session, viewer, resolved, declared!, unit.key, unit.members, caps, located))
	}
	// 🚧 Keep running while nobody is playing — only where a group is on the system clock.
	if (units.some((u) => cadenceClock(u.cadence) === "system")) await keepRunningFields(db, session, caps, located, fields)
	return {
		kind: "routines",
		id: "routines",
		heading: "Routines",
		fields,
		routines,
		...(routineGroups.length ? { routineGroups } : {})
	}
}

type Resolved = NonNullable<Awaited<ReturnType<typeof import("$lib/server/pipelines/registrations/resolve").effectiveRegistrations>>>
type GroupRowsOf = NonNullable<Awaited<ReturnType<typeof import("$lib/server/pipelines/routines/evaluate").declaredGroupsOf>>>

/**
 * A declared routine group as its row draws it (RG2): one cadence, one set of
 * limits, one way of running for every routine in it. When it runs is anyone
 * with the settings'; its cadence options, Allow stacking, run limit and Run
 * its routines are administrators' (R36). Every write is one change row at
 * the session's scope, checked at the door first.
 */
async function routineGroupRow(
	db: Db,
	session: typeof schema.sessions.$inferSelect,
	viewer: SettingsViewer,
	resolved: Resolved,
	declared: GroupRowsOf,
	groupKey: string,
	members: readonly EffectiveRegistration[],
	caps: RoutineCaps,
	located: Map<string, Located>
): Promise<RoutineGroup> {
	const { mergeGroupLayers, TURN_OR_ROUND_CADENCES } = await import("$lib/server/pipelines/registrations/resolve")
	const { upsertGroupRow, groupRowsAt } = await import("$lib/server/pipelines/registrations/groupRows")
	const { baseKeyOf, scopeColumns } = await import("$lib/server/pipelines/registrations/rows")
	const { labelNameOf } = await import("$lib/server/pipelines/routines/evaluate")
	type Row = typeof schema.routineGroups.$inferSelect
	const g = declared.groups.find((x) => x.key === groupKey)!
	const at = (kind: string) => declared.rows.filter((r) => r.scopeKind === kind)
	const mine = (rows: readonly Row[]) => rows.filter((r) => baseKeyOf(r.key) === groupKey)
	const sessionRow = mine(at("session"))[0]
	const withoutSession = mergeGroupLayers({ genre: at("genre"), preset: at("preset"), session: [] }).find((x) => x.key === groupKey) ?? g
	const ref = g.cadence as CadenceRef
	const inheritedRef = withoutSession.cadence as CadenceRef
	const def = getCadence(ref.id) as { i18n?: { name?: unknown }; options?: Record<string, FieldDecl> } | undefined
	const stated = (pick: (row: Row) => boolean): Layer =>
		mine(at("session")).some(pick) ? "session" : mine(at("preset")).some(pick) ? "preset" : "genre"
	const fields: Field[] = []
	/** The session's change row for this group as a write of `field` would leave it. */
	const rowAfter = (existing: Row | undefined, field: string, v: unknown): Row => {
		const base = (existing ?? { ...scopeColumns({ kind: "session", sessionId: session.id }), key: groupKey, isChange: true, cadenceId: null, cadenceOptions: null, label: null, when: null, allowStacking: null, caps: null, run: null, state: null, origin: "" }) as Row
		const next = { ...base } as Row
		if (field === "cadence") next.cadenceId = (v as string | null) ?? null
		else if (field.startsWith("cadence.")) {
			const opt = field.slice("cadence.".length)
			const cur = { ...((base.cadenceOptions ?? {}) as Record<string, unknown>) }
			if (v === null) delete cur[opt]
			else cur[opt] = v
			next.cadenceOptions = (Object.keys(cur).length ? cur : null) as never
		} else if (field === "allowStacking") next.allowStacking = (v as boolean | null) ?? null
		else if (field === "idleTimeoutMinutes" || field === "maxRunsInRow") {
			const cur = { ...((base.caps ?? {}) as Record<string, unknown>) }
			if (v === null) delete cur[field]
			else cur[field] = v
			next.caps = (Object.keys(cur).length ? cur : null) as never
		} else if (field === "run") next.run = (v as string | null) ?? null
		return next
	}
	const groupField = (
		field: string,
		label: string,
		control: Pick<Field, "control" | "members" | "min" | "max">,
		value: unknown,
		inherited: unknown,
		source: Layer,
		adminOnly: boolean,
		description?: string
	) => {
		if (adminOnly && !viewer.isAdmin) return
		const address: Address = { kind: "routineGroup", groupKey, field }
		const f: Field = {
			id: addressId(address),
			address,
			label,
			...(description ? { description } : {}),
			...control,
			value,
			inherited,
			source,
			reach: adminOnly ? "admin" : "owner",
			editable: true
		}
		fields.push(f)
		const after = (v: unknown | null) => rowAfter(sessionRow, field, v === null || same(v, inherited) ? null : v)
		located.set(f.id, {
			field: f,
			changes: "registrations",
			write: async (tx, v) => {
				// Read inside the transaction: the row it patches is the one stored now.
				const stored = mine(await groupRowsAt(tx, { kind: "session", sessionId: session.id }))[0]
				const next = rowAfter(stored, field, v === null || same(v, inherited) ? null : v)
				await upsertGroupRow(tx, {
					...scopeColumns({ kind: "session", sessionId: session.id }),
					key: groupKey,
					isChange: true,
					cadenceId: next.cadenceId,
					cadenceOptions: next.cadenceOptions,
					label: next.label,
					when: next.when,
					allowStacking: next.allowStacking,
					caps: next.caps,
					run: next.run,
					origin: stored ? stored.origin : viewer.isAdmin ? "admin" : "owner"
				})
			},
			check: async (tx, v) => {
				// The door, on the group as this write would leave it, with the routines under it.
				const rows = [...at("session").filter((r) => baseKeyOf(r.key) !== groupKey), after(v)]
				const next = mergeGroupLayers({ genre: at("genre"), preset: at("preset"), session: rows }).find((x) => x.key === groupKey)
				if (!next) return null
				const decls = members.map((m) => {
					const { origin: _o, changedBy: _c, ...decl } = m
					return decl as unknown as RegistrationDecl
				})
				const { registrationDoor, doorSentence } = await import("$lib/server/pipelines/registrations/door")
				const verdict = await registrationDoor(tx, decls, {
					layer: "this session",
					genreId: resolved.genreId,
					sessionId: session.id,
					groups: [next]
				})
				return verdict.errors.length ? doorSentence(verdict.errors) : null
			}
		})
	}
	if (TURN_OR_ROUND_CADENCES.includes(inheritedRef.id))
		groupField(
			"cadence",
			"When it runs",
			{
				control: "enum",
				members: TURN_OR_ROUND_CADENCES.map((id) => {
					const d = getCadence(id) as { i18n?: { name?: unknown; description?: unknown } } | undefined
					return {
						key: id,
						label: text(d?.i18n?.name, id),
						...(d?.i18n?.description ? { description: text(d.i18n.description) } : {})
					}
				})
			},
			ref.id,
			inheritedRef.id,
			stated((r) => !!r.cadenceId),
			false
		)
	for (const [opt, decl] of Object.entries(def?.options ?? {})) {
		const fmt = decl as FieldDecl & { format?: string }
		const control: Pick<Field, "control" | "members" | "min" | "max"> =
			fmt.format === "json" || fmt.type === "object"
				? { control: "json" }
				: opt === "event" && ref.id === coreCadences.onEvent.id
					? { control: "enum", members: sessionEventMembers() }
					: controlOf(decl)
		groupField(
			`cadence.${opt}`,
			text((decl as { label?: unknown }).label, humanize(opt)),
			control,
			ref.options?.[opt] ?? decl.default,
			inheritedRef.options?.[opt] ?? decl.default,
			stated((r) => !!r.cadenceOptions && opt in (r.cadenceOptions as object)),
			true,
			text((decl as { description?: unknown }).description) || undefined
		)
	}
	groupField(
		"allowStacking",
		"Allow stacking",
		{ control: "boolean" },
		g.allowStacking ?? false,
		withoutSession.allowStacking ?? false,
		stated((r) => r.allowStacking != null),
		true,
		"When on, a firing while this group already has one waiting queues another; when off, it is skipped."
	)
	if (cadenceClock(ref) === "system") {
		const capField = (k: "idleTimeoutMinutes" | "maxRunsInRow", label: string, description: string) =>
			groupField(
				k,
				label,
				{ control: "integer", min: 1, ...(caps[k] != null ? { max: caps[k] } : {}) },
				g.caps?.[k] ?? caps[k] ?? null,
				withoutSession.caps?.[k] ?? caps[k] ?? null,
				stated((r) => (r.caps as Record<string, unknown> | null)?.[k] != null),
				true,
				description
			)
		capField("idleTimeoutMinutes", "Idle cron timeout (minutes)", "How long the session may go without anyone's interaction before this group stops running.")
		capField("maxRunsInRow", "Most cron runs in a row", "How many times this group may run since the last interaction.")
	}
	groupField(
		"run",
		"Run its routines",
		{
			control: "enum",
			members: [
				{ key: "sequential", label: "One after another", description: "Each routine finishes, or waits for review, before the next one starts." },
				{
					key: "parallel",
					label: "Side by side",
					description:
						"All start at once, which is faster only where the model server takes more than one call at a time; what they write lands in the listed order, but two routines that both change state belong one after another."
				}
			]
		},
		g.run ?? "sequential",
		withoutSession.run ?? "sequential",
		stated((r) => r.run === "sequential" || r.run === "parallel"),
		true
	)
	return {
		key: groupKey,
		label: labelNameOf(g.label) ?? humanize(groupKey),
		cadence: { id: ref.id, name: text(def?.i18n?.name, ref.id), options: { ...(ref.options ?? {}) } },
		run: g.run ?? "sequential",
		fields
	}
}

/**
 * 🚧 Keep running while nobody is playing (`sessions.idle_run_minutes`; null is
 * off, n ≥ 1 is on for at most n minutes). Switching it on stores the lower of
 * the owner's own limit and the system's. The owner's, never advanced.
 */
async function keepRunningFields(
	db: Db,
	session: typeof schema.sessions.$inferSelect,
	caps: RoutineCaps,
	located: Map<string, Located>,
	fields: Field[]
): Promise<void> {
	const [mine] = await db
		.select({ minutes: schema.userSettings.cronIdleTimeoutMinutes })
		.from(schema.userSettings)
		.where(eq(schema.userSettings.userId, session.userId))
		.limit(1)
	const limits = [caps.idleTimeoutMinutes, mine?.minutes].filter((n): n is number => typeof n === "number")
	if (!limits.length) return
	const clamp = Math.min(...limits)
	const on = session.idleRunMinutes != null
	const store = async (tx: Db, idleRunMinutes: number | null) => {
		await tx.update(schema.sessions).set({ idleRunMinutes }).where(eq(schema.sessions.id, session.id))
	}
	const add = (
		field: "on" | "minutes",
		label: string,
		description: string,
		control: Pick<Field, "control" | "min" | "max">,
		value: unknown,
		inherited: unknown,
		source: Layer,
		write: (tx: Db, v: unknown | null) => Promise<void>,
		check?: (tx: Db, v: unknown | null) => Promise<string | null>
	) => {
		const address: Address = { kind: "idleRun", field }
		const f: Field = { id: addressId(address), address, label, description, ...control, value, inherited, source, reach: "owner", editable: true }
		fields.push(f)
		located.set(f.id, { field: f, changes: "idleRun", write, ...(check ? { check } : {}) })
	}
	add(
		"on",
		"Keep running while nobody is playing",
		"Off, this session's real-time routines run only while someone is playing: its tab is on screen and they did something in the last 10 minutes; on, they keep running after everyone has left, for at most the time below.",
		{ control: "boolean" },
		on,
		false,
		on ? "session" : "declaration",
		async (tx, v) => {
			if (v === true) {
				if (!on) await store(tx, clamp)
			} else await store(tx, null)
		}
	)
	add(
		"minutes",
		"For at most (minutes)",
		"How long after anyone last played they keep running.",
		{ control: "integer", min: 1, max: clamp },
		session.idleRunMinutes,
		clamp,
		on ? "session" : "declaration",
		async (tx, v) => store(tx, v === null ? clamp : (v as number)),
		async () => (on ? null : "Switch on Keep running while nobody is playing first.")
	)
}

/** A routine registration as a write of `field` would leave it — what the door judges. */
function routineAfter(r: EffectiveRegistration, field: string, v: unknown): RegistrationDecl {
	const { origin: _o, changedBy: _c, ...decl } = r
	const next = { ...decl } as Record<string, unknown>
	if (field.startsWith("cadence.") && r.trigger.family === "routine") {
		const opt = field.slice("cadence.".length)
		const options = { ...r.trigger.cadence.options } as Record<string, unknown>
		if (v === undefined) delete options[opt]
		else options[opt] = v
		next.trigger = { family: "routine", cadence: { id: r.trigger.cadence.id, options } }
	} else if (field === "cadence" && r.trigger.family === "routine") {
		// The door judges the swap as the registration it would be (its fit,
		// its cadence); the row keeps the registration's key (A8, R52).
		next.trigger = { family: "routine", cadence: { id: typeof v === "string" ? v : r.trigger.cadence.id, options: {} } }
		next.key = registrationKeyOf(next.trigger as never, r.pipeline)
	}
	else if (field === "allowStacking") next.allowStacking = v
	else if (field === "idleTimeoutMinutes" || field === "maxRunsInRow") next.caps = { ...(r.caps ?? {}), [field]: v }
	else if (field === "mode") next.mode = v
	return next as unknown as RegistrationDecl
}

/* ── the form ────────────────────────────────────────────────────────── */

async function build(db: Db, sessionId: number, viewer: SettingsViewer): Promise<Built> {
	const located = new Map<string, Located>()
	const access = await checkSessionAccess(sessionId, viewer.userId)
	if (!access.hasAccess || !access.isOwner)
		return {
			form: { sessionId, groups: [], error: "Only the session's owner sees its settings." },
			located
		}
	const [session] = await db.select().from(schema.sessions).where(eq(schema.sessions.id, sessionId)).limit(1)
	if (!session) return { form: { sessionId, groups: [], error: "Session not found." }, located }
	const groups: Group[] = []
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	// The session's registrations, resolved once: the Turn order control and the pipeline groups read this one resolution.
	const resolved = await effectiveRegistrations(db, sessionId)
	// A pipeline once, however many triggers run it; never the creation
	// pipeline (its settings applied while the session was being made).
	const byPipeline = new Map<string, EffectiveRegistration[]>()
	for (const r of resolved?.effective ?? []) {
		if (r.trigger.family === "event" && r.trigger.event === sessionEvents.sessionCreated) continue
		byPipeline.set(r.pipeline, [...(byPipeline.get(r.pipeline) ?? []), r])
	}
	const names = new Map<string, string>()
	if (byPipeline.size)
		for (const s of await db
			.select({ slug: schema.pipelineSpecs.slug, name: schema.pipelineSpecs.name })
			.from(schema.pipelineSpecs)
			.where(inArray(schema.pipelineSpecs.slug, [...byPipeline.keys()])))
			names.set(s.slug, specHeading(s.name, s.slug))
	const turnOrder = await turnOrderState(db, sessionId, resolved)
	const genre = await genreGroup(db, session, viewer, located, turnOrder, names)
	if (genre) groups.push(genre)
	const speechEnvoys = await envoyVoices(db, session, located)
	const speechNarrator = await narratorLine(db, located, viewer)
	let readAloudAbsent: string | undefined
	if (located.has(addressId({ kind: "genre", key: SPEECH_FIELD_KEYS.readAloud }))) {
		const state = readAloudRegistrationStateIn({
			effective: resolved?.effective ?? [],
			offered: resolved?.offered ?? [],
			defaults: resolved?.defaults ?? []
		})
		if (state.state !== "found") readAloudAbsent = readAloudAbsentSentence(state, { isAdmin: viewer.isAdmin })
	}

	if (resolved) {
		// The reply first, then what answers the session's other events, its
		// actions, and its routines — the order a person reads a session in.
		const rank = (regs: EffectiveRegistration[]) =>
			Math.min(
				...regs.map((r) =>
					r.trigger.family === "event"
						? r.trigger.event === sessionEvents.messageRespond
							? 0
							: 1
						: r.trigger.family === "action"
							? 2
							: 3
				)
			)
		const ordered = [...byPipeline].sort((a, b) => rank(a[1]) - rank(b[1]))
		for (const [slug, regs] of ordered) {
			// Of the pipelines registered on Turn order asked, only the option that runs draws a card (TC3); an unchosen option keeps its stored values (TN2). One that also answers another event keeps its card.
			if (
				turnOrder &&
				slug !== turnOrder.running?.pipeline &&
				regs.every((r) => r.trigger.family === "event" && r.trigger.event === turnOrder.event)
			)
				continue
			try {
				const g = await pipelineGroup(db, session, viewer, { slug, regs }, located)
				if (g) groups.push(g)
			} catch (err) {
				console.warn(`[settingsForm] '${slug}' offers no settings: ${(err as Error).message}`)
			}
		}
		const routines = await routinesGroup(db, session, viewer, resolved, names, located)
		if (routines) groups.push(routines)
	}
	return {
		form: {
			sessionId,
			viewer: viewer.isAdmin ? "admin" : "owner",
			groups,
			...(speechEnvoys.length ? { speechEnvoys } : {}),
			...(speechNarrator ? { speechNarrator } : {}),
			...(readAloudAbsent ? { readAloudAbsent } : {})
		},
		located
	}
}

/**
 * What the narrator gets when the session's override is blank: the speaking
 * loadout's default voice, else its first usable entry. Present whenever the
 * narrator voice field is shown (editable or not); `loadoutName` only for
 * administrators — members never see loadouts.
 */
async function narratorLine(
	db: Db,
	located: Map<string, Located>,
	viewer: SettingsViewer
): Promise<{ voiceName: string | null; loadoutName?: string } | null> {
	if (!located.has(addressId({ kind: "genre", key: SPEECH_FIELD_KEYS.narratorVoice }))) return null
	const { speakingLoadout, loadoutVoiceRows } = await import("$lib/server/speech/voicebank")
	const loadout = await speakingLoadout(db)
	if (!loadout) return { voiceName: null }
	const rows = await loadoutVoiceRows(db, loadout.loadoutId)
	const usable = rows.filter((r) => r.enabled)
	const chosen = usable.find((r) => r.id === loadout.defaultVoiceId) ?? usable[0] ?? null
	return { voiceName: chosen?.name ?? null, ...(viewer.isAdmin ? { loadoutName: loadout.name } : {}) }
}

/** Every field of a form — each group's, and each routine's. */
export const formFields = (form: Form): Field[] =>
	form.groups.flatMap((g) => [
		...g.fields,
		...(g.routines ?? []).flatMap((r) => r.fields),
		...(g.routineGroups ?? []).flatMap((r) => r.fields)
	])

/** **The session's settings form**, derived for the asker (see the module note). */
export async function settingsForm(db: Db, sessionId: number, viewer: SettingsViewer): Promise<Form> {
	return (await build(db, sessionId, viewer)).form
}

/** The internal build — the form and what each editable field writes (the step-settings projection reads it). */
export const settingsFormBuild = build

/**
 * **Change one setting** — the address must be one the asker's form shows
 * and lets them change; the value one its control takes. `null`, or the
 * value it inherits, resets it (reset-is-delete). Refuses in a sentence
 * (`SettingRefusal`). Returns what moved, for the caller's event.
 */
export async function updateSetting(
	db: Db,
	sessionId: number,
	viewer: SettingsViewer,
	address: Address,
	value: unknown
): Promise<{ changes: "genreFields" | "registrations" | "rigour" | "turnOrderOption" | "idleRun" }> {
	if (!address || typeof address !== "object" || !["genre", "pipeline", "routine", "turnOrderOption", "routineGroup", "idleRun"].includes((address as { kind?: string }).kind ?? ""))
		throw new SettingRefusal("That is not a setting. Nothing was saved.")
	const { form, located } = await build(db, sessionId, viewer)
	if (form.error) throw new SettingRefusal(form.error)
	const id = addressId(address)
	const at = located.get(id)
	if (!at) {
		// 🚧 The envoy family: a slug the genre does not declare is said so.
		const envoyKey = address.kind === "genre" ? parseSpeechEnvoyFieldKey(address.key) : null
		if (envoyKey && located.has(addressId({ kind: "genre", key: SPEECH_FIELD_KEYS.narratorVoice })))
			throw new SettingRefusal(`No envoy named "${envoyKey.envoySlug}" speaks in this session. Nothing was saved.`)
		const shown = formFields(form).find((f) => f.id === id)
		if (shown && !shown.editable && !shown.showIfUnmet) throw new SettingRefusal(`${shown.label}: ${shown.readOnlyReason ?? "it cannot be changed here."} Nothing was saved.`)
		const { promptSlotNames } = await import("$lib/server/pipelines/entities/prompts")
		const promptSlot = address.kind === "pipeline" && (await promptSlotNames(db)).includes(address.slot)
		throw new SettingRefusal(
			address.kind === "pipeline" && !promptSlot && (MODEL_SLOTS.has(address.slot) || isModelPlumbing(address.slot) || isModelPlumbing(address.path))
				? "What a step runs on — its connection, sampling, loadout and templates — is an administrator's, in the pipeline's own settings. Nothing was saved."
				: "That is not a setting this session offers you here. Nothing was saved."
		)
	}
	// Turn order's own door judges the key against the options the session offers, in its own sentence.
	const checked =
		value === null || value === undefined
			? null
			: at.field.address.kind === "turnOrderOption"
				? typeof value === "string"
					? value
					: (() => {
							throw new SettingRefusal("That turn order is not offered in this session. Nothing was saved.")
						})()
				: checkedValue(at.field, value)
	if (at.check) {
		const refused = await at.check(db, checked)
		if (refused) throw new SettingRefusal(`${refused} Nothing was saved.`)
	}
	await at.write(db, checked)
	return { changes: at.changes ?? "registrations" }
}
