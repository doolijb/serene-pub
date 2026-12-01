/**
 * The character creator, rendered — its element ids (2026-09-17).
 *
 * Three creators are mounted at once on the home page with the characters
 * panel open (the panel's, the page's character and persona creators), and a
 * Skeleton dialog renders its content hidden while closed, so three inputs
 * shared `id="characterCreatorStepName"` and every `<label for>` resolved to
 * whichever came first in the DOM. The ids are `$props.id()`-derived, and
 * they live in `CharacterCreatorSteps`, the step panes the modal loads on
 * first open; the ids tests render that component directly. The modal's own
 * tests cover its frame: it renders at once, with the loading status where
 * the step panes go.
 *
 * `render` from `svelte/server`: the repo
 * has no browser test environment, and the markup is what this is about.
 * Two instances in one document are not renderable this way, so the pin is
 * the next best thing — the id is not the literal, it is what the label and
 * the error's `aria-describedby` reference, and it follows the render's
 * `idPrefix`, which is how two instances come to differ.
 */
import { describe, expect, test, vi } from "vitest"
import { render } from "svelte/server"

vi.mock("$app/environment", () => ({ dev: false, building: false }))
vi.mock("$lib/client/sockets/socketInstance", () => ({
	getSocket: () => ({ emit: () => {}, on: () => {}, off: () => {} })
}))

import CharacterCreatorModal from "./CharacterCreatorModal.svelte"
import CharacterCreatorSteps from "./CharacterCreatorSteps.svelte"

function renderOpen(idPrefix: string, currentStep = 0): string {
	return render(CharacterCreatorSteps, {
		props: {
			currentStep,
			characterData: {
				name: "",
				nickname: "",
				avatar: "",
				description: "",
				personality: "",
				firstMessage: ""
			},
			validationErrors: {},
			cropOpen: false,
			cropSrc: "",
			cropFrame: null,
			handleAvatarChange: () => {},
			onCropSaved: () => {},
			clearAvatarSelection: () => {},
			clearValidationError: () => {}
		},
		idPrefix
	}).body
}

/** `id="…"` of the input the *Name\** label points at. */
function nameInputId(html: string): string {
	const label = html.match(/<label[^>]*\sfor="([^"]+)"[^>]*>\s*Name\*/)
	expect(label, "the Name label").toBeTruthy()
	return label![1]!
}

describe("CharacterCreatorModal ids", () => {
	test("the name input's id is per instance, and the label points at it", () => {
		const html = renderOpen("one")
		const id = nameInputId(html)
		expect(id).not.toBe("characterCreatorStepName")
		expect(id.startsWith("one")).toBe(true)
		expect(html).toContain(`id="${id}"`)
		// Exactly one element carries it.
		expect(html.split(`id="${id}"`)).toHaveLength(2)
		// None of the old literals survive anywhere in the markup.
		for (const literal of [
			"characterCreatorStepName",
			"characterCreatorStepDescription",
			"stepNickname",
			"stepPersonality",
			"stepFirstMessage",
			'id="name-error"',
			'id="description-error"'
		])
			expect(html).not.toContain(literal)
	})

	test("🚧 a closed creator leaves no dialog in the page (PLAN-dc-after-walk2 Q3-6, #48)", () => {
		const html = render(CharacterCreatorModal, { props: { open: false }, idPrefix: "shut" }).body
		expect(html).not.toContain("Write a character")
		expect(html).not.toMatch(/<label[^>]*>\s*Name\*/)
	})

	test("two instances get two ids", () => {
		expect(nameInputId(renderOpen("one"))).not.toBe(
			nameInputId(renderOpen("two"))
		)
	})
})

describe("CharacterCreatorModal frame", () => {
	test("an open creator renders its frame at once, with the loading status where the steps go", () => {
		const html = render(CharacterCreatorModal, {
			props: { open: true },
			idPrefix: "frame"
		}).body
		expect(html).toContain("Write a character")
		expect(html).toContain("Step 1 of 5: Name")
		expect(html).not.toMatch(/<label[^>]*>\s*Name\*/)
		expect(html).toContain('role="status"')
	})
})

describe("CharacterCreatorModal words", () => {
	test("the header says Write a character, or Write a persona", () => {
		const persona = render(CharacterCreatorModal, {
			props: { open: true, initial: { isPersona: true } as any },
			idPrefix: "persona"
		}).body
		expect(persona).toContain("Write a persona")
		expect(persona).not.toContain("Write a character")
	})

	test("step 0: no prompt badge; sentence case; sessions, never conversations", () => {
		const html = renderOpen("words")
		expect(html).not.toContain("This field will be visible in prompts")
		expect(html).toContain("Example and guidelines")
		expect(html).toContain("in sessions")
		expect(html).toContain("and prompts instead of the full name")
		expect(html).toContain("Nickname (optional)")
		expect(html).not.toContain("conversation")
	})

	test("step 2: Description is optional and its example has no personality", () => {
		const html = renderOpen("words", 2)
		expect(html).toContain("Description (optional)")
		expect(html).not.toContain("aria-required")
		expect(html).not.toContain("loyal")
		expect(html).not.toContain("This field will be visible in prompts")
	})
})
