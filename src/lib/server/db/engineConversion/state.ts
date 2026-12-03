/**
 * What the boot knows about a data folder's database engine, and what it does
 * about it.
 *
 * Synchronous: facts are read with `fs.readFileSync` only, decisions are
 * functions of those facts. Nothing here opens a database, takes a lock, or
 * writes a file. The one state it holds is the conversion this process is
 * running, on `globalThis`. The boot wires these decisions in; this module owns
 * the decision, not the action.
 *
 * The decision table:
 *   Before the lock, `decideEngineLatch` (dev only):
 *     0a. this process is already converting: the converting state, nothing decided again;
 *     0b. no switch: a record with any stage other than "done" latches (unfinished); else a numeric PG_VERSION other than the running major latches (engine). Nothing is written, locked or opened.
 *   After the lock, `decideEngineAfterLock` (production, and dev with the switch):
 *     1. stage "swap": no failure, or a failure from another app version, resumes the swap; a failure from this app version is failed;
 *     2. any other stage but "done", no failure: interrupted (the caller records it, then it is failed);
 *     3. a failure from this app version: failed; a failure from another version is history;
 *     4. PG_VERSION "16": convert;
 *     5. otherwise the ordinary open (a missing or damaged PG_VERSION, no folder, the running major, any other major).
 */
import fs from "node:fs"
import path from "node:path"
import { CONVERSION_FROM_MAJOR, RUNNING_ENGINE_MAJOR } from "./record"
import type { EngineConversionProgress, EngineConversionStage } from "./run"

export { RUNNING_ENGINE_MAJOR }

/** The one environment switch (dev only) that lets a development server act on a data folder made by another engine. */
export const DEV_ENGINE_CONVERSION_ENV = "SERENE_PUB_DEV_ENGINE_CONVERSION"

/** True only when the switch is exactly "1". Read from the passed env (default process.env). */
export function devEngineConversionAllowed(
	env: NodeJS.ProcessEnv = process.env
): boolean {
	return env[DEV_ENGINE_CONVERSION_ENV] === "1"
}

/** A stopped conversion. `appVersion` is the app version that failed (null where the build has none, as under vitest). */
export interface EngineConversionFailureRecord {
	stage: string
	reason: string
	appVersion: string | null
	at?: string
}

/** `meta.json` `engineConversion`, as the boot lane writes it. Read here, never written here. All fields are optional: a hand-damaged record must not throw. */
export interface EngineConversionRecord {
	id?: string
	from?: number
	to?: number
	stage?: EngineConversionStage | "swap" | "done"
	startedAt?: string
	sourceBytes?: number
	keptAs?: string
	archive?: string
	finishedAt?: string | null
	failure?: EngineConversionFailureRecord | null
	/** 🚧 ★ What the table check found, written when the conversion succeeds; null until then. */
	tableCheck?: TableCheckRecord | null
}

/**
 * 🚧 ★ The part of the table check's result the record keeps. `suspectTables`
 * are tables whose index lists rows missing from their file (`name` in
 * `public`, `schema.name` elsewhere); `uncheckedTables` counts the tables the
 * check could not look at. `checked` is false when the check did not run at
 * all, so nothing was looked at. Read with care: a hand-damaged record may
 * hold anything.
 */
export interface TableCheckRecord {
	checked: boolean
	suspectTables: string[]
	uncheckedTables: number
}

/** The suspect tables a record names, for every reader that shows them: strings only, [] for anything else. Never throws. */
export function recordedSuspectTables(
	record: EngineConversionRecord | null | undefined
): string[] {
	const list = record?.tableCheck?.suspectTables
	if (!Array.isArray(list)) return []
	return list.filter((t): t is string => typeof t === "string" && t !== "")
}

/** What the boot read from disk, nothing more. Not a verdict. */
export interface EngineBootFacts {
	dataDir: string
	dbPath: string
	/** Trimmed contents of `<dbPath>/PG_VERSION`; null when the database folder or that file is missing or unreadable. */
	pgVersion: string | null
	/** `meta.json` `engineConversion` when it is an object; null when meta.json, the field, or valid JSON is missing. */
	record: EngineConversionRecord | null
}

/** Read-only: `fs.readFileSync` only. Never creates, writes, renames or deletes anything; never throws. */
export function readEngineBootFacts(paths: {
	dataDir: string
	dbPath: string
	metaPath: string
}): EngineBootFacts {
	let pgVersion: string | null = null
	try {
		pgVersion = fs
			.readFileSync(path.join(paths.dbPath, "PG_VERSION"), "utf8")
			.trim()
	} catch {
		pgVersion = null
	}

	let record: EngineConversionRecord | null = null
	try {
		const meta: unknown = JSON.parse(
			fs.readFileSync(paths.metaPath, "utf8")
		)
		const field =
			meta && typeof meta === "object"
				? (meta as Record<string, unknown>).engineConversion
				: null
		if (field && typeof field === "object" && !Array.isArray(field)) {
			record = field as EngineConversionRecord
		}
	} catch {
		record = null
	}

	return {
		dataDir: paths.dataDir,
		dbPath: paths.dbPath,
		pgVersion,
		record
	}
}

/** Why the boot will not open the folder. */
export type EngineBootCause =
	| { what: "engine"; found: string; running: number } // PG_VERSION differs from the running engine
	| { what: "unfinished"; stage: string } // meta.json records a conversion that did not finish

/** What the app serves instead of opening the database. Not an error to retry: each kind is a page. */
export type EngineBootState =
	| {
			kind: "latched"
			cause: EngineBootCause
			dataDir: string
			dbPath: string
	  } // dev, no switch: nothing touched
	| {
			kind: "failed"
			stage: string
			reason: string
			dataDir: string
			dbPath: string
	  } // a recorded failure, same app version
	| EngineConvertingState

/** A conversion running in this process: the progress page's facts. */
export interface EngineConvertingState {
	kind: "converting"
	/** Updated as the conversion moves; `swap` once the converted folder is being put in place. */
	stage: EngineConversionStage | "swap"
	/** How far the current stage is, for a stage that reports it; absent otherwise. */
	progress?: EngineConversionProgress
	dataDir: string
	dbPath: string
	/** Absolute path of the backup in the old format being written. */
	archive: string
	/** Absolute path the original folder is kept at afterwards. */
	keptAs: string
	/** The memory measurement fell below the starting rule (owner ruling PG6). */
	lowMemory: boolean
	startedAt: string
}

/** On `globalThis`, so a Vite SSR re-evaluation of these modules sees the conversion this process is already running. */
const ACTIVE_CONVERSION_KEY = Symbol.for("serene-pub.engineConversion.active")

type ActiveConversionGlobal = {
	[ACTIVE_CONVERSION_KEY]?: EngineConvertingState | null
}

/** The conversion this process is running, or null. Read by the request gate before the app is ready. */
export function activeEngineConversion(): EngineConvertingState | null {
	return (globalThis as ActiveConversionGlobal)[ACTIVE_CONVERSION_KEY] ?? null
}

/** Set by the boot when a conversion starts and at each stage; null when it ends. */
export function setActiveEngineConversion(
	state: EngineConvertingState | null
): void {
	;(globalThis as ActiveConversionGlobal)[ACTIVE_CONVERSION_KEY] = state
}

/** The stage of a conversion that did not finish, or null. Unfinished means the record has a `stage` other than "done", with or without a `failure`. */
export function unfinishedStage(
	record: EngineConversionRecord | null
): string | null {
	if (!record) return null
	if (typeof record.stage !== "string" || record.stage === "done") return null
	return record.stage
}

/** Only a real version number is evidence of another engine: an empty, damaged or unreadable `PG_VERSION` is none. */
function engineMismatch(facts: EngineBootFacts): EngineBootCause | null {
	if (
		facts.pgVersion !== null &&
		/^\d+$/.test(facts.pgVersion) &&
		facts.pgVersion !== String(RUNNING_ENGINE_MAJOR)
	) {
		return {
			what: "engine",
			found: facts.pgVersion,
			running: RUNNING_ENGINE_MAJOR
		}
	}
	return null
}

/**
 * Row 0, before the lock (owner rulings PG9: "Dev never converts by itself: in dev, an old-engine folder shows a page saying so, and converts only with an explicit switch"; PG10: "Dev shows the latch page and does nothing, even with a half-finished conversion").
 * 0a. This process is already converting: that converting state, whatever else is true.
 * 0b. Otherwise null unless `dev && !allowed`. Then, in order: a record with any stage other than "done" latches (a recorded swap is not resumed); a PG_VERSION other than the running major latches; otherwise null.
 */
export function decideEngineLatch(
	facts: EngineBootFacts,
	opts: { dev: boolean; allowed: boolean }
): EngineBootState | null {
	const converting = activeEngineConversion()
	if (converting) return converting
	if (!opts.dev || opts.allowed) return null
	const { dataDir, dbPath } = facts

	const stage = unfinishedStage(facts.record)
	if (stage !== null) {
		return {
			kind: "latched",
			cause: { what: "unfinished", stage },
			dataDir,
			dbPath
		}
	}

	const mismatch = engineMismatch(facts)
	if (mismatch) return { kind: "latched", cause: mismatch, dataDir, dbPath }

	return null
}

/** What the boot does once it holds the database lock. Not an action: the caller acts. */
export type EngineBootDecision =
	| { row: "open" } // the ordinary path
	| { row: "failed"; state: EngineBootState } // kind "failed"
	| { row: "interrupted"; stage: string } // the previous attempt died mid-stage: record it, then failed
	| { row: "resume-swap" } // finish the swap a crash interrupted
	| { row: "convert" }

function recordedFailure(
	record: EngineConversionRecord | null
): EngineConversionFailureRecord | null {
	const failure = record?.failure
	if (
		failure &&
		typeof failure === "object" &&
		typeof failure.stage === "string" &&
		typeof failure.reason === "string"
	) {
		return failure
	}
	return null
}

/**
 * The rows after the database lock is held (production, and dev with the switch), in this order. The table is in the module header.
 * Owner rulings: PG4 "By itself at the first start of the new version"; PG7 "The page has a "Try again" button; nothing retries by itself."
 */
export function decideEngineAfterLock(
	facts: EngineBootFacts,
	opts: { appVersion: string | null }
): EngineBootDecision {
	const failure = recordedFailure(facts.record)
	const failedHere = !!failure && failure.appVersion === opts.appVersion
	const stage = unfinishedStage(facts.record)

	const failedState = (): EngineBootDecision => ({
		row: "failed",
		state: {
			kind: "failed",
			stage: failure?.stage ?? stage ?? "",
			reason: failure?.reason ?? "",
			dataDir: facts.dataDir,
			dbPath: facts.dbPath
		}
	})

	// 1. A recorded swap resumes, unless this app version already failed it.
	if (stage === "swap") {
		return failedHere ? failedState() : { row: "resume-swap" }
	}
	// 2. Any other unfinished stage with no failure: the attempt died mid-stage.
	if (stage !== null && !facts.record?.failure) {
		return { row: "interrupted", stage }
	}
	// 3. A failure from this app version; one from another version is history.
	if (failedHere) return failedState()
	// 4. An old-engine database converts by itself.
	if (facts.pgVersion === String(CONVERSION_FROM_MAJOR)) {
		return { row: "convert" }
	}
	// 5. The ordinary open, including any other major (it fails to open and lands on the unopenable page).
	return { row: "open" }
}

/** The named error `dbReady` rejects with when the boot serves an EngineBootState. Carries the state; it is not a database failure. */
export class EngineBootRefusal extends Error {
	readonly state: EngineBootState
	constructor(state: EngineBootState) {
		super(`The database was not opened: ${state.kind}`)
		this.name = "EngineBootRefusal"
		this.state = state
	}
}

/**
 * Type guard for `EngineBootRefusal`. Checks the name and shape, not `instanceof` alone: a Vite SSR reload can load two copies of this module, each with its own constructor.
 */
export function isEngineBootRefusal(
	value: unknown
): value is EngineBootRefusal {
	if (!(value instanceof Error) || value.name !== "EngineBootRefusal") {
		return false
	}
	const state = (value as EngineBootRefusal).state
	return (
		!!state &&
		typeof state === "object" &&
		typeof (state as { kind?: unknown }).kind === "string"
	)
}
