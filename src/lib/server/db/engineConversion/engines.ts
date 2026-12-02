import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import {
	PGlite as PGlite18,
	type PGliteOptions as PGlite18Options
} from "@electric-sql/pglite"

export type EngineEntry = "engine16" | "tools16" | "engine18"

/** The one map of package specifiers; a swap edits only this map and the static import above. */
const ENTRY_SPECIFIERS: Record<EngineEntry, string> = {
	engine16: "pglite-pg16",
	tools16: "pglite-tools-pg16/pg_dump",
	engine18: "@electric-sql/pglite"
}

/**
 * The `file://` URL a stage Worker imports an entry from.
 *
 * Resolved by the parent, which is inside the app's module graph; a stage
 * Worker runs eval'd text with no file of its own to resolve from. The bare specifier is
 * the last resort and works whenever the working directory is the install root.
 */
export function resolveEngineEntry(which: EngineEntry): string {
	const spec = ENTRY_SPECIFIERS[which]
	const from = [
		() => createRequire(import.meta.url).resolve(spec),
		() => createRequire(path.join(process.cwd(), "index.js")).resolve(spec)
	]
	for (const attempt of from) {
		try {
			return pathToFileURL(attempt()).href
		} catch {
			// Try the next one; the bare specifier below is the last resort.
		}
	}
	return spec
}

/**
 * The `file://` URL of the old engine's `pageinspect` extension bundle
 * (`pageinspect.tar.gz` beside the 16 engine's entry), or null when it is not
 * there. The table check in the schema stage loads it; `scripts/prune-dist.js`
 * keeps it in the bundle. The stage Worker builds the extension object from
 * this string: functions do not survive `workerData`.
 */
export function resolvePageinspectBundle(): string | null {
	const entry = resolveEngineEntry("engine16")
	if (!entry.startsWith("file:")) return null
	try {
		const file = path.join(
			path.dirname(fileURLToPath(entry)),
			"pageinspect.tar.gz"
		)
		return fs.existsSync(file) ? pathToFileURL(file).href : null
	} catch {
		return null
	}
}

/**
 * Options for every open of the 18 engine.
 *
 * The engine ships with `-F` (fsync off) and an unsynced WAL. Dropping `-F` and
 * adding `wal_sync_method=open_datasync` gives the `O_SYNC` WAL the 16 engine
 * has (pg-2c). Nothing is stored in the data directory, so these are passed on every
 * open; test instances may keep the shipped flags for speed. The result is
 * JSON-serialisable so a parent can hand it to a stage Worker. Callers never pass
 * their own `startParams`.
 */
export function engine18OpenOptions(extra?: PGlite18Options): PGlite18Options {
	if (extra?.startParams !== undefined) {
		throw new Error(
			"engine18OpenOptions: startParams are set by the helper, not the caller"
		)
	}
	return {
		...extra,
		startParams: PGlite18.defaultStartParams
			.filter((x) => x !== "-F")
			.concat(["-c", "wal_sync_method=open_datasync"])
	}
}

/**
 * Options for creating a database directory with the 18 engine.
 *
 * One function creates a directory: the converter's target and a fresh pub get
 * the same settings, so every pub has the same WAL cap. `postgresqlconf` is
 * written at initdb and persists in the folder; on an existing folder it
 * applies to that open only, so pass this only when the folder does not exist.
 *
 * `bulkLoad` keeps the engine's shipped start flags (`-F`, unsynced WAL) for
 * that one open. Only the converter's restore stage passes it: its target is a
 * throwaway folder that the seal stage fsyncs file by file before anything uses
 * it, and an interrupted conversion discards the folder and starts again. With
 * the `O_SYNC` WAL, loading a large pub on a hard drive took hours (every WAL
 * write waited on the disk). Start flags are not stored in the folder, so every
 * later open gets the durable settings again.
 */
export function engine18CreateOptions(opts?: {
	bulkLoad?: boolean
}): PGlite18Options {
	const postgresqlconf = "max_wal_size = 64MB\nmin_wal_size = 32MB"
	if (opts?.bulkLoad) {
		return {
			postgresqlconf,
			startParams: [...PGlite18.defaultStartParams]
		}
	}
	return engine18OpenOptions({ postgresqlconf })
}
