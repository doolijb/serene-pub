/** 🚧 ★ Back on a further story channel reads that channel's own settle point (CP10). */
import { describe, expect, test } from "vitest"
import { REWIND_REFUSALS, rewindStateWith } from "./rewind"

const served = {
	ahead: 0,
	back: null,
	forward: null,
	regenerate: null,
	channels: { side: { back: REWIND_REFUSALS.settled } }
}
const rows = [
	{ id: 1, role: "user", channel: "main" },
	{ id: 5, role: "user", channel: "side" }
]

describe("a further story channel settles on its own point", () => {
	test("a person's line past side's own point lifts the refusal", () => {
		const session = { settledLine: 10, settledLineBy: { side: 3 }, rewind: served }
		expect(rewindStateWith(session, rows, "side")?.back).toBeNull()
	})

	test("a person's line at or below side's own point stays refused", () => {
		const session = { settledLine: 10, settledLineBy: { side: 8 }, rewind: served }
		expect(rewindStateWith(session, rows, "side")?.back).toBe(REWIND_REFUSALS.settled)
	})

	test("a null point for side leaves the server's word", () => {
		const session = { settledLine: 2, settledLineBy: { side: null }, rewind: served }
		expect(rewindStateWith(session, rows, "side")?.back).toBe(REWIND_REFUSALS.settled)
	})

	test("without a point for the channel, main's settledLine rules", () => {
		expect(rewindStateWith({ settledLine: 10, rewind: served }, rows, "side")?.back).toBe(REWIND_REFUSALS.settled)
		expect(rewindStateWith({ settledLine: 2, rewind: served }, rows, "side")?.back).toBeNull()
		expect(rewindStateWith({ settledLine: 2, settledLineBy: { other: 9 }, rewind: served }, rows, "side")?.back).toBeNull()
	})
})
