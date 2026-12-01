/**
 * The turn flow's `standstill`: a push that carries the property replaces it
 * (a value, or `null` clears it); a push without the property leaves it as
 * it was; resetting for another session clears it with the order.
 */
import { describe, expect, test } from "vitest"
import { createTurnFlow } from "./turnFlow.svelte"

function makeFlow() {
	const handlers = new Map<string, (msg: any) => void>()
	const noop = () => {}
	const flow = createTurnFlow({
		socket: { emit: noop, on: noop, off: noop } as never,
		inbox: { on: (event: string, fn: (msg: any) => void) => void handlers.set(event, fn) } as never,
		sessionId: () => 7,
		data: {} as never,
		actions: {} as never,
		draft: () => "",
		narrations: {} as never,
		emitFireAction: noop
	})
	const push = (msg: Record<string, unknown>) =>
		handlers.get("sessions:turnOrder")!({ sessionId: 7, turnOrder: { order: [], candidates: [] }, ...msg })
	return { flow, push }
}

describe("the turn flow's standstill", () => {
	test("a push with the property sets it; null clears it", () => {
		const { flow, push } = makeFlow()
		expect(flow.standstill).toBeNull()
		push({ standstill: "no-extent" })
		expect(flow.standstill).toBe("no-extent")
		push({ standstill: null })
		expect(flow.standstill).toBeNull()
	})

	test("a push without the property keeps the last value", () => {
		const { flow, push } = makeFlow()
		push({ standstill: "no-auto-advance" })
		push({})
		expect(flow.standstill).toBe("no-auto-advance")
	})

	test("a push for another session changes nothing; reset clears it with the order", () => {
		const { flow, push } = makeFlow()
		push({ standstill: "no-turn-order" })
		push({ sessionId: 8, standstill: null })
		expect(flow.standstill).toBe("no-turn-order")
		flow.reset()
		expect(flow.standstill).toBeNull()
	})
})
