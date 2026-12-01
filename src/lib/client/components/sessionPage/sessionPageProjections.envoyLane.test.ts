/** A guest reruns an envoy's line only in their own personal lane, as the host said it (`SessionV1.channels[].mine`); the change verbs stay the owner's. */
import { describe, expect, test } from "vitest"
import { canControlMessageAs, viewerLanesIn } from "./sessionPageProjections"

const OWNER = 1
const GUEST = 2

const channels = [
	{ slug: "main", lanes: "shared" },
	{ slug: "parley", lanes: "personal", mine: "parley:2" }
]
const sessionWith = (extra: Record<string, unknown>) =>
	({ sessionPersonas: [], sessionCharacters: [], ...extra }) as any

const planner = (channel: string) =>
	({
		characterId: null,
		personaId: null,
		role: "assistant",
		isNarratorResponse: false,
		channel,
		metadata: { speaker: "envoy:planner" }
	}) as any

const as = (id: number, isGuest: boolean, session: any, msg: any, verb: "change" | "rerun") =>
	canControlMessageAs({ user: { id } } as any, isGuest, session, msg, verb)

describe("an envoy's line in a personal lane", () => {
	const session = sessionWith({ channels })

	test("the guest reruns in their own lane, never changes it", () => {
		expect(as(GUEST, true, session, planner("parley:2"), "rerun")).toBe(true)
		expect(as(GUEST, true, session, planner("parley:2"), "change")).toBe(false)
	})

	test("not in another person's lane, not in main", () => {
		expect(as(GUEST, true, session, planner("parley"), "rerun")).toBe(false)
		expect(as(GUEST, true, session, planner("main"), "rerun")).toBe(false)
	})

	test("no channels, or no mine: no rerun", () => {
		expect(as(GUEST, true, sessionWith({}), planner("parley:2"), "rerun")).toBe(false)
		const noMine = sessionWith({ channels: [{ slug: "parley", lanes: "personal" }] })
		expect(as(GUEST, true, noMine, planner("parley:2"), "rerun")).toBe(false)
	})

	test("the owner has both verbs", () => {
		expect(as(OWNER, false, session, planner("parley"), "rerun")).toBe(true)
		expect(as(OWNER, false, session, planner("parley"), "change")).toBe(true)
	})
})

describe("viewerLanesIn", () => {
	test("a personal channel with mine is one lane", () => {
		expect(viewerLanesIn(channels)).toEqual([{ slug: "parley", lane: 2 }])
	})
	test("a shared entry is ignored", () => {
		expect(viewerLanesIn([{ slug: "main", lanes: "shared", mine: "main" }])).toEqual([])
		expect(viewerLanesIn([{ slug: "story", lanes: "shared", mine: "story" }])).toEqual([])
	})
	test("mine of main is ignored", () => {
		expect(viewerLanesIn([{ slug: "main", lanes: "personal", mine: "main" }])).toEqual([])
	})
	test("a mine whose slug differs from the entry's is ignored", () => {
		expect(viewerLanesIn([{ slug: "parley", lanes: "personal", mine: "other:2" }])).toEqual([])
	})
	test("a non-array answers []", () => {
		expect(viewerLanesIn(undefined)).toEqual([])
		expect(viewerLanesIn({ parley: "parley:2" })).toEqual([])
	})
})
