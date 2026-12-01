/**
 * A lines dialog opens only on a press. Only the desk/compact layout switch
 * carries an open one across a remount; leaving Book settings or changing the
 * book closes it.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))
vi.mock("$app/navigation", () => ({
	replaceState: vi.fn(),
	goto: vi.fn(),
	pushState: vi.fn(),
	afterNavigate: vi.fn(),
	beforeNavigate: vi.fn(),
	onNavigate: vi.fn()
}))
vi.mock("$app/state", () => ({
	page: { url: new URL("http://localhost/"), state: {}, params: {} }
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		success: vi.fn(),
		error: vi.fn(),
		info: vi.fn(),
		warning: vi.fn()
	}
}))
vi.mock("$lib/client/components/lorebookForms/LoreContentField.svelte", () => ({
	default: () => {}
}))

import { setSocket } from "$lib/client/sockets/socketInstance"
import {
	_resetInterestForTests,
	setInterestUser
} from "$lib/client/sockets/interest.svelte"
import { emptyRoute } from "$lib/shared/lorebooks/loreRoute"
import { loreRoute } from "./loreRoute.svelte"
import { openBookTime } from "./time/bookTime.svelte"
import LorebooksWorkspace from "./LorebooksWorkspace.svelte"

const BOOK = 5
const OTHER = 6

type Listener = (payload: any) => void
function makeClientSocket() {
	const listeners = new Map<string, Listener[]>()
	return {
		connected: true,
		id: "tab-a",
		on(event: string, fn: Listener) {
			listeners.set(event, [...(listeners.get(event) ?? []), fn])
		},
		off(event: string, fn: Listener) {
			const arr = listeners.get(event) ?? []
			const at = arr.indexOf(fn)
			if (at !== -1) arr.splice(at, 1)
		},
		emit() {},
		dispatch(event: string, payload: any) {
			for (const fn of [...(listeners.get(event) ?? [])]) fn(payload)
		}
	}
}

let client: ReturnType<typeof makeClientSocket>
let app: ReturnType<typeof mount> | null = null

beforeEach(() => {
	client = makeClientSocket()
	setSocket(client as never)
	setInterestUser({ id: 1, isAdmin: false })
})

afterEach(() => {
	if (app) unmount(app)
	app = null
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

const branch = (lorebookId: number) => ({
	id: lorebookId * 10,
	lorebookId,
	name: "What if",
	forkedFromBranchId: null,
	forkYear: null,
	forkMonth: null,
	forkDay: null
})

async function open(route: Record<string, unknown>) {
	loreRoute.set({ lorebookId: BOOK, scope: "all", ...route } as any)
	const target = document.createElement("div")
	document.body.append(target)
	app = mount(LorebooksWorkspace, {
		target,
		context: new Map<string, unknown>([
			["panelsCtx", { digest: {} }],
			[
				"openSessionCtx",
				{ sessionId: null, lorebookId: null, isOwner: false }
			],
			["systemSettingsCtx", { settings: {} }],
			["userCtx", { user: { id: 1, isAdmin: false } }],
			["userSettingsCtx", { settings: { showAdvancedControls: true } }]
		]),
		props: {}
	})
	await settle()
	client.dispatch("lorebooks:list", {
		lorebookList: [BOOK, OTHER].map((id) => ({
			id,
			name: `Book ${id}`,
			userId: 1
		}))
	})
	for (const id of [BOOK, OTHER]) {
		client.dispatch("scenes:listByLorebook", {
			lorebookId: id,
			sceneList: []
		})
		client.dispatch("lorebooks:bindingList", {
			lorebookId: id,
			lorebookBindingList: []
		})
		client.dispatch("amendments:list", {
			lorebookId: id,
			entries: [],
			cast: [],
			presences: [],
			branches: [branch(id)]
		})
	}
	await settle()
	await new Promise((r) => setTimeout(r, 300))
	await settle()
}

const all = (sel: string) => [
	...document.body.querySelectorAll<HTMLElement>(sel)
]
const dialogOpen = () =>
	all('[data-testid="line-picker-dialog"]').some(
		(el) => el.getAttribute("data-state") === "open"
	)
const press = async (label: string) => {
	all("button")
		.find((b) => b.textContent?.trim() === label)!
		.click()
	await settle()
}
async function openFromChip() {
	document.body.querySelector<HTMLElement>("[data-lore-branch]")!.click()
	await settle()
	await settle()
	document.body.querySelector<HTMLElement>("[data-lore-open-lines]")!.click()
	await settle()
}

describe("A lines dialog opens only on a press", () => {
	test("Book settings: left and entered again, the dialog is closed", async () => {
		await open({ settings: true })
		await press("Open lines")
		expect(dialogOpen()).toBe(true)
		loreRoute.set({ lorebookId: BOOK, scope: "all" } as any)
		await settle()
		loreRoute.set({ lorebookId: BOOK, scope: "all", settings: true } as any)
		await settle()
		expect(dialogOpen()).toBe(false)
	})

	test("the line chip: another book, the dialog is closed", async () => {
		await open({})
		await openFromChip()
		expect(dialogOpen()).toBe(true)
		loreRoute.set({ lorebookId: OTHER, scope: "all" } as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
	})

	test("Book settings: another book, the dialog is closed", async () => {
		await open({ settings: true })
		await press("Open lines")
		expect(dialogOpen()).toBe(true)
		loreRoute.set({ lorebookId: OTHER, scope: "all", settings: true } as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
	})
})

describe("The memory drawing's dialog", () => {
	const MEMBER = 10
	const MEMBER_TWO = 11
	const columns = (name: string) => ({
		name,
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
		characterId: null
	})
	const member = (id: number, name: string, baseVersionId: number) => ({
		id,
		binding: `{{char:${id}}}`,
		lorebookId: BOOK,
		baseVersionId,
		baseMemory: {
			remembersAsOf: null,
			nothingBefore: { year: 1, month: null, day: null }
		},
		castVersionId: null,
		name,
		characterId: null,
		character: null,
		summary: null,
		retold: {},
		baseColumns: columns(name),
		cardVersion: null,
		cardCurrentVersion: null,
		behindCard: false
	})

	const observers: Array<(entries: unknown[]) => void> = []
	const targets = new Set<Element>()
	const stubbed: Record<string, unknown> = {}
	beforeEach(() => {
		observers.length = 0
		targets.clear()
		stubbed.RO = (globalThis as any).ResizeObserver
		;(globalThis as any).ResizeObserver = class {
			constructor(cb: (entries: unknown[]) => void) {
				observers.push(cb)
			}
			observe(el: Element) {
				targets.add(el)
			}
			unobserve(el: Element) {
				targets.delete(el)
			}
			disconnect() {}
		}
	})
	afterEach(() => {
		;(globalThis as any).ResizeObserver = stubbed.RO
	})
	/** The workspace's measured width: desk from 1100 up, compact below. */
	const widen = async (width: number) => {
		for (const cb of observers) {
			try {
				cb([...targets].map((target) => ({
					target,
					contentRect: { width }
				})))
			} catch {
				// other observers want boxes the stub has none of
			}
		}
		await settle()
		await settle()
	}

	async function openMember(width: number) {
		await open({})
		await widen(width)
		client.dispatch("lorebooks:list", {
			lorebookList: [BOOK, OTHER].map((id) => ({
				id,
				name: `Book ${id}`,
				userId: 1,
				timelineEnabled: true
			}))
		})
		client.dispatch("lorebooks:bindingList", {
			lorebookId: BOOK,
			lorebookBindingList: [
				member(MEMBER, "Bianca", 30),
				member(MEMBER_TWO, "Carl", 40)
			]
		})
		loreRoute.set({
			lorebookId: BOOK,
			scope: "cast",
			castId: MEMBER
		} as any)
		await settle()
		await settle()
		all('[data-cast-member-page] [role="tab"]')
			.find((t) => /^Member/.test(t.textContent ?? ""))
			?.click()
		await settle()
	}
	const linesButton = () =>
		document.body.querySelector<HTMLElement>("[data-cast-memory-lines]")
	const pressLines = async () => {
		linesButton()!.click()
		await settle()
		await settle()
	}

	test("never open without a press", async () => {
		await openMember(1400)
		expect(linesButton()).not.toBeNull()
		expect(dialogOpen()).toBe(false)
	})

	test("stays open across the desk/compact switch", async () => {
		await openMember(1400)
		await pressLines()
		expect(dialogOpen()).toBe(true)
		const layout = () =>
			document.body
				.querySelector("[data-lore-layout]")
				?.getAttribute("data-lore-layout")
		expect(layout()).toBe("desk")
		await widen(500)
		expect(layout()).toBe("compact")
		expect(dialogOpen()).toBe(true)
		await widen(1400)
		expect(layout()).toBe("desk")
		expect(dialogOpen()).toBe(true)
	})

	test("is closed after another member is opened", async () => {
		await openMember(1400)
		await pressLines()
		expect(dialogOpen()).toBe(true)
		loreRoute.set({
			lorebookId: BOOK,
			scope: "cast",
			castId: MEMBER_TWO
		} as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
	})

	test("is closed after another book is opened", async () => {
		await openMember(1400)
		await pressLines()
		expect(dialogOpen()).toBe(true)
		loreRoute.set({ lorebookId: OTHER, scope: "cast" } as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
		loreRoute.set({
			lorebookId: BOOK,
			scope: "cast",
			castId: MEMBER
		} as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
	})

	test("is closed after the cast route is left", async () => {
		await openMember(1400)
		await pressLines()
		expect(dialogOpen()).toBe(true)
		loreRoute.set({ lorebookId: BOOK, scope: "all" } as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
		loreRoute.set({
			lorebookId: BOOK,
			scope: "cast",
			castId: MEMBER
		} as any)
		await settle()
		await settle()
		expect(dialogOpen()).toBe(false)
	})
})
