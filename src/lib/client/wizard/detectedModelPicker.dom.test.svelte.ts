/** The onboarding model picker: short names, fact lines, one Recommended mark. */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"
import type { MachineHardware } from "$lib/shared/connections/machineHardware"
import type { ModelFacts } from "$lib/shared/connections/modelFacts"

// A rune, so a fact that arrives after mount reaches the mounted picker.
let hardware = $state<MachineHardware | null>(null)
vi.mock("$lib/client/components/connections/useMachineHardware.svelte", () => ({
	useMachineHardware: () => ({
		get current() {
			return hardware
		}
	})
}))

import DetectedModelPicker from "./DetectedModelPicker.svelte"

const GB = 1_000_000_000
const HF =
	"hf.co/mradermacher/gemma-4-12b-it-roleplay-sft-epoch2-bf16-i1-GGUF:IQ4_XS"
const nvidia12: MachineHardware = {
	gpu: { vendor: "nvidia", name: "RTX", memoryGb: 12 },
	systemMemoryGb: 32,
	platform: "linux",
	arch: "x64",
	detectedAt: "2026-11-28T00:00:00Z"
}

type Row = { model: string; name: string; facts?: ModelFacts | null }
const sized = (gb: number): ModelFacts => ({
	sizeBytes: gb * GB,
	source: "host"
})
const withFacts: Row[] = [
	{ model: "small:3b", name: "small:3b", facts: sized(2) },
	{ model: HF, name: HF, facts: sized(7) },
	{ model: "big:30b", name: "big:30b", facts: sized(20) }
]
const noFacts = withFacts.map(({ model, name }) => ({ model, name }))

// A plain in-memory storage: the test environment's own is not a full one.
const store = new Map<string, string>()
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k)
})

const apps: ReturnType<typeof mount>[] = []
beforeEach(() => {
	hardware = null
	store.clear()
})
afterEach(() => {
	for (const app of apps.splice(0)) unmount(app)
	document.body.innerHTML = ""
	store.clear()
})

function render(models: Row[], props: { selected?: string } = {}) {
	const p = $state({ selected: props.selected ?? models[0].model })
	apps.push(
		mount(DetectedModelPicker, {
			target: document.body,
			props: {
				models,
				disabled: false,
				get selected() {
					return p.selected
				},
				set selected(v: string) {
					p.selected = v
				}
			}
		})
	)
	flushSync()
	return p
}
const rows = () => [...document.querySelectorAll<HTMLLabelElement>("label")]
const marked = () =>
	rows().filter((r) => r.textContent?.includes("Recommended"))

describe("DetectedModelPicker", () => {
	test("rows show the short name, the full identifier as title, the fact line", () => {
		render(withFacts)
		const row = rows()[1]
		expect(row.title).toBe(HF)
		expect(row.textContent).not.toContain("hf.co")
		expect(row.textContent).toContain("12B · bf16 · 7 GB")
	})

	test("the largest that fits is marked, alone, with the reason", async () => {
		hardware = nvidia12
		render(withFacts)
		flushSync()
		expect(marked()).toEqual([rows()[1]])
	})

	test("the reason is said once, outside the list, and the marked radio names it", () => {
		hardware = nvidia12
		render(withFacts)
		const sentence =
			"Fits in 12 GB. Picked because this computer has an NVIDIA card with 12 GB."
		const holders = [...document.querySelectorAll("p")].filter((p) =>
			p.textContent?.includes(sentence)
		)
		expect(holders).toHaveLength(1)
		expect(rows().some((r) => r.contains(holders[0]))).toBe(false)
		const radios = [
			...document.querySelectorAll<HTMLInputElement>("input[type=radio]")
		]
		expect(radios[1].getAttribute("aria-describedby")).toBe(holders[0].id)
		expect(radios[0].hasAttribute("aria-describedby")).toBe(false)
		expect(radios[2].hasAttribute("aria-describedby")).toBe(false)
	})

	test("a marked row has the same height classes as an unmarked one", () => {
		hardware = nvidia12
		render(withFacts)
		const height = (el: Element) =>
			[...el.classList].filter((c) => /^(min-)?h-|^!?p[xy]?-/.test(c)).sort()
		expect(height(rows()[1])).toEqual(height(rows()[0]))
		expect(height(rows()[1])).toContain("min-h-[3.875rem]")
		const chip = rows()[1].querySelector(".chip")!
		expect(chip.classList.contains("h-5")).toBe(true)
	})

	test("no hardware, no stored tier: no mark", () => {
		render(withFacts)
		expect(marked()).toEqual([])
		expect(document.querySelector("[id$=reason]")).toBeNull()
	})

	test("no facts: no mark", () => {
		hardware = nvidia12
		render(noFacts)
		expect(marked()).toEqual([])
	})

	test("the radios bind the selection", () => {
		const p = render(withFacts)
		const radios =
			document.querySelectorAll<HTMLInputElement>("input[type=radio]")
		radios[2].click()
		flushSync()
		expect(p.selected).toBe("big:30b")
	})

	test("the marked model is preselected once the mark is there", () => {
		hardware = nvidia12
		const p = render(withFacts)
		expect(p.selected).toBe(HF)
	})

	test("the mark arriving later selects it", () => {
		const p = render(withFacts)
		expect(p.selected).toBe("small:3b")
		hardware = nvidia12
		flushSync()
		expect(p.selected).toBe(HF)
	})

	test("a pick made before the mark arrives is kept, the first row included", () => {
		for (const index of [2, 0]) {
			hardware = null
			document.body.innerHTML = ""
			const p = render(withFacts)
			const radios =
				document.querySelectorAll<HTMLInputElement>("input[type=radio]")
			radios[index].click()
			flushSync()
			hardware = nvidia12
			flushSync()
			expect(p.selected).toBe(withFacts[index].model)
		}
	})

	test("no mark keeps the first row selected", () => {
		const p = render(withFacts)
		expect(p.selected).toBe("small:3b")
	})

	test("a person's own pick is not replaced by the mark", () => {
		hardware = nvidia12
		const p = render(withFacts)
		const radios =
			document.querySelectorAll<HTMLInputElement>("input[type=radio]")
		radios[0].click()
		flushSync()
		expect(p.selected).toBe("small:3b")
	})

	test("the reason line shows only while the marked row is selected", () => {
		hardware = nvidia12
		render(withFacts)
		const reason = () =>
			[...document.querySelectorAll("p")].some((x) =>
				x.textContent?.includes("Fits in 12 GB")
			)
		expect(reason()).toBe(true)
		document
			.querySelectorAll<HTMLInputElement>("input[type=radio]")[0]
			.click()
		flushSync()
		expect(reason()).toBe(false)
	})
})
