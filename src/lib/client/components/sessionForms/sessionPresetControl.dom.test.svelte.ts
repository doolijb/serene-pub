/**
 * The session's preset control: every viewer sees the preset names; the cost
 * line under each (`N calls per turn`) shows only to an administrator.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$lib/client/sockets/interest.svelte", () => ({
	requestWithInterest: () => () => {}
}))

import SessionPresetControl from "./SessionPresetControl.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

const GENRE = "test:genre/crawl@1"
const preset = (id: number, name: string, callsPerTurn: number) => ({
	id,
	genreId: GENRE,
	name,
	description: `${name} preset`,
	enabled: true,
	callsPerTurn
})

function open(isAdmin: boolean) {
	app = mount(SessionPresetControl, {
		target: document.body,
		props: {
			sessionId: 7,
			genreId: GENRE,
			presetId: 1,
			fields: {},
			toolKindsField: null,
			presets: [preset(1, "Quick", 1), preset(2, "Careful", 2)] as any,
			onapplied: () => {}
		},
		context: new Map<string, unknown>([
			["userCtx", { user: { id: 1, isAdmin } }]
		])
	})
	flushSync()
	return document.body.textContent ?? ""
}

describe("SessionPresetControl cost line", () => {
	test("an administrator sees the names and the cost of each preset", () => {
		const text = open(true)
		expect(text).toContain("Quick")
		expect(text).toContain("Careful")
		expect(text).toContain("1 call per turn")
		expect(text).toContain("2 calls per turn")
	})

	test("a member sees the names and neither cost", () => {
		const text = open(false)
		expect(text).toContain("Quick")
		expect(text).toContain("Careful")
		expect(text).not.toContain("1 call per turn")
		expect(text).not.toContain("2 calls per turn")
	})
})
