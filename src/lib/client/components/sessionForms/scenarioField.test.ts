import { describe, expect, test } from "vitest"
import { offersScenario } from "./scenarioField"

describe("offersScenario", () => {
	const declares = { scenario: true }
	const declaresNone = { scenario: false }
	const absent = {}

	test.each([
		// [what, shape, held text, offered]
		["a genre that declares one", declares, "", true],
		["a genre that declares none", declaresNone, "", false],
		["a genre whose shape omits it", absent, "", false],
		["a genre that declares none, with held text", declaresNone, "At the gate.", true],
		["a genre whose shape omits it, with held text", absent, "At the gate.", true],
		["a genre that declares none, with only whitespace held", declaresNone, "  \n ", false],
		["genres not loaded yet", undefined, "", false],
		["genres not loaded yet, with held text", undefined, "At the gate.", true],
		["a genre unknown to the loaded list (every-capability fallback)", null, "", true],
		["a genre that declares none, held text null", declaresNone, null, false],
		["genres not loaded yet, held text undefined", undefined, undefined, false]
	] as const)("%s → %s", (_what, shape, held, offered) => {
		expect(offersScenario(shape, held)).toBe(offered)
	})
})
