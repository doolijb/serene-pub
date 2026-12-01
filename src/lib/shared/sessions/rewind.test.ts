/** 🚧 Back · Forward's shared half (RF fix 5): the strip's state as the page reads it. */
import { describe, expect, test } from "vitest"
import { REWIND_STRIP_REASONS } from "@serene-pub/core-catalog/conversation"
import {
	REWIND_REFUSALS,
	regeneratePress,
	rewindStateOf,
	rewindStateWith,
	withStackReplaced
} from "./rewind"

describe("the strip's state off the session", () => {
	test("reads the server's state, and nothing from a host that sends none", () => {
		expect(rewindStateOf({ rewind: { ahead: 2, back: null, forward: null } })).toEqual({ ahead: 2, back: null, forward: null, regenerate: null })
		expect(rewindStateOf({})).toBeNull()
		expect(rewindStateOf({ rewind: { ahead: -1, back: 3, forward: "x" } })).toEqual({ ahead: 0, back: null, forward: "x", regenerate: null })
	})

	test("a person's line on the story the page holds enables Back at once; a branch's copy is the fork", () => {
		const session = { rewind: { ahead: 0, back: REWIND_REFUSALS.nothing, forward: REWIND_REFUSALS.noneAhead } }
		expect(rewindStateWith(session, [{ role: "assistant", channel: "main" }])?.back).toBe(REWIND_REFUSALS.nothing)
		expect(rewindStateWith(session, [{ role: "assistant" }, { role: "user", channel: "main" }])?.back).toBeNull()
		// A side channel's line is no turn of the story.
		expect(rewindStateWith(session, [{ role: "user", channel: "parley:2" }])?.back).toBe(REWIND_REFUSALS.nothing)
		expect(rewindStateWith(session, [{ role: "user", channel: "main", metadata: { copyOf: 4 } }])?.back).toBe(REWIND_REFUSALS.fork)
		expect(rewindStateWith({}, [{ role: "user" }])).toBeNull()
	})

	test("where one press takes a message, any story line the page holds enables Back; the step is kept", () => {
		const session = { rewind: { ahead: 0, back: REWIND_REFUSALS.nothing, forward: null, step: "message" } }
		// A character's first reply before anybody has written: no person's line, and still a line to take.
		const got = rewindStateWith(session, [{ id: 1, role: "assistant", channel: "main" }])
		expect(got?.back).toBeNull()
		expect(got?.step).toBe("message")
		// A side channel's line is no story line; a branch's copy is the fork.
		expect(rewindStateWith(session, [{ id: 1, role: "assistant", channel: "parley:2" }])?.back).toBe(REWIND_REFUSALS.nothing)
		expect(
			rewindStateWith(session, [{ id: 1, role: "assistant", channel: "main", metadata: { copyOf: 9 } }])?.back
		).toBe(REWIND_REFUSALS.fork)
		// A genre that takes a whole turn keeps the old rule; an unknown step is dropped.
		const byTurn = { rewind: { ahead: 0, back: REWIND_REFUSALS.nothing, forward: null, step: "turn" } }
		expect(rewindStateWith(byTurn, [{ id: 1, role: "assistant", channel: "main" }])?.back).toBe(REWIND_REFUSALS.nothing)
		expect(rewindStateOf({ rewind: { ahead: 0, back: null, forward: null, step: "week" } })?.step).toBeUndefined()
	})

	test("a further story channel: round-trips, and Back reads that lane's state and rows; Regenerate stays on main", () => {
		const takes = { count: 1, names: ["Ana"], throughId: 4 }
		const session = {
			rewind: {
				ahead: 0,
				back: null,
				forward: null,
				regenerate: null,
				channels: { side: { back: REWIND_REFUSALS.nothing, backTakes: takes }, junk: 5 }
			}
		}
		expect(rewindStateOf(session)?.channels).toEqual({ side: { back: REWIND_REFUSALS.nothing, backTakes: takes } })
		expect(rewindStateOf({ rewind: { ahead: 0, back: null, forward: null, channels: {} } })).not.toHaveProperty("channels")
		const rows = [
			{ id: 1, role: "user", channel: "main" },
			{ id: 2, role: "user", channel: "side" },
			{ id: 3, role: "assistant", channel: "side" },
			{ id: 4, role: "assistant", channel: "main" }
		]
		const side = rewindStateWith(session, rows, "side")
		// A person's line on side lifts "nothing"; its served count rides along while no side row is newer.
		expect(side?.back).toBeNull()
		expect(side?.backTakes).toEqual(takes)
		expect(side).not.toHaveProperty("channels")
		// A newer main row never stales side's count; a newer side row does.
		const served = {
			rewind: { ahead: 0, back: null, forward: null, channels: { side: { back: null, backTakes: takes } } }
		}
		expect(rewindStateWith(served, [{ id: 9, role: "assistant", channel: "main" }], "side")?.backTakes).toEqual(takes)
		expect(rewindStateWith(served, [{ id: 9, role: "assistant", channel: "side" }], "side")?.backTakes).toBeUndefined()
		// Regenerate is main's: its newest row is a reply here, so it stays as served.
		expect(rewindStateWith(served, [{ id: 1, role: "assistant", channel: "main" }, { id: 2, role: "user", channel: "side" }], "side")?.regenerate).toBeNull()
	})

	test("without a channel, with main, with main:1 or with an unlisted channel the result is today's, byte for byte", () => {
		const session = {
			settledLine: 3,
			rewind: { ahead: 1, back: REWIND_REFUSALS.nothing, forward: null, regenerate: null, step: "turn", backTakes: { count: 1, names: [], throughId: 2 } }
		}
		const rows = [
			{ id: 1, role: "user", channel: "main" },
			{ id: 2, role: "assistant", channel: "main" },
			{ id: 5, role: "user", channel: "notes" }
		]
		const today = JSON.stringify(rewindStateWith(session, rows))
		for (const channel of ["main", "main:1", "notes", undefined])
			expect(JSON.stringify(rewindStateWith(session, rows, channel))).toBe(today)
	})

	test("the refusal module quotes the SDK's two strip reasons", () => {
		expect(REWIND_REFUSALS.notOwner).toBe(REWIND_STRIP_REASONS.notOwner)
		expect(REWIND_REFUSALS.busy).toBe(REWIND_STRIP_REASONS.generating)
	})

	test("Back: the settled sentence lifts only for a person's line past the settle line", () => {
		const served = (settledLine?: number) => ({
			settledLine,
			rewind: { ahead: 0, back: REWIND_REFUSALS.settled, forward: null }
		})
		expect(rewindStateWith(served(20), [{ id: 21, role: "user", channel: "main" }])?.back).toBeNull()
		expect(rewindStateWith(served(20), [{ id: 19, role: "user", channel: "main" }])?.back).toBe(REWIND_REFUSALS.settled)
		expect(rewindStateWith(served(), [{ id: 21, role: "user", channel: "main" }])?.back).toBe(REWIND_REFUSALS.settled)
	})

	test("Back: every-turn-kept and any other served sentence stand against a person's line", () => {
		const line = [{ id: 3, role: "user", channel: "main" }]
		const kept = { rewind: { ahead: 0, back: REWIND_REFUSALS.everyTurnKept, forward: null } }
		const archived = { rewind: { ahead: 0, back: "This session is archived.", forward: null } }
		expect(rewindStateWith(kept, line)?.back).toBe(REWIND_REFUSALS.everyTurnKept)
		expect(rewindStateWith(archived, line)?.back).toBe("This session is archived.")
	})

	test("Regenerate: refused on an empty story and on a person's newest line; lifted off an assistant's", () => {
		const of = (regenerate: string | null) => ({ rewind: { ahead: 0, back: null, forward: null, regenerate } })
		expect(rewindStateWith(of(null), [])?.regenerate).toBe(REWIND_REFUSALS.empty)
		expect(rewindStateWith(of(null), [{ role: "assistant", channel: "main" }, { role: "user", channel: "main" }])?.regenerate).toBe(
			REWIND_REFUSALS.ownLine
		)
		expect(rewindStateWith(of(REWIND_REFUSALS.ownLine), [{ role: "user" }, { role: "assistant" }])?.regenerate).toBeNull()
		expect(rewindStateWith(of("x"), [{ role: "user" }, { role: "assistant" }])?.regenerate).toBe("x")
		// A line on a side channel is no story line.
		expect(rewindStateWith(of(null), [{ role: "user", channel: "parley:2" }])?.regenerate).toBe(REWIND_REFUSALS.empty)
	})

	test("Back's words: an old host's shape reads as it was; a table's lines and the one message are kept; a malformed one is dropped alone", () => {
		const of = (backTakes: unknown) =>
			rewindStateOf({
				rewind: { ahead: 0, back: null, forward: null, backTakes }
			})?.backTakes
		const old = { count: 2, names: ["Ash"], throughId: 9 }
		expect(of(old)).toEqual(old)
		const newest = { author: "Ash", yours: false, filed: 1 }
		expect(of({ ...old, personLines: 2, newestMessage: newest })).toEqual({
			...old,
			personLines: 2,
			newestMessage: newest
		})
		expect(
			of({ ...old, newestMessage: { author: 4, yours: true, filed: 0 } })
		).toEqual({
			...old,
			newestMessage: { author: null, yours: true, filed: 0 }
		})
		expect(
			of({
				...old,
				personLines: -1,
				newestMessage: { author: "Ash", yours: "no", filed: 1 }
			})
		).toEqual(old)
		expect(
			of({
				...old,
				personLines: 2.5,
				newestMessage: { author: "Ash", yours: false, filed: -1 }
			})
		).toEqual(old)
		const session = {
			rewind: {
				ahead: 0,
				back: null,
				forward: null,
				backTakes: { ...old, personLines: 3, newestMessage: newest }
			}
		}
		expect(
			rewindStateWith(session, [{ id: 9, role: "user", channel: "main" }])
				?.backTakes
		).toEqual({
			...old,
			personLines: 3,
			newestMessage: newest
		})
		expect(
			rewindStateWith(session, [
				{ id: 10, role: "user", channel: "main" }
			])?.backTakes
		).toBeUndefined()
	})

	test("withStackReplaced empties what is ahead and keeps the rest", () => {
		expect(withStackReplaced({ ahead: 2, back: "b", forward: null, regenerate: "r" })).toEqual({
			ahead: 0,
			back: "b",
			forward: REWIND_REFUSALS.noneAhead,
			regenerate: "r"
		})
	})

	test("regeneratePress: the first reason that holds", () => {
		const rewind = { ahead: 0, back: null, forward: null, regenerate: "from the session" }
		const base = { offered: true, generating: false, listedReason: null, rewind }
		expect(regeneratePress({ ...base, offered: false })).toBeNull()
		expect(regeneratePress({ ...base, generating: true })).toEqual({ disabled: true, reason: REWIND_REFUSALS.busy })
		const wait = "Wait for Rest to finish, or stop it first."
		expect(regeneratePress({ ...base, waitFor: wait, listedReason: "from the list" })).toEqual({ disabled: true, reason: wait })
		expect(regeneratePress({ ...base, generating: true, waitFor: wait })).toEqual({ disabled: true, reason: REWIND_REFUSALS.busy })
		expect(regeneratePress({ ...base, listedReason: "from the list" })).toEqual({ disabled: true, reason: "from the list" })
		expect(regeneratePress(base)).toEqual({ disabled: true, reason: "from the session" })
		expect(regeneratePress({ ...base, rewind: null })).toEqual({ disabled: false })
	})
})
