/**
 * 🚧 **Cadence evaluation** (PLAN-layering D2, D7, R5, R9, R15–R21; lane 6,
 * 2026-10-20) — at a session moment, which of the session's routine groups
 * come due.
 *
 * The unit is a **group firing** (RG2): a declared routine group, or a
 * routine with none — a group of one. One cadence counter per (session,
 * group) decides when it is due, and one queue entry carries the whole
 * firing. A group's `when` decides the whole firing. A member that is Off is
 * skipped inside it and the group keeps step; a group of Off members is not
 * evaluated. A group never wakes itself: a moment one of its members' writes
 * caused wakes none of it.
 *
 * The host evaluates cadences only at moments: every session event (each
 * routine whose cadence wakes on `event`, and the moments five of them are —
 * turn ended, round ended, scene opened, scene closed, story clock moved),
 * a published value moving (`value-changed`, read only when a routine
 * listens for one) and the 5-minute system tick. A cadence that does not
 * wake on the moment is never asked; one that is not due costs nothing past
 * the session's cached registrations (its state rides on them).
 *
 *  · **Core's cadences** are evaluated natively (`cadenceDue`); a
 *    **plugin's** by its script, kind `core:script:cadence/due@1`, in the
 *    sandbox — a verdict and its state, no data out (R9) — and never when
 *    the scripts kill switch is off.
 *  · **Off** routines are not evaluated (R37): an Off routine keeps no time.
 *    A group with no member that is on keeps none either.
 *  · **System-clock** cadences wait for the session's first interaction
 *    since the process started (R21) and sleep while a cap paused them (R11).
 *  · **Not recursive** (R19): a routine never wakes itself, and a moment a
 *    routine's own write caused wakes other routines one level deep only —
 *    the reckoning moving the clock wakes a Timeline Cron, whose own writes
 *    wake nothing.
 *  · A `when` (R31) is asked once the cadence is due; when it does not hold
 *    nothing fires, the cadence state is kept and one inspector line says so
 *    for the whole firing.
 *  · A Timeline Cron or story-clock Schedule skipped because the clock
 *    jumped past its ceiling leaves one inspector line per group (R19).
 *  · A session with no declared group reads no routine groups.
 */
import { v4 as uuidv4 } from "uuid"
import { eq } from "drizzle-orm"
import {
	cadenceClock,
	cadenceDue,
	cadenceMomentKinds,
	cadenceOptionsOf,
	getCadence,
	sessionEvents as sdkSessionEvents,
	storyTimeText,
	type CadenceDef,
	type CadenceMoment,
	type CadenceRef,
	type CadenceState,
	type CadenceVerdict,
	type ConditionDecl,
	type EffectiveRegistration,
	type RoutineCause,
	type RoutineCaps,
	type StoryTime
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import { MAIN_STORY_LANE } from "$lib/server/channels/storyChannels"
import type { SessionIo } from "$lib/server/pipelines/runtime/liveRow"
import { groupSettingsOf, type SessionRegistrations, type SessionRoutineGroups } from "$lib/server/pipelines/registrations/resolve"
import {
	cadenceStateOf,
	groupCadenceStateOf,
	saveCadenceState,
	saveGroupCadenceState
} from "$lib/server/pipelines/routines/state"
import { routinesEnabled, type RoutineRunFact } from "$lib/server/pipelines/routines/runs"
import { isResumed, pauseOf } from "$lib/server/pipelines/routines/interaction"

/** The five session moments that are events (lane 1). */
export const MOMENT_EVENTS: ReadonlySet<string> = new Set([
	sdkSessionEvents.turnEnded,
	sdkSessionEvents.roundEnded,
	sdkSessionEvents.sceneOpened,
	sdkSessionEvents.sceneClosed,
	sdkSessionEvents.storyClockMoved
])

/** What one evaluation hands each firing besides its moment. */
export interface MomentContext {
	at: number
	/** The turn, round or scene the moment is. */
	firedAt?: { turn?: number; round?: number; sceneId?: number }
	io?: SessionIo
	/** The routine run whose own write caused the moment, when one did (R19). */
	fromRoutine?: RoutineRunFact
}

/** An effective registration of the routine family. */
export type RoutineRegistration = EffectiveRegistration & { trigger: { family: "routine"; cadence: CadenceRef } }

/** What fires together (RG2): a declared routine group, or a routine with none (a group of one). */
export interface RoutineUnit {
	/** The routine group's key; a group of one: the routine's registration key. */
	key: string
	/** A declared group keeps its cadence state on its session row; a group of one on the routine's own row. */
	declared: boolean
	cadence: CadenceRef
	when?: ConditionDecl
	allowStacking: boolean
	caps?: RoutineCaps
	label?: unknown
	/** Every routine of the group, Off ones too, in `order` then key. */
	members: RoutineRegistration[]
}

/**
 * The firing units of a session's routines, in the resolver's order. A
 * routine naming an effective group joins that group's unit, created at its
 * first member's position; any other routine is a unit of one.
 */
export function routineUnitsOf(
	effective: readonly EffectiveRegistration[],
	groups: SessionRoutineGroups["groups"] | null | undefined
): RoutineUnit[] {
	const units: RoutineUnit[] = []
	const declared = new Map<string, RoutineUnit>()
	const decls = new Map((groups ?? []).map((g) => [g.key, g]))
	for (const r of effective) {
		if (r.trigger.family !== "routine") continue
		const reg = r as RoutineRegistration
		const g = r.group !== undefined ? decls.get(r.group) : undefined
		if (!g) {
			units.push({
				key: reg.key,
				declared: false,
				cadence: reg.trigger.cadence,
				...(reg.when ? { when: reg.when as ConditionDecl } : {}),
				allowStacking: reg.allowStacking === true,
				...(reg.caps ? { caps: reg.caps } : {}),
				...(reg.label !== undefined ? { label: reg.label } : {}),
				members: [reg]
			})
			continue
		}
		let unit = declared.get(g.key)
		if (!unit) {
			unit = { key: g.key, declared: true, cadence: g.cadence, allowStacking: false, label: g.label, members: [] }
			declared.set(g.key, unit)
			units.push(unit)
		}
		unit.members.push(reg)
	}
	for (const unit of declared.values()) {
		const g = decls.get(unit.key)!
		const s = groupSettingsOf(g, unit.members)
		unit.allowStacking = s.allowStacking
		if (s.when) unit.when = s.when
		if (s.caps) unit.caps = s.caps
	}
	return units
}

/** The units a moment could wake: one member at least that is not Off, none of them the routine whose write caused it. */
export function wakeableUnits(
	units: readonly RoutineUnit[],
	fromRoutine?: Pick<RoutineRunFact, "registrationKey">
): RoutineUnit[] {
	return units.filter(
		(u) =>
			u.members.some((m) => (m.mode ?? "full") !== "off") &&
			!u.members.some((m) => m.key === fromRoutine?.registrationKey)
	)
}

/** The moment kinds a set of units (or of routine registrations) wakes on. */
export function wakesOf(
	units: ReadonlyArray<{ cadence: CadenceRef } | EffectiveRegistration>
): Set<string> {
	const out = new Set<string>()
	for (const u of units) {
		const ref = "cadence" in u ? u.cadence : u.trigger.family === "routine" ? u.trigger.cadence : undefined
		if (ref) for (const k of cadenceMomentKinds(getCadence(ref.id))) out.add(k)
	}
	return out
}

/** The session's declared groups; null — nothing read — unless some routine names one. */
export async function declaredGroupsOf(
	db: Db,
	resolved: Pick<SessionRegistrations, "effective" | "sessionId" | "genreId" | "presetId">
): Promise<SessionRoutineGroups | null> {
	if (!resolved.effective.some((r) => r.trigger.family === "routine" && r.group !== undefined)) return null
	const { sessionRoutineGroups } = await import("$lib/server/pipelines/registrations/resolve")
	return await sessionRoutineGroups(db, resolved.sessionId, {
		genreId: resolved.genreId,
		presetId: resolved.presetId
	})
}

/** A participant reference, when a value is one. */
const refOf = (v: unknown): string | undefined => (typeof v === "string" && v.includes(":") ? v : undefined)

/** What a moment carries, as the routine inlet's `cause` (R9) — the moment's own facts, nothing more. */
export function causeOf(moment: CadenceMoment, ctx: { at: number; event?: string; payload?: unknown }): RoutineCause {
	const p = (ctx.payload && typeof ctx.payload === "object" ? ctx.payload : {}) as Record<string, unknown>
	const base: RoutineCause = {
		moment: moment.kind,
		at: ctx.at,
		...(ctx.event ? { event: ctx.event } : {}),
		...(ctx.payload !== undefined ? { payload: ctx.payload } : {})
	}
	if (typeof p.messageId === "number") base.messageId = p.messageId
	if (p.speaker === null || typeof p.speaker === "string") base.speaker = p.speaker as string | null
	if (moment.kind === "turn-ended" || moment.kind === "round-ended") {
		// R51, R52: the turn's lane, number, round and who spoke.
		if (typeof p.lane === "string") base.lane = p.lane
		if (typeof p.turn === "number") base.turn = p.turn
		if (typeof p.round === "number") base.round = p.round
		if (p.turnsBy && typeof p.turnsBy === "object") base.turnsBy = { ...(p.turnsBy as Record<string, number>) }
		if (Array.isArray(p.speakers)) base.speakers = p.speakers.filter((x): x is string => typeof x === "string")
	}
	if (typeof p.sceneId === "number") base.sceneId = p.sceneId
	const castMember = refOf(p.ref)
	if (castMember) base.castMember = castMember
	if (typeof p.subject === "string") base.subject = p.subject
	if (typeof p.actor === "string") base.actor = p.actor
	if (typeof p.userId === "number") base.user = `user:${p.userId}`
	if (typeof p.slot === "string") base.slot = p.slot
	switch (moment.kind) {
		case "story-clock-moved":
			base.clock = { from: moment.from, to: moment.to }
			break
		case "scene-opened":
		case "scene-closed":
			if (moment.sceneId != null) base.sceneId = moment.sceneId
			break
		case "system-tick":
			base.scheduledFor = moment.at
			break
	}
	return base
}

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? {}) === JSON.stringify(b ?? {})

/**
 * A plugin's cadence, by its script (`core:script:cadence/due@1`): a verdict
 * and its state, no data out. Never due when scripts are switched off.
 */
export async function scriptVerdict(
	db: Db,
	def: CadenceDef,
	options: Readonly<Record<string, unknown>>,
	moment: CadenceMoment,
	state: CadenceState,
	seedLabel: string,
	/** 🚧 The session's turn facts (R51, R52) — `session.turn` · `round` · `lastSpeaker` · `turnsBy`. */
	session?: Readonly<Record<string, unknown>>
): Promise<CadenceVerdict> {
	const source = typeof def.evaluate === "object" ? def.evaluate.script : ""
	const { scriptsEnabledFor } = await import("$lib/server/pipelines/scripts/chains")
	if (!(await scriptsEnabledFor(db))) return { due: false, state, reason: "scripts are switched off on this pub" }
	const { runScriptSource } = await import("$lib/server/pipelines/scripts/host")
	const at = "at" in moment && typeof moment.at === "number" ? moment.at : Date.now()
	const r = await runScriptSource({
		source,
		vars: {
			moment: JSON.parse(JSON.stringify(moment)),
			options: { ...options },
			state: { ...state },
			session: JSON.parse(JSON.stringify(session ?? {}))
		},
		seedLabel,
		nowMs: at
	})
	if (!r.ok) {
		console.warn(`[routines] the cadence script of ${def.id} failed: ${r.reason}`)
		return { due: false, state, reason: `its script failed: ${r.reason}` }
	}
	const v = r.value
	if (typeof v === "boolean") return { due: v, state }
	if (v && typeof v === "object") {
		const o = v as { due?: unknown; state?: unknown }
		const next = o.state && typeof o.state === "object" ? (o.state as CadenceState) : state
		return o.due === true ? { due: true, state: next } : { due: false, state: next, reason: "its script said not yet" }
	}
	return { due: false, state, reason: "its script said nothing" }
}

/** A group's label in English, when it has one. */
export const labelNameOf = (v: unknown): string | undefined => {
	const text = typeof v === "string" ? v : (v as { en?: unknown } | null | undefined)?.en
	return typeof text === "string" && text.trim() ? text : undefined
}

/** "from 412-03-05 22:30 to 412-03-08 09:00" — what a jump says beside its ceiling. */
const jumpWords = (from: StoryTime, to: StoryTime) => {
	try {
		return ` (from ${storyTimeText(from)} to ${storyTimeText(to)})`
	} catch {
		return ""
	}
}

/**
 * Evaluate `moments`, in order, against the session's routines; queue every
 * firing that comes due (`routineQueue.fire`, which applies Allow stacking),
 * keep each cadence's new state, and say a jump-ceiling skip. Returns the
 * keys it queued. Never throws.
 */
export async function evaluateMoments(
	db: Db,
	sessionId: number,
	moments: ReadonlyArray<{ moment: CadenceMoment; event?: string; payload?: unknown }>,
	ctx: MomentContext,
	resolved?: Awaited<ReturnType<typeof import("$lib/server/pipelines/registrations/resolve").effectiveRegistrations>>,
	/** The session's declared groups, when the caller holds them; undefined: read them when a routine names one. */
	groups?: SessionRoutineGroups | null
): Promise<string[]> {
	const queued: string[] = []
	if (!routinesEnabled() || !moments.length) return queued
	if (ctx.fromRoutine && ctx.fromRoutine.depth >= 1) return queued
	try {
		// 🚧 pr-6 R-k: an archived session is read-only — nothing wakes.
		const { sessionArchivedRefusal } = await import("$lib/server/sessions/archive")
		if (await sessionArchivedRefusal(db, sessionId)) return queued
		const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const regs = resolved === undefined ? await effectiveRegistrations(db, sessionId) : resolved
		if (!regs) return queued
		const declared = groups === undefined ? await declaredGroupsOf(db, regs) : groups
		const wakeable = wakeableUnits(routineUnitsOf(regs.effective, declared?.groups), ctx.fromRoutine)
		if (!wakeable.length) return queued
		// 🚧 R56: a routine whose pipeline needs a model nothing here serves is
		// disabled — not evaluated, as if Off — never a run that fails.
		const { unservedPipelines } = await import("$lib/server/pipelines/registrations/unserved")
		const unserved = await unservedPipelines(db, wakeable.flatMap((u) => u.members.map((m) => m.pipeline)))
		const units = wakeable
			.map((u) => ({ ...u, members: u.members.filter((m) => !unserved.has(m.pipeline)) }))
			.filter((u) => u.members.some((m) => (m.mode ?? "full") !== "off"))
		if (!units.length) return queued
		const { routineQueue, routineLine } = await import("$lib/server/pipelines/routines/run")
		let sessionFacts: Readonly<Record<string, unknown>> | undefined
		let values: unknown
		for (const { moment, event, payload } of moments) {
			for (const unit of units) {
				const ref = unit.cadence
				const def = getCadence(ref.id)
				if (!def || !cadenceMomentKinds(def).includes(moment.kind)) continue
				if (cadenceClock(ref) === "system") {
					// R21: after a restart, nothing on the system clock until someone plays.
					if (!isResumed(sessionId)) continue
					// R11: a cap paused it until the next interaction.
					if (pauseOf(sessionId, unit.key)) continue
				}
				// Every line about the whole firing, and its queue entry, go under the first member that is on.
				const first = unit.members.find((m) => (m.mode ?? "full") !== "off")!
				const name = unit.declared ? labelNameOf(unit.label) : undefined
				const state = unit.declared
					? await groupCadenceStateOf(db, sessionId, unit.key, ref, declared?.rows)
					: await cadenceStateOf(db, sessionId, unit.key, ref, regs.rows.session)
				const verdict =
					def.evaluate === "host"
						? cadenceDue(ref, moment, state)
						: await scriptVerdict(
								db,
								def,
								cadenceOptionsOf(ref),
								moment,
								state,
								`cadence:${sessionId}:${unit.key}`,
								(sessionFacts ??= await sessionTurnFacts(db, sessionId))
							)
				// A `when` (R31) is asked as the event path asks it, over the
				// session's published values, once a cadence says it is due: once for
				// the whole firing. A firing whose `when` fails fires nothing and
				// keeps the cadence state it had: it is due again at the next moment
				// it wakes on.
				if (verdict.due && unit.when) {
					const { whenHolds } = await import("$lib/server/pipelines/registrations/resolve")
					const { publishedValues } = await import("$lib/server/pipelines/entities/publishedValues")
					const held = await whenHolds(
						db,
						sessionId,
						[{ ...first, when: unit.when }],
						(values ??= await publishedValues(db, sessionId))
					)
					if (!held.run.length) {
						await routineLine(db, {
							firing: { sessionId, registrationKey: first.key, pipeline: first.pipeline },
							reason: "Skipped: its `when` condition does not hold now",
							peopleSentence: "Skipped: its condition does not hold now.",
							kind: "skipped",
							...(name ? { name } : {})
						})
						continue
					}
				}
				if (!same(verdict.state, state)) {
					if (unit.declared) await saveGroupCadenceState(db, sessionId, unit.key, verdict.state)
					else await saveCadenceState(db, sessionId, unit.key, verdict.state)
				}
				if (!verdict.due) {
					if (verdict.reason?.startsWith("Skipped:") && moment.kind === "story-clock-moved")
						await routineLine(db, {
							firing: { sessionId, registrationKey: first.key, pipeline: first.pipeline },
							reason: `${verdict.reason}${jumpWords(moment.from, moment.to)}`,
							kind: "skipped",
							forPeople: true,
							...(name ? { name } : {})
						})
					continue
				}
				const outcome = await routineQueue.fire(
					{
						id: uuidv4(),
						db,
						sessionId,
						registrationKey: first.key,
						pipeline: first.pipeline,
						cause: causeOf(moment, { at: ctx.at, event, payload }),
						firedAt: { ...(ctx.firedAt ?? {}) },
						depth: ctx.fromRoutine ? ctx.fromRoutine.depth + 1 : 0,
						...(cadenceClock(unit.cadence) === "system" || ctx.fromRoutine?.startedByTick ? { startedByTick: true as const } : {}),
						...(ctx.io ? { io: ctx.io } : {}),
						queuedAt: Date.now(),
						...(unit.declared
							? {
									group: {
										key: unit.key,
										members: unit.members.map((m) => ({ registrationKey: m.key, pipeline: m.pipeline }))
									}
								}
							: {})
					},
					{ allowStacking: unit.allowStacking }
				)
				if (outcome.queued) queued.push(unit.key)
			}
		}
	} catch (err) {
		console.warn(`[routines] the cadences of session ${sessionId} were not evaluated:`, err)
	}
	return queued
}

/** 🚧 The session's turn facts a cadence script reads (`session.turn` · `round` · `lastSpeaker` · `turnsBy`). */
async function sessionTurnFacts(db: Db, sessionId: number): Promise<Record<string, unknown>> {
	const { publishedTurns } = await import("$lib/server/pipelines/routines/turnTally")
	try {
		const [s] = await db
			.select({ turnTally: schema.sessions.turnTally })
			.from(schema.sessions)
			.where(eq(schema.sessions.id, sessionId))
			.limit(1)
		return publishedTurns(s ?? null)
	} catch {
		// Never the reason a cadence is not judged: the script sees no turn facts.
		return publishedTurns(null)
	}
}

/** The calendar of a session's book, for a story-clock moment. Null for a free-form book or none. */
async function calendarOf(db: Db, sessionId: number) {
	const [s] = await db
		.select({ lorebookId: schema.sessions.lorebookId })
		.from(schema.sessions)
		.where(eq(schema.sessions.id, sessionId))
		.limit(1)
	if (!s?.lorebookId) return null
	const { bookCalendarOf } = await import("$lib/server/state/storyTime")
	return await bookCalendarOf(db, s.lorebookId)
}

/**
 * **A session event, as moments** — called by the emitter for every event
 * once its dispatch has run, on the session's event chain. The event itself
 * (`event`, for `onEvent` cadences), the moment it is when it is one of the
 * five, and a `value-changed` moment when a routine listens for one. Never
 * throws.
 */
export async function onSessionEvent(
	db: Db,
	ev: {
		sessionId: number
		event: string
		payload: unknown
		at: number
		io?: SessionIo
		fromRoutine?: RoutineRunFact
	}
): Promise<string[]> {
	if (!routinesEnabled()) return []
	if (ev.event === sdkSessionEvents.turnOrderChanged) return []
	if (ev.fromRoutine && ev.fromRoutine.depth >= 1) return []
	// 🚧 Back and Forward (RF fix 5) raise one `message-hidden` so the turn
	// order recomputes; no routine runs on either — not even an `onEvent`
	// cadence listening for every event.
	if ((ev.payload as { rewind?: unknown } | null)?.rewind !== undefined) return []
	try {
		const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
		const resolved = await effectiveRegistrations(db, ev.sessionId)
		if (!resolved) return []
		const groups = await declaredGroupsOf(db, resolved)
		const wakes = wakesOf(wakeableUnits(routineUnitsOf(resolved.effective, groups?.groups), ev.fromRoutine))
		if (!wakes.size) return []
		const p = (ev.payload && typeof ev.payload === "object" ? ev.payload : {}) as Record<string, unknown>
		const moments: Array<{ moment: CadenceMoment; event?: string; payload?: unknown }> = []
		const of = (moment: CadenceMoment) => moments.push({ moment, event: ev.event, payload: ev.payload })
		// R51: every lane's lines are turns, but core's turn and round
		// cadences count the main story lane; another lane's turn (a further
		// story channel's too) reaches a routine only through an `onEvent`
		// cadence (the `event` moment below).
		const storyLane = p.lane === undefined || p.lane === MAIN_STORY_LANE
		switch (ev.event) {
			case sdkSessionEvents.turnEnded:
				if (wakes.has("turn-ended") && storyLane && typeof p.turn === "number")
					of({
						kind: "turn-ended",
						turn: p.turn,
						...(typeof p.speaker === "string" ? { speaker: p.speaker } : p.speaker === null ? { speaker: "narrator" } : {}),
						...(typeof p.lane === "string" ? { lane: p.lane } : {}),
						...(typeof p.round === "number" ? { round: p.round } : {}),
						...(p.turnsBy && typeof p.turnsBy === "object" ? { turnsBy: p.turnsBy as Record<string, number> } : {})
					})
				break
			case sdkSessionEvents.roundEnded:
				if (wakes.has("round-ended") && storyLane)
					of({
						kind: "round-ended",
						round: typeof p.round === "number" ? p.round : 0,
						...(Array.isArray(p.speakers) ? { speakers: p.speakers as string[] } : {}),
						...(typeof p.lane === "string" ? { lane: p.lane } : {})
					})
				break
			case sdkSessionEvents.sceneOpened:
				if (wakes.has("scene-opened"))
					of({ kind: "scene-opened", ...(typeof p.sceneId === "number" ? { sceneId: p.sceneId } : {}) })
				break
			case sdkSessionEvents.sceneClosed:
				if (wakes.has("scene-closed"))
					of({ kind: "scene-closed", ...(typeof p.sceneId === "number" ? { sceneId: p.sceneId } : {}) })
				break
			case sdkSessionEvents.storyClockMoved: {
				const clock = p.clock as { from?: StoryTime; to?: StoryTime } | undefined
				if (wakes.has("story-clock-moved") && clock?.from && clock?.to)
					of({
						kind: "story-clock-moved",
						from: clock.from,
						to: clock.to,
						calendar: await calendarOf(db, ev.sessionId)
					})
				break
			}
		}
		if (wakes.has("event")) of({ kind: "event", event: ev.event, payload: ev.payload })
		if (wakes.has("value-changed") && !MOMENT_EVENTS.has(ev.event)) {
			const { publishedValues } = await import("$lib/server/pipelines/entities/publishedValues")
			of({ kind: "value-changed", values: await publishedValues(db, ev.sessionId) })
		}
		return await evaluateMoments(
			db,
			ev.sessionId,
			moments,
			{
				at: ev.at,
				firedAt: {
					...(typeof p.turn === "number" ? { turn: p.turn } : {}),
					...(typeof p.round === "number" ? { round: p.round } : {}),
					...(typeof p.sceneId === "number" ? { sceneId: p.sceneId } : {})
				},
				...(ev.io ? { io: ev.io } : {}),
				...(ev.fromRoutine ? { fromRoutine: ev.fromRoutine } : {})
			},
			resolved,
			groups
		)
	} catch (err) {
		console.warn(`[routines] ${ev.event} in session ${ev.sessionId} was not evaluated:`, err)
		return []
	}
}
