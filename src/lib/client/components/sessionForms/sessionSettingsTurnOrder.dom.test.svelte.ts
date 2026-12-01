/**
 * The session's Turn order control lists a plugin's options under a heading
 * of the plugin's name, the options made on this pub under their own, and
 * the genre's own first with none. No id reaches the page.
 */
import { afterEach, describe, expect, test } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"
import SessionSettingField from "./SessionSettingField.svelte"

type Field = Sockets.Sessions.SettingsForm.Field
type Member = NonNullable<Field["members"]>[number]

const GENRE_OPTIONS: Member[] = ["Round robin", "Random", "Mentions", "Narrator first", "Fixed"].map((label, i) => ({
	key: `genre-${i}`,
	label
}))
const PLUGIN: Member = { key: "plugin-option", label: "Shuffle twice", group: "Turn Tricks", groupKey: "plugin-1" }
const LOCAL: Member = { key: "local-option", label: "Mine", group: "Made on this pub" }

const field = (members: Member[]): Field => ({
	id: "turnOrderOption",
	address: { kind: "turnOrderOption" },
	label: "Turn order",
	control: "enum",
	members,
	value: "genre-0",
	inherited: "genre-0",
	source: "genre",
	reach: "owner",
	editable: true
})

let app: ReturnType<typeof mount> | null = null
let host: HTMLElement

afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

async function settle() {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

async function open(members: Member[], writes: unknown[] = []) {
	host = document.createElement("div")
	document.body.append(host)
	app = mount(SessionSettingField, {
		target: host,
		props: { field: field(members), viewer: "owner", onwrite: (v: unknown) => void writes.push(v) }
	})
	await settle()
	host.querySelector<HTMLButtonElement>('button[aria-label="Show Turn order options"]')!.click()
	await settle()
}

const headings = () =>
	[...document.querySelectorAll<HTMLElement>('[role="group"]')].map((g) => {
		const id = g.getAttribute("aria-labelledby") ?? ""
		return document.getElementById(id)?.textContent?.trim() ?? ""
	})

describe("Turn order groups", () => {
	test("the plugin's heading, then Made on this pub, after the genre's five", async () => {
		await open([...GENRE_OPTIONS, PLUGIN, LOCAL])
		expect(headings()).toEqual(["Turn Tricks", "Made on this pub"])
		const labels = [...document.querySelectorAll<HTMLElement>('[role="option"]')].map((o) => o.textContent?.trim())
		expect(labels).toEqual([...GENRE_OPTIONS.map((m) => m.label), "Shuffle twice", "Mine"])
	})

	test("only the genre's options: no heading at all", async () => {
		await open(GENRE_OPTIONS)
		expect(headings()).toEqual([])
		expect(document.querySelectorAll('[role="group"]').length).toBe(0)
	})

	test("no group with no option is drawn", async () => {
		await open([...GENRE_OPTIONS, PLUGIN])
		expect(headings()).toEqual(["Turn Tricks"])
		expect(document.body.textContent).not.toContain("Made on this pub")
	})

	test("no id reaches the page", async () => {
		await open([...GENRE_OPTIONS, PLUGIN, LOCAL])
		const text = document.body.textContent ?? ""
		expect(text.includes("plugin-1")).toBe(false)
		expect(text.includes("plugin-option")).toBe(false)
		expect(text.includes(":")).toBe(false)
	})

	test("choosing the grouped option writes exactly its key", async () => {
		const writes: unknown[] = []
		await open([...GENRE_OPTIONS, PLUGIN, LOCAL], writes)
		const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
			(o) => o.textContent?.trim() === "Shuffle twice"
		)
		option!.click()
		await settle()
		expect(writes).toEqual(["plugin-option"])
	})
})
