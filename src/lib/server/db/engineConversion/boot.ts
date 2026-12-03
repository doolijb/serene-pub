/**
 * What the boot does with an engine conversion: plan it, run it, swap the
 * converted folder into place, resume a swap a crash interrupted, and tidy
 * what a dead attempt left behind.
 *
 * The caller holds the database lock for all of it. The converter works on a
 * copy; the one step that touches the live folder is the swap, and every state
 * the swap can be interrupted in is recognised from the disk alone.
 */
import fs from "node:fs"
import path from "node:path"
import { BACKUP_META_SUFFIX } from "../recovery"
import { directoryBytes, measureMemory } from "./preflight"
import {
	CONVERSION_FROM_MAJOR,
	RUNNING_ENGINE_MAJOR,
	patchEngineConversionRecord
} from "./record"
import {
	convertDirectory,
	type EngineConversionProgress,
	type EngineConversionStage
} from "./run"
import type { EngineConversionRecord } from "./state"

/** The lock length the boot writes while a conversion runs. The copy and seal stages are synchronous and can block the event loop past the 10 s default; a dead holder's lock is still freed at once by the liveness check. */
export const CONVERSION_LOCK_LENGTH = 30 * 60_000

const WORKING_PREFIX = "serene-pub.db.converting-"
const RENAME_ATTEMPTS = 10
const RENAME_WAIT_MS = 200
const RENAME_RETRY_CODES = new Set(["EBUSY", "EPERM", "EACCES"])

export interface BootConversionPaths {
	dataDir: string
	dbPath: string
	metaPath: string
	backupsDir: string
}

export interface BootConversionPlan {
	id: string
	stamp: string
	workDir: string
	target: string
	archiveTo: string
	keptAs: string
	sourceBytes: number
	lowMemory: boolean
}

export type BootConversionOutcome =
	| { ok: true; keptAs: string; archive: string }
	| { ok: false; stage: string; reason: string }

/** Same format as the recovery command's stamps: colons are illegal in Windows file names. */
function stampFor(at: Date): string {
	return at.toISOString().replace(/[:.]/g, "-").replace("Z", "")
}

/** Reads only. */
export function planBootConversion(
	paths: BootConversionPaths,
	options: { dataVersion: string | null; now?: Date }
): BootConversionPlan {
	const stamp = stampFor(options.now ?? new Date())
	const version = options.dataVersion
		? options.dataVersion.replace(/[^A-Za-z0-9._-]/g, "-")
		: "unknown"
	const workDir = path.join(paths.dataDir, `${WORKING_PREFIX}${stamp}`)
	const sourceBytes = directoryBytes(paths.dbPath)
	return {
		id: stamp,
		stamp,
		workDir,
		target: path.join(workDir, "target"),
		archiveTo: path.join(
			paths.backupsDir,
			`serene-pub-${version}-pg16-${stamp}.tgz`
		),
		keptAs: path.join(paths.dataDir, `serene-pub.db.pg16-${stamp}`),
		sourceBytes,
		lowMemory: measureMemory(sourceBytes).belowRule
	}
}

const rmTree = (p: string) =>
	fs.rmSync(p, {
		recursive: true,
		force: true,
		maxRetries: 5,
		retryDelay: 200
	})

/** Deletes every working folder in `dataDir`. Only leftovers exist: the caller holds the database lock. */
export function sweepWorkingFolders(dataDir: string): void {
	for (const entry of fs.readdirSync(dataDir, { withFileTypes: true })) {
		if (entry.isDirectory() && entry.name.startsWith(WORKING_PREFIX)) {
			rmTree(path.join(dataDir, entry.name))
		}
	}
}

const isPlainName = (name: unknown): name is string =>
	typeof name === "string" &&
	name !== "" &&
	name !== "." &&
	name !== ".." &&
	!name.includes("/") &&
	!name.includes("\\")

function waitSync(ms: number): void {
	Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

/** Windows holds handles on folders it has just used; retry those codes. Synchronous: the resume runs in a synchronous block. */
function renameWithRetry(from: string, to: string): void {
	for (let attempt = 1; ; attempt++) {
		try {
			fs.renameSync(from, to)
			return
		} catch (error) {
			const code = (error as NodeJS.ErrnoException).code
			if (
				attempt >= RENAME_ATTEMPTS ||
				!code ||
				!RENAME_RETRY_CODES.has(code)
			) {
				throw error
			}
			waitSync(RENAME_WAIT_MS)
		}
	}
}

/** Makes the renames durable. A folder cannot be synced on Windows; that error is ignored. */
function fsyncFolder(dir: string): void {
	let fd: number | null = null
	try {
		fd = fs.openSync(dir, "r")
		fs.fsyncSync(fd)
	} catch {
		// Windows: a folder cannot be opened for sync.
	} finally {
		if (fd !== null) {
			try {
				fs.closeSync(fd)
			} catch {
				// Nothing more to do.
			}
		}
	}
}

function recordFailure(
	paths: BootConversionPaths,
	stage: string,
	reason: string,
	appVersion: string | null
): BootConversionOutcome {
	try {
		patchEngineConversionRecord(paths.metaPath, {
			stage: stage as EngineConversionRecord["stage"],
			failure: { stage, reason, appVersion, at: new Date().toISOString() }
		})
	} catch (error) {
		console.error("[engine conversion]", error)
	}
	return { ok: false, stage, reason }
}

const SWAP_PUT_IN_PLACE = "the converted database could not be put in place"

interface SwapFolders {
	workDir: string
	target: string
	keptAs: string
	archive: string
}

/** Moves the converted folder into place. `original` and `converted` say which renames are still to do. Deletes the working folder BEFORE flagging done, so `done` always means no working folder. */
function finishSwap(
	paths: BootConversionPaths,
	folders: SwapFolders,
	appVersion: string | null,
	steps: { original: boolean; converted: boolean }
): BootConversionOutcome {
	const { dbPath, dataDir, metaPath } = paths
	if (steps.original) {
		try {
			renameWithRetry(dbPath, folders.keptAs)
		} catch (error) {
			console.error("[engine conversion]", error)
			return recordFailure(paths, "swap", SWAP_PUT_IN_PLACE, appVersion)
		}
	}
	if (steps.converted) {
		try {
			renameWithRetry(folders.target, dbPath)
		} catch (error) {
			console.error("[engine conversion]", error)
			if (steps.original) {
				try {
					renameWithRetry(folders.keptAs, dbPath)
				} catch (back) {
					console.error("[engine conversion]", back)
				}
			}
			return recordFailure(paths, "swap", SWAP_PUT_IN_PLACE, appVersion)
		}
	}
	fsyncFolder(dataDir)
	rmTree(folders.workDir)
	patchEngineConversionRecord(metaPath, {
		stage: "done",
		finishedAt: new Date().toISOString()
	})
	return { ok: true, keptAs: folders.keptAs, archive: folders.archive }
}

/** Never throws. Converts `dbPath`, then swaps the converted folder into place. */
export async function convertAtBoot(args: {
	paths: BootConversionPaths
	plan: BootConversionPlan
	appVersion: string | null
	archiveMeta: Record<string, unknown>
	onStage?: (stage: EngineConversionStage | "swap") => void
	onProgress?: (progress: EngineConversionProgress) => void
	failAt?: Parameters<typeof convertDirectory>[0]["failAt"]
}): Promise<BootConversionOutcome> {
	const { paths, plan, appVersion, archiveMeta, onStage, onProgress, failAt } =
		args
	let current: string = "preflight"
	try {
		sweepWorkingFolders(paths.dataDir)
		fs.mkdirSync(paths.backupsDir, { recursive: true })
		patchEngineConversionRecord(paths.metaPath, {
			id: plan.id,
			from: CONVERSION_FROM_MAJOR,
			to: RUNNING_ENGINE_MAJOR,
			stage: "preflight",
			startedAt: new Date().toISOString(),
			sourceBytes: plan.sourceBytes,
			keptAs: path.basename(plan.keptAs),
			archive: path.basename(plan.archiveTo),
			finishedAt: null,
			failure: null,
			tableCheck: null
		})
		const result = await convertDirectory({
			source: paths.dbPath,
			workDir: plan.workDir,
			target: plan.target,
			archiveTo: plan.archiveTo,
			archiveMeta,
			failAt,
			onProgress,
			onStage: (stage) => {
				current = stage
				patchEngineConversionRecord(paths.metaPath, { stage })
				onStage?.(stage)
			}
		})
		if (!result.ok) {
			return recordFailure(paths, result.stage, result.reason, appVersion)
		}
		current = "swap"
		patchEngineConversionRecord(paths.metaPath, {
			stage: "swap",
			tableCheck: {
				checked: result.tableCheck.checked,
				suspectTables: result.tableCheck.suspectTables,
				uncheckedTables: result.tableCheck.uncheckedTables
			}
		})
		onStage?.("swap")
		return finishSwap(
			paths,
			{
				workDir: plan.workDir,
				target: plan.target,
				keptAs: plan.keptAs,
				archive: plan.archiveTo
			},
			appVersion,
			{ original: true, converted: true }
		)
	} catch (error) {
		console.error("[engine conversion]", error)
		// Recorded, so Try again clears it: an unrecorded stop would read as
		// an interrupted attempt and record itself again.
		return recordFailure(
			paths,
			current,
			"the conversion stopped unexpectedly",
			appVersion
		)
	}
}

function readPgVersion(dbPath: string): string | null {
	try {
		return (
			fs.readFileSync(path.join(dbPath, "PG_VERSION"), "utf8").trim() ||
			null
		)
	} catch {
		return null
	}
}

/** Synchronous. Finishes (or safely stops) a swap a crash interrupted, deciding from the folders on disk. Never deletes `keptAs` or `target`; never treats a missing `dbPath` as a fresh install. */
export function resumeSwap(
	paths: BootConversionPaths,
	record: EngineConversionRecord,
	appVersion: string | null
): BootConversionOutcome {
	const refuse = (reason: string) =>
		recordFailure(paths, "swap", reason, appVersion)
	const unrecognised = () =>
		refuse(
			"the folders did not match a conversion that can be finished; nothing was changed"
		)
	try {
		if (!isPlainName(record.id) || !isPlainName(record.keptAs)) {
			return unrecognised()
		}
		const workDir = path.join(
			paths.dataDir,
			`${WORKING_PREFIX}${record.id}`
		)
		const target = path.join(workDir, "target")
		const keptAs = path.join(paths.dataDir, record.keptAs)
		const archive = isPlainName(record.archive)
			? path.join(paths.backupsDir, record.archive)
			: ""
		const folders: SwapFolders = { workDir, target, keptAs, archive }

		const version = readPgVersion(paths.dbPath)
		const dbPresent = fs.existsSync(paths.dbPath)
		const keptPresent = fs.existsSync(keptAs)
		const targetPresent = fs.existsSync(target)

		if (version === String(RUNNING_ENGINE_MAJOR)) {
			return finishSwap(paths, folders, appVersion, {
				original: false,
				converted: false
			})
		}
		if (version === String(CONVERSION_FROM_MAJOR)) {
			if (keptPresent) return unrecognised()
			if (!targetPresent) {
				return refuse(
					"the converted copy was missing; nothing was changed"
				)
			}
			return finishSwap(paths, folders, appVersion, {
				original: true,
				converted: true
			})
		}
		if (!dbPresent && keptPresent) {
			if (targetPresent) {
				return finishSwap(paths, folders, appVersion, {
					original: false,
					converted: true
				})
			}
			renameWithRetry(keptAs, paths.dbPath)
			return refuse(
				"the converted copy was missing; the original database is back in place"
			)
		}
		return unrecognised()
	} catch (error) {
		console.error("[engine conversion]", error)
		return refuse("the conversion stopped unexpectedly")
	}
}

/** Synchronous. For a record that stopped before the swap with no failure (the process died mid-stage): records the failure and deletes that attempt's working folder, archive and archive companion (and their `.partial` files). A name that is not a plain file name deletes nothing of that kind. */
export function recordInterruptedAttempt(
	paths: BootConversionPaths,
	record: EngineConversionRecord,
	appVersion: string | null
): { stage: string; reason: string } {
	const stage = String(record.stage ?? "preflight")
	const reason = `the previous attempt stopped at the ${stage} step`
	patchEngineConversionRecord(paths.metaPath, {
		failure: {
			stage,
			reason,
			appVersion,
			at: new Date().toISOString()
		}
	})
	if (isPlainName(record.id)) {
		rmTree(path.join(paths.dataDir, `${WORKING_PREFIX}${record.id}`))
	} else {
		console.error(
			"[engine conversion]",
			"the record's id is not a file name"
		)
	}
	if (isPlainName(record.archive)) {
		const archive = path.join(paths.backupsDir, record.archive)
		for (const file of [
			archive + ".partial",
			archive + BACKUP_META_SUFFIX + ".partial",
			archive,
			archive + BACKUP_META_SUFFIX
		]) {
			fs.rmSync(file, { force: true })
		}
	} else if (record.archive !== undefined) {
		console.error(
			"[engine conversion]",
			"the record's archive is not a file name"
		)
	}
	return { stage, reason }
}
