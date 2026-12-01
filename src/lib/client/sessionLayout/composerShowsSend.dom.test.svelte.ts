/**
 * What the layout model tells a Messages copy and the Actions row about the
 * controls drawn elsewhere: whether a Composer that follows this copy shows
 * Send (`composer.sendShown`), and the channels a Turn line draws its next-up
 * half for. Unknown or missing reads as "not drawn elsewhere".
 */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync } from "svelte"
import type { PanelLayoutV2 } from "@serene-pub/sdk"
import type { ConversationDossierV1 } from "$lib/shared/widgets/conversation"
import {
	createSessionLayoutModel
} from "./sessionLayoutModel.svelte"
import { SurfaceManager } from "$lib/client/surfaces/panelManager.svelte"
import { coreDefaultWidgets } from "$lib/client/components/sessionPage/coreWidgets"
import { setWidgetSettingValues } from "$lib/client/stores/widgetSettings.svelte"

const roots: (() => void)[] = []
afterEach(() => {
	for (const stop of roots.splice(0)) stop()
	setWidgetSettingValues({})
})

const page = {
	composer: { channels: ["main"] }
} as unknown as ConversationDossierV1

function build(middle: { key: string; tabs: string[]; open?: string }[]) {
	const manager = new SurfaceManager()
	const layout: PanelLayoutV2 = { version: 2, left: [], middle, right: [] }
	manager.init(1, coreDefaultWidgets(true), { panels: layout } as never, () => {})
	let model!: ReturnType<typeof createSessionLayoutModel>
	let stop!: () => void
	stop = $effect.root(() => {
		model = createSessionLayoutModel({
			manager,
			editing: false,
			working: null,
			conversationDossier: page,
			panelsCtx: undefined,
			widgetLabel: (i: string) => i
		} as never)
	})
	roots.push(stop)
	flushSync()
	return { model, stop }
}
const sendShown = (m: ReturnType<typeof build>["model"], id = "messages") =>
	m.dossierFor(id)?.composer.sendShown

const M = { key: "m", tabs: ["messages"] }
const C = { key: "c", tabs: ["composer"] }
const T = { key: "t", tabs: ["turn-line"] }

describe("a Messages copy's sendShown", () => {
	test("is false with no composer placed", () => {
		expect(sendShown(build([M]).model)).toBe(false)
	})
	test("is true with a composer that follows it and shows Send", () => {
		expect(sendShown(build([M, C]).model)).toBe(true)
	})
	test("is false when that composer hides Send", () => {
		setWidgetSettingValues({ composer: { showSend: false } })
		expect(sendShown(build([M, C]).model)).toBe(false)
	})
	test("is false for a copy no composer follows", () => {
		const { model } = build([
			{ key: "m", tabs: ["messages", "messages#side"], open: "messages" },
			C
		])
		expect(sendShown(model, "messages")).toBe(true)
		expect(sendShown(model, "messages#side")).toBe(false)
	})
})

describe("the channels a Turn line draws next-up for", () => {
	test("none without a Turn line", () => {
		expect(build([M, C]).model.nextUpChannels).toEqual([])
	})
	test("main with a Turn line placed", () => {
		expect(build([M, T]).model.nextUpChannels).toEqual(["main"])
	})
	test("none when its next-up is hidden", () => {
		setWidgetSettingValues({ "turn-line": { nextUp: "hidden" } })
		expect(build([M, T]).model.nextUpChannels).toEqual([])
	})
})
