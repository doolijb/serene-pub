import { describe, expect, test } from "vitest"
import { modelDisplay } from "../components/connections/modelDisplay"
import {
	bestFitIndex,
	bestFitReason,
	detectedModelRow,
	scrollCue
} from "./detectedModelRows"

const HF =
	"hf.co/mradermacher/gemma-4-12b-it-roleplay-sft-epoch2-bf16-i1-GGUF:IQ4_XS"
const GB = 1_000_000_000

describe("detectedModelRow", () => {
	test("the name and identifier are the Models page's", () => {
		const row = detectedModelRow({ model: HF, name: HF })
		const display = modelDisplay({ model: HF, name: HF })
		expect(row.name).toBe(display.name)
		expect(row.name.length).toBeLessThan(HF.length)
		expect(row.identifier).toBe(HF)
	})

	test("the fact line, with facts, leaves the context out", () => {
		const row = detectedModelRow({
			model: "llama3:8b",
			facts: {
				parameters: "8.95B",
				quantization: "Q4_K_M",
				sizeBytes: 6_600_000_000,
				source: "host",
				contextWindow: 8192
			}
		})
		expect(row.factLine).toBe("8.95B · Q4_K_M · 6.6 GB")
	})

	test("without facts, only the identifier's guesses", () => {
		expect(detectedModelRow({ model: HF, name: HF }).factLine).toBe(
			"12B · bf16"
		)
		expect(detectedModelRow({ model: "gpt-4o" }).factLine).toBe("")
	})
})

describe("bestFitIndex", () => {
	const sized = (...gb: (number | undefined)[]) =>
		gb.map((g) => ({
			facts:
				g == null
					? null
					: { sizeBytes: g * GB, source: "host" as const }
		}))

	test("the largest that fits", () => {
		expect(bestFitIndex(sized(3, 9, 6, 20), "12gb")).toBe(1)
	})
	test("the earlier of a tie", () => {
		expect(bestFitIndex(sized(5, 7, 7), "12gb")).toBe(1)
	})
	test("-1 for unsure, no sizes, nothing fits", () => {
		expect(bestFitIndex(sized(3, 5), "unsure")).toBe(-1)
		expect(bestFitIndex(sized(undefined, undefined), "12gb")).toBe(-1)
		expect(bestFitIndex(sized(20, 30), "12gb")).toBe(-1)
	})
})

describe("bestFitReason", () => {
	test("with the detected reason", () => {
		expect(
			bestFitReason(
				"12gb",
				"Picked because this computer has an NVIDIA card with 12 GB."
			)
		).toBe(
			"Fits in 12 GB. Picked because this computer has an NVIDIA card with 12 GB."
		)
	})
	test("without it", () => {
		expect(bestFitReason("12gb", null)).toBe(
			"Fits in 12 GB, the memory you said this computer has."
		)
	})
})

describe("scrollCue", () => {
	test("no overflow", () => {
		expect(
			scrollCue({ scrollTop: 0, scrollHeight: 276, clientHeight: 276 })
		).toEqual({ overflows: false, atEnd: true })
	})
	test("overflowing, at the top", () => {
		expect(
			scrollCue({ scrollTop: 0, scrollHeight: 500, clientHeight: 276 })
		).toEqual({ overflows: true, atEnd: false })
	})
	test("at the end, within 2px", () => {
		expect(
			scrollCue({ scrollTop: 222, scrollHeight: 500, clientHeight: 276 })
		).toEqual({ overflows: true, atEnd: true })
	})
})
