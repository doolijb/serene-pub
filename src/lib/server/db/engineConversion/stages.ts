import fs from "node:fs"
import path from "node:path"
import { Worker } from "node:worker_threads"
import commonSource from "./children/common.mjs?raw"
import exportSource from "./children/export.mjs?raw"
import probeSource from "./children/probe.mjs?raw"
import restoreSource from "./children/restore.mjs?raw"
import schemaSource from "./children/schema.mjs?raw"
import { BACKUP_META_SUFFIX, RESTORE_PROBE_TABLES } from "../recovery"
import {
	engine18CreateOptions,
	engine18OpenOptions,
	resolveEngineEntry,
	resolvePageinspectBundle
} from "./engines"
import type { EngineConversionProgress } from "./run"
import { dumpStatements } from "./splitSql"
import {
	compareVerification,
	type ExportManifest,
	type ProbeReport,
	type RestoreReport
} from "./verify"

export type StageScript = "export" | "schema" | "restore" | "probe"

/** Where the pages of the export are cut. Pages of 1 MiB saved nothing over 4 MiB. */
const PAGE_BYTES = 4 * 1024 * 1024
/** Bytes of a stage Worker's output kept for the server log. */
const TAIL_BYTES = 4 * 1024

/**
 * The text every stage Worker runs (eval'd CommonJS). It imports the two
 * sources from `workerData` as data modules, runs the script's default export
 * with the job and a progress reporter, and posts `done` or `failed` to the
 * parent (`progress` while it runs, from a script that reports). A hard engine abort
 * surfaces inside the Worker as a catchable error, so it posts `failed` and
 * the main thread keeps running.
 */
const BOOTSTRAP = `
const { workerData, parentPort } = require("node:worker_threads")
const b64 = (s) => "data:text/javascript;base64," + Buffer.from(s).toString("base64")
;(async () => {
	try {
		const common = await import(b64(workerData.common))
		const script = await import(b64(workerData.script))
		const report = (p) => parentPort.postMessage({ type: "progress", progress: p })
		const result = await script.default(workerData.job, common, report)
		parentPort.postMessage({ type: "done", result })
	} catch (e) {
		parentPort.postMessage({ type: "failed", message: String(e?.stack ?? e) })
	}
})()
`

const SCRIPTS: Record<StageScript, string> = {
	export: exportSource,
	schema: schemaSource,
	restore: restoreSource,
	probe: probeSource
}

/** A stop with a reason in plain words, safe to show; the raw error goes to the server log only. */
export class EngineConversionStop extends Error {
	readonly reason: string
	constructor(reason: string, cause?: unknown) {
		super(reason)
		this.name = "EngineConversionStop"
		this.reason = reason
		if (cause !== undefined) this.cause = cause
	}
}

/** A stage Worker that did not finish: it reported an error, ended without a result, or was stopped by this process on SIGTERM. */
export class StageWorkerFailure extends Error {
	readonly kind: "failed" | "exited" | "stopped"
	constructor(kind: StageWorkerFailure["kind"], message: string) {
		super(message)
		this.name = "StageWorkerFailure"
		this.kind = kind
	}
}

const log = (...args: unknown[]) =>
	console.error("[engine conversion]", ...args)

/**
 * Runs one stage in a `worker_threads` Worker on every platform. While it
 * runs, a SIGTERM to this process terminates the Worker; when that listener
 * was the only one, this process re-raises SIGTERM once the Worker is gone,
 * so a host with no handler of its own still terminates. A kept result wins
 * over the Worker's exit code.
 */
export function runStageWorker(args: {
	script: StageScript
	job: object
	onStart?: (worker: Worker) => void
	onProgress?: (progress: EngineConversionProgress) => void
}): Promise<unknown> {
	return new Promise<unknown>((resolve, reject) => {
		let worker: Worker
		try {
			worker = new Worker(BOOTSTRAP, {
				eval: true,
				workerData: {
					common: commonSource,
					script: SCRIPTS[args.script],
					job: args.job
				},
				stdout: true,
				stderr: true,
				execArgv: []
			})
		} catch (e) {
			log(`${args.script} stage could not start:`, e)
			return reject(
				new StageWorkerFailure(
					"exited",
					`the ${args.script} stage could not start`
				)
			)
		}
		let tail = ""
		const keep = (chunk: Buffer) => {
			tail = (tail + chunk.toString("utf8")).slice(-TAIL_BYTES)
		}
		worker.stdout.on("data", keep)
		worker.stderr.on("data", keep)

		let done: { result: unknown } | null = null
		let failed: string | null = null
		let startError: unknown = null
		let stopping = false
		let reraise = false
		const onSigterm = () => {
			if (stopping) return
			stopping = true
			reraise = process.listenerCount("SIGTERM") === 1
			void worker.terminate()
		}
		process.on("SIGTERM", onSigterm)

		worker.on("message", (m: unknown) => {
			const msg = m as {
				type?: string
				result?: unknown
				message?: string
				progress?: EngineConversionProgress
			}
			if (msg?.type === "progress") {
				if (!done && failed === null && msg.progress) {
					try {
						args.onProgress?.(msg.progress)
					} catch {
						// A listener's error never stops a stage.
					}
				}
			} else if (msg?.type === "done") {
				done = { result: msg.result }
				void worker.terminate()
			} else if (msg?.type === "failed") {
				failed = String(msg.message)
				void worker.terminate()
			}
		})
		worker.on("error", (e) => {
			startError = e
		})
		worker.on("exit", (code) => {
			process.off("SIGTERM", onSigterm)
			if (reraise)
				setImmediate(() => process.kill(process.pid, "SIGTERM"))
			if (done) return resolve(done.result)
			if (tail) log(`${args.script} stage output (tail):`, tail)
			if (stopping)
				return reject(
					new StageWorkerFailure(
						"stopped",
						`the ${args.script} stage was stopped`
					)
				)
			if (failed !== null) {
				log(`${args.script} stage error:`, failed)
				return reject(
					new StageWorkerFailure(
						"failed",
						`the ${args.script} stage reported an error`
					)
				)
			}
			if (startError !== null)
				log(`${args.script} stage error:`, startError)
			reject(
				new StageWorkerFailure(
					"exited",
					`the ${args.script} stage ended without a result (code ${code})`
				)
			)
		})
		args.onStart?.(worker)
	})
}

/** Plain reasons per stage: what the engine was doing. */
const FAILED_REASON: Record<StageScript | "archive", string> = {
	export: "the old database engine could not read the copy",
	schema: "the old database engine could not write the database layout",
	restore: "the new database engine could not load the data",
	probe: "the probe could not reopen the converted database",
	archive: "the old database engine could not write the archive"
}

async function runStageInWorker<T>(
	label: StageScript | "archive",
	script: StageScript,
	job: object,
	onStart?: (w: Worker) => void,
	onProgress?: (progress: EngineConversionProgress) => void
): Promise<T> {
	try {
		return (await runStageWorker({
			script,
			job,
			onStart,
			onProgress
		})) as T
	} catch (e) {
		if (e instanceof StageWorkerFailure) {
			throw new EngineConversionStop(
				e.kind === "stopped"
					? "Serene Pub was stopped while this step was running."
					: FAILED_REASON[label],
				e
			)
		}
		throw e
	}
}

const sourceDir = (workDir: string) => path.join(workDir, "source")
const exportDir = (workDir: string) => path.join(workDir, "export")

/** Reflink where the filesystem offers it, a plain copy elsewhere. */
export function copyStage(source: string, workDir: string): void {
	fs.mkdirSync(workDir, { recursive: true })
	try {
		fs.cpSync(source, sourceDir(workDir), {
			recursive: true,
			mode: fs.constants.COPYFILE_FICLONE,
			errorOnExist: true,
			force: false
		})
	} catch (e) {
		throw new EngineConversionStop(
			"the database folder could not be copied",
			e
		)
	}
}

export interface ExportStageResult {
	textBytes: number
	tables: number
	rows: number
	pages: number
}

export function exportStage(args: {
	workDir: string
	failAt?: string
	onStart?: (worker: Worker) => void
}): Promise<ExportStageResult> {
	return runStageInWorker<ExportStageResult>(
		"export",
		"export",
		{
			entry: resolveEngineEntry("engine16"),
			dataDir: sourceDir(args.workDir),
			outDir: exportDir(args.workDir),
			pageBytes: PAGE_BYTES,
			failAt: args.failAt
		},
		args.onStart
	)
}

/**
 * 🚧 ★ What the table check found. It runs in the schema stage on the old
 * engine's in-memory clone, after both `pg_dump` sections: for each table, one
 * valid non-partial btree index's leaf entries must point at blocks and line
 * pointers that exist in the table's file. It never fails a conversion.
 */
export interface TableCheckResult {
	/** False when the check did not run at all; `reason` says why, and every table counts as unchecked. */
	checked: boolean
	/** Why the check did not run (server log and record only); null when it ran. */
	reason: string | null
	/** Tables whose index lists rows missing from their file: `name` in `public`, `schema.name` elsewhere. */
	suspectTables: string[]
	/** Tables not looked at: no usable index, a query that failed, or the time budget ran out. */
	uncheckedTables: number
	checkedTables: number
	/** Index entries looked at. */
	entries: number
	ms: number
}

/**
 * How long the table check may run before it stops and counts the rest as not
 * checked. Enforced between chunks inside the Worker: the old engine runs each
 * query synchronously, so no timer fires during one.
 */
export const TABLE_CHECK_BUDGET_MS = 30_000

/** A result that came back malformed or not at all reads as "did not run". */
function tableCheckOf(result: unknown): TableCheckResult {
	const r = (result as { tableCheck?: Partial<TableCheckResult> } | null)
		?.tableCheck
	if (
		!r ||
		typeof r.checked !== "boolean" ||
		!Array.isArray(r.suspectTables)
	) {
		return {
			checked: false,
			reason: "the schema stage returned no table check",
			suspectTables: [],
			uncheckedTables: 0,
			checkedTables: 0,
			entries: 0,
			ms: 0
		}
	}
	return {
		checked: r.checked,
		reason: typeof r.reason === "string" ? r.reason : null,
		suspectTables: r.suspectTables.map(String),
		uncheckedTables: Number(r.uncheckedTables) || 0,
		checkedTables: Number(r.checkedTables) || 0,
		entries: Number(r.entries) || 0,
		ms: Number(r.ms) || 0
	}
}

/** Writes pre.sql and post.sql, then `statements.json` (`{ pre, post }`) for the restore stage, and returns the table check's result. */
export async function schemaStage(args: {
	workDir: string
	failAt?: string
	onStart?: (worker: Worker) => void
	/** Test seam: the extension bundle's URL; null runs without it. Absent: the shipped bundle. */
	pageinspectBundle?: string | null
	/** Test seam: the table check's budget. */
	tableCheckBudgetMs?: number
}): Promise<TableCheckResult> {
	const dir = exportDir(args.workDir)
	const result = await runStageInWorker<unknown>(
		"schema",
		"schema",
		{
			mode: "schema",
			entry: resolveEngineEntry("engine16"),
			toolsEntry: resolveEngineEntry("tools16"),
			dataDir: sourceDir(args.workDir),
			outDir: dir,
			pageinspectBundle:
				args.pageinspectBundle === undefined
					? resolvePageinspectBundle()
					: args.pageinspectBundle,
			tableCheckBudgetMs:
				args.tableCheckBudgetMs ?? TABLE_CHECK_BUDGET_MS,
			failAt: args.failAt
		},
		args.onStart
	)
	const tableCheck = tableCheckOf(result)
	const notChecked = (
		result as { tableCheck?: { notChecked?: unknown } } | null
	)?.tableCheck?.notChecked
	if (tableCheck.checked && Array.isArray(notChecked) && notChecked.length) {
		log(
			`table check: ${tableCheck.uncheckedTables} not checked (${notChecked
				.map(
					(n: { table?: unknown; why?: unknown }) =>
						`${n?.table}: ${n?.why}`
				)
				.join("; ")})`
		)
	}
	if (!tableCheck.checked) {
		log(`table check did not run: ${tableCheck.reason}`)
	} else if (tableCheck.suspectTables.length > 0) {
		log(
			`table check: the index of ${tableCheck.suspectTables.join(", ")} lists rows the table's file no longer holds`
		)
	}
	try {
		const pre = dumpStatements(
			fs.readFileSync(path.join(dir, "pre.sql"), "utf8")
		)
		const post = dumpStatements(
			fs.readFileSync(path.join(dir, "post.sql"), "utf8")
		)
		fs.writeFileSync(
			path.join(dir, "statements.json"),
			JSON.stringify({ pre, post })
		)
	} catch (e) {
		throw new EngineConversionStop(FAILED_REASON.schema, e)
	}
	return tableCheck
}

export function restoreStage(args: {
	workDir: string
	target: string
	failAt?: string
	onStart?: (worker: Worker) => void
	onProgress?: (progress: EngineConversionProgress) => void
}): Promise<RestoreReport> {
	return runStageInWorker<RestoreReport>(
		"restore",
		"restore",
		{
			entry: resolveEngineEntry("engine18"),
			target: args.target,
			// Fast, unsynced load: sealTarget fsyncs the folder before use.
			openOptions: engine18CreateOptions({ bulkLoad: true }),
			exportDir: exportDir(args.workDir),
			statementsFile: path.join(
				exportDir(args.workDir),
				"statements.json"
			),
			failAt: args.failAt
		},
		args.onStart,
		args.onProgress
	)
}

/**
 * Reopens the closed target in the probe stage, compares everything with the
 * export, then deletes the export folder.
 */
export async function verifyStage(args: {
	workDir: string
	target: string
	restored: RestoreReport
	failAt?: string
	onStart?: (worker: Worker) => void
}): Promise<void> {
	const probe = await runStageInWorker<ProbeReport>(
		"probe",
		"probe",
		{
			entry: resolveEngineEntry("engine18"),
			target: args.target,
			openOptions: engine18OpenOptions(),
			tables: [...RESTORE_PROBE_TABLES],
			failAt: args.failAt
		},
		args.onStart
	)
	const manifest = JSON.parse(
		fs.readFileSync(
			path.join(exportDir(args.workDir), "manifest.json"),
			"utf8"
		)
	) as ExportManifest
	const { ok, problems } = compareVerification(manifest, args.restored, probe)
	if (!ok) {
		for (const p of problems) log(`verification: ${p.check}: ${p.detail}`)
		throw new EngineConversionStop(
			`the converted copy did not match the original (${problems.length} ${problems.length === 1 ? "difference" : "differences"})`
		)
	}
	fs.rmSync(exportDir(args.workDir), {
		recursive: true,
		force: true,
		maxRetries: 5,
		retryDelay: 200
	})
}

/**
 * Syncs one file or folder. A file is opened for writing: Windows refuses to
 * sync a handle opened read-only. A folder can only be opened for reading.
 */
function fsyncPath(
	p: string,
	ignoreErrors: boolean,
	kind: "file" | "folder" = "file"
): void {
	let fd: number | null = null
	try {
		fd = fs.openSync(p, kind === "file" ? "r+" : "r")
		fs.fsyncSync(fd)
	} catch (e) {
		if (!ignoreErrors) throw e
	} finally {
		if (fd !== null) fs.closeSync(fd)
	}
}

/**
 * Syncs every file of `target`, then every folder bottom-up, the target folder
 * last. Neither engine syncs its data files (pg-2c), so this is the only real
 * file sync in the path. Windows cannot sync a folder: that error is ignored.
 */
export function sealTarget(target: string): void {
	const files: string[] = []
	const dirs: string[] = []
	const walk = (dir: string) => {
		dirs.push(dir)
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			const p = path.join(dir, e.name)
			if (e.isDirectory()) walk(p)
			else if (e.isFile()) files.push(p)
		}
	}
	try {
		walk(target)
		for (const f of files) fsyncPath(f, false)
		for (const d of dirs.reverse())
			fsyncPath(d, process.platform === "win32", "folder")
	} catch (e) {
		throw new EngineConversionStop(
			"the converted database could not be saved to disk",
			e
		)
	}
}

/**
 * The old engine's own gzip dump of the working copy, written as `.partial`
 * then renamed, with a `.meta.json` companion built from the caller's
 * `archiveMeta` (without `lock`). `wrote` reports each file the moment it has
 * its final name, so a failure removes only what this run wrote.
 */
export async function archiveStage(args: {
	workDir: string
	archiveTo: string
	archiveMeta: Record<string, unknown>
	failAt?: string
	wrote: (what: "archive" | "companion") => void
	onStart?: (worker: Worker) => void
}): Promise<{ companion: string }> {
	const partial = args.archiveTo + ".partial"
	const companion = args.archiveTo + BACKUP_META_SUFFIX
	await runStageInWorker<unknown>(
		"archive",
		"schema",
		{
			mode: "archive",
			entry: resolveEngineEntry("engine16"),
			dataDir: sourceDir(args.workDir),
			partialPath: partial,
			failAt: args.failAt
		},
		args.onStart
	)
	try {
		fs.renameSync(partial, args.archiveTo)
		args.wrote("archive")
		const meta = { ...args.archiveMeta }
		delete meta.lock
		const companionPartial = companion + ".partial"
		fs.writeFileSync(companionPartial, JSON.stringify(meta, null, 2))
		fsyncPath(companionPartial, false)
		fs.renameSync(companionPartial, companion)
		args.wrote("companion")
		fsyncPath(args.archiveTo, false)
		fsyncPath(
			path.dirname(args.archiveTo),
			process.platform === "win32",
			"folder"
		)
	} catch (e) {
		throw new EngineConversionStop(FAILED_REASON.archive, e)
	}
	return { companion }
}
