/**
 * The Events list agrees with Coverage: where the preset stores no binding
 * but the resolver's answer exists, the row says whose pipeline answers it
 * instead of "unbound".
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false, browser: true }))

import PresetBindingsRows from "./PresetBindingsRows.svelte"

const slots = [
	{ event: "core:event/message-respond@1", required: true, open: false, candidates: [] }
] as any

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

function render(props: Record<string, unknown>) {
	app = mount(PresetBindingsRows, { target: document.body, props: { slots, bindings: {}, ...props } as any })
	flushSync()
}

describe("PresetBindingsRows", () => {
	test("an effective binding with a source genre reads as Coverage reads", () => {
		render({ effective: { "core:event/message-respond@1": { slug: "core:spec/story-respond", name: "Reply", sourceGenre: "Story" } } })
		expect(document.body.textContent).toContain("Uses Story's Reply.")
		expect(document.body.textContent).not.toContain("unbound")
	})

	test("an effective binding with no source genre reads by its name alone", () => {
		render({ effective: { "core:event/message-respond@1": { slug: "core:spec/x", name: "Reply" } } })
		expect(document.body.textContent).toContain("Uses Reply.")
	})

	test("with nothing effective the required row is unbound, as before", () => {
		render({})
		expect(document.body.textContent).toContain("unbound")
	})
})
