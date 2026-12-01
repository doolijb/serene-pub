import { describe, expect, it } from "vitest"
import type { EffectiveRegistration } from "@serene-pub/sdk"
import { SCENE_BOUNDARIES_SPEC_ID, SCENE_SUMMARIES_SPEC_ID } from "@serene-pub/core-catalog"
import { sceneKeepingIn } from "./sceneSettings"

const routine = (pipeline: string, mode?: "full" | "review" | "off") =>
	({ key: `routine:${pipeline}`, trigger: { family: "routine" }, pipeline, ...(mode ? { mode } : {}) }) as unknown as EffectiveRegistration
const action = (pipeline: string) =>
	({ key: `action:${pipeline}`, trigger: { family: "action" }, pipeline }) as unknown as EffectiveRegistration
const event = (pipeline: string) =>
	({ key: `event:${pipeline}`, trigger: { family: "event" }, pipeline }) as unknown as EffectiveRegistration

const lists = (o: Partial<Record<"defaults" | "offered" | "effective", EffectiveRegistration[]>>) => ({
	defaults: [],
	offered: [],
	effective: [],
	...o
})

describe("sceneKeepingIn", () => {
	it("is true with a scenes routine in the defaults only (dropped by the preset or session)", () => {
		expect(sceneKeepingIn(lists({ defaults: [routine(SCENE_BOUNDARIES_SPEC_ID)] }))).toBe(true)
	})
	it("is true with only the summaries routine", () => {
		expect(sceneKeepingIn(lists({ effective: [routine(SCENE_SUMMARIES_SPEC_ID)] }))).toBe(true)
	})
	it("is true with the routine switched off", () => {
		expect(sceneKeepingIn(lists({ effective: [routine(SCENE_BOUNDARIES_SPEC_ID, "off")] }))).toBe(true)
	})
	it("is true when only the offered layer holds one", () => {
		expect(sceneKeepingIn(lists({ offered: [routine(SCENE_SUMMARIES_SPEC_ID, "review")] }))).toBe(true)
	})
	it("is false with neither routine", () => {
		expect(sceneKeepingIn(lists({}))).toBe(false)
		expect(sceneKeepingIn(lists({ effective: [routine("core:spec/other")] }))).toBe(false)
	})
	it("is false when only an action or event registration names a scene spec", () => {
		expect(
			sceneKeepingIn(
				lists({
					defaults: [action(SCENE_BOUNDARIES_SPEC_ID)],
					effective: [event(SCENE_SUMMARIES_SPEC_ID)]
				})
			)
		).toBe(false)
	})
})
