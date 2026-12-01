import { describe, expect, it } from "vitest"
import { rowRegenerates, turnLineNextUpDrawn, turnLinePicks } from "./chipsDrawnElsewhere"

const base = {
	show: true,
	drawnChannels: ["main"],
	order: [{ ref: "a" }],
	channel: "main",
	canChoose: true
}

describe("turnLineNextUpDrawn", () => {
	const args = { show: true, drawnChannels: ["main"], channel: "main" }
	it("is true with a placed line drawing next-up for the channel", () => {
		expect(turnLineNextUpDrawn(args)).toBe(true)
		expect(turnLineNextUpDrawn({ ...args, channel: undefined })).toBe(true)
	})
	it("is false when no Turn line is placed or its next-up is hidden", () => {
		expect(turnLineNextUpDrawn({ ...args, drawnChannels: [] })).toBe(false)
	})
	it("is false for a line that draws another channel", () => {
		expect(turnLineNextUpDrawn({ ...args, channel: "side" })).toBe(false)
	})
	it("is false when the block is not shown or the newest reply failed", () => {
		expect(turnLineNextUpDrawn({ ...args, show: false })).toBe(false)
		expect(turnLineNextUpDrawn({ ...args, newestReplyFailed: true })).toBe(false)
	})
})

describe("turnLinePicks", () => {
	it("is true for a head here with canChoose and a line drawn", () => {
		expect(turnLinePicks(base)).toBe(true)
	})
	it("is false when no Turn line is placed", () => {
		expect(turnLinePicks({ ...base, drawnChannels: [] })).toBe(false)
	})
	it("is false when the turn line is not shown", () => {
		expect(turnLinePicks({ ...base, show: false })).toBe(false)
	})
	it("is true for an empty order with people to pick and nobody waited on", () => {
		const empty = { ...base, order: [], candidateCount: 2, waitingFor: [] }
		expect(turnLinePicks(empty)).toBe(true)
		expect(turnLinePicks({ ...empty, canChoose: false })).toBe(true)
	})
	it("is false for an empty order while the round waits on others: the line reads Waiting for", () => {
		expect(
			turnLinePicks({ ...base, order: [], candidateCount: 2, waitingFor: ["Maren Holt"] })
		).toBe(false)
	})
	it("is false for an empty order with the waiting reading missing", () => {
		expect(turnLinePicks({ ...base, order: [], candidateCount: 2 })).toBe(false)
		expect(turnLinePicks({ ...base, order: [], candidateCount: 2, waitingFor: null })).toBe(false)
	})
	it("is false for an empty order with nobody to pick", () => {
		expect(turnLinePicks({ ...base, order: [], candidateCount: 0, waitingFor: [] })).toBe(false)
		expect(turnLinePicks({ ...base, order: [], waitingFor: [] })).toBe(false)
	})
	it("is false for an empty order with no line, a hidden line or a failed reply", () => {
		const empty = { ...base, order: [], candidateCount: 2, waitingFor: [] }
		expect(turnLinePicks({ ...empty, drawnChannels: [] })).toBe(false)
		expect(turnLinePicks({ ...empty, show: false })).toBe(false)
		expect(turnLinePicks({ ...empty, newestReplyFailed: true })).toBe(false)
	})
	it("is false for a head on another channel only", () => {
		expect(turnLinePicks({ ...base, order: [{ ref: "a", channel: "side" }] })).toBe(false)
	})
	it("is true for a head on a side channel the line draws", () => {
		expect(
			turnLinePicks({
				...base,
				drawnChannels: ["side"],
				order: [{ ref: "a", channel: "side" }],
				channel: "side"
			})
		).toBe(true)
	})
	it("is false while the newest reply failed: the line offers Try again instead", () => {
		expect(turnLinePicks({ ...base, newestReplyFailed: true })).toBe(false)
	})
	it("is false for a head here without canChoose", () => {
		expect(turnLinePicks({ ...base, canChoose: false })).toBe(false)
	})
})

describe("rowRegenerates", () => {
	const ok = {
		chipDisabled: false,
		canRegenerateLastMessage: true,
		messagePrimary: [{ specSlug: "core", key: "retry" }]
	}
	it("is true when all three hold", () => {
		expect(rowRegenerates(ok)).toBe(true)
	})
	it("is false when the chip is disabled", () => {
		expect(rowRegenerates({ ...ok, chipDisabled: true })).toBe(false)
	})
	it("is false when the last message cannot be regenerated", () => {
		expect(rowRegenerates({ ...ok, canRegenerateLastMessage: false })).toBe(false)
	})
	it("is false when the message venue lists no core retry", () => {
		expect(rowRegenerates({ ...ok, messagePrimary: [{ specSlug: "core", key: "swipe" }] })).toBe(false)
	})
})
