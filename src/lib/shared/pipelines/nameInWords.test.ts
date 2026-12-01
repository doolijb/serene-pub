import { describe, expect, it } from "vitest"
import { humanizeName, nameInWords } from "./nameInWords"

describe("nameInWords", () => {
	it("reads a name equal to its id's last segment as words", () => {
		expect(nameInWords("turn-order", "writing-room:spec/turn-order")).toBe("Turn order")
		expect(nameInWords("turnOrder", "acme:spec/turnOrder")).toBe("Turn Order")
	})

	it("leaves a name a person or package gave alone", () => {
		expect(nameInWords("Round robin", "acme:spec/turn-order")).toBe("Round robin")
		expect(nameInWords("turn-order", "acme:spec/other")).toBe("turn-order")
	})

	it("humanizes dashes, underscores and camel case", () => {
		expect(humanizeName("a_b-cD")).toBe("A b c D")
	})
})
