/**
 * The start-up progress record: the **start-up steps** of this start, in
 * order, each with its state and when it started and ended.
 *
 * Owned by start-up. Written at step boundaries that already exist, by
 * `db/index.ts` (the lock wait, the engine conversion, the pre-upgrade backup,
 * migrations and data upgrades with the defaults sync) and `startup/index.ts`
 * (the 0.5 data conversion and the remaining start-up tasks). Read by the
 * start-up status page (`startup/statusPage.ts`) and the launcher's health
 * route (`launcher/controlRoutes.ts`). No step has finer progress than its
 * writer already knows: the engine conversion's stage stays with its owner
 * (`activeEngineConversion()`), and only `finish` counts its tasks.
 *
 * In memory only, on `globalThis` under a `Symbol.for` key, so a Vite SSR
 * re-evaluation of this module sees the start this process is running.
 *
 * A leaf module: it imports nothing. `db/index.ts` writes to it at module
 * scope, so an import from here back into `db/` or `startup/index.ts` would be
 * a cycle through that module's lock wait.
 */

/** The start-up steps a person can be shown, in the order they run. */
export const STARTUP_STEP_KEYS = [
	"lock",
	"engine",
	"backup",
	"update",
	"old-data",
	"finish"
] as const

export type StartupStepKey = (typeof STARTUP_STEP_KEYS)[number]

/** ★ The words a person sees for each start-up step. */
export const STARTUP_STEP_LABELS: Record<StartupStepKey, string> = {
	lock: "Waiting for another Serene Pub to finish with this data folder",
	engine: "Moving your pub to a newer database engine",
	backup: "Taking a backup before updating",
	update: "Updating the database for this version",
	"old-data": "Converting your 0.5 data",
	finish: "Getting things ready"
}

/** ★ The `update` step's words on a fresh install, where there is nothing to update. */
export const STARTUP_FRESH_INSTALL_UPDATE_LABEL = "Setting up your pub"

/**
 * The words for a step of this start-up attempt: the one source every reader
 * (status page, stopped page, health) takes them from. `update` reads
 * "Setting up your pub" when the record says this is a fresh install.
 */
export function startupStepLabel(
	key: StartupStepKey,
	record: Pick<StartupProgress, "freshInstall"> | null
): string {
	if (key === "update" && record?.freshInstall)
		return STARTUP_FRESH_INSTALL_UPDATE_LABEL
	return STARTUP_STEP_LABELS[key]
}

/** `skipped`: listed, but the start stopped before it began. */
export type StartupStepState =
	| "pending"
	| "running"
	| "done"
	| "failed"
	| "skipped"

export interface StartupStepRecord {
	key: StartupStepKey
	state: StartupStepState
	/** ISO time; null until the step starts. */
	startedAt: string | null
	/** ISO time; null until the step ends. */
	endedAt: string | null
	/** Tasks done of tasks in the step; only `finish` has it. */
	progress: { done: number; total: number } | null
}

export interface StartupProgress {
	/** `running` from the start of a start-up attempt until its outcome is known. */
	phase: "running" | "ended"
	/** null while running. */
	outcome: "ok" | "failed" | null
	startedAt: string
	endedAt: string | null
	/** Whether this start is a fresh install (written once, by `db/index.ts`, where it lists `update`); changes the words of `update`. */
	freshInstall: boolean
	/** Only the steps that apply to this start, in `STARTUP_STEP_KEYS` order. */
	steps: StartupStepRecord[]
}

/** The running start-up step, as health and the status page say it. */
export interface RunningStartupStep {
	key: StartupStepKey
	label: string
	/** 1-based position among the listed steps. */
	index: number
	/** Steps listed so far; a step listed later raises it. */
	count: number
	startedAt: string
	progress: { done: number; total: number } | null
}

const PROGRESS_KEY = Symbol.for("serene-pub.startup.progress")
const WAITERS_KEY = Symbol.for("serene-pub.startup.progress.waiters")

type ProgressGlobal = {
	[PROGRESS_KEY]?: StartupProgress | null
	[WAITERS_KEY]?: Array<() => void>
}

function current(): StartupProgress | null {
	return (globalThis as ProgressGlobal)[PROGRESS_KEY] ?? null
}

function now(): string {
	return new Date().toISOString()
}

/** The live record of a start-up attempt that is running, or null. Every writer below acts on a running start-up attempt only. */
function running(): StartupProgress | null {
	const record = current()
	return record && record.phase === "running" ? record : null
}

function order(key: StartupStepKey): number {
	return STARTUP_STEP_KEYS.indexOf(key)
}

function ensureStep(
	record: StartupProgress,
	key: StartupStepKey
): StartupStepRecord {
	const found = record.steps.find((step) => step.key === key)
	if (found) return found
	const step: StartupStepRecord = {
		key,
		state: "pending",
		startedAt: null,
		endedAt: null,
		progress: null
	}
	record.steps.push(step)
	record.steps.sort((a, b) => order(a.key) - order(b.key))
	return step
}

// ── Writers ────────────────────────────────────────────────────────────────

/**
 * Start a start-up attempt afresh: the first boot, Try again, and the restart after a
 * recovery each begin one. `finish` is always listed.
 */
export function beginStartupProgress(): void {
	const record: StartupProgress = {
		phase: "running",
		outcome: null,
		startedAt: now(),
		endedAt: null,
		freshInstall: false,
		steps: []
	}
	ensureStep(record, "finish")
	;(globalThis as ProgressGlobal)[PROGRESS_KEY] = record
}

/** List a step that will run in this start-up attempt, as waiting. No-op when listed already. */
export function listStartupStep(key: StartupStepKey): void {
	const record = running()
	if (record) ensureStep(record, key)
}

/** Record that this start-up attempt is a fresh install. No-op when no attempt is running. */
export function markStartupFreshInstall(): void {
	const record = running()
	if (record) record.freshInstall = true
}

/** Mark a step running, listing it first when it was not known in advance. */
export function startStartupStep(key: StartupStepKey): void {
	const record = running()
	if (!record) return
	const step = ensureStep(record, key)
	step.state = "running"
	step.startedAt = now()
	step.endedAt = null
}

/** Mark a running step done. No-op for a step that is not running. */
export function finishStartupStep(key: StartupStepKey): void {
	const step = running()?.steps.find((s) => s.key === key)
	if (!step || step.state !== "running") return
	step.state = "done"
	step.endedAt = now()
}

/** Mark a running step failed; the start-up attempt ends when its outcome is written. No-op for a step that is not running. */
export function failStartupStep(key: StartupStepKey): void {
	const step = running()?.steps.find((s) => s.key === key)
	if (!step || step.state !== "running") return
	step.state = "failed"
	step.endedAt = now()
}

/** Tasks done of tasks in a running step (`finish`). */
export function setStartupStepProgress(
	key: StartupStepKey,
	done: number,
	total: number
): void {
	const step = running()?.steps.find((s) => s.key === key)
	if (!step || step.state !== "running") return
	step.progress = { done, total }
}

/**
 * End the start-up attempt. A failed outcome marks the step still running failed and
 * every step still waiting skipped. No-op when no start-up attempt is running.
 */
export function endStartupProgress(outcome: "ok" | "failed"): void {
	const record = running()
	if (!record) return
	const at = now()
	if (outcome === "failed") {
		for (const step of record.steps) {
			if (step.state === "running") {
				step.state = "failed"
				step.endedAt = at
			} else if (step.state === "pending") {
				step.state = "skipped"
			}
		}
	}
	record.phase = "ended"
	record.outcome = outcome
	record.endedAt = at
	const g = globalThis as ProgressGlobal
	const waiters = g[WAITERS_KEY] ?? []
	g[WAITERS_KEY] = []
	for (const wake of waiters) wake()
}

// ── Readers ────────────────────────────────────────────────────────────────

/** A copy of the record of the latest start-up attempt, or null before the first one begins. */
export function startupProgress(): StartupProgress | null {
	const record = current()
	if (!record) return null
	return {
		...record,
		steps: record.steps.map((step) => ({
			...step,
			progress: step.progress ? { ...step.progress } : null
		}))
	}
}

/** Whether a start-up attempt is running: the request gate answers for start-up while it is. */
export function isStartupInProgress(): boolean {
	return running() !== null
}

/** Resolves when the running start-up attempt ends; at once when none is running. */
export function whenStartupEnds(): Promise<void> {
	if (!running()) return Promise.resolve()
	return new Promise<void>((resolve) => {
		const g = globalThis as ProgressGlobal
		;(g[WAITERS_KEY] ??= []).push(resolve)
	})
}

/** The step running now, or null. */
export function runningStartupStep(): RunningStartupStep | null {
	const record = running()
	if (!record) return null
	const index = record.steps.findIndex((step) => step.state === "running")
	if (index === -1) return null
	const step = record.steps[index]
	return {
		key: step.key,
		label: startupStepLabel(step.key, record),
		index: index + 1,
		count: record.steps.length,
		startedAt: step.startedAt ?? record.startedAt,
		progress: step.progress ? { ...step.progress } : null
	}
}

/** The step a failed start-up attempt stopped at, or null (none failed, or the latest start-up attempt did not fail). */
export function failedStartupStep(): StartupStepKey | null {
	const record = current()
	if (!record || record.outcome !== "failed") return null
	return record.steps.find((step) => step.state === "failed")?.key ?? null
}
