/**
 * 🚧 A declared routine group in the session's settings: one row holding its
 * routines, carrying the group's cadence, Allow stacking and Run its routines;
 * a routine in no declared group draws as it always did. Keep running while
 * nobody is playing follows its switch at once.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false, browser: true }))

import { setSocket } from "$lib/client/sockets/socketInstance"
import { _resetInterestForTests, setInterestUser } from "$lib/client/sockets/interest.svelte"
import SessionSettingsForm from "./SessionSettingsForm.svelte"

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

const A = "after-each-turn→story-a"
const B = "after-each-turn→story-b"
const SOLO = "every-n-turns→story-solo"
const GROUP = "together"

const modeField = (key: string, mode: string) => ({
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
	source: "preset",
	reach: "owner",
	editable: true
})

const groupField = (field: string, extra: Record<string, unknown>) => ({
	id: JSON.stringify(["routineGroup", GROUP, field]),
	address: { kind: "routineGroup", groupKey: GROUP, field },
	value: null,
	inherited: null,
	source: "declaration",
	editable: true,
	...extra
})

const groupFields = (viewer: "owner" | "admin") => [
	groupField("cadence", {
		label: "When it runs",
		control: "enum",
		members: [
			{ key: "core:cadence/after-each-turn@1", label: "After each turn" },
			{ key: "core:cadence/after-each-round@1", label: "After each round" }
		],
		value: "core:cadence/after-each-turn@1",
		inherited: "core:cadence/after-each-turn@1",
		reach: "owner"
	}),
	...(viewer === "admin"
		? [
				groupField("allowStacking", {
					label: "Allow stacking",
					control: "boolean",
					value: false,
					inherited: false,
					reach: "admin"
				}),
				groupField("run", {
					label: "Run its routines",
					control: "enum",
					members: [
						{ key: "sequential", label: "One after another", description: "Each waits for the one before it." },
						{ key: "parallel", label: "Side by side", description: "All start at once." }
					],
					value: "sequential",
					inherited: "sequential",
					reach: "admin"
				})
			]
		: [])
]

const IDLE_ON = JSON.stringify(["idleRun", "on"])
const IDLE_MINUTES = JSON.stringify(["idleRun", "minutes"])
const idleFields = (on: boolean) => [
	{
		id: IDLE_ON,
		address: { kind: "idleRun", field: "on" },
		label: "Keep running while nobody is playing",
		control: "boolean",
		value: on,
		inherited: false,
		source: "session",
		reach: "owner",
		editable: true
	},
	{
		id: IDLE_MINUTES,
		address: { kind: "idleRun", field: "minutes" },
		label: "For at most (minutes)",
		control: "integer",
		min: 1,
		value: 30,
		inherited: 30,
		source: "session",
		reach: "owner",
		editable: true
	}
]

interface Opts {
	viewer?: "owner" | "admin"
	/** The group the two grouped routines name. */
	routineGroup?: string
	declared?: boolean
	idle?: boolean | null
}

function formFor({ viewer = "owner", routineGroup = GROUP, declared = true, idle = null }: Opts) {
	const cadence = { id: "core:cadence/after-each-turn@1", name: "After each turn", options: {} }
	const routines = {
		kind: "routines",
		id: "routines",
		heading: "Routines",
		fields: idle === null ? [] : idleFields(idle),
		routines: [
			{
				registrationKey: A,
				pipeline: "core:spec/story-a",
				label: "Note the cast",
				purpose: "Keeps the cast list current.",
				cadence,
				mode: "full",
				group: routineGroup,
				fields: [modeField(A, "full")]
			},
			{
				registrationKey: SOLO,
				pipeline: "core:spec/story-solo",
				label: "Look back over the story",
				cadence: { id: "core:cadence/every-n-turns@1", name: "Every few turns", options: { n: 5 } },
				mode: "off",
				fields: [modeField(SOLO, "off")]
			},
			{
				registrationKey: B,
				pipeline: "core:spec/story-b",
				label: "Note the places",
				cadence,
				mode: "review",
				group: routineGroup,
				fields: [modeField(B, "review")]
			}
		],
		...(declared
			? { routineGroups: [{ key: GROUP, label: "Keeping the record", cadence, run: "sequential", fields: groupFields(viewer) }] }
			: {})
	}
	return { sessionId: 7, viewer, groups: [routines] }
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

function show(opts: Opts = {}) {
	app = mount(SessionSettingsForm, { target, props: { sessionId: 7, cardClass: "card" } })
	flushSync()
	client.dispatch("sessions:settingsForm", formFor(opts))
	client.dispatch("sessions:routines", { sessionId: 7, routines: [] })
	flushSync()
}

const text = (el: Element | null = target) => el?.textContent?.replace(/\s+/g, " ").trim() ?? ""
const writes = () => client.emits.filter((e) => e.event === "sessions:updateSetting").map((e) => e.payload)
const routineRow = (key: string) => target.querySelector<HTMLElement>(`[data-routine="${key}"]`)
const groupRow = () => target.querySelector<HTMLElement>(`[data-routine-group="${GROUP}"]`)
const settle = async () => {
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

describe("a declared routine group", () => {
	test("draws one row holding its routines; the routines say nothing the row says", () => {
		show({ viewer: "admin" })
		expect(target.querySelectorAll("[data-routine-group]")).toHaveLength(1)
		const row = groupRow()!
		expect(row.querySelector("h4")?.textContent?.trim()).toBe("Keeping the record")
		expect(text(row)).toContain("These routines come due together and count as one.")
		expect(text(row)).toContain("When it runs: After each turn")
		expect(row.querySelectorAll("[data-routine]")).toHaveLength(2)
		expect(row.querySelectorAll('[role="radio"][data-mode]')).toHaveLength(6)
		for (const key of [A, B]) {
			const inside = routineRow(key)!
			expect(inside.closest("[data-routine-group]")).toBe(row)
			expect(inside.querySelector('[data-testid="routine-when"]')).toBeNull()
			expect(text(inside)).not.toContain("Allow stacking")
			expect(text(inside)).not.toContain("Cadence")
			expect(inside.querySelector("details")).toBeNull()
		}
		// The ungrouped routine draws as always.
		const solo = routineRow(SOLO)!
		expect(solo.closest("[data-routine-group]")).toBeNull()
		expect(text(solo)).toContain("When it runs: Every 5 turns")
	})

	test("an administrator sees the fold with Run its routines and Allow stacking; an owner does not", () => {
		show({ viewer: "admin" })
		const fold = groupRow()!.querySelector("details")!
		expect(text(fold.querySelector("summary"))).toBe("How they run · After each turn · 2 settings")
		expect(text(fold)).toContain("Run its routines")
		expect(text(fold)).toContain("One after another")
		expect(text(fold)).toContain("Each waits for the one before it.")
		expect(text(fold)).toContain("Side by side")
		expect(text(fold)).toContain("All start at once.")
		expect(text(fold)).toContain("Allow stacking")
		// The owner's choice is outside the fold.
		expect(fold.querySelector("[data-setting*='cadence']")).toBeNull()
		expect(text(groupRow())).toContain("When it runs")
	})

	test("an owner sees the cadence choice where it is sent, and no fold", () => {
		show({ viewer: "owner" })
		expect(groupRow()!.querySelector("details")).toBeNull()
		expect(groupRow()!.querySelector(`[data-setting='${groupFields("owner")[0]!.id}']`)).not.toBeNull()
		expect(text(groupRow())).not.toContain("Allow stacking")
		expect(text(groupRow())).not.toContain("Run its routines")
	})

	test("choosing Side by side writes the routineGroup address; a refusal is one alert line under the field", async () => {
		show({ viewer: "admin" })
		const side = groupRow()!.querySelector<HTMLInputElement>('input[type="radio"][value="parallel"]')!
		side.click()
		flushSync()
		expect(writes()).toEqual([
			expect.objectContaining({
				sessionId: 7,
				address: { kind: "routineGroup", groupKey: GROUP, field: "run" },
				value: "parallel"
			})
		])
		client.dispatch("sessions:updateSetting", { ...writes()[0], error: "Run is one of One after another, Side by side. Nothing was saved." })
		await settle()
		const alerts = groupRow()!.querySelectorAll('[role="alert"]')
		expect(alerts).toHaveLength(1)
		expect(alerts[0]!.textContent).toContain("Nothing was saved.")
	})

	test("a routine whose group names none declared draws as a plain row", () => {
		show({ routineGroup: "other" })
		expect(target.querySelector("[data-routine-group]")).toBeNull()
		for (const key of [A, B]) expect(text(routineRow(key))).toContain("When it runs: After each turn")
	})
})

describe("Keep running while nobody is playing", () => {
	const idleOn = () => target.querySelector<HTMLInputElement>(`[data-setting='${IDLE_ON}'] input[role="switch"]`)
	const minutes = () => target.querySelector(`[data-setting='${IDLE_MINUTES}']`)

	test("is absent when not sent", () => {
		show({ idle: null })
		expect(idleOn()).toBeNull()
		expect(text()).not.toContain("Keep running while nobody is playing")
	})

	test("is the switch alone while off; the minutes appear at once on the click, before any reply", () => {
		show({ idle: false })
		expect(idleOn()).not.toBeNull()
		expect(idleOn()!.checked).toBe(false)
		expect(minutes()).toBeNull()
		idleOn()!.click()
		flushSync()
		expect(minutes()).not.toBeNull()
		expect(text()).toContain("For at most (minutes)")
		expect(writes()).toEqual([
			expect.objectContaining({ sessionId: 7, address: { kind: "idleRun", field: "on" }, value: true })
		])
	})

	test("a settled write re-asks the routines", async () => {
		show({ idle: false })
		const asked = () => client.emits.filter((e) => e.event === "sessions:routines").length
		const before = asked()
		idleOn()!.click()
		flushSync()
		client.dispatch("sessions:updateSetting", { ...writes()[0] })
		await settle()
		expect(asked()).toBe(before + 1)
	})

	test("the minutes leave at once when the switch is turned off", () => {
		show({ idle: true })
		expect(minutes()).not.toBeNull()
		idleOn()!.click()
		flushSync()
		expect(minutes()).toBeNull()
	})

	test("a write to the minutes emits the idleRun address", () => {
		show({ idle: true })
		const n = minutes()!.querySelector<HTMLInputElement>('input[type="number"]')!
		n.value = "45"
		n.dispatchEvent(new Event("change", { bubbles: true }))
		flushSync()
		expect(writes().at(-1)).toEqual(
			expect.objectContaining({ address: { kind: "idleRun", field: "minutes" }, value: 45 })
		)
	})
})
