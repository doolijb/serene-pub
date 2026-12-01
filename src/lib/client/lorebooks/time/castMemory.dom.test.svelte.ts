/**
 * The Memory fold of a cast version, on the member page's rail: there only
 * with advanced controls on and a timeline, filled from the version shown,
 * Save and Clear send `amendments:update` with `memory`, a reader sees values
 * and no buttons, the not-in-force sentence, and a refusal read as the server's
 * sentence.
 *
 * ⚠ The chosen tab is module state of `CastWorkspace` and so outlives each
 * mount: every test picks the Member tab it starts from.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		success: vi.fn(),
		error: vi.fn(),
		info: vi.fn(),
		warning: vi.fn()
	}
}))

import { toaster } from "$lib/client/utils/toaster"
import { setSocket } from "$lib/client/sockets/socketInstance"
import {
	_resetInterestForTests,
	setInterestUser
} from "$lib/client/sockets/interest.svelte"
import { groupAmendments } from "$lib/shared/lorebooks/amendments"
import { lineOf } from "$lib/shared/lorebooks/lineReading"
import { emptyRoute } from "$lib/shared/lorebooks/loreRoute"
import { loreRoute } from "../loreRoute.svelte"
import { openBookTime } from "./bookTime.svelte"
import { parseMoment } from "./moment"
import { BookRelationships } from "../relationships.svelte"
import CastWorkspaceFixture from "../CastWorkspaceFixture.svelte"
import { staticBookData } from "../bookData.svelte"
import { afterBaseWrite, readCastVersion } from "../cast/castVersionRead"

const BOOK = 5
const BIANCA = 10
const CARL = 11
const DORA = 12
const FORK = 7
const PRESENT = { year: 10, month: null, day: null }
const BRANCHES: Sockets.Amendments.Branch[] = [
	{
		id: FORK,
		lorebookId: BOOK,
		name: "Fork",
		forkedFromBranchId: null,
		forkYear: null,
		forkMonth: null,
		forkDay: null
	}
]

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

const CARD = {
	id: 7,
	userId: 1,
	name: "Bianca",
	isPersona: false,
	description: "The card's description.",
	personality: "",
	scenario: "",
	firstMessage: "",
	alternateGreetings: [],
	exampleDialogues: []
}

function columns(
	over: Partial<Sockets.Lorebooks.CastVersionColumns> = {}
): Sockets.Lorebooks.CastVersionColumns {
	return {
		name: "Bianca",
		aliases: [],
		summary: null,
		description: null,
		personality: null,
		scenario: null,
		firstMessage: null,
		alternateGreetings: [],
		groupOnlyGreetings: [],
		exampleDialogues: null,
		faceMediaId: null,
		postHistoryInstructions: null,
		creatorNotes: null,
		likeness: null,
		retold: {},
		ownName: null,
		ownNickname: null,
		timbre: null,
		spriteSet: null,
		nodeState: "active",
		nodeVisibility: "normal",
		characterId: null,
		...over
	}
}

function change(
	id: number,
	year: number,
	summary: string,
	over: Partial<Sockets.Amendments.CastRow> = {}
): Sockets.Amendments.CastRow {
	return {
		id,
		castId: BIANCA,
		lorebookId: BOOK,
		branchId: null,
		personalPosition: null,
		year,
		month: null,
		day: null,
		fields: { summary },
		columns: columns({ summary }),
		historyEntryId: null,
		writeOrder: id,
		sourceSessionId: null,
		sourceSessionName: null,
		createdAt: "",
		updatedAt: "",
		...over
	}
}

/** Y3 holds a Memory; Y6 (in force at the present) holds none. */
const ROWS = [
	change(31, 3, "Words at Y3.", {
		memory: {
			remembersAsOf: {
				branchId: FORK,
				date: { year: 4, month: null, day: null }
			},
			nothingBefore: { year: 2, month: null, day: null }
		}
	}),
	change(33, 6, "Words at Y6.")
]

const SERVER = {
	id: BIANCA,
	binding: "{{char:1}}",
	lorebookId: BOOK,
	baseVersionId: 30,
	baseMemory: {
		remembersAsOf: null,
		nothingBefore: { year: 1, month: null, day: null }
	},
	castVersionId: 33,
	name: "Bianca",
	characterId: null,
	character: null,
	summary: "Words at Y6.",
	retold: {},
	baseColumns: columns({ summary: "Base words." }),
	cardVersion: null,
	cardCurrentVersion: null,
	behindCard: false
}

let client: ReturnType<typeof makeClientSocket>
let store: BookRelationships
let close: () => void
let app: ReturnType<typeof mount> | null = null
let changes: Sockets.Amendments.CastRow[] = []

beforeEach(() => {
	client = makeClientSocket()
	setSocket(client as never)
	setInterestUser({ id: 1, isAdmin: false })
	openBookTime.open(BOOK)
	openBookTime.setBranches(BOOK, BRANCHES)
	store = new BookRelationships(client as any)
	close = store.open(BOOK)
	store.load()
})

afterEach(() => {
	if (app) unmount(app)
	app = null
	close()
	loreRoute.set(emptyRoute())
	openBookTime.open(null)
	_resetInterestForTests()
	setSocket(null)
	document.body.innerHTML = ""
})

async function settle() {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

async function mountMember(
	opts: {
		advanced?: boolean
		bookAccess?: "owner" | "shared"
		timelineEnabled?: boolean
		noBase?: boolean
		/** Two more members: Carl holds a Memory on his base version, Dora holds none. */
		others?: boolean
	} = {}
) {
	changes = ROWS
	const line = lineOf(null, BRANCHES)
	loreRoute.set({ lorebookId: BOOK, scope: "cast", castId: BIANCA })
	const resolveCast = <T extends { id: number }>(
		list: readonly T[],
		write?: { castId: number; fields: Record<string, unknown> }
	) => {
		const byMember = groupAmendments(changes, "castId")
		const at = { moment: parseMoment(loreRoute.route.moment), line }
		return list.map((row) => {
			const overlays = byMember.get(row.id) ?? []
			const after =
				write?.castId === row.id
					? afterBaseWrite(row as any, overlays, write.fields)
					: { row, overlays }
			return readCastVersion(
				after.row as any,
				after.overlays,
				at,
				PRESENT
			) as T
		})
	}
	const target = document.createElement("div")
	document.body.append(target)
	app = mount(CastWorkspaceFixture, {
		target,
		context: new Map<string, unknown>([
			["userCtx", { user: { id: 1, isAdmin: false } }],
			[
				"userSettingsCtx",
				{ settings: { showAdvancedControls: opts.advanced ?? true } }
			]
		]),
		props: {
			store,
			data: staticBookData(() => ({
				lorebookId: BOOK,
				cast: [
					opts.noBase
						? { ...SERVER, baseVersionId: null, baseMemory: null }
						: SERVER,
					...(opts.others
						? [
								{
									...SERVER,
									id: CARL,
									name: "Carl",
									baseColumns: columns({ name: "Carl" }),
									baseVersionId: 40,
									castVersionId: null,
									baseMemory: {
										remembersAsOf: null,
										nothingBefore: {
											year: 2,
											month: null,
											day: null
										}
									}
								},
								{
									...SERVER,
									id: DORA,
									name: "Dora",
									baseColumns: columns({ name: "Dora" }),
									baseVersionId: 41,
									castVersionId: null,
									baseMemory: null
								}
							]
						: [])
				] as any,
				rawRows: {},
				scenes: [],
				bookAccess: opts.bookAccess ?? "owner",
				timelineEnabled: opts.timelineEnabled ?? true
			})),
			lorebookId: BOOK,
			mode: "desk",
			hasUnsavedChanges: false,
			presences: [],
			line,
			get moment() {
				return loreRoute.route.moment
			},
			resolveCast,
			castAmendmentsFor: (id: number) =>
				groupAmendments(changes, "castId").get(id) ?? []
		}
	})
	await settle()
	client.dispatch("characters:list", { characterList: [CARD] })
	await settle()
	;[
		...document.querySelectorAll<HTMLButtonElement>(
			'[data-cast-member-page] [role="tab"]'
		)
	]
		.find((t) => /^Member/.test(t.textContent ?? ""))
		?.click()
	await settle()
}

const norm = (s: string | null | undefined) =>
	(s ?? "").replace(/\s+/g, " ").trim()
const bodyText = () => norm(document.body.textContent)
const sent = (event: string) => client.emits.filter((e) => e.event === event)
const fold = () => document.body.querySelector("[data-cast-memory]")
const part = (name: string) =>
	document.body.querySelector<HTMLElement>(`[data-cast-memory-${name}]`)!
const yearOf = (name: string) =>
	part(name).querySelector<HTMLInputElement>('input[type="number"]')!
const saveButton = () =>
	document.body.querySelector<HTMLButtonElement>("[data-cast-memory-save]")
const clearButton = (which: string) =>
	document.body.querySelector<HTMLButtonElement>(
		`[data-cast-memory-clear="${which}"]`
	)
async function pick(key: string) {
	document.body
		.querySelector<HTMLButtonElement>(`[data-version-key="${key}"]`)!
		.click()
	await settle()
}
async function typeYear(name: string, value: string) {
	const el = yearOf(name)
	el.value = value
	el.dispatchEvent(new Event("input", { bubbles: true }))
	await settle()
}

describe("when the fold is there", () => {
	test("with advanced controls on and a timeline", async () => {
		await mountMember()
		expect(fold()).not.toBeNull()
		expect(norm(fold()!.querySelector("summary")!.textContent)).toBe(
			"Memory"
		)
	})

	test("absent with advanced controls off", async () => {
		await mountMember({ advanced: false })
		expect(fold()).toBeNull()
	})

	test("absent with the timeline off", async () => {
		await mountMember({ timelineEnabled: false })
		expect(fold()).toBeNull()
	})

	test("on From the beginning it shows the base's Memory; Save sends the base id and only the memory", async () => {
		await mountMember()
		await pick("beginning")
		expect(fold()).not.toBeNull()
		expect(yearOf("nothing-before").value).toBe("1")
		await typeYear("nothing-before", "2")
		saveButton()!.click()
		await settle()
		expect(sent("amendments:update")).toHaveLength(1)
		expect(sent("amendments:update")[0].payload).toEqual({
			lorebookId: BOOK,
			id: 30,
			subject: "cast",
			requestId: expect.any(String),
			memory: { nothingBefore: { year: 2, month: null, day: null } }
		})
	})

	test("absent on From the beginning for a member with no base", async () => {
		await mountMember({ noBase: true })
		await pick("beginning")
		expect(fold()).toBeNull()
	})
})

describe("what it shows", () => {
	test("the line and both dates come from the version shown", async () => {
		await mountMember()
		await pick("v:31")
		expect(yearOf("remembers").value).toBe("4")
		expect(yearOf("nothing-before").value).toBe("2")
		expect(
			part("remembers").querySelector<HTMLInputElement>(
				'[role="combobox"]'
			)?.value
		).toBe("Fork")
		expect(clearButton("remembers")).not.toBeNull()
		expect(clearButton("nothing-before")).not.toBeNull()
		expect(bodyText()).toContain(
			"When this character speaks, they read the lorebook on this line as of this date."
		)
		expect(bodyText()).toContain(
			"When this character speaks, events before this date are left out of what they read."
		)
	})

	test("a version with no Memory shows both dates empty, even with a present, and offers no Clear", async () => {
		openBookTime.apply({
			lorebookId: BOOK,
			calendar: null,
			clocks: { main: null, branches: [] },
			presents: { main: { year: 10 }, branches: [] }
		} as any)
		await mountMember()
		expect(yearOf("remembers").value).toBe("")
		expect(yearOf("nothing-before").value).toBe("")
		expect(clearButton("remembers")).toBeNull()
		expect(clearButton("nothing-before")).toBeNull()
		expect(saveButton()!.disabled).toBe(true)
	})

	test("setting only Remembers as of saves no Nothing before", async () => {
		await mountMember()
		await typeYear("remembers", "5")
		saveButton()!.click()
		await settle()
		expect(sent("amendments:update")[0].payload.memory).toEqual({
			remembersAsOf: {
				branchId: null,
				date: { year: 5, month: null, day: null }
			}
		})
	})

	test("setting only Nothing before saves no Remembers as of", async () => {
		await mountMember()
		await typeYear("nothing-before", "3")
		saveButton()!.click()
		await settle()
		expect(sent("amendments:update")[0].payload.memory).toEqual({
			nothingBefore: { year: 3, month: null, day: null }
		})
	})

	test("a line that is deleted never shows as its id: the box reads as main", async () => {
		await mountMember()
		await pick("v:31")
		const box = () =>
			part("remembers").querySelector<HTMLInputElement>('[role="combobox"]')!
				.value
		expect(box()).toBe("Fork")
		openBookTime.setBranches(BOOK, [])
		await settle()
		expect(box()).toBe(openBookTime.lineName(null))
		expect(box()).not.toBe("7")
	})

	test("the not-in-force sentence shows only on a version that is not in force at the present", async () => {
		const SENTENCE =
			"This version is not the one in force at the story's present; its Memory applies when it is."
		await mountMember()
		await pick("v:33")
		expect(bodyText()).not.toContain(SENTENCE)
		await pick("v:31")
		expect(bodyText()).toContain(SENTENCE)
	})
})

describe("Save and Clear", () => {
	test("Save sends the changed value as the version's memory", async () => {
		await mountMember()
		await pick("v:31")
		expect(saveButton()!.disabled).toBe(true)
		await typeYear("nothing-before", "1")
		expect(saveButton()!.disabled).toBe(false)
		saveButton()!.click()
		await settle()
		expect(sent("amendments:update")).toHaveLength(1)
		expect(sent("amendments:update")[0].payload).toEqual({
			lorebookId: BOOK,
			id: 31,
			subject: "cast",
			requestId: expect.any(String),
			memory: { nothingBefore: { year: 1, month: null, day: null } }
		})
	})

	test("Clear sends null for that one value at once", async () => {
		await mountMember()
		await pick("v:31")
		clearButton("remembers")!.click()
		await settle()
		expect(sent("amendments:update")[0].payload).toEqual({
			lorebookId: BOOK,
			id: 31,
			subject: "cast",
			requestId: expect.any(String),
			memory: { remembersAsOf: null }
		})
	})

	const SENTENCE_LATER = "Nothing before can't be later than Remembers as of."
	const errorSentences = () =>
		[...document.body.querySelectorAll("[data-cast-memory-error]")].map((e) =>
			norm(e.textContent)
		)

	test("a refused value is said before sending: once, no request, no toast", async () => {
		await mountMember()
		await pick("v:31")
		await typeYear("nothing-before", "9")
		saveButton()!.click()
		await settle()
		expect(sent("amendments:update")).toHaveLength(0)
		expect(errorSentences()).toEqual([SENTENCE_LATER])
		for (const fn of Object.values(toaster)) expect(fn).not.toHaveBeenCalled()
	})

	test("a refusal the server answers reads once as its sentence, with no toast", async () => {
		await mountMember()
		await pick("v:31")
		await typeYear("nothing-before", "1")
		saveButton()!.click()
		await settle()
		client.dispatch("amendments:update:error", {
			error: "That line is not a line of this lorebook.",
			requestId: sent("amendments:update")[0].payload.requestId
		})
		await settle()
		expect(errorSentences()).toEqual([
			"That line is not a line of this lorebook."
		])
		for (const fn of Object.values(toaster)) expect(fn).not.toHaveBeenCalled()
	})

	test("another request's refusal does not settle this save", async () => {
		await mountMember()
		await pick("v:31")
		await typeYear("nothing-before", "1")
		saveButton()!.click()
		await settle()
		client.dispatch("amendments:update:error", {
			error: "Somebody else's.",
			requestId: "other"
		})
		await settle()
		expect(errorSentences()).toEqual([])
	})

	/** The list reply a Memory save is answered with. */
	const answerList = () =>
		client.dispatch("amendments:list", {
			lorebookId: BOOK,
			cast: ROWS,
			laterVersions: []
		})

	test("a save on a dated version settles on the answer and never says the server did not answer", async () => {
		await mountMember()
		await pick("v:31")
		await typeYear("nothing-before", "1")
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
		try {
			saveButton()!.click()
			answerList()
			await vi.advanceTimersByTimeAsync(30_000)
		} finally {
			vi.useRealTimers()
		}
		await settle()
		expect(errorSentences()).toEqual([])
		expect(bodyText()).not.toContain("The server did not answer in time.")
	})

	test("a save on From the beginning, a member's base, settles on the answer too", async () => {
		await mountMember()
		await pick("beginning")
		await typeYear("nothing-before", "2")
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] })
		try {
			saveButton()!.click()
			answerList()
			await vi.advanceTimersByTimeAsync(30_000)
		} finally {
			vi.useRealTimers()
		}
		await settle()
		expect(errorSentences()).toEqual([])
		expect(bodyText()).not.toContain("The server did not answer in time.")
	})

	test("Clear on a field holding an invalid draft sends the clear and drops the draft", async () => {
		await mountMember()
		await pick("v:31")
		await typeYear("remembers", "")
		expect(bodyText()).toContain("A date needs a year.")
		clearButton("remembers")!.click()
		await settle()
		expect(sent("amendments:update")).toHaveLength(1)
		expect(sent("amendments:update")[0].payload.memory).toEqual({
			remembersAsOf: null
		})
		answerList()
		await settle()
		expect(errorSentences()).toEqual([])
		expect(yearOf("remembers").value).toBe("")
		expect(bodyText()).not.toContain("A date needs a year.")
	})
})

describe("a read-only lorebook", () => {
	test("shows the values and offers no Save and no Clear", async () => {
		await mountMember({ bookAccess: "shared" })
		await pick("v:31")
		expect(fold()).not.toBeNull()
		expect(yearOf("remembers").value).toBe("4")
		expect(saveButton()).toBeNull()
		expect(clearButton("remembers")).toBeNull()
		expect(clearButton("nothing-before")).toBeNull()
	})
})

describe("Show on the lines", () => {
	const linesButton = () =>
		document.body.querySelector<HTMLButtonElement>(
			"[data-cast-memory-lines]"
		)
	const dialog = () =>
		document.body.querySelector("[data-testid='line-picker-dialog']")
	const rows = () =>
		[
			...document.body.querySelectorAll("[data-testid='memory-row']")
		].map((r) => norm(r.textContent))
	async function open() {
		linesButton()!.click()
		await settle()
		await settle()
	}

	test("absent with advanced controls off and with the timeline off", async () => {
		await mountMember({ advanced: false })
		expect(linesButton()).toBeNull()
		unmount(app!)
		app = null
		document.body.innerHTML = ""
		await mountMember({ timelineEnabled: false })
		expect(linesButton()).toBeNull()
	})

	test("opens the lines dialog with the opened member's row drawn", async () => {
		await mountMember()
		expect(norm(linesButton()!.textContent)).toBe("Show on the lines")
		await open()
		expect(dialog()).not.toBeNull()
		expect(norm(dialog()!.textContent)).toContain("Lines of this story")
		expect(
			document.body.querySelector("[data-testid='memory-drawing-list']")
		).not.toBeNull()
		expect(rows().some((r) => r.includes("Bianca"))).toBe(true)
	})

	test("Extend is absent in that dialog, and present in the same fixture without the drawing", async () => {
		await mountMember()
		await open()
		expect(
			document.body.querySelector("[data-testid='memory-drawing-list']")
		).not.toBeNull()
		expect(
			document.body.querySelector("[data-testid='line-extend']")
		).toBeNull()
		// No member open: the same dialog, the same book, no drawing.
		loreRoute.set({ lorebookId: BOOK, scope: "cast" })
		await settle()
		await settle()
		expect(
			document.body.querySelector("[data-testid='memory-drawing-list']")
		).toBeNull()
		expect(
			document.body.querySelector("[data-testid='line-extend']")
		).not.toBeNull()
	})

	test("Escape on a moved handle puts the band back and the dialog stays; with no move it closes", async () => {
		// The drawing needs a measured box: a stub observer that reports one.
		const callbacks: Array<(entries: unknown[]) => void> = []
		const seen = new Set<Element>()
		const realObserver = (globalThis as any).ResizeObserver
		const realMatrix = (globalThis as any).DOMMatrixReadOnly
		;(globalThis as any).ResizeObserver = class {
			constructor(cb: (entries: unknown[]) => void) {
				callbacks.push(cb)
			}
			observe(el: Element) {
				seen.add(el)
			}
			unobserve(el: Element) {
				seen.delete(el)
			}
			disconnect() {}
		}
		;(globalThis as any).DOMMatrixReadOnly = class {
			m22 = 1
		}
		const realInner = window.innerWidth
		window.innerWidth = 1800
		for (const [name, value] of [
			["clientWidth", 1000],
			["offsetWidth", 800],
			["offsetHeight", 600]
		] as const)
			Object.defineProperty(HTMLElement.prototype, name, {
				configurable: true,
				get: () => value
			})
		try {
			openBookTime.apply({
				lorebookId: BOOK,
				calendar: null,
				clocks: { main: null, branches: [] },
				presents: { main: { year: 10 }, branches: [] }
			} as any)
			await mountMember()
			await open()
			// The drawing's module loads on first use.
			await new Promise((r) => setTimeout(r, 500))
			await settle()
			const dated =(year: number) => ({
				year,
				month: null,
				day: null,
				kind: "history" as const,
				label: `Year ${year}`
			})
			client.dispatch("lorebooks:lineSpans", {
				lorebookId: BOOK,
				lines: [
					{
						id: null,
						points: [dated(2), dated(5), dated(10)],
						pointCount: 3,
						sessions: []
					},
					{ id: FORK, points: [], pointCount: 0, sessions: [] }
				]
			})
			await settle()
			window.dispatchEvent(new Event("resize"))
			await settle()
			for (const cb of callbacks) {
				try {
					cb([...seen].map((target) => ({ target })))
				} catch {
					// the flow's own observers want boxes the stub has none of
				}
			}
			await settle()
			await escapeCase()
		} finally {
			;(globalThis as any).ResizeObserver = realObserver
			;(globalThis as any).DOMMatrixReadOnly = realMatrix
			window.innerWidth = realInner
			for (const name of ["clientWidth", "offsetWidth", "offsetHeight"])
				delete (HTMLElement.prototype as any)[name]
		}
	})

	async function escapeCase() {
		const handle = () =>
			document.body.querySelector<HTMLElement>(
				"[data-testid='memory-handle-end']"
			)
		const dialogOpen = () =>
			dialog()?.getAttribute("data-state") === "open"
		const before = handle()?.getAttribute("aria-valuetext")
		expect(before).toBeTruthy()
		handle()!.focus()
		handle()!.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "ArrowUp",
				bubbles: true,
				cancelable: true
			})
		)
		await settle()
		expect(handle()!.getAttribute("aria-valuetext")).not.toBe(before)
		handle()!.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true
			})
		)
		await settle()
		expect(dialogOpen()).toBe(true)
		expect(handle()!.getAttribute("aria-valuetext")).toBe(before)
		handle()!.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true
			})
		)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
	}

	test("another member with a Memory in force is listed; one with none is not", async () => {
		await mountMember({ others: true })
		await open()
		const all = rows()
		expect(all.some((r) => r.includes("Bianca"))).toBe(true)
		expect(all.some((r) => r.includes("Carl"))).toBe(true)
		expect(all.some((r) => r.includes("Dora"))).toBe(false)
	})

	test("a reader sees the button and the dialog opens, with no handle to drag", async () => {
		await mountMember({ bookAccess: "shared" })
		expect(linesButton()).not.toBeNull()
		await open()
		expect(dialog()).not.toBeNull()
		expect(
			document.body.querySelector("[data-testid='memory-handle-end']")
		).toBeNull()
	})
})
