import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { directoryBytes, measureMemory, preflightDisk } from "./preflight"

const GiB = 1024 ** 3
const MiB = 1024 ** 2

const made: string[] = []
function tempDir(): string {
	const d = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg3-"))
	made.push(d)
	return d
}

afterEach(() => {
	vi.restoreAllMocks()
	for (const d of made.splice(0))
		fs.rmSync(d, { recursive: true, force: true })
})

describe("measureMemory", () => {
	it("returns the smaller of the two figures", () => {
		vi.spyOn(os, "totalmem").mockReturnValue(16 * GiB)
		vi.spyOn(process, "constrainedMemory").mockReturnValue(4 * GiB)
		const m = measureMemory(0)
		expect(m.availableBytes).toBe(4 * GiB)
		expect(m.constrainedBytes).toBe(4 * GiB)
		expect(m.totalBytes).toBe(16 * GiB)
	})

	it.each([0, undefined, 32 * GiB])("treats %s as no constraint", (v) => {
		vi.spyOn(os, "totalmem").mockReturnValue(16 * GiB)
		vi.spyOn(process, "constrainedMemory").mockReturnValue(v as number)
		const m = measureMemory(0)
		expect(m.constrainedBytes).toBeNull()
		expect(m.availableBytes).toBe(16 * GiB)
	})

	it("reports below the rule and never refuses", () => {
		vi.spyOn(os, "totalmem").mockReturnValue(512 * MiB)
		vi.spyOn(process, "constrainedMemory").mockReturnValue(0)
		const m = measureMemory(300 * MiB)
		expect(m.belowRule).toBe(true)
		expect(m).not.toHaveProperty("ok")
		expect(() => measureMemory(300 * MiB)).not.toThrow()
	})

	it("is not below the rule on a big machine", () => {
		vi.spyOn(os, "totalmem").mockReturnValue(64 * GiB)
		vi.spyOn(process, "constrainedMemory").mockReturnValue(0)
		expect(measureMemory(300 * MiB).belowRule).toBe(false)
	})

	it("computes the rule as max(2 GiB, 1 GiB + 3 x source)", () => {
		expect(measureMemory(0).ruleBytes).toBe(2 * GiB)
		expect(measureMemory(100 * MiB).ruleBytes).toBe(2 * GiB)
		expect(measureMemory(1 * GiB).ruleBytes).toBe(4 * GiB)
	})
})

describe("directoryBytes", () => {
	it("sums nested regular files", () => {
		const d = tempDir()
		fs.writeFileSync(path.join(d, "a"), Buffer.alloc(100))
		fs.mkdirSync(path.join(d, "x", "y"), { recursive: true })
		fs.writeFileSync(path.join(d, "x", "b"), Buffer.alloc(50))
		fs.writeFileSync(path.join(d, "x", "y", "c"), Buffer.alloc(7))
		expect(directoryBytes(d)).toBe(157)
	})
})

describe("preflightDisk", () => {
	let root: string
	beforeEach(() => {
		root = tempDir()
	})

	function stubFree(bytes: number) {
		vi.spyOn(fs, "statfsSync").mockReturnValue({
			bavail: bytes,
			bsize: 1
		} as unknown as fs.StatsFs)
	}

	const SOURCE = 1000 * MiB
	// work 1.00 + export 1.18 + target 0.92 + archive 0.35 + margin max(256 MiB, 0.10)
	const margin = Math.max(256 * MiB, 0.1 * SOURCE)
	const FULL = SOURCE + 1.18 * SOURCE + 0.92 * SOURCE + 0.35 * SOURCE + margin
	const REST = 0.92 * SOURCE + 0.35 * SOURCE + margin

	it("needs the sum of the five terms", () => {
		stubFree(FULL * 10)
		const r = preflightDisk({
			sourceBytes: SOURCE,
			workDir: path.join(root, "work"),
			archiveTo: path.join(root, "a.tgz")
		})
		expect(r.ok).toBe(true)
		expect(r.needBytes).toBe(Math.ceil(FULL))
		expect(r.reason).toBeUndefined()
	})

	it("needs only target + archive + margin once the export is measured", () => {
		stubFree(FULL * 10)
		const r = preflightDisk({
			sourceBytes: SOURCE,
			workDir: path.join(root, "work"),
			archiveTo: path.join(root, "a.tgz"),
			exportBytes: 1.2 * SOURCE
		})
		expect(r.needBytes).toBe(Math.ceil(REST))
	})

	it("uses the 256 MiB margin floor for a small source", () => {
		stubFree(10 * GiB)
		const s = 10 * MiB
		const r = preflightDisk({
			sourceBytes: s,
			workDir: path.join(root, "w"),
			archiveTo: path.join(root, "a.tgz")
		})
		expect(r.needBytes).toBe(
			Math.ceil(s + 1.18 * s + 0.92 * s + 0.35 * s + 256 * MiB)
		)
	})

	it("refuses in plain words when free space is short", () => {
		stubFree(0.4e9)
		const r = preflightDisk({
			sourceBytes: 100 * MiB,
			workDir: path.join(root, "w"),
			archiveTo: path.join(root, "a.tgz")
		})
		expect(r.ok).toBe(false)
		expect(r.reason).toMatch(
			/^there is not enough free space on this drive: about \d+\.\d GB is needed and 0\.4 GB is free$/
		)
	})

	it("passes when free equals the need", () => {
		stubFree(FULL)
		// bavail*bsize is exact here; ceil of need is the reported need, free is FULL.
		const r = preflightDisk({
			sourceBytes: SOURCE,
			workDir: path.join(root, "w"),
			archiveTo: path.join(root, "a.tgz")
		})
		expect(r.ok).toBe(true)
	})

	it("finds the nearest existing ancestor of a workDir that does not exist", () => {
		const spy = vi.spyOn(fs, "statfsSync").mockReturnValue({
			bavail: 1e12,
			bsize: 1
		} as unknown as fs.StatsFs)
		preflightDisk({
			sourceBytes: 1,
			workDir: path.join(root, "a", "b", "c"),
			archiveTo: path.join(root, "x", "y.tgz")
		})
		expect(spy.mock.calls.map((c) => c[0])).toContain(root)
	})
})
