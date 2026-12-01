import { describe, expect, it } from "vitest"
import { genres } from "@serene-pub/sdk"
import "@serene-pub/core-catalog"
import { MAIN_STORY_LANE, isStoryLane, laneOf, sharedStoryChannelsOf, storyChannelsOf, storyLanesOfGenre } from "./storyChannels"

describe("story channels", () => {
	it("every shipped genre has the main story lane alone", () => {
		const shipped = genres().filter((g) => g.id.startsWith("core:genre/"))
		expect(shipped.length).toBeGreaterThanOrEqual(5)
		for (const g of shipped) expect(storyChannelsOf(g.shape), g.id).toEqual(["main"])
		for (const g of shipped) expect(storyLanesOfGenre(g.id), g.id).toEqual(["main"])
	})

	it("an unknown or absent genre reads as main alone", () => {
		expect(storyLanesOfGenre(null)).toEqual(["main"])
		expect(storyLanesOfGenre("nobody:genre/none")).toEqual(["main"])
	})

	it("a shape's story channels follow `lore: 'story'`, main first", () => {
		const shape = { channels: [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "notes" }, { slug: "den", lore: "aside" }] }
		expect(storyChannelsOf(shape)).toEqual(["main", "side"])
		expect(storyChannelsOf({ channels: [{ slug: "side", lore: "story" }, { slug: "side", lore: "story" }] })).toEqual(["main", "side"])
	})

	it("the shared state names only the story channels everyone at the table reads", () => {
		const shape = {
			channels: [
				{ slug: "main" },
				{ slug: "side", lore: "story" },
				{ slug: "vault", lore: "story", audience: "owner" },
				{ slug: "duel", lore: "story", audience: { participants: ["participant"] } },
				{ slug: "own", lore: "story", lanes: "personal" }
			]
		}
		expect(storyChannelsOf(shape)).toEqual(["main", "side", "vault", "duel", "own"])
		expect(sharedStoryChannelsOf(shape)).toEqual(["main", "side"])
		for (const g of genres().filter((g) => g.id.startsWith("core:genre/")))
			expect(sharedStoryChannelsOf(g.shape), g.id).toEqual(storyChannelsOf(g.shape))
	})

	it("laneOf keys a lane by its canonical channel", () => {
		expect(laneOf(null)).toBe("main")
		expect(laneOf("  ")).toBe("main")
		expect(laneOf("main:1")).toBe("main")
		expect(laneOf("main:2")).toBe("main:2")
		expect(laneOf("side:1")).toBe("side")
	})

	it("isStoryLane", () => {
		expect(isStoryLane(["main", "side"], "side")).toBe(true)
		expect(isStoryLane([], MAIN_STORY_LANE)).toBe(true)
		expect(isStoryLane(["main"], "side")).toBe(false)
		expect(isStoryLane(["main", "side"], "side:2")).toBe(false)
	})
})
