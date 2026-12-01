/**
 * A real boot leaves the start-up record ended ok, every listed step done.
 */
import { describe, expect, test, vi } from "vitest"
import { appReady } from "$lib/server/startup"
import { startupProgress } from "./progress"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

describe("start-up progress after a real boot", () => {
	test("the start-up attempt ended ok with every listed step done", async () => {
		await appReady
		const record = startupProgress()!
		expect(record).toMatchObject({ phase: "ended", outcome: "ok" })
		expect(record.endedAt).not.toBeNull()
		for (const step of record.steps) {
			expect(step.state, step.key).toBe("done")
			expect(step.endedAt, step.key).not.toBeNull()
		}

		const keys = record.steps.map((s) => s.key)
		// A fresh test database: no other process holds the lock past a second,
		// no engine move, no 0.5 attic. `update` and `backup` depend on whether
		// this database had migrations pending when it booted (a template copy
		// may already be current), so only their order is asserted.
		expect(keys).not.toContain("lock")
		expect(keys).not.toContain("engine")
		expect(keys).not.toContain("old-data")
		expect(keys[keys.length - 1]).toBe("finish")
		expect(keys.filter((k) => k !== "update" && k !== "backup")).toEqual([
			"finish"
		])
		const finish = record.steps.find((s) => s.key === "finish")!
		expect(finish.progress).not.toBeNull()
		expect(finish.progress!.done).toBe(finish.progress!.total)
	})
})
