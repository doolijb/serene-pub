/**
 * 🚧 The speaker's Memory, pure core (`sessions/speakerMemory.ts`): whose
 * Memory, when it applies, the bar over rows and scenes by `compareDates`, the
 * session-lived union (CM5), the receipt sentences.
 */
import { describe, expect, it } from "vitest"
import type { CastMemory } from "$lib/shared/lorebooks/castMemory"
import {
	SPEAKER_KEEPS_WHAT_THIS_SESSION_LIVED,
	barReceipt,
	beforeBar,
	memoryCandidates,
	memoryOfSpeaker,
	noteSpeakerMemory,
	rememberedAsReceipt,
	scenesBarReceipt,
	scenesFromBar,
	speakerMemoryApplies,
	speakerMemoryReceiptsOf,
	speakerMemoryRows,
	type MemoryMember
} from "./speakerMemory"

const memory = (over: Partial<CastMemory> = {}): CastMemory => ({
	remembersAsOf: null,
	nothingBefore: null,
	...over
})
const member = (
	castMemberId: number,
	activeCardId: number | null,
	m: CastMemory | null
): MemoryMember => ({ castMemberId, activeCardId, memory: m })

const day = (
	id: number,
	year: number | null,
	source = "history",
	month: number | null = null,
	d: number | null = null
) => ({ id, source, year, month, day: d })
const pair = <T>(e: T, t: number) => ({ e, t })

describe("speakerMemoryApplies", () => {
	it("needs a speaker, the param not false, and the Timeline on", () => {
		expect(speakerMemoryApplies({ param: undefined, ref: "character:1", timelineOff: false })).toBe(true)
		expect(speakerMemoryApplies({ param: true, ref: "character:1", timelineOff: false })).toBe(true)
		expect(speakerMemoryApplies({ param: false, ref: "character:1", timelineOff: false })).toBe(false)
		expect(speakerMemoryApplies({ param: undefined, ref: null, timelineOff: false })).toBe(false)
		expect(speakerMemoryApplies({ param: undefined, ref: "character:1", timelineOff: true })).toBe(false)
	})
})

describe("whose Memory", () => {
	const m = memory({ nothingBefore: { year: 5 } })
	const members = [member(1, 10, m), member(2, 11, null), member(3, null, m)]
	it("a card names the members drawn with it that carry a Memory", () => {
		expect(memoryCandidates(members, "character:10").map((c) => c.castMemberId)).toEqual([1])
		expect(memoryCandidates(members, "character:11")).toEqual([])
	})
	it("a seated member names itself", () => {
		expect(memoryCandidates(members, "seated-member:3").map((c) => c.castMemberId)).toEqual([3])
		expect(memoryCandidates(members, "seated-member:2")).toEqual([])
	})
	it("a ref that names no one, or a player seat, has no candidate", () => {
		expect(memoryCandidates(members, "someone")).toEqual([])
		expect(memoryCandidates(members, "player-seat:1")).toEqual([])
	})
	it("the resolved speaker picks among candidates; no speaker, no Memory", () => {
		const c = memoryCandidates(members, "character:10")
		expect(memoryOfSpeaker(c, 1)).toBe(m)
		expect(memoryOfSpeaker(c, 9)).toBeNull()
		expect(memoryOfSpeaker(c, null)).toBeNull()
	})
})

describe("beforeBar", () => {
	it("is by compareDates: earlier is before, the day itself is not, undated never", () => {
		expect(beforeBar({ year: 4 }, { year: 5 })).toBe(true)
		expect(beforeBar({ year: 5, month: 1, day: 1 }, { year: 5, month: 1, day: 2 })).toBe(true)
		expect(beforeBar({ year: 5, month: 1, day: 2 }, { year: 5, month: 1, day: 2 })).toBe(false)
		expect(beforeBar({ year: 5, month: 3 }, { year: 5 })).toBe(false)
		expect(beforeBar(null, { year: 5 })).toBe(false)
	})
	it("a time of day on the same day is not before the bar", () => {
		expect(beforeBar({ year: 5, month: 1, day: 2, hour: 1 } as never, { year: 5, month: 1, day: 2 })).toBe(false)
	})
})

describe("speakerMemoryRows", () => {
	const world = pair({ id: 1, source: "worldLore" }, 0)
	const h = (id: number, year: number | null) => pair(day(id, year), 2)
	it("drops History days before the bar, keeps undated days and every other source", () => {
		const own = [world, h(2, 1), h(3, 5), h(4, null), pair(day(9, 1, "characterLore"), 1)]
		const r = speakerMemoryRows({ own, session: own, behindIds: new Set(), nothingBefore: { year: 5 } })
		expect(r.rows.map((x) => x.e.id)).toEqual([1, 3, 4, 9])
		expect(r.barLeftOut).toBe(1)
	})
	it("no bar leaves every row", () => {
		const own = [world, h(2, 1)]
		const r = speakerMemoryRows({ own, session: own, behindIds: new Set(), nothingBefore: null })
		expect(r.rows).toEqual(own)
		expect(r.barLeftOut).toBe(0)
	})
	it("the days behind this session's scenes are unioned from the session's read, in id order, whatever the line cut", () => {
		expect(SPEAKER_KEEPS_WHAT_THIS_SESSION_LIVED).toBe(true)
		const own = [world, h(2, 1), h(6, 3)]
		const session = [world, h(2, 1), h(4, 8), h(5, 9), h(6, 3)]
		const r = speakerMemoryRows({ own, session, behindIds: new Set([4, 6]), nothingBefore: null })
		expect(r.rows.map((x) => x.e.id)).toEqual([1, 2, 4, 6])
	})
	it("the bar still applies to a day behind this session's scenes", () => {
		const own = [h(2, 1)]
		const session = [h(2, 1), h(4, 2), h(5, 9)]
		const r = speakerMemoryRows({ own, session, behindIds: new Set([4, 5]), nothingBefore: { year: 5 } })
		expect(r.rows.map((x) => x.e.id)).toEqual([5])
		expect(r.barLeftOut).toBe(2)
	})
	it("the other answer is the flag passed false: no union", () => {
		const own = [h(2, 1)]
		const session = [h(2, 1), h(4, 8)]
		const r = speakerMemoryRows({
			own,
			session,
			behindIds: new Set([4]),
			nothingBefore: null,
			keepLived: false
		})
		expect(r.rows.map((x) => x.e.id)).toEqual([2])
	})
	it("a bar later than the line's own date reads no events and does not throw", () => {
		const own = [world, h(2, 1), h(3, 4)]
		const r = speakerMemoryRows({ own, session: own, behindIds: new Set(), nothingBefore: { year: 9 } })
		expect(r.rows.map((x) => x.e.id)).toEqual([1])
	})
})

describe("scenesFromBar", () => {
	it("drops scenes that opened before the bar; keeps those with no clock", () => {
		const scenes = [
			{ id: 1, openedStoryClock: { year: 4 } },
			{ id: 2, openedStoryClock: null },
			{ id: 3, openedStoryClock: { year: 5, hour: 9 } },
			{ id: 4, openedStoryClock: { year: 6 } }
		]
		const r = scenesFromBar(scenes, { year: 5 })
		expect(r.kept.map((s) => s.id)).toEqual([2, 3, 4])
		expect(r.leftOut).toBe(1)
	})
})

describe("receipts", () => {
	it("say the line and moment, and what the bar left out", () => {
		expect(rememberedAsReceipt("Mira", "Alt", { year: 3 })).toMatch(/^Read as Mira remembers: Alt, .*3/)
		expect(barReceipt("Mira", 1, { year: 3 })).toMatch(/^1 event before .*3 left out: Mira remembers nothing before it$/)
		expect(barReceipt("Mira", 2, { year: 3 })).toMatch(/^2 events before/)
		expect(scenesBarReceipt("Mira", 1, { year: 3 })).toMatch(/^1 scene summary before/)
		expect(scenesBarReceipt("Mira", 2, { year: 3 })).toMatch(/^2 scene summaries before/)
	})
	it("are noted on the rows a read returns, the bar's line only when it left something out", () => {
		const rows: unknown[] = []
		expect(speakerMemoryReceiptsOf(rows)).toEqual([])
		noteSpeakerMemory(rows, {
			name: "Mira",
			asOf: { line: "Alt", date: { year: 3 } },
			bar: { date: { year: 2 }, leftOut: 0 }
		})
		expect(speakerMemoryReceiptsOf(rows)).toHaveLength(1)
		noteSpeakerMemory(rows, {
			name: "Mira",
			asOf: null,
			bar: { date: { year: 2 }, leftOut: 3 }
		})
		expect(speakerMemoryReceiptsOf(rows)).toHaveLength(1)
		expect(speakerMemoryReceiptsOf(rows)[0]).toMatch(/^3 events before/)
		expect(speakerMemoryReceiptsOf(null)).toEqual([])
	})
})
