import { describe, expect, it } from "vitest"
import { genresFitting, pipelineChoices, pipelinesFitting, promptDeletion } from "./promptsAdmin"

const pipelines = [
	{ slug: "core:chat", name: "Chat", promptPools: ["core:node/reply#prompts"], genres: [{ id: "core:chat", name: "Chat" }] },
	{ slug: "core:adv", name: "Adventure", promptPools: ["core:node/reply#prompts", "core:node/narrate#prompts"], genres: [{ id: "core:adventure", name: "Adventure" }] },
	{ slug: "core:sum", name: "Summarize", promptPools: ["core:node/summarize#prompts"], genres: [] }
]
const reply = { id: 1, name: "Reply", poolId: "core:node/reply#prompts", isImmutable: true, usedBy: ["Chat"] }
const narrate = { id: 2, name: "Narrate", poolId: "core:node/narrate#prompts", isImmutable: false, usedBy: [] }

describe("prompt filters", () => {
	it("a prompt fits every pipeline with a step reading its pool", () => {
		expect(pipelinesFitting(reply, pipelines).map((p) => p.slug)).toEqual(["core:chat", "core:adv"])
		expect(pipelinesFitting(narrate, pipelines).map((p) => p.slug)).toEqual(["core:adv"])
	})
	it("hands back the caller's own rows, label included, for the Picks it now match", () => {
		// `usedBy` names pipelines by label ("Reply · Chat"): two genres'
		// "Reply" are two pipelines, so the page matches on the label.
		const labelled = [
			{ ...pipelines[0], name: "Reply", label: "Reply · Chat" },
			{ ...pipelines[1], name: "Reply", label: "Reply · Adventure" }
		]
		const held = { ...reply, usedBy: ["Reply · Adventure"] }
		expect(
			pipelinesFitting(held, labelled).map((p) => [p.label, held.usedBy.includes(p.label)])
		).toEqual([
			["Reply · Chat", false],
			["Reply · Adventure", true]
		])
	})
	it("genres come through the pipelines it fits — no cross-pipeline leakage", () => {
		expect(genresFitting(reply, pipelines).map((g) => g.id)).toEqual(["core:chat", "core:adventure"])
		expect(genresFitting(narrate, pipelines).map((g) => g.id)).toEqual(["core:adventure"])
	})
})

describe("promptDeletion", () => {
	it("keeps built-in and in-use prompts, deletes the rest", () => {
		const used = { ...narrate, id: 3, name: "Used", usedBy: ["Adventure"] }
		const d = promptDeletion([reply, narrate, used])
		expect(d.objects.map((o) => o.label)).toEqual(["Narrate"])
		expect(d.summary).toContain("Reply stays")
		expect(d.summary).toContain("Used stays: still picked by Adventure")
	})
})

describe("pipelineChoices", () => {
	const specs = pipelines.map((p, i) => ({ ...p, specId: 10 + i, label: `${p.name} label` }))
	it("lists No pipeline first, then only the pipelines the prompt fits, with genres as the hint", () => {
		const out = pipelineChoices({ ...narrate, createdForSpecId: null }, specs)
		expect(out[0]).toEqual({ value: "", label: "No pipeline", hint: "Only administrators can use it." })
		expect(out.slice(1)).toEqual([{ value: "11", label: "Adventure label", hint: "Adventure" }])
		const two = pipelineChoices({ ...reply, createdForSpecId: null }, specs)
		expect(two.map((o) => o.value)).toEqual(["", "10", "11"])
	})
	it("gives no hint to a pipeline without genres", () => {
		const sum = { id: 4, name: "S", poolId: "core:node/summarize#prompts", isImmutable: false, usedBy: [], createdForSpecId: null }
		expect(pipelineChoices(sum, specs)[1]).toEqual({ value: "12", label: "Summarize label" })
	})
	it("keeps the current pipeline when the list does not show it", () => {
		const out = pipelineChoices({ ...narrate, createdForSpecId: 99, origin: "Elsewhere" }, specs)
		expect(out[out.length - 1]).toEqual({ value: "99", label: "Elsewhere" })
		const bare = pipelineChoices({ ...narrate, createdForSpecId: 99 }, specs)
		expect(bare[bare.length - 1].label).toBe("A pipeline not listed here")
		expect(pipelineChoices({ ...narrate, createdForSpecId: 11 }, specs).filter((o) => o.value === "11")).toHaveLength(1)
	})
})
