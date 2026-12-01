/**
 * `scriptExtras` — the values a script link reads (`speakerName`,
 * `speakerCharacterId`, `speakerIsKnown`, `castNames`) and what reading them
 * costs. The speaker's card and the seated cards come from one card read.
 */

import { describe, it, expect, beforeAll } from "vitest"
import { createTestDb, type TestDb } from "$lib/server/utils/testDb"
import * as schema from "$lib/server/db/schema"
import { scriptExtras } from "./chains"
import { startStatementProfile } from "$lib/server/utils/statementProfile"

let db: TestDb
let sessionId: number
let seatedId: number
let unseatedId: number

async function counted<T>(work: () => Promise<T>): Promise<[T, number]> {
	const profile = startStatementProfile(db)
	try {
		const value = await work()
		return [value, profile.stop()[0]!.count]
	} catch (e) {
		profile.stop()
		throw e
	}
}

beforeAll(async () => {
	db = await createTestDb()
	const [user] = await db
		.insert(schema.users)
		.values({ username: "script-extras", isAdmin: false })
		.returning()
	const userId = user.id
	const [seated] = await db
		.insert(schema.characters)
		.values({ userId, name: "Alice", description: "A knight." })
		.returning()
	seatedId = seated.id
	const [unseated] = await db
		.insert(schema.characters)
		.values({ userId, name: "Bob", description: "A bard." })
		.returning()
	unseatedId = unseated.id
	const [session] = await db
		.insert(schema.sessions)
		.values({ userId, isGroup: false })
		.returning()
	sessionId = session.id
	await db
		.insert(schema.sessionCharacters)
		.values({ sessionId, characterId: seatedId })
}, 120_000)

describe("scriptExtras", () => {
	it("names a seated speaker and the cast", async () => {
		const [extras, count] = await counted(() =>
			scriptExtras(db, { sessionId, currentCharacterId: seatedId })
		)
		expect(extras).toEqual({ speakerName: "Alice", castNames: ["Alice"] })
		expect(count).toBe(EXPECTED_SEATED)
	}, 60_000)

	it("names an unseated speaker card", async () => {
		const extras = await scriptExtras(db, {
			sessionId,
			currentCharacterId: unseatedId
		})
		expect(extras).toEqual({ speakerName: "Bob", castNames: ["Alice"] })
	}, 60_000)

	it("gives the cast only when there is no current character", async () => {
		const extras = await scriptExtras(db, { sessionId })
		expect(extras).toEqual({ castNames: ["Alice"] })
	}, 60_000)

	it("keeps a named trigger speaker over the card's name", async () => {
		const extras = await scriptExtras(db, {
			sessionId,
			currentCharacterId: seatedId,
			speaker: { name: "Zed", characterId: null, known: false }
		})
		expect(extras).toEqual({
			speakerName: "Zed",
			speakerCharacterId: null,
			speakerIsKnown: false,
			castNames: ["Alice"]
		})
	}, 60_000)

	it("names the speaker without a session and gives no cast", async () => {
		const extras = await scriptExtras(db, { currentCharacterId: seatedId })
		expect(extras).toEqual({ speakerName: "Alice" })
	}, 60_000)

	it("returns what it has when a read fails", async () => {
		const extras = await scriptExtras(db, {
			sessionId: Number.NaN,
			currentCharacterId: seatedId
		})
		expect(extras.castNames).toBeUndefined()
	}, 60_000)
})

const EXPECTED_SEATED = 13
