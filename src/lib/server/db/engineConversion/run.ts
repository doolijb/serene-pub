import fs from "node:fs"
import path from "node:path"
import { BACKUP_META_SUFFIX } from "../recovery"
import { directoryBytes, measureMemory, preflightDisk } from "./preflight"
import {
	archiveStage,
	EngineConversionStop,
	copyStage,
	exportStage,
	restoreStage,
	schemaStage,
	sealTarget,
	type TableCheckResult,
	verifyStage
} from "./stages"
import type { VerificationFacts } from "./verify"

/**
 * How far the restore stage is: bytes of row data loaded (`data`), then
 * post-data statements run (`statements`: indexes, constraints).
 */
export interface EngineConversionProgress {
	phase: "data" | "statements"
	done: number
	total: number
}

export type EngineConversionStage =
	| "preflight"
	| "copy"
	| "export"
	| "schema"
	| "restore"
	| "verify"
	| "seal"
	| "archive"

type StagePoint =
	| "export:page"
	| "schema:dump"
	| "archive:write"
	| "restore:data"
	| "probe:open"

export interface EngineConversionOptions {
	/** A Postgres 16 PGlite data directory; never opened, never written. */
	source: string
	/** Must not exist; created; holds `source/` and `export/`. */
	workDir: string
	/** Must not exist; the sealed Postgres 18 directory. */
	target: string
	/** Must not exist; the Postgres 16 archive (.tgz) written before the swap. */
	archiveTo: string
	/** The `meta.json` content for the companion; the library reads no `meta.json`. */
	archiveMeta: Record<string, unknown>
	/** Called at each stage start; errors from it are ignored. */
	onStage?: (stage: EngineConversionStage) => void
	/** How far the restore stage is; errors from it are ignored. */
	onProgress?: (progress: EngineConversionProgress) => void
	/** Test seam: a stage (fails at its end) or a point inside a stage (the stage's Worker ends itself). */
	failAt?: EngineConversionStage | StagePoint
}

export interface EngineConversionPreflight {
	disk: ReturnType<typeof preflightDisk>
	memory: ReturnType<typeof measureMemory>
}

export interface EngineConversionSuccess {
	ok: true
	target: string
	archive: string
	companion: string
	preflight: EngineConversionPreflight
	/** The restored side's facts (the verification manifest). */
	facts: VerificationFacts
	/** 🚧 ★ What the table check found on the old engine's clone; never a reason to fail. */
	tableCheck: TableCheckResult
	measurements: {
		stageMs: Partial<Record<EngineConversionStage, number>>
		/**
		 * The largest resident memory the whole process reached up to the end of
		 * the conversion, in MB. It includes everything the process did before
		 * it: the stages run in Workers inside this process, so no per-stage
		 * peak exists.
		 */
		processPeakRssMB: number
		bytes: {
			source: number
			exportText: number
			target: number
			archive: number
			peakWorking: number
		}
	}
}

export interface EngineConversionFailure {
	ok: false
	stage: EngineConversionStage
	reason: string
	preflight?: EngineConversionPreflight
}

export type EngineConversionResult =
	| EngineConversionSuccess
	| EngineConversionFailure

/** Fallback reasons when a stage fails without a plain reason of its own. */
const STAGE_FAILED: Record<EngineConversionStage, string> = {
	preflight: "the conversion could not start",
	copy: "the database folder could not be copied",
	export: "the old database engine could not read the copy",
	schema: "the old database engine could not write the database layout",
	restore: "the new database engine could not load the data",
	verify: "the converted copy could not be checked",
	seal: "the converted database could not be saved to disk",
	archive: "the old database engine could not write the archive"
}

const isPoint = (v: string | undefined): v is StagePoint =>
	v !== undefined && v.includes(":")

const inside = (parent: string, child: string) => {
	const rel = path.relative(parent, child)
	return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel)
}

const rmTree = (p: string) =>
	fs.rmSync(p, {
		recursive: true,
		force: true,
		maxRetries: 5,
		retryDelay: 200
	})

export interface WorkFolderConversionOptions {
	/** Holds `source/`, a Postgres 16 data directory that is a copy (the old engine writes to it). Gains `export/` while this runs. */
	workDir: string
	/** Must not exist; the sealed Postgres 18 directory. */
	target: string
	/** Bytes of `source/`, for the disk recheck once the export is measured. */
	sourceBytes: number
	/** Where an archive is written afterwards, for that recheck; when absent the work folder's drive is used. */
	archiveTo?: string
	onStage?: (stage: EngineConversionStage) => void
	onProgress?: (progress: EngineConversionProgress) => void
	failAt?: EngineConversionOptions["failAt"]
}

export interface WorkFolderConversionSuccess {
	ok: true
	facts: VerificationFacts
	/** 🚧 ★ What the table check found on the old engine's clone; never a reason to fail. */
	tableCheck: TableCheckResult
	stageMs: Partial<Record<EngineConversionStage, number>>
	/**
	 * The largest resident memory the whole process reached up to the end of
	 * the conversion, in MB. It includes everything the process did before it:
	 * the stages run in Workers inside this process, so no per-stage peak
	 * exists.
	 */
	processPeakRssMB: number
	exportTextBytes: number
	/** The largest the work folder (plus the target, when outside it) grew, in bytes. */
	peakWorkingBytes: number
}

export type WorkFolderConversionResult =
	| WorkFolderConversionSuccess
	| EngineConversionFailure

/**
 * Runs the export, schema, restore, verify and seal stages on a work folder
 * whose `source/` is already filled. Never throws. A failure deletes the work
 * folder and the target; a success leaves `source/` in place.
 */
export async function convertWorkFolder(
	options: WorkFolderConversionOptions
): Promise<WorkFolderConversionResult> {
	const { workDir, target, sourceBytes } = options
	const archiveTo = options.archiveTo ?? workDir
	const stageMs: WorkFolderConversionSuccess["stageMs"] = {}
	let stage: EngineConversionStage = "export"

	const begin = (s: EngineConversionStage) => {
		stage = s
		try {
			options.onStage?.(s)
		} catch {
			// A listener's error never stops a conversion.
		}
		return performance.now()
	}
	const end = (s: EngineConversionStage, t0: number) => {
		stageMs[s] = Math.round(performance.now() - t0)
		if (options.failAt === s) {
			throw new EngineConversionStop(
				`the conversion was stopped on purpose at the ${s} stage (test)`
			)
		}
	}
	const stagePoint = (...names: StagePoint[]) =>
		isPoint(options.failAt) && names.includes(options.failAt)
			? options.failAt
			: undefined

	try {
		let t0 = begin("export")
		const exported = await exportStage({
			workDir,
			failAt: stagePoint("export:page")
		})
		const again = preflightDisk({
			sourceBytes,
			workDir,
			archiveTo,
			exportBytes: exported.textBytes
		})
		if (!again.ok) {
			throw new EngineConversionStop(
				again.reason ?? "there is not enough free space"
			)
		}
		let peakWorking = directoryBytes(workDir)
		end("export", t0)

		t0 = begin("schema")
		const tableCheck = await schemaStage({
			workDir,
			failAt: stagePoint("schema:dump")
		})
		end("schema", t0)

		t0 = begin("restore")
		const restored = await restoreStage({
			workDir,
			target,
			failAt: stagePoint("restore:data"),
			onProgress: options.onProgress
		})
		const targetOutside = !inside(workDir, target)
		peakWorking = Math.max(
			peakWorking,
			directoryBytes(workDir) +
				(targetOutside ? directoryBytes(target) : 0)
		)
		end("restore", t0)

		t0 = begin("verify")
		await verifyStage({
			workDir,
			target,
			restored,
			failAt: stagePoint("probe:open")
		})
		end("verify", t0)

		t0 = begin("seal")
		sealTarget(target)
		end("seal", t0)

		return {
			ok: true,
			facts: restored.facts,
			tableCheck,
			stageMs,
			processPeakRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
			exportTextBytes: exported.textBytes,
			peakWorkingBytes: peakWorking
		}
	} catch (e) {
		const reason =
			e instanceof EngineConversionStop ? e.reason : STAGE_FAILED[stage]
		console.error("[engine conversion]", `failed at ${stage}:`, e)
		try {
			rmTree(workDir)
			rmTree(target)
		} catch (cleanup) {
			console.error("[engine conversion]", "cleanup failed:", cleanup)
		}
		return { ok: false, stage, reason }
	}
}

/**
 * Converts a Postgres 16 PGlite data directory into a sealed Postgres 18 one
 * plus a Postgres 16 archive. Never throws. The original is never opened: the
 * old engine only opens the working copy. Any failure deletes what this run
 * made and leaves `source` untouched.
 */
export async function convertDirectory(
	options: EngineConversionOptions
): Promise<EngineConversionResult> {
	const { source, workDir, target, archiveTo } = options
	const stageMs: EngineConversionSuccess["measurements"]["stageMs"] = {}
	let stage: EngineConversionStage = "preflight"
	let preflight: EngineConversionPreflight | undefined
	let owned = false
	let wroteArchive = false
	let wroteCompanion = false
	const companion = archiveTo + BACKUP_META_SUFFIX

	const begin = (s: EngineConversionStage) => {
		stage = s
		try {
			options.onStage?.(s)
		} catch {
			// A listener's error never stops a conversion.
		}
		return performance.now()
	}
	const end = (s: EngineConversionStage, t0: number) => {
		stageMs[s] = Math.round(performance.now() - t0)
		if (options.failAt === s) {
			throw new EngineConversionStop(
				`the conversion was stopped on purpose at the ${s} stage (test)`
			)
		}
	}
	const stagePoint = (...names: StagePoint[]) =>
		isPoint(options.failAt) && names.includes(options.failAt)
			? options.failAt
			: undefined

	try {
		let t0 = begin("preflight")
		let sourceBytes: number
		try {
			const version = fs
				.readFileSync(path.join(source, "PG_VERSION"), "utf8")
				.trim()
			if (version !== "16") {
				throw new EngineConversionStop(
					"the database folder is not in the format this conversion reads"
				)
			}
			sourceBytes = directoryBytes(source)
		} catch (e) {
			if (e instanceof EngineConversionStop) throw e
			throw new EngineConversionStop(
				"the database folder could not be read",
				e
			)
		}
		for (const [p, what] of [
			[workDir, "the working folder"],
			[target, "the target folder"],
			[archiveTo, "the archive file"],
			[archiveTo + ".partial", "the archive file"]
		] as const) {
			if (fs.existsSync(p)) {
				throw new EngineConversionStop(`${what} already exists`)
			}
		}
		const memory = measureMemory(sourceBytes)
		const disk = preflightDisk({ sourceBytes, workDir, archiveTo })
		preflight = { disk, memory }
		if (!disk.ok) {
			throw new EngineConversionStop(
				disk.reason ?? "there is not enough free space"
			)
		}
		owned = true
		end("preflight", t0)

		t0 = begin("copy")
		copyStage(source, workDir)
		end("copy", t0)

		const converted = await convertWorkFolder({
			workDir,
			target,
			sourceBytes,
			archiveTo,
			onStage: options.onStage,
			onProgress: options.onProgress,
			failAt: options.failAt
		})
		if (!converted.ok) {
			owned = false
			try {
				rmTree(archiveTo + ".partial")
				rmTree(companion + ".partial")
			} catch (cleanup) {
				console.error("[engine conversion]", "cleanup failed:", cleanup)
			}
			return { ...converted, ...(preflight ? { preflight } : {}) }
		}
		Object.assign(stageMs, converted.stageMs)
		let peakWorking = converted.peakWorkingBytes
		const working = () =>
			directoryBytes(workDir) +
			(inside(workDir, target) ? 0 : directoryBytes(target))

		t0 = begin("archive")
		await archiveStage({
			workDir,
			archiveTo,
			archiveMeta: options.archiveMeta,
			failAt: stagePoint("archive:write"),
			wrote: (what) => {
				if (what === "archive") wroteArchive = true
				else wroteCompanion = true
			}
		})
		const archiveBytes = fs.statSync(archiveTo).size
		peakWorking = Math.max(
			peakWorking,
			working() + (inside(workDir, archiveTo) ? 0 : archiveBytes)
		)
		end("archive", t0)

		rmTree(path.join(workDir, "source"))
		if (fs.readdirSync(workDir).length === 0) fs.rmdirSync(workDir)

		return {
			ok: true,
			target,
			archive: archiveTo,
			companion,
			preflight,
			facts: converted.facts,
			tableCheck: converted.tableCheck,
			measurements: {
				stageMs,
				processPeakRssMB: Math.round(
					process.resourceUsage().maxRSS / 1024
				),
				bytes: {
					source: sourceBytes,
					exportText: converted.exportTextBytes,
					target: directoryBytes(target),
					archive: archiveBytes,
					peakWorking
				}
			}
		}
	} catch (e) {
		const reason =
			e instanceof EngineConversionStop ? e.reason : STAGE_FAILED[stage]
		console.error("[engine conversion]", `failed at ${stage}:`, e)
		if (owned) {
			try {
				rmTree(workDir)
				rmTree(target)
				rmTree(archiveTo + ".partial")
				rmTree(companion + ".partial")
				if (wroteArchive) rmTree(archiveTo)
				if (wroteCompanion) rmTree(companion)
			} catch (cleanup) {
				console.error("[engine conversion]", "cleanup failed:", cleanup)
			}
		}
		return { ok: false, stage, reason, ...(preflight ? { preflight } : {}) }
	}
}
