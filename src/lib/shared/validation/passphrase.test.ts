import { describe, expect, it } from "vitest"
import {
	PASSPHRASE_MAX_LENGTH,
	PASSPHRASE_MIN_LENGTH,
	passphraseSchema
} from "./passphrase"

describe("passphraseSchema", () => {
	it("accepts 12 lowercase characters with spaces", () => {
		const phrase = "tea and oats"
		expect(phrase.length).toBe(12)
		expect(passphraseSchema.safeParse(phrase).success).toBe(true)
		expect(passphraseSchema.safeParse("a".repeat(12)).success).toBe(true)
	})

	it("refuses 11 characters", () => {
		expect(PASSPHRASE_MIN_LENGTH).toBe(12)
		expect(passphraseSchema.safeParse("a".repeat(11)).success).toBe(false)
	})

	it("asks for nothing but length", () => {
		expect(passphraseSchema.safeParse("1".repeat(12)).success).toBe(true)
		expect(passphraseSchema.safeParse("UPPERCASE ONLY").success).toBe(true)
	})

	it("refuses one over the maximum", () => {
		expect(
			passphraseSchema.safeParse("a".repeat(PASSPHRASE_MAX_LENGTH + 1))
				.success
		).toBe(false)
	})

	it("is never run by sign-in, so a shorter existing passphrase keeps working", async () => {
		const { readFile } = await import("node:fs/promises")
		for (const file of [
			"src/lib/server/providers/users/passphrase/validate/index.ts",
			"src/lib/server/auth/totp/index.ts"
		]) {
			const text = await readFile(file, "utf8")
			expect(text).not.toContain("validation/passphrase")
		}
	})
})
