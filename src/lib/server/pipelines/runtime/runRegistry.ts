/**
 * The runs currently in flight, so one can be stopped.
 *
 * `runSpec` has taken a `signal` since it existed, but nothing triggered from a
 * button ever passed one — so a pipeline run, once started, ran to completion no
 * matter what. That is tolerable for a summarize step and not for an image
 * render, which is a minute of GPU somebody may want back the instant they see
 * the prompt was wrong.
 *
 * A module-level map rather than anything durable: a run only exists while this
 * process is running it, and a restart cancels every run by definition. The
 * `userId` rides along so `cancel` stops a run only for whoever started it. Who
 * else may stop one (a member a waiting reply, the owner an action) is the
 * handler's rule, asked through `personMay` and carried out with `cancelAs` — a
 * run id is unguessable, but unguessable is not an access rule.
 */

import type { RunKind, StatusText } from "@serene-pub/sdk"
import { runHoldsReruns } from "$lib/shared/sessions/runsInProgress"

/**
 * What a run is FOR, as the message's own Stop reads it.
 *
 * A Stop that stopped every run in the session, whoever started it and
 * whatever it was doing, is a guest's Stop on a reply aborting the owner's
 * image render or summary. The kind is what lets `sessionMessages:cancel`
 * stop what the released rows are about and nothing else:
 *
 *  · `reply` — a turn filling a message row (`runReply`); stopped when the
 *    row it fills is among the released, or when it has not made one yet.
 *  · `action` — a contributed function a person triggered
 *    (`sessions:fireAction`): a render, a summary, a tool. Stopped only
 *    when its live row — if it has one — is among the released.
 *  · `maintenance` — nothing a person is watching from the composer; never
 *    stopped by a message's Stop. Reserved: nothing registers one yet.
 *  · 🚧 `routine` — a routine's run (PLAN-layering D7, R13; 2026-10-20):
 *    nobody pressed anything. Swipe, regenerate, retake (*Regenerate the last
 *    turn*), Back and delete wait for it (the held re-run actions,
 *    `$lib/shared/sessions/runsInProgress`). It never makes the session
 *    "generating" and never greys Send; sending a line, Continue, Edit and
 *    Forward never wait for it, and a message's Stop never reaches it.
 */
export type { RunKind } from "@serene-pub/sdk"

/**
 * 🚧 The trigger family a registered run answers to (LS2): a reply is the
 * `message-respond` event's run, an action a person's press (and a child a
 * run dispatched, registered the same way), a routine a routine. R13 is
 * worded by family: routines wait for `action` and `event` runs only, so a
 * later family (Live) never holds them.
 */
export function familyOfKind(kind: RunKind): "event" | "action" | "routine" | "maintenance" {
	switch (kind) {
		case "reply":
			return "event"
		case "action":
			return "action"
		case "routine":
			return "routine"
		default:
			return "maintenance"
	}
}

/** 🚧 Does this session have a registered run of one of these families in flight (R13)? */
export function sessionRunsOf(sessionId: number, families: ReadonlySet<string>): RunHandle[] {
	return [...runs.values()].filter(
		(h) => h.sessionId === sessionId && families.has(familyOfKind(h.kind))
	)
}

export interface RunHandle {
	runId: string
	userId: number
	sessionId?: number
	specId?: string
	kind: RunKind
	/**
	 * 🚧 The action identity (`<spec>#<key>`) an `action` run was fired for
	 * — what a genre's declared boundary trigger's `actionKey` reads at
	 * `message-completed`, while the run that wrote the line is still here
	 * (live scenes §15 G1).
	 */
	action?: string
	/**
	 * 🚧 A **line-bound run** (speech polish, owner ruling 2026-10-29): work
	 * on ONE settled line — speaking it (`core:spec/speak-message`) — shown
	 * only on that line (its heading Stop, its strip's *Speaking…*). Its
	 * frames say so (`RunStatusFrame.lineBound`, `RunProgress.lineBound`) and
	 * carry no `reply`: it is never a waiting row, the turn line, the progress
	 * card, the composer's Stop or the session list's status. ⚠ Not a kind:
	 * the kind says what a Stop and the busy door read; this says where the
	 * run is SHOWN.
	 */
	lineBound?: true
	/**
	 * The message row this run is filling, once it has one — a verb's row
	 * from the start, a fresh turn's from the moment its placeholder commits
	 * (`setLiveRow`). What `cancelSession` matches the released rows against.
	 */
	liveRow?: number
	/**
	 * What the run is doing right now (R-19): the last status a node set,
	 * `{speaker}` filled — *Jasmine is typing*. Kept here so `sessions:list`
	 * can say it for a session whose run is in flight, and cleared with the
	 * run. Ephemeral like the handle itself; the receipt keeps only the last
	 * one, and only when the run died.
	 */
	status?: StatusText
	/**
	 * The name a person knows this run by — a routine's label, an action's
	 * shown name — set by the starter when it knows one. Absent: the shown
	 * name is read elsewhere (`runShownName`). Never a model, connection or
	 * prompt name.
	 */
	name?: string
	/** The line (message id) whose arrival caused this run — a routine woken by a reply's line. */
	readsMessageId?: number
	/**
	 * 🚧 The channel (stored string) this run is about: a reply's channel, an
	 * action's, a line-bound run's line's. Set when the run registers, else
	 * once from the row of the line it reads or fills. Who may hear a run's
	 * frames reads it (`channels/lanePush.ts`), so one run is heard whole by a
	 * person or not at all. Absent: the run is about no channel, and everyone
	 * in the session hears it.
	 */
	aboutChannel?: string
	/**
	 * Waiting at a review gate for a person to decide. A parked run holds
	 * nothing: it does not block re-run and remove actions. Set and cleared
	 * only by `setParked`.
	 */
	parked?: true
	controller: AbortController
	startedAt: number
	/**
	 * Who stopped it and why, recorded at the moment of the abort.
	 *
	 * An `AbortSignal` carries the *fact* of a stop and nothing else — it has
	 * no room for an actor or a cause — so the provenance the receipt wants
	 * (`cancelledBy`, `haltReason`) has to be kept beside the controller. Set
	 * only by `stop` below, immediately before `.abort()`, so a handle that is
	 * aborted is a handle that already knows the answer.
	 */
	cancelledBy?: string
	cancelReason?: string
	/**
	 * 🚧 What this run has shown the model and may later replace, by kind: the
	 * keys (stored as strings) of the things it earmarked. Lives and dies with
	 * the handle: it is cleared by `finish` and by nothing else, so a parked or
	 * stopped run still answers until it has finished.
	 */
	earmarks?: Map<EarmarkKind, Set<string>>
}

/** 🚧 What a run can earmark; `entry` is a lorebook entry id. */
export type EarmarkKind = "entry"

/** 🚧 A live run that earmarks something, as `earmarkedBy` reports it. */
export type EarmarkHolder = {
	runId: string
	userId: number
	sessionId?: number
	specId?: string
	kind: RunKind
	startedAt: number
}

const runs = new Map<string, RunHandle>()

/** 🚧 The kind of a registered run in flight (sprint 2, G3); undefined when none is registered under the id (a preview, a test). */
export function runKindOf(runId: string): RunKind | undefined {
	return runs.get(runId)?.kind
}

/** The session a registered run is in; undefined when none is registered under the id or it has no session. */
export function runSessionOf(runId: string): number | undefined {
	return runs.get(runId)?.sessionId
}

/** 🚧 Is this registered run line-bound (`RunHandle.lineBound`)? False when none is registered under the id. */
export function runLineBoundOf(runId: string): boolean {
	return runs.get(runId)?.lineBound === true
}

/** The channel a registered run is about (`RunHandle.aboutChannel`); undefined when it has none or is not registered. */
export function runChannelOf(runId: string): string | undefined {
	return runs.get(runId)?.aboutChannel
}

/**
 * 🚧 The kind a trigger family runs as, for a run the registry does not hold (sprint 2, G3): `event` → `reply`,
 * `action` → `action`, `routine` → `routine`, anything else → `maintenance`. The inverse of `familyOfKind`.
 */
export function runKindOfFamily(family: string): RunKind {
	switch (family) {
		case "event":
			return "reply"
		case "action":
			return "action"
		case "routine":
			return "routine"
		default:
			return "maintenance"
	}
}

/**
 * Somebody who needs to know when a run stops — and there is exactly one:
 * the plugin runtime, whose in-flight hooks are the one thing a run starts
 * that an `AbortController` cannot reach. A hook runs inside a sandbox on
 * another thread; the only way to stop it is to address it by name.
 *
 * Declared here and implemented in `$lib/server/plugins`, never the other way
 * round — the same direction `pluginDispatch` takes, and for the same reason:
 * this module must not import the plugin subsystem, so that a build with
 * extensions dark carries none of it.
 */
export interface RunStopObserver {
	/** A run was stopped. Called before the abort reaches anything else. */
	stopped(runId: string, stop: RunStop): void
	/** A run left the registry; nothing more can arrive under this id. */
	finished(runId: string): void
}

/** Who stopped a run and why, plus what the id is about to become. */
export interface RunStop {
	by: string
	reason: string
	/**
	 * The stop is a supersede — `start` below is handing this very id to a new
	 * run in the same breath. An observer keyed on the id must apply this stop
	 * only to what was already running, never to what arrives after it, or a
	 * client re-sending a run would cancel its own replacement.
	 */
	idReused?: boolean
}

let observer: RunStopObserver | null = null

/** Wire the observer (startup). Idempotent; the last one wins. */
export function setRunStopObserver(next: RunStopObserver | null): void {
	observer = next
}

/**
 * The one way a run is stopped: record who and why, *then* abort.
 *
 * In that order, because the projection below reads the fields off the back of
 * `signal.aborted` — aborting first would leave a window where a run is
 * cancelled and cannot say by whom.
 *
 * Every stop in this module comes through here — a user's cancel, a supersede,
 * a reset — which is why the observer is notified from here rather than from
 * the three callers: a stop that forgot to tell it would be a run whose hooks
 * kept running, and that is precisely the bug this is closing.
 */
function stop(
	handle: RunHandle,
	by: string,
	reason: string,
	idReused = false
): void {
	handle.cancelledBy = by
	handle.cancelReason = reason
	handle.controller.abort()
	// After the abort, and never allowed to break it: an observer that throws
	// must not leave the run half-stopped for everything else that listens.
	try {
		observer?.stopped(handle.runId, { by, reason, idReused })
	} catch (e) {
		console.error("[runs] a run-stop observer threw:", e)
	}
}

/**
 * Register a run and get its signal.
 *
 * The caller supplies the id rather than receiving one, because a client needs
 * to be able to cancel a run it has not yet heard back about — the window
 * between pressing the button and the first progress event is exactly when
 * somebody realises they made a mistake.
 */
export function start(args: {
	runId: string
	userId: number
	sessionId?: number
	specId?: string
	kind: RunKind
	liveRow?: number
	action?: string
	lineBound?: true
	/** The shown name, when the starter knows it (`RunHandle.name`). */
	name?: string
	/** The line that caused the run, when one did (`RunHandle.readsMessageId`). */
	readsMessageId?: number
	/** The channel the run is about, when the starter knows it (`RunHandle.aboutChannel`). */
	aboutChannel?: string
}): RunHandle {
	// A repeated id means a client re-sent; the older run is the stale one.
	// Its own reason, not the user-cancel one: nobody pressed anything, and a
	// receipt that said they did would be reporting a person who does not exist.
	const stale = runs.get(args.runId)
	if (stale)
		stop(
			stale,
			"system:superseded",
			"superseded by a newer run with the same id",
			// The id survives this stop and belongs to the run being started
			// below — see `RunStop.idReused`.
			true
		)
	parkedGates.delete(args.runId)
	const handle: RunHandle = {
		...args,
		controller: new AbortController(),
		startedAt: Date.now()
	}
	runs.set(args.runId, handle)
	return handle
}

/**
 * Stop a run.
 *
 * `found: false` for a run that has already finished — that is not an error, it
 * is a cancel that arrived late, which is the normal outcome of pressing Cancel
 * just as the result lands.
 *
 * Allowed only for whoever started the run.
 */
export function cancel(
	runId: string,
	userId: number
): { found: boolean; allowed: boolean } {
	const handle = runs.get(runId)
	if (!handle) return { found: false, allowed: true }
	if (handle.userId !== userId) return { found: true, allowed: false }
	// The registry is the only place that still knows who asked. Recorded here
	// or nowhere: by the time the executor reads it back, the request is gone.
	stop(handle, `user:${userId}`, "the run was cancelled")
	return { found: true, allowed: true }
}

/**
 * Stop one run by id with a named actor — the shape a **parent's** stop
 * takes when it reaches a child it dispatched (`fireAction`, U5d): the
 * parent's abort is a fact, and this is that fact in this registry's
 * vocabulary, with the provenance the receipt wants. `false` for a run that
 * has already finished, which is the normal outcome of a stop arriving late.
 * Not an access rule: the caller already holds the parent's handle.
 */
export function cancelAs(runId: string, by: string, reason: string): boolean {
	const handle = runs.get(runId)
	if (!handle) return false
	stop(handle, by, reason)
	return true
}

/** How many review gates each run is parked at; an entry exists only while it is above zero. */
const parkedGates = new Map<string, number>()

/**
 * A run parked at (`on`) or released from (`!on`) a review gate. A COUNT, not
 * a boolean: a run that waits at two gates is parked until both are decided,
 * so `parked` is set while any gate waits. A run id nothing matches is a
 * no-op (a preview, a run that already finished).
 */
export function setParked(runId: string, on: boolean): void {
	const handle = runs.get(runId)
	if (!handle) return
	const count = Math.max(0, (parkedGates.get(runId) ?? 0) + (on ? 1 : -1))
	if (count > 0) {
		parkedGates.set(runId, count)
		handle.parked = true
	} else {
		parkedGates.delete(runId)
		delete handle.parked
	}
}

/**
 * The registered run whose cancellation `signal` is — the review gate is
 * handed only a signal. Undefined for a signal no registered run owns (a
 * preview, a test, a run already finished).
 */
export function runOfSignal(signal: AbortSignal): RunHandle | undefined {
	for (const handle of runs.values()) if (handle.controller.signal === signal) return handle
	return undefined
}

/**
 * The row a run is filling, told to the registry the moment it exists.
 *
 * Called from the live row when a placeholder commits, so a fresh turn's run
 * can be matched against the rows a Stop released. A run id nothing matches
 * is a no-op — the run finished, or was never registered (a preview, a test).
 */
export function setLiveRow(runId: string, row: number): void {
	const handle = runs.get(runId)
	if (handle) handle.liveRow = row
}

/**
 * The run's current status, told to the registry by the status relay
 * (`runStatus.ts`) as each one lands, and cleared (`undefined`) when the run
 * ends. A run id nothing matches is a no-op — a preview, a test.
 */
export function setStatus(runId: string, status: StatusText | undefined): void {
	const handle = runs.get(runId)
	if (handle) handle.status = status
}

/**
 * What each session's newest in-flight run is doing, for the session list:
 * per session, the most recently started run's status, its id and the channel
 * it is about (`aboutChannel`, absent when it has none), so the list can show
 * a person who cannot read that channel the neutral words instead. A session
 * with no run in flight, or whose runs have set no status, is absent.
 */
export function statusesBySession(): Map<
	number,
	{ status: StatusText; runId: string; aboutChannel?: string; holdsDoor: boolean }
> {
	const out = new Map<
		number,
		{ status: StatusText; runId: string; aboutChannel?: string; holdsDoor: boolean; startedAt: number }
	>()
	for (const handle of runs.values()) {
		if (handle.sessionId === undefined || !handle.status) continue
		// A line-bound run (speaking a line) is shown on its line only.
		if (handle.lineBound) continue
		const held = out.get(handle.sessionId)
		if (!held || handle.startedAt > held.startedAt)
			out.set(handle.sessionId, {
				status: handle.status,
				runId: handle.runId,
				...(handle.aboutChannel !== undefined ? { aboutChannel: handle.aboutChannel } : {}),
				holdsDoor: runHoldsReruns({ kind: handle.kind, since: handle.startedAt, parked: handle.parked }),
				startedAt: handle.startedAt
			})
	}
	return new Map([...out].map(([id, { startedAt: _at, ...v }]) => [id, v]))
}

/**
 * Stop the runs a message's Stop was about — and only those.
 *
 * `sessionMessages:cancel` is the client's guarantee that a generating row
 * stops, whoever started the run: it releases the generating rows FIRST and
 * unconditionally, and this is the half that reaches the run itself. The
 * pipeline owns its row now (09-B B4), so a stop that did not reach the run
 * would leave the executor walking on to the write while the row it was
 * filling had already been released. Access was checked by the handler — a
 * participant may stop what is generating in a session they can read — so
 * there is no owner test here, unlike `cancel`, which answers a click on a run
 * card that names one run and one person.
 *
 * Scoped by the ROWS, not the session: a run is stopped when its live row is
 * among the released, or when it is a `reply` that has not made its row yet —
 * the window between a fresh turn starting and its placeholder committing,
 * where the only thing a Stop can mean for it is stop. An `action` with no row,
 * or with a row nobody released — the owner's image render, a summary — keeps
 * running through a guest's Stop on a reply. Before this it did not.
 */
export function cancelSession(
	sessionId: number,
	by: string,
	released: Iterable<number>
): number {
	const rows = new Set(released)
	let stopped = 0
	for (const handle of runs.values()) {
		if (handle.sessionId !== sessionId) continue
		if (handle.controller.signal.aborted) continue
		const about =
			(handle.liveRow !== undefined && rows.has(handle.liveRow)) ||
			(handle.kind === "reply" && handle.liveRow === undefined)
		if (!about) continue
		stop(handle, by, "the run was cancelled")
		stopped++
	}
	return stopped
}

/**
 * 🚧 Earmark keys on a registered run until it finishes. A no-op when no run
 * is registered under the id (a preview, a test, a dry run).
 */
export function earmark(
	runId: string,
	kind: EarmarkKind,
	keys: Iterable<number | string>
): void {
	const handle = runs.get(runId)
	if (!handle) return
	const marks = (handle.earmarks ??= new Map())
	let set = marks.get(kind)
	if (!set) marks.set(kind, (set = new Set()))
	for (const key of keys) set.add(String(key))
}

/** 🚧 The live runs that earmark this key, oldest first. */
export function earmarkedBy(kind: EarmarkKind, key: number | string): EarmarkHolder[] {
	const k = String(key)
	return [...runs.values()]
		.filter((h) => h.earmarks?.get(kind)?.has(k))
		.sort((a, b) => a.startedAt - b.startedAt)
		.map((h) => ({
			runId: h.runId,
			userId: h.userId,
			sessionId: h.sessionId,
			specId: h.specId,
			kind: h.kind,
			startedAt: h.startedAt
		}))
}

/** Always in a `finally` — a run left registered is a leak and a stale cancel target. */
export function finish(runId: string): void {
	runs.delete(runId)
	parkedGates.delete(runId)
	try {
		observer?.finished(runId)
	} catch (e) {
		console.error("[runs] a run-stop observer threw:", e)
	}
}

/** 🚧 The action identity a running run was fired for, or undefined (`RunHandle.action`). */
export function actionOf(runId: string): string | undefined {
	return runs.get(runId)?.action
}

/** What is running right now, for diagnostics. */
export function active(): RunHandle[] {
	return [...runs.values()]
}

/** Test seam. */
export function _reset(): void {
	for (const handle of runs.values())
		stop(handle, "system:reset", "the run registry was reset")
	runs.clear()
	parkedGates.clear()
}

/**
 * This run's cancellation, in the shape the executor asks for.
 *
 * One source, two shapes. `controller.abort()` is the only stop there is: the
 * adapters get it as an event through `scope.signal`, and the executor — which
 * cannot listen for anything, because it only ever pauses *between* nodes —
 * gets it as this poll. The rule underneath both is that **the signal object
 * never crosses a boundary it cannot cross; the fact does, in the shape that
 * boundary speaks.** A second controller here would be a second source, and
 * two sources of one truth is how a run gets cancelled in one half of itself.
 *
 * The provenance is the reason the executor wants a function rather than a
 * signal: it stamps `cancelledBy` and `haltReason` on the receipt, so
 * "somebody stopped it" stays distinguishable from "it broke".
 */
export function cancellation(
	handle: RunHandle
): { by: string; reason: string } | undefined {
	if (!handle.controller.signal.aborted) return undefined
	// Only reached when something aborted the controller without going through
	// `stop` — nothing in this module does, so this says "aborted, provenance
	// unknown" rather than inventing an actor.
	return {
		by: handle.cancelledBy ?? "system:unknown",
		reason: handle.cancelReason ?? "the run was aborted"
	}
}
