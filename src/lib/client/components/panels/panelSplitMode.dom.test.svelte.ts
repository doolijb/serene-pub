/**
 * `PanelSplit` has one mount point for the detail: crossing the desk
 * threshold (the dock at 400px <-> the sheet) with a detail open keeps the
 * same component instance and DOM node, so unsaved edits in it survive.
 *
 * ⚠ Asserts booleans and strings, never an element (a failing diff on a
 * happy-dom node is huge).
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))

import PanelSplitModeFixture from "./PanelSplitModeFixture.svelte"
import { detailMounts } from "./panelSplitModeMounts"

let app: ReturnType<typeof mount> | null = null
let target: HTMLElement | null = null

afterEach(() => {
	if (app) unmount(app)
	target?.remove()
	app = null
	target = null
})

function setup(kind: "list" | "sections", hasDetail: boolean, mode: string) {
	const props = $state({ mode, hasDetail, kind }) as any
	target = document.createElement("div")
	document.body.appendChild(target)
	detailMounts.count = 0
	app = mount(PanelSplitModeFixture, { target, props })
	flushSync()
	return props
}

const input = () =>
	target!.querySelector("[data-test-detail]") as HTMLInputElement | null

describe("PanelSplit mode flip", () => {
	for (const kind of ["list", "sections"] as const) {
		test(`${kind}: an open detail survives desk -> compact -> desk`, () => {
			const props = setup(kind, true, "desk")
			const node = input()!
			node.value = "typed"
			node.dispatchEvent(new Event("input", { bubbles: true }))
			for (const mode of ["compact", "desk"]) {
				props.mode = mode
				flushSync()
				expect(detailMounts.count).toBe(1)
				expect(input() === node).toBe(true)
				expect(document.body.contains(node)).toBe(true)
				expect(input()!.value).toBe("typed")
			}
		})

		test(`${kind}: compact with nothing open shows the list, no detail`, () => {
			setup(kind, false, "compact")
			expect(target!.textContent).toContain("LIST")
			expect(input() === null).toBe(true)
			expect(target!.textContent).not.toContain("Pick one")
		})
	}

	test("desk with nothing open shows the empty message", () => {
		setup("list", false, "desk")
		expect(target!.textContent).toContain("Pick one")
		expect(input() === null).toBe(true)
	})
})
