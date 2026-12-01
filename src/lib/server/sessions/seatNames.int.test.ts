/**
 * The `seat-names` boot pass (`sessions/seatNames.ts`): a live card-less player
 * seat with a cast member and no seat name is given the member's shown name; a
 * named seat, a departed seat and a carded seat are left; a second boot writes
 * nothing.
 */
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import fs from "fs/promises"
import os from "os"
import path from "path"
import { eq } from "drizzle-orm"
import * as schema from "$lib/server/db/schema"
import type { TestDb } from "$lib/server/utils/testDb"
import { releaseDataDir } from "$lib/server/utils/testDb"
import { insertCastMember } from "$lib/server/characters/versions"
import { seatNames } from "./seatNames"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 180_000 })

let testDb: TestDb
let dataDir: string

vi.mock("$lib/server/db", async () => {
	const { createTestDb, testDbModule } = await import("$lib/server/utils/testDb")
	return {
		...testDbModule(await createTestDb()),
		getCryptoSecretKey: () => "seat-names-test-secret"
	}
})

beforeAll(async () => {
	dataDir = await fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-seatnames-"))
	process.env.SERENE_PUB_DATA_DIR = dataDir
	testDb = (await import("$lib/server/db")).db as unknown as TestDb
	await (await import("$lib/server/db/defaults")).sync()
}, 180_000)

afterAll(async () => {
	await releaseDataDir(dataDir)
})

let n = 0

describe("the seat-names boot pass", () => {
	test("names a nameless live card-less seat after its member; a second boot writes nothing", async () => {
		const { createTestUser } = await import("$lib/server/utils/testDb")
		const user = await createTestUser(testDb, `sn-user-${++n}`)
		const [session] = await testDb
			.insert(schema.sessions)
			.values({ userId: user.id, isGroup: false } as any)
			.returning()
		const [book] = await testDb
			.insert(schema.lorebooks)
			.values({ userId: user.id, name: `Notes ${++n}`, sessionId: session!.id } as any)
			.returning()
		const member = async (name: string) =>
			(
				await insertCastMember(testDb as any, {
					lorebookId: book!.id,
					characterId: null,
					binding: `{{char:${++n}}}`,
					name
				} as any)
			).member
		const wren = await member("Wren")
		const named = await member("Ash")
		const gone = await member("Elm")
		const rows = await testDb
			.insert(schema.sessionPersonas)
			.values([
				{ sessionId: session!.id, userId: user.id, castMemberId: wren.id, position: 0 },
				{ sessionId: session!.id, userId: user.id, castMemberId: named.id, seatName: "Keep", position: 1 },
				{
					sessionId: session!.id,
					userId: user.id,
					castMemberId: gone.id,
					removedAt: new Date(),
					position: 2
				}
			] as any)
			.returning()
		const seatNameOf = async (id: number) =>
			(
				await testDb
					.select({ seatName: schema.sessionPersonas.seatName })
					.from(schema.sessionPersonas)
					.where(eq(schema.sessionPersonas.id, id))
			)[0]!.seatName
		expect((await seatNames(testDb as any)).named).toBeGreaterThanOrEqual(1)
		expect(await seatNameOf(rows[0]!.id)).toBe("Wren")
		expect(await seatNameOf(rows[1]!.id)).toBe("Keep")
		expect(await seatNameOf(rows[2]!.id)).toBeNull()
		expect((await seatNames(testDb as any)).named).toBe(0)
	})
})
