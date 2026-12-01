import { describe, expect, test } from "vitest"
import { playedOrder, type PlayedItem } from "./playedOrder"

const item = (id: number, year: number, month?: number, day?: number, extra: Partial<PlayedItem> = {}): PlayedItem => ({
	id,
	place: id,
	date: { year, month, day },
	...extra
})

describe("playedOrder", () => {
	test("empty input", () => {
		expect(playedOrder([])).toEqual({ dates: [], total: 0, undated: 0 })
	})

	test("consecutive messages on one day collapse into one played date", () => {
		const r = playedOrder([item(1, 5, 1, 1), item(2, 5, 1, 1), item(3, 5, 1, 2)])
		expect(r.total).toBe(2)
		expect(r.dates).toEqual([
			{ n: 1, date: { year: 5, month: 1, day: 1 }, count: 2, firstMessageId: 1 },
			{ n: 2, date: { year: 5, month: 1, day: 2 }, count: 1, firstMessageId: 3 }
		])
	})

	test("a return to an earlier date is a new played date", () => {
		const r = playedOrder([item(1, 5, 1, 1), item(2, 5, 1, 2), item(3, 5, 1, 1)])
		expect(r.dates.map((d) => [d.n, d.date.day])).toEqual([[1, 1], [2, 2], [3, 1]])
	})

	test("undated items are skipped, counted, and never split a run", () => {
		const r = playedOrder([
			item(1, 5, 1, 1),
			{ id: 2, place: 2, date: null },
			{ id: 3, place: 3, date: { year: undefined as unknown as number } },
			item(4, 5, 1, 1)
		])
		expect(r.undated).toBe(2)
		expect(r.total).toBe(1)
		expect(r.dates[0]!.count).toBe(2)
	})

	test("hour and minute are ignored", () => {
		const a = { id: 1, place: 1, date: { year: 5, month: 1, day: 1, hour: 9, minute: 0 } as never }
		const b = { id: 2, place: 2, date: { year: 5, month: 1, day: 1, hour: 22, minute: 30 } as never }
		const r = playedOrder([a, b])
		expect(r.total).toBe(1)
		expect(r.dates[0]!.date).toEqual({ year: 5, month: 1, day: 1 })
	})

	test("order is place in play: a copy with a larger id but a smaller place sorts first", () => {
		const r = playedOrder([item(1, 5, 1, 1), item(2, 5, 1, 3), { id: 9, place: 1.5, date: { year: 5, month: 1, day: 2 } }])
		expect(r.dates.map((d) => d.date.day)).toEqual([1, 2, 3])
		expect(r.dates[1]!.firstMessageId).toBe(9)
	})

	test("any input order gives the same result", () => {
		const items = [item(1, 5, 1, 1, { sceneName: "A" }), item(2, 5, 1, 1), item(3, 5, 1, 2), item(4, 5, 1, 1), item(5, 5, 1, 1)]
		const expected = playedOrder(items)
		expect(playedOrder([...items].reverse())).toEqual(expected)
		expect(playedOrder([items[3]!, items[0]!, items[4]!, items[2]!, items[1]!])).toEqual(expected)
	})

	test("sceneName is the first non-empty one in the run, else absent", () => {
		const r = playedOrder([
			item(1, 5, 1, 1, { sceneName: "" }),
			item(2, 5, 1, 1, { sceneName: "Dinner" }),
			item(3, 5, 1, 1, { sceneName: "Later" }),
			item(4, 5, 1, 2, { sceneName: null }),
			item(5, 5, 1, 3)
		])
		expect(r.dates[0]!.sceneName).toBe("Dinner")
		expect("sceneName" in r.dates[1]!).toBe(false)
		expect("sceneName" in r.dates[2]!).toBe(false)
	})

	test("the cap keeps the newest played dates with their true n", () => {
		const items = Array.from({ length: 205 }, (_, i) => item(i + 1, 5, 1, i % 2 === 0 ? 1 : 2))
		const r = playedOrder(items, 200)
		expect(r.total).toBe(205)
		expect(r.dates).toHaveLength(200)
		expect(r.dates[0]!.n).toBe(6)
		expect(r.dates[199]!.n).toBe(205)
	})
})
