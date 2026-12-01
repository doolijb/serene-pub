/**
 * Writes the `meta.json` `engineConversion` record.
 *
 * Node builtins and `lock.js` only, plus types: the recovery command imports
 * this file under `tsx`, which cannot load the converter's stage scripts (they run in Workers).
 * `meta.json` also holds the lock and the crypto secret key, so every write is
 * a read-modify-write that changes the one field and refuses a file it cannot
 * parse; it never recreates one.
 */
import { readMetaFile, writeMetaFile } from "../lock.js"
import type { EngineConversionRecord } from "./state"

/** The Postgres major a conversion starts from. */
export const CONVERSION_FROM_MAJOR = 16
/** The Postgres major of the engine this build opens databases with, and the one a conversion ends at. `scripts/check-db-lock.js` keeps a literal copy that its test pins to this. */
export const RUNNING_ENGINE_MAJOR = 18

/** Merges `patch` into `meta.json` `engineConversion`; `null` removes the field. Throws a plain Error on a `meta.json` that cannot be parsed. Returns the record written (null when removed). */
export function patchEngineConversionRecord(
	metaPath: string,
	patch: Partial<EngineConversionRecord> | null
): EngineConversionRecord | null {
	const read = readMetaFile(metaPath)
	if (!read.ok) {
		throw new Error(
			read.missing
				? "meta.json is missing; the conversion record was not written"
				: "meta.json could not be read; the conversion record was not written"
		)
	}
	const meta = read.meta as Record<string, unknown>
	if (patch === null) {
		delete meta.engineConversion
		writeMetaFile(metaPath, meta)
		return null
	}
	const current = meta.engineConversion
	const base =
		current && typeof current === "object" && !Array.isArray(current)
			? (current as EngineConversionRecord)
			: {}
	const next: EngineConversionRecord = { ...base, ...patch }
	meta.engineConversion = next
	writeMetaFile(metaPath, meta)
	return next
}

/**
 * What Try again and the command line call. A failed swap keeps its record so
 * the next start resumes the swap from disk; a failure at any other stage
 * removes the record so the next start converts afresh.
 */
export function clearEngineConversionFailure(metaPath: string): {
	cleared: boolean
	resumesSwap: boolean
} {
	const read = readMetaFile(metaPath)
	if (!read.ok) return { cleared: false, resumesSwap: false }
	const field = (read.meta as Record<string, unknown>).engineConversion
	if (!field || typeof field !== "object" || Array.isArray(field)) {
		return { cleared: false, resumesSwap: false }
	}
	const record = field as EngineConversionRecord
	if (!record.failure) return { cleared: false, resumesSwap: false }
	if (record.stage === "swap") {
		patchEngineConversionRecord(metaPath, { failure: null })
		return { cleared: true, resumesSwap: true }
	}
	patchEngineConversionRecord(metaPath, null)
	return { cleared: true, resumesSwap: false }
}
