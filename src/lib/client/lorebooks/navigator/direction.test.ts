import { describe, expect, it } from "vitest"
import {
	DEFAULT_DIRECTION,
	DIRECTION_KEY,
	readDirection,
	rememberDirection
} from "./direction"

function stub(initial?: string) {
	const data = new Map<string, string>()
	if (initial !== undefined) data.set(DIRECTION_KEY, initial)
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v)
	}
}

describe("direction", () => {
	it("reads the default with nothing stored", () => {
		expect(readDirection(() => stub())).toBe(DEFAULT_DIRECTION)
	})
	it("reads the default when junk is stored", () => {
		expect(readDirection(() => stub("sideways"))).toBe(DEFAULT_DIRECTION)
	})
	it("remembers a direction", () => {
		const s = stub()
		rememberDirection("horizontal", () => s)
		expect(readDirection(() => s)).toBe("horizontal")
		rememberDirection("vertical", () => s)
		expect(readDirection(() => s)).toBe("vertical")
	})
	it("reads the default when getItem throws", () => {
		const s = {
			getItem: () => {
				throw new Error("denied")
			}
		}
		expect(readDirection(() => s)).toBe(DEFAULT_DIRECTION)
	})
	it("reads the default when the store getter throws", () => {
		expect(
			readDirection(() => {
				throw new Error("denied")
			})
		).toBe(DEFAULT_DIRECTION)
	})
	it("does not throw when setItem throws", () => {
		const s = {
			setItem: () => {
				throw new Error("full")
			}
		}
		expect(() => rememberDirection("horizontal", () => s)).not.toThrow()
	})
})
