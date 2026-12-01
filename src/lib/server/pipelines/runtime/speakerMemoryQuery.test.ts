import { describe, expect, it } from "vitest"
import { speakerMemoryQuery } from "./bindings.shared"

describe("speakerMemoryQuery", () => {
	it("is omitted while the param is on, unset or absent", () => {
		expect(speakerMemoryQuery({ speakerMemory: true })).toEqual({})
		expect(speakerMemoryQuery({})).toEqual({})
		expect(speakerMemoryQuery(undefined)).toEqual({})
		expect(speakerMemoryQuery(null)).toEqual({})
	})

	it("carries `speakerMemory: false` when the query that asked has it off", () => {
		expect(speakerMemoryQuery({ speakerMemory: false })).toEqual({
			speakerMemory: false
		})
	})

	it("ignores speakerInCast", () => {
		expect(speakerMemoryQuery({ speakerInCast: false })).toEqual({})
	})
})
