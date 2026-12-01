/**
 * Only the Overview page's own open asks the server to re-check the
 * connections behind the loadouts; every other asker leaves `recheck` off.
 */
import { afterEach, describe, expect, test, vi } from "vitest"

const asked: unknown[] = []
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: () => () => {},
	requestWithInterest: (_event: string, params: unknown) => {
		asked.push(params)
		return () => {}
	}
}))

import { adminHealth } from "./adminHealth.svelte"

afterEach(() => {
	asked.length = 0
	vi.useRealTimers()
})

describe("adminHealth recheck", () => {
	test("connect and a plain refresh never send recheck; the Overview open does, each time", () => {
		const disconnect = adminHealth.connect(true)
		expect(asked).toEqual([{}])
		adminHealth.refresh()
		expect(asked).toEqual([{}, {}])
		adminHealth.refresh({ recheck: true })
		adminHealth.refresh({ recheck: true })
		expect(asked.slice(2)).toEqual([{ recheck: true }, { recheck: true }])
		disconnect()
	})

	test("a stale push refreshes without recheck", () => {
		vi.useFakeTimers()
		const disconnect = adminHealth.connect(true)
		asked.length = 0
		adminHealth.refresh({ recheck: true })
		adminHealth.refresh()
		expect(asked).toEqual([{ recheck: true }, {}])
		disconnect()
	})
})
