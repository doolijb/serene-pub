/**
 * The owner's own line with no persona reads under the owner's display name
 * (or username) for a guest, never the own voice's "Narrator".
 */
import { describe, expect, test, vi } from "vitest"

vi.mock("$app/environment", () => ({ dev: true, building: false, browser: true }))

import { personLineOf } from "./sessionPageProjections"

const OWNER = 1
const GUEST = 2
const guestCtx = { user: { id: GUEST, username: "bo" } } as any
const ownerCtx = { user: { id: OWNER, username: "jody", displayName: "Jody" } } as any
const line = { role: "user", userId: OWNER, personaId: null, metadata: {} } as any
const session = (owner: any) =>
	({
		userId: OWNER,
		user: owner,
		sessionPersonas: [],
		sessionGuests: [{ userId: GUEST, user: { id: GUEST, username: "bo" } }]
	}) as any

describe("the owner's line with no persona, seen by a guest", () => {
	test("is named by the owner's display name", () => {
		const owner = { id: OWNER, username: "jody", displayName: "Jody" }
		expect(personLineOf(guestCtx, session(owner), null, line)).toEqual({ name: "Jody" })
	})
	test("falls back to the username, never an id", () => {
		const owner = { id: OWNER, username: "jody", displayName: " " }
		expect(personLineOf(guestCtx, session(owner), null, line)).toEqual({ name: "jody" })
	})
	test("is the same name the owner sees", () => {
		const owner = { id: OWNER, username: "jody", displayName: "Jody" }
		expect(personLineOf(ownerCtx, session(owner), null, line)).toEqual({ name: "Jody" })
	})
	test("a guest's own line is unchanged", () => {
		const own = { ...line, userId: GUEST }
		expect(personLineOf(guestCtx, session(null), null, own)).toEqual({ name: "bo" })
	})
})
