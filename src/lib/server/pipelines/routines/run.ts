/**
 * 🚧 **A routine's run** (PLAN-layering D7, R9, R11, R13, R25, R37, A14; lane
 * 6, 2026-10-20) — what the routine queue does with a firing, and the one
 * queue every session's firings go through.
 *
 * A routine run is a run like any other — `runSpec`, the ordinary world,
 * host, receipt — with four things of its own:
 *
 *  · **Its input is the routine inlet's** (`core:inlet/routine@1`, R9):
 *    the session (scope and settings), `routine` — where it resides: the
 *    registration, the preset, the cadence and its options, the mode, the
 *    turn / round / scene it fired on — `cause`, what the moment carried, the
 *    same moment's entities one port each, and `ruleset`, the rules the
 *    session plays. Nothing opinionated.
 *  · **It acts with the session owner's authority** (R25, A14), within the
 *    session, under its package's grants: the run's user is the owner, and
 *    its receipt says "routine ‹name›, for ‹owner›" (`meta.routine`).
 *  · **Its mode** (R37): Off skips; Review and Full run, and the pipeline
 *    reads the mode off `routine` (the reckoning proposes on Review, applies
 *    on Full). A pipeline that never reads its mode is held at the review
 *    gate on Review — each write it would make waits for the owner — so
 *    Review never applies anything.
 *  · **It records its family** (LS2): `pipeline_runs.trigger_family =
 *    'routine'` with its registration key; the run registry knows it as kind
 *    `routine`, which never makes the session "generating". What it moved of
 *    the session's state is announced at its end (`state:changed`), as a
 *    reply's and an action's are.
 *
 * A routine run shows as running (`sessions:runStatus`, with its name) from
 * its start, and stops showing at its end. A run
 * that parks at review keeps showing — as waiting for review (`parked`) — until
 * its end frame; the session list's row status is never touched.
 *
 * A system-clock firing checks the run limit (R11, RG2) as it starts, once for
 * the whole group, and counts as one run in a row, once however many members
 * run. A group's members run one after another, or, in a group that runs
 * them side by side, all at once, their writes landing in declared order
 * (`writeAfter`). A run that parks at a review gate frees the queue: the
 * next routine does not wait on a person.
 */
import { v4 as uuidv4 } from "uuid"
import { eq } from "drizzle-orm"
import {
	cadenceClock,
	inletPortsRead,
	minAgeOf,
	type CadenceRef,
	type EffectiveRegistration,
	type RoutineCaps,
	type Receipt,
	type RoutineFiring,
	type RoutineLogEntryV1,
	type StatusText
} from "@serene-pub/sdk"
import * as schema from "$lib/server/db/schema"
import * as runRegistry from "$lib/server/pipelines/runtime/runRegistry"
import { keyedLockHeld } from "$lib/server/utils/sessionGenerationLock"
import { saveReceipt } from "$lib/server/pipelines/runtime/receipts"
import {
	addSettleProbe,
	sessionEventsIdle,
	sessionEventsPending
} from "$lib/server/pipelines/runtime/sessionEvents"
import { RoutineQueue, type RoutineFiringEntry } from "$lib/server/pipelines/routines/queue"
import { labelNameOf, type RoutineRegistration } from "$lib/server/pipelines/routines/evaluate"
import {
	forgetRoutineRun,
	noteRoutineRun,
	routineRunOf,
	type RoutineRunFact
} from "$lib/server/pipelines/routines/runs"
import type { RunStatusFrame } from "$lib/server/pipelines/runtime/runStatus"
import type { SessionIo } from "$lib/server/pipelines/runtime/liveRow"
import { RUN_WORKING_WORDS } from "$lib/shared/sessions/runsInProgress"
import {
	forgetRunIo,
	noteRunIo,
	runFrameFacts
} from "$lib/server/pipelines/runtime/runsInProgress"
import {
	capsOf,
	capsPause,
	countSystemClockRun,
	KEEP_RUNNING_OFF,
	liftPause,
	pause,
	sessionCapsFacts
} from "$lib/server/pipelines/routines/interaction"
import { sessionHeldOpen, settleHeldOpen } from "$lib/server/sessions/heldOpen"

/** The families a routine waits on (R13, worded by family — LS2). */
const WAITS_ON: ReadonlySet<string> = new Set(["action", "event"])

/** How long a routine waiting on a run or a lock looks again. */
export const QUIET_POLL_MS = 200

/**
 * Is an action or event run of this session pending or running (R13)? The
 * run registry (a reply, an action, a child a run dispatched), the
 * session's event chain (what a write set off, still to run) and its
 * generation lock (a turn being fired).
 */
export function sessionBusyForRoutines(sessionId: number): boolean {
	if (runRegistry.sessionRunsOf(sessionId, WAITS_ON).length) return true
	if (keyedLockHeld("generation", sessionId)) return true
	return sessionEventsPending(sessionId)
}

const beat = (ms: number) =>
	new Promise<void>((resolve) => {
		const t = setTimeout(resolve, ms)
		;(t as { unref?: () => void }).unref?.()
	})

/**
 * The routine queue's wait while its session is busy (2026-10-30): it always
 * yields to the event loop, because a wait that settled in a microtask let the
 * drain loop spin while a run held the session busy with an empty event chain,
 * so timers and I/O never ran and the heap grew until the process died.
 *
 * Nothing on the event chain: the beat alone. Something on it: the chain going
 * idle or the beat, whichever comes first. When the chain wins, the beat's
 * timer is cleared and the wait still ends on a macrotask (`setImmediate`);
 * when the beat wins, the idle promise settles later unheard
 * (`sessionEventsIdle` registers no listener, only a reaction on the chain's
 * own promise, released when the chain ends).
 */
export function waitQuietForRoutines(
	sessionId: number,
	ms: number = QUIET_POLL_MS
): Promise<void> {
	if (!sessionEventsPending(sessionId)) return beat(ms)
	return new Promise<void>((resolve) => {
		let done = false
		const finish = () => {
			if (done) return
			done = true
			clearTimeout(timer)
			resolve()
		}
		const timer = setTimeout(finish, ms)
		;(timer as { unref?: () => void }).unref?.()
		void sessionEventsIdle(sessionId).then(
			() => setImmediate(finish),
			() => setImmediate(finish)
		)
	})
}

/** The one queue, per process (on `globalThis`, as the event queues are). */
const QUEUE_KEY = Symbol.for("serene-pub.routineQueue")
export const routineQueue: RoutineQueue = ((globalThis as Record<symbol, unknown>)[QUEUE_KEY] ??= new RoutineQueue({
	busy: sessionBusyForRoutines,
	waitQuiet: (sessionId) => waitQuietForRoutines(sessionId),
	run: (f) => runRoutineFiring(f),
	refused: (f, reason) => routineLine(f.db as Db, { firing: f, reason, kind: "skipped", forPeople: true })
})) as RoutineQueue

// A settle (`settleSessionEvents`) waits for the routines a session's events
// set off, as it waits for the events — a test reads what the turn did.
addSettleProbe((sessionId) => routineQueue.settling(sessionId))

/** A routine run's own frame status: *working* (`RUN_WORKING_WORDS`); the name rides in `routine`. */
export function routineRunStatus(): StatusText {
	return { i18n: { en: RUN_WORKING_WORDS } }
}

async function sendRoutineFrame(io: SessionIo, sessionId: number, frame: () => Promise<RunStatusFrame>): Promise<void> {
	try {
		const { broadcastToSessionUsers } = await import("$lib/server/sockets/utils/broadcastHelpers")
		await broadcastToSessionUsers(io, sessionId, "sessions:runStatus", await frame())
	} catch {
		// A frame that did not go out is not the run's failure.
	}
}

/**
 * 🚧 Show a routine run as running at once; `clear()` stops showing it
 * (idempotent) and sends the end frame. Every frame carries the run's facts (`runFrameFacts`) as they
 * stand when it leaves. Never sets the registry status: the session list's row
 * status stays as it is.
 */
export function showRoutineRun(opts: {
	io?: SessionIo
	db: Db
	sessionId: number
	runId: string
	name: string
	fact: RoutineRunFact
}): { clear(): void } {
	const { io, db, sessionId, runId, name, fact } = opts
	// With nothing to send on, nothing is shown: a run marked as shown would
	// reach a page's first load and no end frame could ever clear it there.
	if (!io) return { clear() {} }
	/** The end frame leaves after the start frame, never before it. */
	let chain: Promise<void> = Promise.resolve()
	const send = (frame: () => Promise<RunStatusFrame>) => {
		chain = chain.then(() => sendRoutineFrame(io, sessionId, frame))
	}
	fact.shownAs = { name }
	send(async () => ({
		sessionId,
		runId,
		status: routineRunStatus(),
		kind: "routine",
		routine: { name },
		...(await runFrameFacts(db, runId))
	}))
	return {
		clear() {
			if (!fact.shownAs) return
			delete fact.shownAs
			// Read now, while the run is still registered: the frame leaves later.
			const facts = runFrameFacts(db, runId)
			send(async () => ({
				sessionId,
				runId,
				status: null,
				kind: "routine",
				routine: { name },
				...(await facts)
			}))
		}
	}
}

/** A registration's label: its own, else the pipeline's name, else its id. */
async function labelOf(db: Db, reg: EffectiveRegistration): Promise<string> {
	const own = reg.label as unknown
	if (typeof own === "string" && own.trim()) return own
	const en = (own as { en?: unknown } | null | undefined)?.en
	if (typeof en === "string" && en.trim()) return en
	try {
		const [row] = await db
			.select({ name: schema.pipelineSpecs.name })
			.from(schema.pipelineSpecs)
			.where(eq(schema.pipelineSpecs.slug, reg.pipeline))
			.limit(1)
		if (row?.name) return row.name
	} catch {
		// The id says it.
	}
	return reg.pipeline
}

/** The owner's name, as a receipt says it. */
async function ownerName(db: Db, userId: number): Promise<string> {
	try {
		const [u] = await db
			.select({ username: schema.users.username, displayName: schema.users.displayName })
			.from(schema.users)
			.where(eq(schema.users.id, userId))
			.limit(1)
		return u?.displayName?.trim() || u?.username || `user ${userId}`
	} catch {
		return `user ${userId}`
	}
}

/**
 * A routine that did not run, said where the inspector reads (R18, R19,
 * R11): one halted receipt on the routine's pipeline, no nodes — "Skipped:
 * already waiting", "Skipped: the clock jumped …", "Paused after 12 runs in
 * a row"; a `remarked` line is a sentence about a routine that is neither a
 * skip nor a failure. Never throws.
 */
export async function routineLine(
	db: Db,
	opts: {
		firing: Pick<RoutineFiringEntry, "sessionId" | "registrationKey" | "pipeline">
		reason: string
		kind: Extract<RoutineLogEntryV1["kind"], "skipped" | "paused" | "remarked">
		userId?: number | null
		/** The line's words are a sentence for the people in the session: stamped as `meta.peopleSentence`, read as written by everyone. */
		forPeople?: boolean
		/** A sentence for the people in the session, distinct from `reason` (the run record's technical text): stamped as `meta.peopleSentence`. */
		peopleSentence?: string
		/** The routine group's label, for a line about its whole firing: the log reads it as the line's name. */
		name?: string
		/** A record kept with the line: stamped as `meta.<key>` for each key given, beside the line's own keys (never replacing them). */
		meta?: Record<string, unknown>
	}
): Promise<void> {
	try {
		const { loadPublished } = await import("$lib/server/pipelines/boot/bootstrap")
		const doc = await loadPublished(db, opts.firing.pipeline)
		let userId = opts.userId ?? null
		if (userId == null) {
			const [s] = await db
				.select({ userId: schema.sessions.userId })
				.from(schema.sessions)
				.where(eq(schema.sessions.id, opts.firing.sessionId))
				.limit(1)
			userId = s?.userId ?? null
		}
		const now = Date.now()
		await saveReceipt(
			db,
			{
				runId: uuidv4(),
				specId: opts.firing.pipeline,
				specVersion: doc?.version ?? "0.0.0",
				schemaVersion: 1,
				seed: "",
				triggerSource: "schedule",
				triggerFamily: "routine",
				registrationKey: opts.firing.registrationKey,
				depth: 0,
				startedAt: now,
				endedAt: now,
				outcome: "halt",
				haltReason: opts.reason,
				meta: {
					...(opts.meta ?? {}),
					routine: {
						[opts.kind]: true,
						registrationKey: opts.firing.registrationKey,
						...(opts.name ? { name: opts.name } : {})
					},
					...(opts.forPeople
						? { peopleSentence: opts.reason }
						: opts.peopleSentence
							? { peopleSentence: opts.peopleSentence }
							: {})
				},
				nodes: [],
				emitted: [],
				consumption: { tokens: 0, nodeExecutions: 0 }
			} as Receipt,
			{ sessionId: opts.firing.sessionId, userId: userId ?? undefined, artifacts: [] }
		)
	} catch (err) {
		console.warn(`[routines] the line "${opts.reason}" for ${opts.firing.registrationKey} was not kept:`, err)
	}
}

/**
 * The run of one firing (R9, R25, R37) — to its end, or until it parks at a
 * review gate for the owner. A run that fails, is skipped or is stopped never
 * throws; a failure before a member's run starts (the pub cannot read what it
 * needs) does.
 */
export async function runRoutineFiring(f: RoutineFiringEntry): Promise<void> {
	const db = f.db as Db
	// 🚧 pr-6 R-k: an archived session is read-only — the firing is skipped, and says so.
	{
		const { sessionArchivedRefusal } = await import("$lib/server/sessions/archive")
		const archived = await sessionArchivedRefusal(db, f.sessionId)
		if (archived) {
			await routineLine(db, { firing: f, reason: archived, kind: "skipped", forPeople: true })
			return
		}
	}
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const resolved = await effectiveRegistrations(db, f.sessionId)
	const notRegistered = async (firing: Pick<RoutineFiringEntry, "sessionId" | "registrationKey" | "pipeline">) => {
		await routineLine(db, {
			firing,
			reason: "Skipped: the routine is no longer registered in this session",
			kind: "skipped",
			forPeople: true
		})
	}
	/** The unit the firing counts and is capped as (RG2): the group's key, cadence, caps and label. */
	let unit: { key: string; cadence: CadenceRef; caps?: RoutineCaps; name?: string; run?: "parallel" }
	/** The routines it runs, in order; a member the session does not register has no `reg`. */
	let members: Array<{ registrationKey: string; pipeline: string; reg?: RoutineRegistration }>
	if (!f.group) {
		const reg = resolved?.effective.find((r) => r.key === f.registrationKey && r.trigger.family === "routine") as
			| RoutineRegistration
			| undefined
		if (!resolved || !reg) {
			if (resolved) await notRegistered(f)
			return
		}
		// Off skips (R37) — Run now is refused at its door for an Off routine.
		if ((reg.mode ?? "full") === "off" && !f.runNow) return
		// A routine of a declared group, run by hand, is told the cadence that governs it.
		let cadence = reg.trigger.cadence
		if (reg.group !== undefined) {
			const { sessionRoutineGroups } = await import("$lib/server/pipelines/registrations/resolve")
			const groups = await sessionRoutineGroups(db, f.sessionId, { genreId: resolved.genreId, presetId: resolved.presetId })
			const g = groups?.groups.find((x) => x.key === reg.group)
			if (g) cadence = g.cadence
		}
		unit = { key: reg.key, cadence, ...(reg.caps ? { caps: reg.caps } : {}) }
		members = [{ registrationKey: f.registrationKey, pipeline: f.pipeline, reg }]
	} else {
		if (!resolved) return
		const { sessionRoutineGroups, groupSettingsOf } = await import("$lib/server/pipelines/registrations/resolve")
		const groups = await sessionRoutineGroups(db, f.sessionId, { genreId: resolved.genreId, presetId: resolved.presetId })
		const g = groups?.groups.find((x) => x.key === f.group!.key)
		if (!g) {
			await notRegistered(f)
			return
		}
		members = f.group.members.map((m) => ({
			...m,
			reg: resolved.effective.find((r) => r.key === m.registrationKey && r.trigger.family === "routine") as
				| RoutineRegistration
				| undefined
		}))
		// The group has one answer wherever it is asked: its full member list, not the entry's.
		const caps = groupSettingsOf(
			g,
			resolved.effective.filter((r) => r.trigger.family === "routine" && r.group === g.key) as RoutineRegistration[]
		).caps
		const label = labelNameOf(g.label)
		unit = {
			key: g.key,
			cadence: g.cadence,
			...(caps ? { caps } : {}),
			...(label ? { name: label } : {}),
			...(g.run === "parallel" ? { run: "parallel" as const } : {})
		}
	}

	const facts = await sessionCapsFacts(db, f.sessionId)
	if (facts.ownerId == null) return
	const owner = facts.ownerId
	const pausedAs = async (why: string) => {
		if (pause(f.sessionId, unit.key, why))
			await routineLine(db, {
				firing: f,
				reason: why,
				kind: "paused",
				userId: owner,
				forPeople: true,
				...(unit.name ? { name: unit.name } : {})
			})
	}
	// Keep running while nobody is playing, off: a tick-started firing runs only while
	// someone is playing it (the caps below still apply); with nobody here the
	// group pauses once, its own pause, and is lifted when someone is back.
	if (f.startedByTick && !f.runNow && facts.idleRunMinutes == null) {
		await settleHeldOpen(f.sessionId)
		if (sessionHeldOpen(f.sessionId)) liftPause(f.sessionId, unit.key, KEEP_RUNNING_OFF)
		else {
			await pausedAs(KEEP_RUNNING_OFF)
			return
		}
	}
	const keepRunning = { idleTimeoutMinutes: facts.idleRunMinutes }
	// The run limit is checked once and counts once per firing, however many members run.
	if (cadenceClock(unit.cadence) === "system" && !f.runNow) {
		const why = capsPause(
			Date.now(),
			{ lastInteractionAt: facts.lastInteractionAt, runsSinceInteraction: facts.groupRuns?.[unit.key] ?? 0 },
			capsOf(facts.system, facts.user, unit.caps, keepRunning)
		)
		if (why) {
			await pausedAs(why)
			return
		}
		// A firing in which no member runs does not count.
		if (!members.some((m) => m.reg && (m.reg.mode ?? "full") !== "off")) return
		await countSystemClockRun(db, f.sessionId, unit.key)
	} else if (f.startedByTick && !f.runNow) {
		// A child of a tick chain on another cadence: the idle check only, never counted.
		const why = capsPause(
			Date.now(),
			{ lastInteractionAt: facts.lastInteractionAt, runsSinceInteraction: 0 },
			{ idleTimeoutMinutes: capsOf(facts.system, facts.user, unit.caps, keepRunning).idleTimeoutMinutes, maxRunsInRow: null }
		)
		if (why) {
			await pausedAs(why)
			return
		}
	}

	// Members run in declared order. One after another (the default): each to
	// its end or its park at review before the next starts. Side by side (a
	// group that declares `run: 'parallel'`): every member that is on starts at
	// once and the firing ends when each has ended or parked; each member's
	// write-class outlets wait until every member started before it has ended
	// or parked (`writeAfter`), so writes land in declared order. A member's
	// run fails or is stopped does not stop the others, in either kind of group.
	// A failure before a member's run starts (the pub cannot read what it needs)
	// ends a group that runs one after another there; side by side, the others
	// still run.
	const sideBySide = unit.run === "parallel"
	const started: Promise<void>[] = []
	const startedKeys: string[] = []
	for (const m of members) {
		if (!m.reg) {
			await notRegistered({ sessionId: f.sessionId, registrationKey: m.registrationKey, pipeline: m.pipeline })
			continue
		}
		if ((m.reg.mode ?? "full") === "off" && !f.runNow) continue
		const one = runOneRoutine(
			{ ...f, registrationKey: m.registrationKey, pipeline: m.pipeline },
			m.reg,
			unit.cadence,
			owner,
			resolved!.presetId,
			sideBySide ? started.slice() : undefined
		)
		if (sideBySide) {
			// Its rejection is read after the loop; a handler is attached at once.
			one.catch(() => {})
			started.push(one)
			startedKeys.push(m.registrationKey)
		} else await one
	}
	if (sideBySide) {
		// The drain waits for every member, whatever any one of them did.
		const settled = await Promise.allSettled(started)
		let thrown: PromiseRejectedResult | undefined
		settled.forEach((s, i) => {
			if (s.status !== "rejected") return
			console.warn(`[routines] ${startedKeys[i]} in session ${f.sessionId} failed:`, s.reason)
			thrown ??= s
		})
		if (thrown) throw thrown.reason
	}
}

/**
 * One routine's run, to its end or its park at review. `cadence` is the one that governs it, told to its pipeline. Never throws.
 * `writeAfter`: the promises its write-class outlets wait for (a member of a group run side by side); absent, no wait.
 */
async function runOneRoutine(
	f: RoutineFiringEntry,
	reg: RoutineRegistration,
	cadence: CadenceRef,
	owner: number,
	presetId: number | null,
	writeAfter?: readonly Promise<unknown>[]
): Promise<void> {
	const db = f.db as Db
	const mode = reg.mode ?? "full"
	const { loadPublished } = await import("$lib/server/pipelines/boot/bootstrap")
	const doc = await loadPublished(db, reg.pipeline)
	if (!doc) {
		await routineLine(db, {
			firing: f,
			reason: `Skipped: '${reg.pipeline}' is not published on this pub`,
			kind: "skipped",
			userId: owner
		})
		return
	}
	const [name, forWhom] = await Promise.all([labelOf(db, reg), ownerName(db, owner)])
	const { sessionRulesetInput, runSpec } = await import("$lib/server/pipelines/runtime/runTurn")
	const routine: RoutineFiring = {
		registrationKey: reg.key,
		presetId,
		cadence: { id: cadence.id, options: { ...cadence.options } },
		mode,
		firedAt: { ...f.firedAt }
	}
	const cause = f.cause
	const input: Record<string, unknown> = {
		sessionId: f.sessionId,
		sessionScope: { sessionId: f.sessionId, userId: owner },
		routine,
		cause,
		ruleset: await sessionRulesetInput(db, f.sessionId),
		...(cause.messageId != null ? { message: cause.messageId } : {}),
		...(cause.speaker !== undefined ? { speaker: cause.speaker } : {}),
		...(cause.actor !== undefined ? { actor: cause.actor } : {}),
		...(cause.castMember !== undefined ? { castMember: cause.castMember } : {}),
		...(cause.subject !== undefined ? { subject: cause.subject } : {}),
		...(cause.user !== undefined ? { user: cause.user } : {}),
		...(cause.slot !== undefined ? { slot: cause.slot } : {}),
		...(cause.clock !== undefined ? { clock: cause.clock } : {}),
		...(cause.sceneId != null ? { scene: cause.sceneId } : {})
	}
	/**
	 * Review on a pipeline that never reads its mode: hold every write it
	 * would make at the review gate, for the owner — Review never applies.
	 */
	const readsMode = inletPortsRead(doc as never).includes("routine")
	const overrides: Array<{ nodeKey: string; slot: string; path: string; value: unknown }> =
		mode === "review" && !readsMode
			? (doc.nodes as Array<{ key: string; kind: string }>)
					.filter((n) => n.kind === "outlet")
					.map((n) => ({ nodeKey: n.key, slot: "settings", path: "review", value: "on" }))
			: []
	const runId = uuidv4()
	const handle = runRegistry.start({
		runId,
		userId: owner,
		sessionId: f.sessionId,
		specId: reg.pipeline,
		kind: "routine",
		name,
		...(cause.messageId != null ? { readsMessageId: cause.messageId } : {})
	})
	const fact: RoutineRunFact = { sessionId: f.sessionId, registrationKey: reg.key, depth: f.depth, ...(f.startedByTick ? { startedByTick: true as const } : {}) }
	noteRoutineRun(runId, fact)
	// So a park at review can announce this run (`announceRun`).
	if (f.io) noteRunIo(runId, { io: f.io, sessionId: f.sessionId, db })
	const shown = showRoutineRun({ io: f.io, db, sessionId: f.sessionId, runId, name, fact })
	let parked!: () => void
	const parkedAt = new Promise<void>((resolve) => (parked = resolve))
	const run = runSpec({
		db,
		sessionId: f.sessionId,
		userId: owner,
		specId: reg.pipeline,
		runId,
		input,
		...(f.io ? { io: f.io } : {}),
		signal: handle.controller.signal,
		cancelSignal: () => runRegistry.cancellation(handle),
		...(writeAfter?.length ? { writeAfter } : {}),
		registration: { family: "routine", key: reg.key, minAge: minAgeOf(reg) },
		meta: {
			routine: {
				name,
				for: forWhom,
				said: `routine ${name}, for ${forWhom}`,
				registrationKey: reg.key,
				cadence: cadence.id,
				mode,
				...(f.runNow ? { runNow: true } : {})
			}
		},
		...(overrides.length ? { overrides } : {}),
		// The run keeps showing, as waiting for review, until its end; only
		// the queue moves on.
		onParked: () => parked()
	})
		.then(
			async (receipt) => {
				// What it moved of the session's state, every tab re-reads — as a
				// reply's and an action's end announce theirs.
				if (f.io) {
					const { announceStateChanges } = await import("$lib/server/state/announce")
					await announceStateChanges(f.io, f.sessionId, receipt).catch((err: unknown) =>
						console.warn(`[routines] what ${reg.key} moved was not announced:`, err)
					)
				}
			},
			(err: unknown) => {
				console.warn(`[routines] ${reg.key} in session ${f.sessionId} failed:`, err)
			}
		)
		.finally(() => {
			shown.clear()
			runRegistry.finish(runId)
			forgetRoutineRun(runId)
			forgetRunIo(runId)
		})
	await Promise.race([run, parkedAt])
}

/**
 * 🚧 **Run now** (R39): the session's owner fires one of its routines by
 * hand — one that is not Off. It counts as an interaction (the cron counts
 * reset), and it queues like any firing: in its session it still waits for a
 * running action or event, and Allow stacking still holds (a routine already
 * waiting is not queued twice). Across sessions its model calls wait with
 * actions' (R26). Answers whether it was queued, or why not, in a sentence.
 *
 * It runs that routine alone (RN4), keyed by its own registration key: its
 * group's cadence counter is untouched, and it still counts as an
 * interaction, so every run count starts again.
 */
export async function runRoutineNow(
	db: Db,
	req: { sessionId: number; userId: number; registrationKey: string; io?: RoutineFiringEntry["io"] }
): Promise<{ queued: true } | { refused: string }> {
	const { checkSessionAccess } = await import("$lib/server/utils/sessionAccess")
	const access = await checkSessionAccess(req.sessionId, req.userId)
	if (!access.hasAccess) return { refused: "Session not found." }
	if (!access.isOwner) return { refused: "Only the session's owner runs a routine by hand." }
	// 🚧 pr-6 R-k: an archived session is read-only.
	{
		const { sessionArchivedRefusal } = await import("$lib/server/sessions/archive")
		const archived = await sessionArchivedRefusal(db, req.sessionId)
		if (archived) return { refused: archived }
	}
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const resolved = await effectiveRegistrations(db, req.sessionId)
	const reg = resolved?.effective.find((r) => r.key === req.registrationKey && r.trigger.family === "routine")
	if (!reg) return { refused: "That is not one of this session's routines." }
	if ((reg.mode ?? "full") === "off") return { refused: "That routine is Off in this session. Turn it on to run it." }
	// 🚧 R56: never a run that can only fail.
	{
		const { unservedPipelines } = await import("$lib/server/pipelines/registrations/unserved")
		const missing = (await unservedPipelines(db, [reg.pipeline])).get(reg.pipeline)
		if (missing) return { refused: missing.sentence }
	}
	// A routine of a declared group queues by that group's stacking setting; its entry is its own.
	let allowStacking = reg.allowStacking === true
	if (reg.group !== undefined) {
		const { sessionRoutineGroups, groupSettingsOf } = await import("$lib/server/pipelines/registrations/resolve")
		const groups = await sessionRoutineGroups(db, req.sessionId, { genreId: resolved!.genreId, presetId: resolved!.presetId })
		const g = groups?.groups.find((x) => x.key === reg.group)
		if (g)
			allowStacking = groupSettingsOf(
				g,
				resolved!.effective.filter((r) => r.trigger.family === "routine" && r.group === g.key)
			).allowStacking
	}
	const { noteInteraction } = await import("$lib/server/pipelines/routines/interaction")
	await noteInteraction(db, req.sessionId, "run-now")
	const now = Date.now()
	const outcome = await routineQueue.fire(
		{
			id: uuidv4(),
			db,
			sessionId: req.sessionId,
			registrationKey: reg.key,
			pipeline: reg.pipeline,
			cause: { moment: "run-now", at: now, user: `user:${req.userId}` },
			firedAt: {},
			depth: 0,
			...(req.io ? { io: req.io } : {}),
			runNow: { userId: req.userId },
			queuedAt: now
		},
		{ allowStacking }
	)
	return outcome.queued ? { queued: true } : { refused: "It is already waiting to run." }
}
