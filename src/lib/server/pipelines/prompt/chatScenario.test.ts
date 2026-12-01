/**
 * Chat's prompt prints the scenario when there is one (owner ruling SC4).
 *
 * The template half: Chat's Basic layout lays the scenario between the
 * instructions and the lorebook excerpts, and a session with none renders the
 * layout byte for byte as before. The resolution half: which scenario that is
 * stays `resolveScenario`'s rule (the session's; none for a group; else the
 * speaking card's), which in Chat — whose speaker is the Assistant, a seat with
 * no card — leaves only the session's own.
 */

import { describe, it, expect } from "vitest"
import { CORE_SPECS } from "@serene-pub/core-catalog"
import {
	CORE_TEMPLATE_ENGINE,
	renderTemplate
} from "$lib/server/pipelines/prompt/renderers"
import { resolveContextInput } from "$lib/server/pipelines/prompt/promptFields"

/** A shipped spec's inline template, as its default preset carries it. */
const shippedTemplate = (slug: string, nodeKey: string): string => {
	const spec = CORE_SPECS.find((s: any) => s.slug === slug)
	if (!spec) throw new Error(`no shipped spec ${slug}`)
	const doc: any = (spec as any).build()
	for (const preset of doc.presets ?? [])
		for (const v of preset.values ?? [])
			if (v.nodeKey === nodeKey && v.slot === "template")
				return (v.value as { source: string }).source
	throw new Error(`${slug} ships no template at ${nodeKey}`)
}

const ASSISTANT_RESPOND_TEMPLATE = shippedTemplate(
	"core:spec/assistant-respond",
	"mode.basic.prompt"
)

const BLOCK = "{{#if scenario}}\n\n{{{scenario}}}\n{{/if}}\n"

const message = (id: number, role: string, text: string) => ({
	id,
	role,
	name: role === "user" ? "Rell" : "Assistant",
	message: text
})

const INSTRUCTIONS = "Be helpful."
const WORLD_LORE = "Moor: wet."

const context = (over: Record<string, unknown> = {}) => ({
	instructions: INSTRUCTIONS,
	sessionMessages: [
		message(1, "user", "Hello?"),
		message(2, "assistant", "Hi."),
		message(-2, "assistant", "")
	],
	injectionsByIndex: {},
	postHistory: { targetIndex: 0, hasContent: false, instructions: "" },
	...over
})

const render = (template: string, variables: Record<string, unknown>) =>
	renderTemplate(CORE_TEMPLATE_ENGINE, {
		template,
		variables,
		promptFormat: "chatml"
	})

const BEFORE = ASSISTANT_RESPOND_TEMPLATE.replace(BLOCK, "")

describe("Chat's prompt: the template", () => {
	it("carries the scenario block between the instructions and the lorebook text", () => {
		expect(ASSISTANT_RESPOND_TEMPLATE.includes(BLOCK)).toBe(true)
		expect(ASSISTANT_RESPOND_TEMPLATE.indexOf(BLOCK)).toBeGreaterThan(
			ASSISTANT_RESPOND_TEMPLATE.indexOf("{{{instructions}}}")
		)
		expect(ASSISTANT_RESPOND_TEMPLATE.indexOf(BLOCK)).toBeLessThan(
			ASSISTANT_RESPOND_TEMPLATE.indexOf("{{#if worldLore}}")
		)
	})

	describe.each([
		["no scenario key", {}],
		["an empty scenario", { scenario: "" }]
	])("with %s", (_n, scenario) => {
		it.each([
			["no lorebook text", {}],
			["lorebook text", { worldLore: WORLD_LORE }]
		])("renders byte for byte what the layout rendered without the block, with %s", async (_m, lore) => {
			const vars = context({ ...scenario, ...lore })
			const after = await render(ASSISTANT_RESPOND_TEMPLATE, vars)
			expect(after).toBe(await render(BEFORE, vars))
			expect(after).toContain(INSTRUCTIONS)
			expect(after).toContain("Hi.")
		})
	})

	it.each<[string, { worldLore?: string }]>([
		["no lorebook text", {}],
		["lorebook text", { worldLore: WORLD_LORE }]
	])("with a scenario, adds only the scenario and one blank line to the system block, with %s", async (_m, lore) => {
		const vars = context(lore)
		const before = await render(BEFORE, vars)
		const after = await render(ASSISTANT_RESPOND_TEMPLATE, {
			...vars,
			scenario: "At the gate."
		})
		expect(after).not.toBe(before)
		// The instructions line, then a blank line, then the scenario: the
		// text goes in right after the instructions and nothing else moves.
		expect(after).toBe(
			before.replace(
				`${INSTRUCTIONS}\n`,
				`${INSTRUCTIONS}\n\nAt the gate.\n`
			)
		)
		expect(after.indexOf("At the gate.")).toBeGreaterThan(
			after.indexOf(INSTRUCTIONS)
		)
		if (lore.worldLore)
			expect(after.indexOf("At the gate.")).toBeLessThan(
				after.indexOf(WORLD_LORE)
			)
	})
})

describe("Chat's prompt: the Agentic template", () => {
	const AGENTIC = shippedTemplate(
		"core:spec/assistant-respond",
		"mode.agentic.tools.item.prompt"
	)
	const BEFORE_AGENTIC = AGENTIC.replace(BLOCK, "")
	const SYSTEM = "You may call tools."
	const vars = (over: Record<string, unknown> = {}) => ({
		system: SYSTEM,
		advertisement: "Tools: clock.",
		sessionMessages: [message(1, "user", "Hello?")],
		...over
	})

	it("carries the scenario block after the opening text, before the tools' list and the lorebook text", () => {
		expect(AGENTIC.includes(BLOCK)).toBe(true)
		expect(AGENTIC.indexOf(BLOCK)).toBeGreaterThan(
			AGENTIC.indexOf("{{{system}}}")
		)
		expect(AGENTIC.indexOf(BLOCK)).toBeLessThan(
			AGENTIC.indexOf("{{{advertisement}}}")
		)
		expect(AGENTIC.indexOf(BLOCK)).toBeLessThan(
			AGENTIC.indexOf("{{#if worldLore}}")
		)
	})

	it.each([
		["no scenario key", {}],
		["an empty scenario", { scenario: "" }]
	])("renders byte for byte what the layout rendered without the block, with %s", async (_n, scenario) => {
		const v = vars({ ...scenario, worldLore: WORLD_LORE })
		expect(await render(AGENTIC, v)).toBe(await render(BEFORE_AGENTIC, v))
		expect(await render(AGENTIC, vars(scenario))).toBe(
			await render(BEFORE_AGENTIC, vars(scenario))
		)
	})

	it("with a scenario, adds only the scenario and one blank line", async () => {
		const before = await render(BEFORE_AGENTIC, vars())
		const after = await render(AGENTIC, vars({ scenario: "At the gate." }))
		expect(after).toBe(
			before.replace(`${SYSTEM}\n`, `${SYSTEM}\n\nAt the gate.\n`)
		)
		expect(after).not.toBe(before)
	})
})

describe("Dungeon Crawler's prompt: stored scenario text still renders", () => {
	it("prints a session's scenario in its brief layout", async () => {
		const template = shippedTemplate(
			"core:spec/dungeon-crawler-answer-form",
			"prompt"
		)
		const out = await render(template, {
			instructions: INSTRUCTIONS,
			scenario: "A drowned vault.",
			sessionMessages: [message(1, "user", "Open it.")],
			injectionsByIndex: {}
		})
		expect(out).toContain("A drowned vault.")
	})
})

describe("Chat's prompt: which scenario prints", () => {
	const speaker = (scenario?: string) => ({
		enabled: true,
		character: {
			id: 1,
			name: "Alice",
			description: "A knight.",
			personality: "Steady.",
			scenario
		}
	})
	const base = (over: Record<string, unknown> = {}) => ({
		sessionCharacters: [speaker("In the keep.")],
		sessionPersonas: [],
		promptConfig: { systemPrompt: "Be brief." },
		currentCharacterId: 1,
		...over
	})

	it("prints the session's own in a one-to-one session", () => {
		const r = resolveContextInput(
			base({ sessionScenario: "At the gate." }) as any
		)
		expect(r.scenario).toBe("At the gate.")
	})

	it("falls back to the speaking seat's card when the session has none", () => {
		expect(resolveContextInput(base() as any).scenario).toBe("In the keep.")
	})

	it("prints none when the speaker is the Assistant, which has no card", () => {
		const r = resolveContextInput(
			base({ currentCharacterId: null, sessionCharacters: [] }) as any
		)
		expect(r.scenario).toBe("")
	})

	it("prints none in a group session with no scenario of its own", () => {
		const r = resolveContextInput(base({ isGroup: true }) as any)
		expect(r.scenario).toBe("")
	})

	it("prints the session's own in a group session", () => {
		const r = resolveContextInput(
			base({ isGroup: true, sessionScenario: "At the gate." }) as any
		)
		expect(r.scenario).toBe("At the gate.")
	})
})
