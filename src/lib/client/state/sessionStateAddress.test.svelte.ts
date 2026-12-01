/**
 * An address that names no session (`/sessions/new`: `Number("new")` is `NaN`)
 * opens none, and an effect that opens a session never re-runs on the id it
 * writes: it runs once, it does not loop.
 */
import { flushSync } from "svelte"
import { describe, expect, test, vi } from "vitest"

const emitted = vi.hoisted(() => [] as Array<[string, unknown]>)

vi.mock("$lib/client/sockets/typedSocket", () => ({ typedSocketOrNull: () => ({}) }))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: () => () => {},
	requestWithInterest: (event: string, params: unknown) => {
		emitted.push([event, params])
		return () => {}
	}
}))

const { openSessionState } = await import("./sessionState.svelte")

describe("openSessionState from an effect", () => {
	test("NaN opens no session and the effect runs once", () => {
		let runs = 0
		const stop = $effect.root(() => {
			$effect(() => {
				runs += 1
				openSessionState(Number("new"))
			})
		})
		flushSync()
		expect(runs).toBe(1)
		expect(emitted).toEqual([])
		stop()
	})

	test("a real id is read once", () => {
		const stop = $effect.root(() => {
			$effect(() => openSessionState(5))
		})
		flushSync()
		expect(emitted.filter(([e]) => e === "state:get")).toHaveLength(1)
		stop()
	})
})
