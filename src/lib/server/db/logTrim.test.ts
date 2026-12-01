/**
 * Log trim: the pure decision and the limit parser.
 */
import { describe, expect, test } from "vitest"
import { decideTrim, parseWalLimit } from "$lib/server/db/logTrim"

const MB = 1024 ** 2

describe("parseWalLimit", () => {
	test("reads the engine's own spellings", () => {
		expect(parseWalLimit("64MB")).toBe(64 * MB)
		expect(parseWalLimit("1GB")).toBe(1024 * MB)
		expect(parseWalLimit("512kB")).toBe(512 * 1024)
	})
	test("anything else is null", () => {
		for (const bad of ["", "lots", "-1MB", "0MB", "64 furlongs", undefined, 64])
			expect(parseWalLimit(bad)).toBeNull()
	})
})

describe("decideTrim", () => {
	const base = { limitBytes: 64 * MB, lsn: "0/2000", lastLsn: "0/1000" }
	test("under and at the limit never trims", () => {
		expect(decideTrim({ ...base, sizeBytes: 16 * MB })).toBe("under-limit")
		expect(decideTrim({ ...base, sizeBytes: 64 * MB })).toBe("under-limit")
	})
	test("over the limit with a write since the last trim trims", () => {
		expect(decideTrim({ ...base, sizeBytes: 64 * MB + 1 })).toBe("trim")
		expect(decideTrim({ ...base, sizeBytes: 80 * MB, lastLsn: undefined })).toBe(
			"trim"
		)
	})
	test("over the limit with nothing written is idle", () => {
		expect(decideTrim({ ...base, sizeBytes: 80 * MB, lastLsn: "0/2000" })).toBe(
			"idle"
		)
	})
	test("an unparseable limit never trims", () => {
		expect(decideTrim({ ...base, limitBytes: null, sizeBytes: 999 * MB })).toBe(
			"unknown-limit"
		)
	})
})
