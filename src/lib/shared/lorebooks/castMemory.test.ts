import { describe, expect, it } from "vitest"
import {
	MEMORY_COLUMN_KEYS,
	castMemoryColumns,
	castMemoryOf,
	castMemoryRefusal,
	memoryOffDeletedLine,
	type CastMemory
} from "./castMemory"

const EMPTY: CastMemory = { remembersAsOf: null, nothingBefore: null }

describe("castMemory", () => {
	it("reads no Memory from null years, whatever the other parts say", () => {
		expect(
			castMemoryOf({
				remembersAsOfBranchId: 4,
				remembersAsOfYear: null,
				remembersAsOfMonth: null,
				remembersAsOfDay: null,
				nothingBeforeYear: null,
				nothingBeforeMonth: null,
				nothingBeforeDay: null
			})
		).toEqual(EMPTY)
	})

	it("round-trips a full Memory through the columns", () => {
		const memory: CastMemory = {
			remembersAsOf: {
				branchId: 7,
				date: { year: 12, month: 3, day: 4 }
			},
			nothingBefore: { year: 2, month: null, day: null }
		}
		const columns = castMemoryColumns(memory)
		expect(Object.keys(columns)).toEqual([...MEMORY_COLUMN_KEYS])
		expect(castMemoryOf(columns)).toEqual(memory)
	})

	it("writes nulls for an empty Memory", () => {
		for (const value of Object.values(castMemoryColumns(EMPTY)))
			expect(value).toBeNull()
	})

	it("refuses a bar later than Remembers as of, and accepts an equal or earlier one", () => {
		const as = { branchId: null, date: { year: 5, month: 2, day: 1 } }
		expect(
			castMemoryRefusal({
				remembersAsOf: as,
				nothingBefore: { year: 5, month: 2, day: 2 }
			})
		).toBe("Nothing before can't be later than Remembers as of.")
		expect(
			castMemoryRefusal({
				remembersAsOf: as,
				nothingBefore: { year: 5, month: 2, day: 1 }
			})
		).toBeNull()
		expect(
			castMemoryRefusal({
				remembersAsOf: as,
				nothingBefore: { year: 1 }
			})
		).toBeNull()
		expect(castMemoryRefusal(EMPTY)).toBeNull()
	})

	it("refuses Remembers as of with no year", () => {
		expect(
			castMemoryRefusal({
				remembersAsOf: {
					branchId: null,
					date: {} as { year: number }
				},
				nothingBefore: null
			})
		).toBe("Remembers as of needs a date: a year at least.")
	})

	describe("memoryOffDeletedLine", () => {
		const deleted = {
			id: 9,
			forkedFromBranchId: 3,
			forkYear: 10,
			forkMonth: 6,
			forkDay: 1
		}
		it("is null for a Memory on another line, on main, or with none", () => {
			const on = (branchId: number | null) => ({
				remembersAsOf: { branchId, date: { year: 1 } },
				nothingBefore: null
			})
			expect(memoryOffDeletedLine(on(4), deleted, 3)).toBeNull()
			expect(memoryOffDeletedLine(on(null), deleted, 3)).toBeNull()
			expect(memoryOffDeletedLine(EMPTY, deleted, 3)).toBeNull()
		})

		it("moves a Memory at or before the fork date and keeps its date and bar", () => {
			const memory: CastMemory = {
				remembersAsOf: {
					branchId: 9,
					date: { year: 10, month: 6, day: 1 }
				},
				nothingBefore: { year: 2 }
			}
			expect(memoryOffDeletedLine(memory, deleted, 3)).toEqual({
				goesBack: false,
				memory: {
					remembersAsOf: {
						branchId: 3,
						date: { year: 10, month: 6, day: 1 }
					},
					nothingBefore: { year: 2 }
				}
			})
		})

		it("moves a root fork's Memory to main (null)", () => {
			const memory: CastMemory = {
				remembersAsOf: { branchId: 9, date: { year: 4 } },
				nothingBefore: null
			}
			expect(
				memoryOffDeletedLine(
					memory,
					{ ...deleted, forkedFromBranchId: null },
					null
				)!.memory.remembersAsOf!.branchId
			).toBeNull()
		})

		it("sends a later date back to the fork date and clamps a bar that would sit past it", () => {
			const memory: CastMemory = {
				remembersAsOf: { branchId: 9, date: { year: 12 } },
				nothingBefore: { year: 11 }
			}
			expect(memoryOffDeletedLine(memory, deleted, 3)).toEqual({
				goesBack: true,
				memory: {
					remembersAsOf: {
						branchId: 3,
						date: { year: 10, month: 6, day: 1 }
					},
					nothingBefore: { year: 10, month: 6, day: 1 }
				}
			})
		})

		it("leaves a bar that is already at or before the new date", () => {
			const memory: CastMemory = {
				remembersAsOf: { branchId: 9, date: { year: 12 } },
				nothingBefore: { year: 5 }
			}
			expect(
				memoryOffDeletedLine(memory, deleted, 3)!.memory.nothingBefore
			).toEqual({ year: 5 })
		})

		it("keeps every date when the line forked at now", () => {
			const memory: CastMemory = {
				remembersAsOf: { branchId: 9, date: { year: 99 } },
				nothingBefore: null
			}
			const atNow = {
				id: 9,
				forkedFromBranchId: null,
				forkYear: null,
				forkMonth: null,
				forkDay: null
			}
			expect(memoryOffDeletedLine(memory, atNow, null)!.goesBack).toBe(false)
		})
	})
})
