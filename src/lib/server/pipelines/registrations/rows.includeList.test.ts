/**
 * An include list never judges the automatic read-aloud registration: `includeListChangesOf` leaves it neither dropped
 * nor registered, and still drops every other action the list does not name.
 */
import { describe, expect, test } from "vitest"
import { registrationKeyOf, type RegistrationDecl } from "@serene-pub/sdk"
import { includeListChangesOf, isAutomaticReadAloud } from "./rows"

const action = (identity: string): RegistrationDecl => {
	const trigger = { family: "action", action: identity } as const
	const pipeline = identity.split("#")[0]
	return { key: registrationKeyOf(trigger, pipeline), trigger, pipeline } as RegistrationDecl
}

const SETTLE = action("core:spec/speak-message#read-aloud-on-settle")
const VERB = action("core:spec/speak-message#read-aloud")
const LOOK = action("core:spec/story-look#look")
const NARRATE = "core:spec/story-narrate#narrate"

describe("includeListChangesOf", () => {
	test("an include list drops unnamed actions but never the automatic read-aloud registration", () => {
		const changes = includeListChangesOf({ bindings: {}, actions: { include: [NARRATE] } as never }, [SETTLE, VERB, LOOK])
		expect(changes.drop).toEqual([VERB.key, LOOK.key])
		expect(changes.drop).not.toContain(SETTLE.key)
		expect(changes.register?.some(isAutomaticReadAloud)).toBeFalsy()
	})

	test("a preset's own statement that drops it is not touched", () => {
		const own = { registrations: { drop: [SETTLE.key] } }
		expect(includeListChangesOf(own as never, [SETTLE, VERB]).drop).toEqual([SETTLE.key])
	})
})
