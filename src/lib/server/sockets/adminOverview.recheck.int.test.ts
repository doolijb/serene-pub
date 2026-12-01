/**
 * `admin:overview` answers from stored state and syncs nothing; with
 * `recheck: true` it then force-syncs only the connections that fill a
 * loadout, after the answer, and never throws at the asker.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

let dataDir: string
const order: string[] = []
const synced: number[] = []

vi.mock("$lib/server/db", async () => {
	const { createTestDb } = await import("$lib/server/utils/testDb")
	return {
		db: await createTestDb(),
		getCryptoSecretKey: () => "test-crypto-secret-key"
	}
})
vi.mock("$lib/server/connections/capabilityDefaults", async (orig) => ({
	...(await orig<object>()),
	capabilityDefaults: async () => ({
		reply: { connectionId: 5 },
		vision: { connectionId: 5 },
		draw: { connectionId: 7 },
		unset: { connectionId: null }
	})
}))
vi.mock("$lib/server/connections/modelSync", async (orig) => ({
	...(await orig<object>()),
	syncConnectionModelsById: async (_db: unknown, id: number, opts: any) => {
		order.push(`sync:${id}`)
		synced.push(id)
		expect(opts.force).toBe(true)
		if (id === 7) throw new Error("no answer")
		return {
			result: {
				connectionId: id,
				added: 0,
				restored: 0,
				missing: 0,
				listed: 0,
				syncedAt: new Date().toISOString()
			}
		}
	}
}))

beforeAll(async () => {
	dataDir = await fs.mkdtemp(
		path.join(os.tmpdir(), "serene-pub-vitest-admin-overview-recheck-")
	)
	process.env.SERENE_PUB_DATA_DIR = dataDir
	await import("$lib/server/db")
}, 60_000)
afterAll(async () => {
	await releaseDataDir(dataDir)
})
beforeEach(() => {
	order.length = 0
	synced.length = 0
})

const socket = (id: number) => ({ user: { id, isAdmin: true } }) as any

async function ask(params: any, userId: number) {
	const { adminOverview } = await import("./adminOverview")
	const emit = (event: string) => {
		order.push(`emit:${event}`)
	}
	const res = await adminOverview.handler(socket(userId), params, emit as any)
	return res
}

describe("admin:overview recheck", () => {
	test("a plain ask runs no sync", async () => {
		await ask({}, 101)
		await new Promise((r) => setTimeout(r, 200))
		expect(synced).toEqual([])
		expect(order[0]).toBe("emit:admin:overview")
	})

	test("recheck syncs only loadout-filling connections, after answering, and a silent one does not throw", async () => {
		await expect(ask({ recheck: true }, 102)).resolves.toBeTruthy()
		await vi.waitFor(() => expect(synced.sort()).toEqual([5, 7]))
		expect(order[0]).toBe("emit:admin:overview")
		expect(order.indexOf("sync:5")).toBeGreaterThan(0)
	})

	test("over its budget the re-check syncs nothing, and the ask still answers", async () => {
		// Spend the budget: asks beyond it add no sync.
		let before = -1
		for (let i = 0; i < 12; i++) {
			before = synced.length
			await ask({ recheck: true }, 103)
			await new Promise((r) => setTimeout(r, 60))
		}
		expect(before).toBeGreaterThan(0)
		expect(synced.length).toBe(before)
		const settled = synced.length
		await expect(ask({ recheck: true }, 103)).resolves.toBeTruthy()
		await new Promise((r) => setTimeout(r, 200))
		expect(synced.length).toBe(settled)
		expect(order.filter((o) => o === "emit:admin:overview").length).toBe(13)
	})
})
