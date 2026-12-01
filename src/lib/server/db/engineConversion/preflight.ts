import fs from "node:fs"
import os from "node:os"
import path from "node:path"

const GiB = 1024 ** 3
const MiB = 1024 ** 2

/** Export text is 1.18x the source (measured: 309 MB source, 364.8 MB export). */
const EXPORT_FACTOR = 1.18
/** The converted target with the WAL cap is 0.92x the source (284.2 MB of 309 MB). */
const TARGET_FACTOR = 0.92
/** The gzip archive is 0.35x the source (106.7 MB of 309 MB). */
const ARCHIVE_FACTOR = 0.35
/** Safety margin: the larger of this and 10% of the source. */
const MARGIN_MIN_BYTES = 256 * MiB
const MARGIN_FACTOR = 0.1
/** Memory starting rule: the larger of 2 GiB and 1 GiB + 3x the source. */
const MEMORY_FLOOR_BYTES = 2 * GiB
const MEMORY_BASE_BYTES = 1 * GiB
const MEMORY_SOURCE_FACTOR = 3

/** Sum of regular file sizes under `dir`, recursive. Uses lstat; opens nothing. */
export function directoryBytes(dir: string): number {
	let total = 0
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const p = path.join(dir, entry.name)
		if (entry.isDirectory()) total += directoryBytes(p)
		else if (entry.isFile()) total += fs.lstatSync(p).size
	}
	return total
}

/**
 * Memory is a measurement only: the report carries the starting rule's verdict
 * and the caller always tries ("Always try, and report if it fails").
 */
export function measureMemory(sourceBytes: number): {
	totalBytes: number
	constrainedBytes: number | null
	availableBytes: number
	ruleBytes: number
	belowRule: boolean
} {
	const totalBytes = os.totalmem()
	const c = process.constrainedMemory?.()
	const constrainedBytes =
		typeof c === "number" && c > 0 && c <= totalBytes ? c : null
	const availableBytes =
		constrainedBytes === null
			? totalBytes
			: Math.min(totalBytes, constrainedBytes)
	const ruleBytes = Math.max(
		MEMORY_FLOOR_BYTES,
		MEMORY_BASE_BYTES + MEMORY_SOURCE_FACTOR * sourceBytes
	)
	return {
		totalBytes,
		constrainedBytes,
		availableBytes,
		ruleBytes,
		belowRule: availableBytes < ruleBytes
	}
}

function nearestExisting(p: string): string {
	let cur = path.resolve(p)
	while (!fs.existsSync(cur)) {
		const up = path.dirname(cur)
		if (up === cur) break
		cur = up
	}
	return cur
}

function freeBytesAt(p: string): number {
	const s = fs.statfsSync(p)
	return Number(s.bavail) * Number(s.bsize)
}

function gb(bytes: number): string {
	return (bytes / 1e9).toFixed(1)
}

/**
 * Disk is the one refusal. The need is a sum: working copy, export, target,
 * archive and margin. When `exportBytes` is given the export is already on
 * disk, so the need is target + archive + margin. An archive on another
 * filesystem is checked against that filesystem separately.
 */
export function preflightDisk(args: {
	sourceBytes: number
	workDir: string
	archiveTo: string
	exportBytes?: number
}): { ok: boolean; needBytes: number; freeBytes: number; reason?: string } {
	const s = args.sourceBytes
	const margin = Math.max(MARGIN_MIN_BYTES, MARGIN_FACTOR * s)
	const target = TARGET_FACTOR * s
	const archive = ARCHIVE_FACTOR * s
	const work = nearestExisting(args.workDir)
	const archiveAt = nearestExisting(args.archiveTo)
	const separate = fs.statSync(work).dev !== fs.statSync(archiveAt).dev

	const workNeed =
		args.exportBytes === undefined
			? s + EXPORT_FACTOR * s + target + margin + (separate ? 0 : archive)
			: target + margin + (separate ? 0 : archive)
	const workFree = freeBytesAt(work)

	const refusal = (need: number, free: number) => ({
		ok: false,
		needBytes: Math.ceil(need),
		freeBytes: free,
		reason: `there is not enough free space on this drive: about ${gb(need)} GB is needed and ${gb(free)} GB is free`
	})

	if (workFree < workNeed) return refusal(workNeed, workFree)
	if (separate) {
		const archiveFree = freeBytesAt(archiveAt)
		if (archiveFree < archive) return refusal(archive, archiveFree)
	}
	return { ok: true, needBytes: Math.ceil(workNeed), freeBytes: workFree }
}
