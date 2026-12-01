import { describe, expect, it } from "vitest"
import { OWNER_SLUG, isOwnerSlugSentence, ownerSlugProblem } from "./ownerSlug"

describe("ownerSlugProblem", () => {
	it("says why each unusable string is refused, in one sentence each", () => {
		expect(ownerSlugProblem("")).toBe(
			"An owner slug is needed — every id you make lives under it."
		)
		expect(ownerSlugProblem("   ")).toBe(
			"An owner slug is needed — every id you make lives under it."
		)
		expect(ownerSlugProblem("core")).toBe(
			"'core' is Serene Pub's own name — choose an owner slug of your own."
		)
		for (const bad of ["Acme Lab", "acme_lab", "-acme", "acme.", "a..b", "a--b"])
			expect(ownerSlugProblem(bad), bad).toBe(
				"The owner slug takes lowercase letters and digits, joined by single dots or hyphens."
			)
		for (const reserved of ["authored", "authored.k3x9q2m7p1"])
			expect(ownerSlugProblem(reserved), reserved).toBe(
				"'authored' is reserved for authored components — choose another owner slug."
			)
	})

	it("accepts a usable owner slug, trimmed", () => {
		for (const ok of ["acme", "acme.lab", "acme-lab", "a1.b2-c3", "  acme  ", "authoredx"])
			expect(ownerSlugProblem(ok), ok).toBeNull()
		expect(OWNER_SLUG.test("acme.lab")).toBe(true)
		expect(OWNER_SLUG.test("Acme")).toBe(false)
	})
})

describe("isOwnerSlugSentence", () => {
	it("is true for the four validator sentences and the two server templates", () => {
		for (const bad of ["", "core", "Acme Lab", "authored", "authored.k3x9q2m7p1"])
			expect(isOwnerSlugSentence(ownerSlugProblem(bad)!), bad).toBe(true)
		for (const noun of ["a genre", "a ruleset", "a pipeline", "a composite step", "a variable layout", "anything"])
			expect(
				isOwnerSlugSentence(
					`'acme' is an installed plugin's name — ${noun} made here needs an owner slug no plugin uses.`
				),
				noun
			).toBe(true)
		expect(
			isOwnerSlugSentence(
				"This pub's owner slug is 'acme.lab': everything made here is named under it. Reopen this form to use it."
			)
		).toBe(true)
	})

	it("is false for name, label and already-made refusals", () => {
		for (const other of [
			"A genre needs a name.",
			"A genre needs a label — it is what people pick.",
			"The ruleset name takes lowercase letters and digits, joined by single hyphens.",
			"There is already a ruleset with that id.",
			"The genre was not added."
		])
			expect(isOwnerSlugSentence(other), other).toBe(false)
	})
})
