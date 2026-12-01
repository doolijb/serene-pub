/**
 * The `attic` startup task ends by raising the held table-check notification,
 * on an ordinary start (no attic present) as on a 0.5.3 one.
 */
import { describe, expect, test, vi } from "vitest"

const { fakeDb, raise, restore } = vi.hoisted(() => ({
	fakeDb: { fake: true },
	raise: vi.fn(async (_db: unknown) => {}),
	restore: vi.fn(async (_db: unknown) => null)
}))

// `dbReady` never settles, so importing the runner starts no task.
vi.mock("$lib/server/db", () => ({
	db: fakeDb,
	dbReady: new Promise<void>(() => {})
}))
vi.mock("$lib/server/attic/restore", () => ({ restoreFromAttic: restore }))
vi.mock("$lib/server/db/tableCheckNotice", () => ({
	raiseHeldTableCheckNotice: raise
}))

describe("attic startup task", () => {
	test("with no attic, the restore finds nothing and the task still reaches the raise, with the db", async () => {
		const { startupTasks } = await import("./index")
		const task = startupTasks.find((t) => t.name === "attic")!
		await task.run()
		expect(restore).toHaveBeenCalledWith(fakeDb)
		expect(raise).toHaveBeenCalledTimes(1)
		expect(raise).toHaveBeenCalledWith(fakeDb)
	})
})
