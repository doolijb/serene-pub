/**
 * 🚧 The session's derived settings form (PLAN-layering §5, A10, R1, R36,
 * R37; lane 7): drawn from `sessions:settingsForm` as the server derived it
 * for the asker — the genre's settings, one card per registered pipeline,
 * then Routines — each control applying at once through
 * `sessions:updateSetting`. An owner picks a routine's mode; an
 * administrator also changes when it runs; a locked value is read-only with
 * the layer's reason.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"
import { EditorView } from "@codemirror/view"

vi.mock("$app/environment", () => ({ dev: true, building: false, browser: true }))

import { setSocket } from "$lib/client/sockets/socketInstance"
import { _resetInterestForTests, setInterestUser } from "$lib/client/sockets/interest.svelte"
import SessionSettingsForm from "./SessionSettingsForm.svelte"
import { humanizeFieldName, isPromptRow, routineStatusLine, sourceWords, valueText } from "./sessionSettingsForm"

type Listener = (payload: any) => void
function makeClientSocket() {
	const listeners = new Map<string, Listener[]>()
	return {
		connected: true,
		id: "tab-a",
		emits: [] as Array<{ event: string; payload: any }>,
		on(event: string, fn: Listener) {
			listeners.set(event, [...(listeners.get(event) ?? []), fn])
		},
		off(event: string, fn: Listener) {
			const arr = listeners.get(event) ?? []
			const at = arr.indexOf(fn)
			if (at !== -1) arr.splice(at, 1)
		},
		emit(event: string, payload: any) {
			this.emits.push({ event, payload })
		},
		dispatch(event: string, payload: any) {
			for (const fn of [...(listeners.get(event) ?? [])]) fn(payload)
		}
	}
}

const SWEEP = "every-n-turns→story-sweep"
const RECKON = "after-each-round→story-reckoning"

const modeField = (key: string, mode: string, source = "preset") => ({
	id: JSON.stringify(["routine", key, "mode"]),
	address: { kind: "routine", registrationKey: key, field: "mode" },
	label: "Mode",
	control: "enum",
	members: [
		{ key: "off", label: "Off" },
		{ key: "review", label: "Review" },
		{ key: "full", label: "Full" }
	],
	value: mode,
	inherited: "full",
	source,
	reach: "owner",
	editable: true
})

function formFor(viewer: "owner" | "admin") {
	const genre = {
		kind: "genre",
		id: "genre",
		heading: "Story",
		fields: [
			{
				id: JSON.stringify(["genre", "autoAdvance"]),
				address: { kind: "genre", key: "autoAdvance" },
				label: "Auto-advance",
				control: "enum",
				members: [
					{ key: "off", label: "Off" },
					{ key: "round", label: "Round" }
				],
				value: "round",
				inherited: "round",
				source: "genre",
				reach: "owner",
				editable: true
			},
			...(viewer === "admin"
				? [
						{
							id: JSON.stringify(["genre", "rigour"]),
							address: { kind: "genre", key: "rigour" },
							label: "How strict",
							control: "enum",
							members: [{ key: "scripts", label: "Rules" }],
							value: "scripts",
							inherited: "scripts",
							source: "preset",
							lockedAt: "preset",
							reach: "owner",
							editable: false,
							readOnlyReason: "Set by the session's preset."
						}
					]
				: [])
		]
	}
	const reply = {
		kind: "registration",
		id: "core:spec/story-respond",
		heading: "Reply",
		pipeline: "core:spec/story-respond",
		registrationKeys: ["message-respond→story-respond"],
		fields: [
			{
				id: JSON.stringify(["pipeline", "message-respond→story-respond", "spritePick", "params", "enabled"]),
				address: {
					kind: "pipeline",
					registrationKey: "message-respond→story-respond",
					nodeKey: "spritePick",
					slot: "params",
					path: "enabled"
				},
				label: "Choose sprites",
				control: "boolean",
				value: false,
				inherited: true,
				source: "session",
				reach: "owner",
				editable: true
			}
		]
	}
	const adminCadence = {
		id: JSON.stringify(["routine", SWEEP, "cadence.n"]),
		address: { kind: "routine", registrationKey: SWEEP, field: "cadence.n" },
		label: "Every how many turns",
		control: "integer",
		min: 1,
		value: 5,
		inherited: 5,
		source: "genre",
		reach: "admin",
		editable: true
	}
	const stacking = {
		id: JSON.stringify(["routine", SWEEP, "allowStacking"]),
		address: { kind: "routine", registrationKey: SWEEP, field: "allowStacking" },
		label: "Allow stacking",
		control: "boolean",
		value: false,
		inherited: false,
		source: "declaration",
		reach: "admin",
		editable: true
	}
	const routines = {
		kind: "routines",
		id: "routines",
		heading: "Routines",
		fields: [],
		routines: [
			{
				registrationKey: RECKON,
				pipeline: "core:spec/story-reckoning",
				label: "Note what changed",
				cadence: { id: "core:cadence/after-each-round@1", name: "After each round", options: {} },
				mode: "full",
				fields: [modeField(RECKON, "full")]
			},
			{
				registrationKey: SWEEP,
				pipeline: "core:spec/story-sweep",
				label: "Look back over the story",
				purpose: "Summaries, lore and the cast, in one call.",
				cadence: { id: "core:cadence/every-n-turns@1", name: "Every few turns", options: { n: 5 } },
				mode: "off",
				fields: [modeField(SWEEP, "off"), ...(viewer === "admin" ? [adminCadence, stacking] : [])]
			}
		]
	}
	return { sessionId: 7, viewer, groups: [genre, reply, routines] }
}

let client: ReturnType<typeof makeClientSocket>
let app: ReturnType<typeof mount> | null = null
let target: HTMLElement

beforeEach(() => {
	client = makeClientSocket()
	setSocket(client as never)
	setInterestUser({ id: 1, isAdmin: false })
	target = document.createElement("div")
	document.body.append(target)
})

afterEach(() => {
	if (app) unmount(app)
	app = null
	_resetInterestForTests()
	setSocket(null)
	document.body.innerHTML = ""
})

function show(viewer: "owner" | "admin", routines: any[] = []) {
	app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
	flushSync()
	client.dispatch("sessions:settingsForm", formFor(viewer))
	client.dispatch("sessions:routines", { sessionId: 7, routines })
	flushSync()
}

const text = () => target.textContent?.replace(/\s+/g, " ").trim() ?? ""
const writes = () => client.emits.filter((e) => e.event === "sessions:updateSetting").map((e) => e.payload)
const routineRow = (key: string) => target.querySelector<HTMLElement>(`[data-routine="${key}"]`)
const modeButton = (key: string, mode: string) =>
	routineRow(key)?.querySelector<HTMLButtonElement>(`[role="radio"][data-mode="${mode}"]`) ?? null

describe("the session's derived settings form", () => {
	test("asks for the form and the routines once mounted", () => {
		show("owner")
		const asked = client.emits.map((e) => e.event)
		expect(asked).toContain("sessions:settingsForm")
		expect(asked).toContain("sessions:routines")
	})

	test("the genre's settings, then a card per pipeline, then Routines", () => {
		show("owner")
		const headings = [...target.querySelectorAll("section h3")].map((h) => h.textContent?.trim())
		expect(headings).toEqual(["Story settings", "Reply", "Routines"])
	})

	test("an owner picks a routine's mode, and reads when it runs in words", () => {
		show("owner")
		expect(routineRow(SWEEP)?.dataset.mode).toBe("off")
		expect(text()).toContain("When it runs: Every 5 turns")
		expect(text()).toContain("When it runs: After each round")
		expect(text()).toContain("Summaries, lore and the cast, in one call.")
		expect(modeButton(SWEEP, "off")?.getAttribute("aria-checked")).toBe("true")
		modeButton(SWEEP, "review")!.click()
		flushSync()
		expect(writes()).toEqual([
			expect.objectContaining({
				sessionId: 7,
				address: { kind: "routine", registrationKey: SWEEP, field: "mode" },
				value: "review"
			})
		])
	})

	test("an owner is never shown when-it-runs settings, a locked value, or the word cadence", () => {
		show("owner")
		expect(text()).not.toContain("Allow stacking")
		expect(text()).not.toContain("Every how many turns")
		expect(text()).not.toContain("How strict")
		expect(text().toLowerCase()).not.toContain("cadence")
		expect(target.querySelector('[data-testid="session-settings-form"]')?.getAttribute("data-viewer")).toBe("owner")
	})

	test("an administrator also changes when it runs; a locked value reads with its reason", () => {
		show("admin")
		expect(text()).toContain("Allow stacking")
		expect(text()).toContain("Every how many turns")
		expect(text()).toContain("How strict")
		expect(text()).toContain("Set by the session's preset.")
		const n = routineRow(SWEEP)!.querySelector<HTMLInputElement>('input[type="number"]')!
		n.value = "10"
		n.dispatchEvent(new Event("change", { bubbles: true }))
		flushSync()
		expect(writes().at(-1)).toEqual(
			expect.objectContaining({ address: { kind: "routine", registrationKey: SWEEP, field: "cadence.n" }, value: 10 })
		)
	})

	test("a paused routine says why; the session's own value resets", async () => {
		show("owner", [
			{
				registrationKey: SWEEP,
				pipeline: "core:spec/story-sweep",
				name: "Look back over the story",
				cadence: { id: "core:cadence/every-n-turns@1", name: "Every few turns", options: { n: 5 } },
				mode: "off",
				allowStacking: false,
				waiting: 0,
				running: false,
				paused: "Paused: no one has played for 3 days",
				runNow: false
			}
		])
		expect(routineRow(SWEEP)?.textContent).toContain("Paused: no one has played for 3 days")
		const sprites = target.querySelector<HTMLInputElement>('input[role="switch"]')!
		expect(sprites.checked).toBe(false)
		expect(text()).toContain("Set for this session. Reset to On.")
		const reset = [...target.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Reset")!
		reset.click()
		flushSync()
		expect(writes().at(-1)).toEqual(expect.objectContaining({ value: null }))
	})

	test("a refusal is said under its field", async () => {
		show("owner")
		modeButton(RECKON, "off")!.click()
		flushSync()
		const [asked] = writes()
		client.dispatch("sessions:updateSetting", { ...asked, error: "Mode is one of Off, Review, Full. Nothing was saved." })
		await new Promise((r) => setTimeout(r, 0))
		flushSync()
		expect(routineRow(RECKON)?.querySelector('[role="alert"]')?.textContent).toContain("Nothing was saved.")
	})

	test("a guest's answer has no groups and draws nothing", () => {
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7 } })
		flushSync()
		client.dispatch("sessions:settingsForm", { sessionId: 7, groups: [], error: "Only the session's owner sees its settings." })
		flushSync()
		expect(text()).toBe("")
	})
})

describe("the form's words", () => {
	test("values, sources and routine status lines", () => {
		expect(valueText({ control: "boolean" }, true)).toBe("On")
		expect(valueText({ control: "list", members: [{ key: "web", label: "Search the web" }] }, ["web"])).toBe(
			"Search the web"
		)
		expect(sourceWords("preset")).toBe("From the preset")
		expect(sourceWords("genre")).toBe("From the genre's defaults")
		expect(routineStatusLine({ waiting: 1, running: false } as never)).toBe("Waiting to run")
		expect(routineStatusLine({ waiting: 0, running: false, needs: "Needs a story clock" } as never)).toBe(
			"Needs a story clock"
		)
	})
})

describe("a json field (the json field type)", () => {
	const jsonField = {
		id: JSON.stringify(["genre", "cfg"]),
		address: { kind: "genre", key: "cfg" },
		label: "Config",
		control: "json",
		maxBytes: 64,
		value: { n: 1 },
		inherited: { n: 1 },
		source: "genre",
		reach: "owner",
		editable: true
	}

	function showJson() {
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
		flushSync()
		const f = formFor("owner")
		;(f.groups[0] as any).fields.push(jsonField)
		client.dispatch("sessions:settingsForm", f)
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
	}
	const typeInto = (doc: string) => {
		const view = EditorView.findFromDOM(target.querySelector<HTMLElement>('[data-setting] .cm-editor')!)!
		view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc } })
		flushSync()
		view.contentDOM.dispatchEvent(new FocusEvent("focusout", { bubbles: true }))
		flushSync()
	}
	const jsonWrites = () => writes().filter((w) => w.address.key === "cfg")

	test("is drawn as a code field over the formatted JSON", () => {
		showJson()
		expect(target.querySelector('[data-setting] .cm-editor')).not.toBeNull()
		expect(target.querySelector('[data-setting] .cm-content')?.textContent).toContain('"n": 1')
	})

	test("text that is not JSON writes nothing and says why; text over the cap says so too", () => {
		showJson()
		typeInto('{"n": ')
		expect(jsonWrites()).toEqual([])
		expect(target.querySelector('[data-testid="session-setting-json-issue"]')?.textContent).toContain("not valid JSON")
		typeInto(JSON.stringify({ n: 1, pad: "x".repeat(100) }))
		expect(jsonWrites()).toEqual([])
		expect(target.querySelector('[data-testid="session-setting-json-issue"]')?.textContent).toContain("at most 64")
	})

	test("text that parses is written as the parsed value", () => {
		showJson()
		typeInto('{ "n": 2 }')
		expect(jsonWrites()).toEqual([expect.objectContaining({ sessionId: 7, value: { n: 2 } })])
		expect(target.querySelector('[data-testid="session-setting-json-issue"]')).toBeNull()
	})
})

describe("an owner's locked settings read as words with their cause", () => {
	function showLocked() {
		const form = formFor("owner") as any
		const [genre, reply, routines] = form.groups
		Object.assign(genre.fields[0], { editable: false, lockedAt: "genre", readOnlyReason: "Set by the session's genre." })
		Object.assign(reply.fields[0], { editable: false, lockedAt: "preset", readOnlyReason: "Set by the session's preset." })
		Object.assign(routines.routines[0].fields[0], { editable: false, lockedAt: "preset", readOnlyReason: "Set by the session's preset." })
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
		flushSync()
		client.dispatch("sessions:settingsForm", form)
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
	}
	const wired = (scope: Element, valueText: string, reasonText: string) => {
		expect(scope.querySelectorAll("input, select, button, [role=switch]")).toHaveLength(0)
		const reason = [...scope.querySelectorAll("p")].find((p) => p.textContent?.trim() === reasonText)
		expect(reason?.id).toBeTruthy()
		const value = [...scope.querySelectorAll("p, pre")].find((p) => p.textContent?.trim() === valueText)
		expect(value?.getAttribute("aria-describedby")).toBe(reason!.id)
	}

	test("a genre field and a pipeline field", () => {
		showLocked()
		const genre = target.querySelector(`[data-setting='${JSON.stringify(["genre", "autoAdvance"])}']`)!
		wired(genre, "Round", "Set by the session's genre.")
		const pipeline = target.querySelector(
			`[data-setting='${JSON.stringify(["pipeline", "message-respond→story-respond", "spritePick", "params", "enabled"])}']`
		)!
		wired(pipeline, "Off", "Set by the session's preset.")
	})

	test("a routine's mode", () => {
		showLocked()
		const row = routineRow(RECKON)!
		wired(row, "Full", "Set by the session's preset.")
	})
})

describe("the owner's Read the wording on a prompt row", () => {
	const PROMPT_ID = JSON.stringify(["pipeline", "message-respond→story-respond", "respond", "prompts", "promptId"])
	const promptField = (editable: boolean) => ({
		id: PROMPT_ID,
		address: {
			kind: "pipeline",
			registrationKey: "message-respond→story-respond",
			nodeKey: "respond",
			slot: "prompts",
			path: "promptId"
		},
		label: "Prompt",
		control: "enum",
		members: [
			{ key: "11", label: "Plain story" },
			{ key: "12", label: "Close third person" }
		],
		value: 11,
		inherited: 11,
		source: "preset",
		reach: "owner",
		editable,
		...(editable ? {} : { lockedAt: "preset", readOnlyReason: "Set by the session's preset." })
	})
	function showPrompt(editable: boolean) {
		const form = formFor("owner") as any
		form.groups[1].fields.push(promptField(editable))
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
		flushSync()
		client.dispatch("sessions:settingsForm", form)
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
	}
	const readButtons = () =>
		[...target.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Read the wording")
	const wordingAsks = () => client.emits.filter((e) => e.event === "pipelines:promptWording").map((e) => e.payload)
	const dialogUseButtons = () =>
		[...document.body.querySelectorAll("button")].filter((b) => (b.getAttribute("aria-label") ?? "").startsWith("Use "))

	test("only the prompt row has it, once", () => {
		showPrompt(true)
		expect(readButtons().length).toBe(1)
		expect(target.querySelector(`[data-setting='${PROMPT_ID}']`)?.parentElement?.textContent).toContain("Read the wording")
	})

	test("a form without a prompt row has no such button", () => {
		show("owner")
		expect(readButtons().length).toBe(0)
	})

	test("pressing it asks by the field's id, never an option id, for the session", () => {
		showPrompt(true)
		readButtons()[0].click()
		flushSync()
		expect(wordingAsks()).toEqual([
			{ slug: "core:spec/story-respond", fieldId: PROMPT_ID, promptId: 11, sessionId: 7 }
		])
		expect("optionId" in wordingAsks()[0]).toBe(false)
	})

	test("an editable row's dialog offers Use, and Use writes the prompt", () => {
		showPrompt(true)
		readButtons()[0].click()
		flushSync()
		const use = dialogUseButtons().find((b) => b.getAttribute("aria-label") === "Use Close third person")
		expect(use === undefined).toBe(false)
		use!.click()
		flushSync()
		expect(writes().at(-1)).toEqual(expect.objectContaining({ sessionId: 7, value: "12" }))
	})

	test("a locked prompt row still has it, and the dialog offers no Use", () => {
		showPrompt(false)
		expect(readButtons().length).toBe(1)
		readButtons()[0].click()
		flushSync()
		expect(wordingAsks().length).toBe(1)
		expect(dialogUseButtons().length).toBe(0)
	})
})

describe("several prompt rows in one card", () => {
	const rowOf = (nodeKey: string, label: string, first: string) => ({
		id: JSON.stringify(["pipeline", "message-respond→story-respond", nodeKey, "prompts", "promptId"]),
		address: {
			kind: "pipeline",
			registrationKey: "message-respond→story-respond",
			nodeKey,
			slot: "prompts",
			path: "promptId"
		},
		label,
		control: "enum",
		members: [
			{ key: "11", label: first },
			{ key: "12", label: "Second" }
		],
		value: "11",
		inherited: "11",
		source: "preset",
		reach: "owner",
		editable: true
	})
	function showTwo() {
		const form = formFor("owner") as any
		form.groups[1].fields.push(
			rowOf("prose", "Reply · prose prompt", "Plain"),
			rowOf("changes", "Reply · changes prompt", "Terse")
		)
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
		flushSync()
		client.dispatch("sessions:settingsForm", form)
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
		return form.groups[1].heading as string
	}
	const buttons = () =>
		[...target.querySelectorAll("button")].filter((b) => b.textContent?.trim() === "Read the wording")

	test("each row shows its label, with advanced controls off, and its own Read the wording button by a distinct name", () => {
		showTwo()
		expect(text()).toContain("Reply · prose prompt")
		expect(text()).toContain("Reply · changes prompt")
		const names = buttons().map((b) => b.getAttribute("aria-label"))
		expect(names).toEqual(["Read the wording: Reply · prose prompt", "Read the wording: Reply · changes prompt"])
	})

	test("the dialog names the card and the row when the card holds several", () => {
		const heading = showTwo()
		buttons()[1].click()
		flushSync()
		expect(document.body.textContent).toContain(`${heading} · Reply · changes prompt`)
	})
})

describe("the prompt row's words", () => {
	const pipelineField = (slot: string, control = "enum") =>
		({
			address: { kind: "pipeline", registrationKey: "k", nodeKey: "n", slot, path: "p" },
			control
		}) as never
	test("isPromptRow: an enum on a pipeline slot other than params and settings", () => {
		expect(isPromptRow(pipelineField("prompts"))).toBe(true)
		expect(isPromptRow(pipelineField("params"))).toBe(false)
		expect(isPromptRow(pipelineField("settings"))).toBe(false)
		expect(isPromptRow(pipelineField("prompts", "string"))).toBe(false)
		expect(isPromptRow({ address: { kind: "genre", key: "x" }, control: "enum" } as never)).toBe(false)
		expect(
			isPromptRow({ address: { kind: "routine", registrationKey: "k", field: "mode" }, control: "enum" } as never)
		).toBe(false)
	})
	test("humanizeFieldName reads a declared name as words", () => {
		expect(humanizeFieldName("postHistoryInstructions")).toBe("Post History Instructions")
		expect(humanizeFieldName("system_prompt")).toBe("System Prompt")
		expect(humanizeFieldName("a-b  c")).toBe("A B C")
	})
})

describe("a switch and the row that depends on it", () => {
	const SWITCH = JSON.stringify(["genre", "autoAdvance"])
	const RUNS = JSON.stringify(["genre", "autoAdvanceRuns"])
	const decls = { autoAdvanceRuns: { showIf: { field: "autoAdvance", equals: true } } }
	const switchField = (value: boolean) => ({
		id: SWITCH,
		address: { kind: "genre", key: "autoAdvance" },
		label: "Auto-advance",
		control: "boolean",
		value,
		inherited: false,
		source: "genre",
		reach: "owner",
		editable: true
	})
	const runsField = {
		id: RUNS,
		address: { kind: "genre", key: "autoAdvanceRuns" },
		label: "Auto-advance runs",
		control: "enum",
		members: [
			{ key: "next", label: "Next turn" },
			{ key: "round", label: "Whole round" }
		],
		value: "round",
		inherited: "round",
		source: "genre",
		reach: "owner",
		editable: true
	}
	// The server sends the dependent row while the switch is off, marked.
	const formWith = (on: boolean) => ({
		sessionId: 7,
		viewer: "owner",
		groups: [
			{
				kind: "genre",
				id: "genre",
				heading: "Story",
				fields: on ? [switchField(true), runsField] : [switchField(false), { ...runsField, showIfUnmet: true }]
			}
		]
	})
	function showSwitch(on: boolean) {
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card", genreFieldDecls: decls } })
		flushSync()
		client.dispatch("sessions:settingsForm", formWith(on))
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
	}
	const toggle = () => target.querySelector<HTMLInputElement>('input[role="switch"]')!
	const settle = async () => {
		await new Promise((r) => setTimeout(r, 0))
		flushSync()
	}
	const hasRuns = () => target.querySelector(`[data-setting='${RUNS}']`) !== null

	test("the click shows its value and hides the dependent row at once, before any reply", () => {
		showSwitch(true)
		expect(hasRuns()).toBe(true)
		toggle().click()
		flushSync()
		expect(text()).toContain("Auto-advance Off")
		expect(toggle().disabled).toBe(false)
		expect(hasRuns()).toBe(false)
	})

	test("the click shows the dependent row at once, before any reply", () => {
		showSwitch(false)
		expect(hasRuns()).toBe(false)
		toggle().click()
		flushSync()
		expect(hasRuns()).toBe(true)
		expect(writes()).toHaveLength(1)
	})

	test("quick clicks with replies out of order settle on the last click", async () => {
		showSwitch(false)
		toggle().click()
		flushSync()
		toggle().click()
		flushSync()
		const [first, second] = writes()
		expect([first.value, second.value]).toEqual([true, false])
		// The later write answers first, then the earlier one arrives late.
		client.dispatch("sessions:updateSetting", { ...second, form: formWith(false) })
		await settle()
		client.dispatch("sessions:updateSetting", { ...first, form: formWith(true) })
		await settle()
		expect(toggle().checked).toBe(false)
		expect(text()).toContain("Auto-advance Off")
		expect(hasRuns()).toBe(false)
	})

	test("a refusal returns the switch and its row to the stored value, said under the field", async () => {
		showSwitch(true)
		toggle().click()
		flushSync()
		const [asked] = writes()
		client.dispatch("sessions:updateSetting", { ...asked, error: "Nothing was saved." })
		await settle()
		expect(toggle().checked).toBe(true)
		expect(text()).toContain("Auto-advance On")
		expect(hasRuns()).toBe(true)
		expect(target.querySelector(`[data-setting='${SWITCH}'] [role="alert"]`)?.textContent).toContain("Nothing was saved.")
	})

	test("a push while the write is in flight keeps the chosen value drawn", () => {
		showSwitch(true)
		toggle().click()
		flushSync()
		client.dispatch("sessions:settingsForm", formWith(true))
		flushSync()
		expect(text()).toContain("Auto-advance Off")
		expect(hasRuns()).toBe(false)
	})
})

describe("a control stays usable while its write is in flight", () => {
	const ENUM = JSON.stringify(["genre", "tone"])
	const NUM = JSON.stringify(["genre", "reach"])
	const MODE_KEY = "every-n-turns→story-sweep"
	const enumField = {
		id: ENUM,
		address: { kind: "genre", key: "tone" },
		label: "Tone",
		control: "enum",
		members: [
			{ key: "a", label: "Aye" },
			{ key: "b", label: "Bee" }
		],
		value: "b",
		inherited: "a",
		source: "session",
		reach: "owner",
		editable: true
	}
	const numField = {
		id: NUM,
		address: { kind: "genre", key: "reach" },
		label: "Reach",
		control: "integer",
		value: 3,
		inherited: 1,
		source: "genre",
		reach: "owner",
		editable: true
	}
	const form = (over: { num?: number; mode?: string } = {}) => ({
		sessionId: 7,
		viewer: "owner",
		groups: [
			{ kind: "genre", id: "genre", heading: "Story", fields: [enumField, { ...numField, value: over.num ?? 3 }] },
			{
				kind: "routines",
				id: "routines",
				heading: "Routines",
				fields: [],
				routines: [
					{
						registrationKey: MODE_KEY,
						pipeline: "core:spec/story-sweep",
						label: "Look back over the story",
						cadence: { id: "core:cadence/every-n-turns@1", name: "Every few turns", options: { n: 5 } },
						mode: over.mode ?? "off",
						fields: [modeField(MODE_KEY, over.mode ?? "off", "genre")]
					}
				]
			}
		]
	})
	function open() {
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
		flushSync()
		client.dispatch("sessions:settingsForm", form())
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
	}
	const settle = async () => {
		await new Promise((r) => setTimeout(r, 0))
		flushSync()
	}
	const numInput = () => target.querySelector<HTMLInputElement>(`[data-setting='${NUM}'] input[type="number"]`)!
	const enumInput = () => target.querySelector<HTMLInputElement>(`[data-setting='${ENUM}'] input`)!
	const resetOfEnum = () =>
		[...target.querySelectorAll<HTMLButtonElement>(`[data-setting='${ENUM}'] button`)].find((b) => b.textContent?.trim() === "Reset")!
	const type = (n: number) => {
		numInput().value = String(n)
		numInput().dispatchEvent(new Event("change", { bubbles: true }))
		flushSync()
	}

	test("the number control is not disabled; a second change sends a second write; replies out of order settle on the last", async () => {
		open()
		type(5)
		expect(numInput().disabled).toBe(false)
		type(7)
		const [first, second] = writes()
		expect([first.value, second.value]).toEqual([5, 7])
		client.dispatch("sessions:updateSetting", { ...second, form: form({ num: 7 }) })
		await settle()
		client.dispatch("sessions:updateSetting", { ...first, form: form({ num: 5 }) })
		await settle()
		expect(numInput().value).toBe("7")
	})

	test("a refused number returns the control to the stored value", async () => {
		open()
		type(9)
		expect(numInput().value).toBe("9")
		client.dispatch("sessions:updateSetting", { ...writes()[0], error: "Reach is a whole number. Nothing was saved." })
		await settle()
		expect(numInput().value).toBe("3")
	})

	test("the enum control and its Reset are not disabled; a second Reset sends a second write; a refusal returns it to the stored value", async () => {
		open()
		expect(enumInput().value).toBe("Bee")
		resetOfEnum().click()
		flushSync()
		expect(enumInput().disabled).toBe(false)
		expect(resetOfEnum().disabled).toBe(false)
		expect(enumInput().value).toBe("")
		resetOfEnum().click()
		flushSync()
		const [first, second] = writes()
		expect([first.value, second.value]).toEqual([null, null])
		client.dispatch("sessions:updateSetting", { ...first, error: "Nothing was saved." })
		await settle()
		// Only the latest request settles the field.
		expect(enumInput().value).toBe("")
		client.dispatch("sessions:updateSetting", { ...second, error: "Nothing was saved." })
		await settle()
		expect(enumInput().value).toBe("Bee")
	})

	test("the routine's mode buttons stay usable; the last click wins; a refusal returns the mode", async () => {
		open()
		const row = () => routineRow(MODE_KEY)!
		const mode = (m: string) => modeButton(MODE_KEY, m)!
		mode("review").click()
		flushSync()
		expect(mode("full").disabled).toBe(false)
		expect(row().dataset.mode).toBe("review")
		mode("full").click()
		flushSync()
		// Back to the stored mode while the earlier writes are in flight: still a change.
		mode("off").click()
		flushSync()
		expect(writes().map((w) => w.value)).toEqual(["review", "full", "off"])
		expect(row().dataset.mode).toBe("off")
		client.dispatch("sessions:updateSetting", { ...writes()[2], error: "Nothing was saved." })
		await settle()
		expect(row().dataset.mode).toBe("off")
		mode("full").click()
		flushSync()
		client.dispatch("sessions:updateSetting", { ...writes()[3], error: "Nothing was saved." })
		await settle()
		expect(row().dataset.mode).toBe("off")
	})
})

describe("the Turn order control and the genre's group headings", () => {
	const TURN = JSON.stringify(["turnOrderOption"])
	const AUTO = JSON.stringify(["genre", "autoAdvance"])
	const TONE = JSON.stringify(["genre", "tone"])
	const base = {
		reach: "owner",
		editable: true,
		inherited: "b",
		source: "session"
	}
	const turnField = {
		...base,
		id: TURN,
		address: { kind: "turnOrderOption" },
		label: "Turn order",
		control: "enum",
		group: "Turns",
		members: [
			{ key: "a", label: "In order" },
			{ key: "b", label: "Round robin" }
		],
		value: "b"
	}
	const autoField = {
		...base,
		id: AUTO,
		address: { kind: "genre", key: "autoAdvance" },
		label: "Auto-advance",
		control: "boolean",
		group: "Turns",
		value: false,
		inherited: false,
		source: "genre"
	}
	const toneField = {
		...base,
		id: TONE,
		address: { kind: "genre", key: "tone" },
		label: "Tone",
		control: "string",
		value: "dry",
		inherited: "dry",
		source: "genre"
	}
	function open(fields: unknown[]) {
		app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
		flushSync()
		client.dispatch("sessions:settingsForm", {
			sessionId: 7,
			viewer: "owner",
			groups: [{ kind: "genre", id: "genre", heading: "Story", fields }]
		})
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
	}
	const headings = () => [...target.querySelectorAll("h4")].map((h) => h.textContent?.trim())

	test("draws under the Turns heading before Auto-advance, after the ungrouped fields", () => {
		open([autoField, turnField, toneField].sort((x, y) => (x === turnField ? -1 : y === turnField ? 1 : 0)))
		expect(headings()).toEqual(["Turns"])
		const order = [...target.querySelectorAll("[data-setting]")].map((el) => el.getAttribute("data-setting"))
		expect(order).toEqual([TONE, TURN, AUTO])
		expect(target.querySelector("h4")?.className).toContain("font-medium")
	})

	test("choosing Reset emits sessions:updateSetting with the turnOrderOption address", () => {
		open([turnField, autoField])
		const reset = [...target.querySelectorAll<HTMLButtonElement>(`[data-setting='${TURN}'] button`)].find(
			(b) => b.textContent?.trim() === "Reset"
		)!
		reset.click()
		flushSync()
		const sent = client.emits.filter((e) => e.event === "sessions:updateSetting").map((e) => e.payload)
		expect(sent).toHaveLength(1)
		expect(sent[0]).toMatchObject({ sessionId: 7, address: { kind: "turnOrderOption" }, value: null })
	})

	test("with no such field nothing turn-order is drawn", () => {
		open([toneField])
		expect(target.querySelector(`[data-setting='${TURN}']`)).toBeNull()
		expect(text()).not.toContain("Turn order")
		expect(headings()).toEqual([])
	})

	test("a group whose fields are all hidden draws no heading", () => {
		app = mount(SessionSettingsForm, {
			target,
			props: { sessionId: 7, cardClass: "card", genreFieldDecls: { autoAdvance: { showIf: { field: "tone", equals: "wet" } } } }
		})
		flushSync()
		client.dispatch("sessions:settingsForm", {
			sessionId: 7,
			viewer: "owner",
			groups: [{ kind: "genre", id: "genre", heading: "Story", fields: [toneField, autoField] }]
		})
		client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
		flushSync()
		expect(headings()).toEqual([])
		expect(target.querySelector(`[data-setting='${AUTO}']`)).toBeNull()
	})
})
