/** A failed line with no run recorded: the inspector shows its stored failure alone. */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import RunInspectorModal from "./RunInspectorModal.svelte"
import { lineFailure } from "./lineFailure.svelte"
import { runInspector } from "$lib/client/stores/runInspector.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	runInspector.close()
	lineFailure.clear()
	document.body.innerHTML = ""
})

describe("RunInspectorModal with no run", () => {
	test("says why the reply failed and that no run is recorded; Escape closes it", async () => {
		app = mount(RunInspectorModal, { target: document.body })
		expect(document.body.textContent).not.toContain("Why this reply failed")
		lineFailure.show({ runId: null, connection: { name: "Local", model: "m1", detail: "boom\nline two" } })
		flushSync()
		await tick()
		const text = document.body.textContent ?? ""
		expect(text).toContain("Why this reply failed")
		expect(text).toContain("No run is recorded as writing this message.")
		expect(text).toContain("Local · m1")
		expect(text).toContain("boom")
		expect(text).not.toContain("What this run did")
		window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))
		flushSync()
		expect(lineFailure.current).toBeNull()
		expect(document.body.textContent).not.toContain("Why this reply failed")
	})
})
