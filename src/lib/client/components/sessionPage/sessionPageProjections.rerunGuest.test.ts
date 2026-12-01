/** The rerun verdict the page sends as a line's `rerunnable`: a guest may not rerun the owner's narration or failed reply; the server refuses them too (`canActOnMessage(…, "rerun")`). */
import { describe, expect, test } from "vitest"
import { canControlMessageAs } from "./sessionPageProjections"

const OWNER = 1
const GUEST = 2
const CARD = 50

const rerunAs = (id: number, isGuest: boolean, msg: any) =>
	canControlMessageAs({ user: { id } } as any, isGuest, session, msg, "rerun")

const session = {
	sessionPersonas: [],
	sessionCharacters: [
		{
			id: 1,
			characterId: CARD,
			character: { id: CARD, userId: OWNER },
			castMemberId: null,
			seatedByUserId: OWNER,
			removedAt: null,
			envoySlug: null
		}
	]
} as any

const narration = {
	characterId: null,
	personaId: null,
	role: "assistant",
	isNarratorResponse: true,
	metadata: null,
	error: "the model failed"
} as any

const failedReply = {
	characterId: CARD,
	personaId: null,
	role: "assistant",
	metadata: null,
	error: "the model failed"
} as any

describe("rerun verdict for a failed line", () => {
	test("a guest may not rerun the owner's narration", () => {
		expect(rerunAs(GUEST, true, narration)).toBe(false)
	})

	test("a guest may not rerun the failed reply of the owner's character", () => {
		expect(rerunAs(GUEST, true, failedReply)).toBe(false)
	})

	test("the owner may rerun both", () => {
		expect(rerunAs(OWNER, false, narration)).toBe(true)
		expect(rerunAs(OWNER, false, failedReply)).toBe(true)
	})
})
