/**
 * Start a session › How it starts: the four creation modes, a genre's
 * proposal preselecting (never locking), and branch / next chapter asking
 * which session they follow.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({
	dev: true,
	building: false,
	browser: true
}))

const { listeners, requests, socket } = vi.hoisted(() => {
	const listeners = new Map<string, Array<(msg: any) => void>>()
	/** Every request the form sent, in order. */
	const requests: Array<{ key: string; params: any }> = []
	return {
		listeners,
		requests,
		socket: { emit: () => {}, on: () => {}, off: () => {} }
	}
})

vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/interest.svelte", () => {
	const declareInterest = (key: string, handler: (msg: any) => void) => {
		listeners.set(key, [...(listeners.get(key) ?? []), handler])
		return () =>
			listeners.set(
				key,
				(listeners.get(key) ?? []).filter((h) => h !== handler)
			)
	}
	return {
		declareInterest,
		useInterest: declareInterest,
		requestWithInterest: (
			key: string,
			params: unknown,
			handler: (msg: any) => void
		) => {
			requests.push({ key, params })
			return declareInterest(key, handler)
		}
	}
})
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		success: () => {},
		error: () => {},
		info: () => {},
		warning: () => {}
	}
}))

import StartSessionForm from "./StartSessionForm.svelte"

const GENRE = "test:genre/troupe@1"
const OTHER = "test:genre/other@1"

const CHARACTERS = [
	{ id: 1, name: "Jasmine" },
	{ id: 2, name: "Bram" },
	{ id: 3, name: "Corin" },
	{ id: 4, name: "Dell" },
	{ id: 5, name: "You", isPersona: true, isDefaultPersona: true },
	{ id: 6, name: "Wren", isPersona: true }
]

let app: ReturnType<typeof mount> | null = null
let host: HTMLElement
afterEach(() => {
	if (app) unmount(app)
	app = null
	listeners.clear()
	requests.length = 0
	document.body.innerHTML = ""
})

async function settle() {
	flushSync()
	await tick()
	await new Promise((r) => setTimeout(r, 0))
	flushSync()
}

function feed(key: string, msg: unknown) {
	for (const h of listeners.get(key) ?? []) h(msg)
}


const SHAPE = {
	characters: { min: 0, max: 3 },
	personas: { min: 0, max: 1 },
	lorebook: "optional"
}

const SESSIONS = [
	{ id: 11, name: "Old Harbour", genreId: GENRE, isOwner: true, lorebookId: 4, messageCount: 12, updatedAt: "2026-10-01T10:00:00Z" },
	{ id: 12, name: "No Book", genreId: GENRE, isOwner: true, lorebookId: null, messageCount: 3, updatedAt: "2026-10-02T10:00:00Z" }
]

async function render(
	opts: { propose?: string; twoGenres?: boolean; sessions?: unknown[] } = {}
) {
	host = document.createElement("div")
	document.body.append(host)
	const settingsCtx = $state({ settings: { showAdvancedControls: true } as Record<string, unknown> })
	app = mount(StartSessionForm, {
		target: host,
		context: new Map([["userSettingsCtx", settingsCtx]]),
		props: { onCreated: () => {}, onCancel: () => {}, sessions: (opts.sessions ?? SESSIONS) as any }
	})
	await settle()
	const troupe = {
		genreId: GENRE,
		name: "Troupe",
		description: "",
		shape: { ...SHAPE, ...(opts.propose ? { creationMode: { propose: opts.propose } } : {}) }
	}
	const other = { genreId: OTHER, name: "Other", description: "", shape: SHAPE }
	feed("sessions:genres", { genres: opts.twoGenres ? [troupe, other] : [troupe] })
	feed("sessionPresets:list", {
		presets: [
			{ id: 1, genreId: GENRE, name: "Plain", enabled: true, isDefault: true },
			{ id: 2, genreId: OTHER, name: "Plain", enabled: true, isDefault: true }
		]
	})
	feed("characters:list", { characterList: CHARACTERS })
	feed("lorebooks:list", { lorebookList: [] })
	await settle()
}

const mode = (m: string) => host.querySelector<HTMLButtonElement>(`[data-creation-mode="${m}"]`)!
const heading = (text: string) =>
	[...host.querySelectorAll("h3")].find((h) => h.textContent?.trim() === text) ?? null
const startButton = () =>
	[...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === "Start")!
const created = (): any[] =>
	requests.filter((r) => r.key === "sessions:create").map((r) => r.params.session ?? r.params)
const createdParams = (): any[] =>
	requests.filter((r) => r.key === "sessions:create").map((r) => r.params)

describe("Start a session › How it starts", () => {
	test("offers the four modes with their lines", async () => {
		await render()
		expect(heading("How it starts")).not.toBeNull()
		expect([...host.querySelectorAll("[data-creation-mode]")].map((b) => b.getAttribute("data-creation-mode"))).toEqual([
			"new",
			"new-world",
			"branch",
			"next-chapter"
		])
		expect(mode("new").getAttribute("aria-checked")).toBe("true")
		expect(host.textContent).toContain("Picks up another session's history in a new session.")
	})

	test("a genre's proposal preselects Next chapter, marked Suggested", async () => {
		await render({ propose: "next-chapter" })
		expect(mode("next-chapter").getAttribute("aria-checked")).toBe("true")
		expect(mode("next-chapter").textContent).toContain("Suggested")
		expect(mode("new").textContent).not.toContain("Suggested")
	})

	test("picking New session sticks after a genre change", async () => {
		await render({ propose: "next-chapter", twoGenres: true })
		const pickGenre = async (id: string) => {
			host.querySelector<HTMLButtonElement>(`[data-genre-card="${id}"] button[role="radio"]`)!.click()
			await settle()
		}
		await pickGenre(GENRE)
		expect(mode("next-chapter").getAttribute("aria-checked")).toBe("true")
		mode("new").click()
		await settle()
		await pickGenre(OTHER)
		await pickGenre(GENRE)
		expect(mode("new").getAttribute("aria-checked")).toBe("true")
	})

	test("branch hides the Cast and says what is missing until a session is picked", async () => {
		await render()
		expect(host.querySelector('[aria-labelledby="start-cast-heading"]')).not.toBeNull()
		mode("branch").click()
		await settle()
		expect(host.querySelector('[aria-labelledby="start-cast-heading"]')).toBeNull()
		expect(startButton().disabled).toBe(true)
		expect(host.querySelector("#start-session-reason")?.textContent?.trim()).toBe("Choose the session to branch.")
		const row = [...host.querySelectorAll<HTMLButtonElement>('button[role="radio"]')].find((b) =>
			b.textContent?.includes("Old Harbour")
		)!
		row.click()
		await settle()
		expect(startButton().disabled).toBe(false)
	})

	test("the emitted sessions:create carries mode and from", async () => {
		await render()
		mode("next-chapter").click()
		await settle()
		// A session with no lorebook is offered to follow too (ruled 2026-10-30: the next
		// chapter follows the session's own notes, shared as the book — `followableSessions`).
		expect(host.textContent).toContain("No Book")
		const row = [...host.querySelectorAll<HTMLButtonElement>('button[role="radio"]')].find((b) =>
			b.textContent?.includes("Old Harbour")
		)!
		row.click()
		await settle()
		expect(host.textContent).toContain("It continues on Old Harbour's lorebook.")
		startButton().click()
		flushSync()
		expect(createdParams()[0]).toMatchObject({ mode: "next-chapter", from: 11 })
	})
})

describe("Start a session › a start that cannot apply is disabled with its reason", () => {
	const BRANCH_WHY = "You have no Troupe sessions to branch yet."
	const FOLLOW_WHY = "You have no Troupe sessions to follow yet."

	test("with no sessions Branch and Next chapter are aria-disabled, stay in the Tab order and say why by description", async () => {
		await render({ sessions: [] })
		for (const [m, why] of [
			["branch", BRANCH_WHY],
			["next-chapter", FOLLOW_WHY]
		] as const) {
			expect(mode(m).disabled).toBe(false)
			expect(mode(m).getAttribute("aria-disabled")).toBe("true")
			const why$ = host.querySelector(`#${mode(m).getAttribute("aria-describedby")}`)!
			expect(why$.textContent?.trim()).toBe(why)
			expect(why$.className).toContain("text-xs")
			expect(mode(m).textContent).not.toContain(why)
		}
		expect(mode("new").disabled).toBe(false)
		expect(mode("new-world").disabled).toBe(false)
		expect(mode("new").getAttribute("aria-disabled")).toBeNull()
		expect(mode("new").getAttribute("aria-describedby")).toBeNull()
	})

	test("activating a disabled row does nothing", async () => {
		await render({ sessions: [] })
		mode("branch").click()
		await settle()
		expect(mode("branch").getAttribute("aria-checked")).toBe("false")
		expect(mode("new").getAttribute("aria-checked")).toBe("true")
	})

	test("a session of another genre does not enable them", async () => {
		await render({
			sessions: [{ id: 21, name: "Elsewhere", genreId: OTHER, isOwner: true, updatedAt: "2026-10-01T10:00:00Z" }]
		})
		expect(mode("branch").getAttribute("aria-disabled")).toBe("true")
		expect(mode("next-chapter").getAttribute("aria-disabled")).toBe("true")
	})

	test("with sessions of the genre neither is disabled", async () => {
		await render()
		expect(mode("branch").getAttribute("aria-disabled")).toBeNull()
		expect(mode("next-chapter").getAttribute("aria-disabled")).toBeNull()
		expect(host.textContent).not.toContain(BRANCH_WHY)
	})

	test("a proposed mode that is disabled stays the proposal and shows the reason", async () => {
		// The form never changes a chosen start by itself: the session list can
		// arrive after the form opens, and a start prefilled from a session must stand.
		await render({ propose: "next-chapter", sessions: [] })
		expect(mode("next-chapter").getAttribute("aria-checked")).toBe("true")
		expect(mode("next-chapter").getAttribute("aria-disabled")).toBe("true")
		expect(host.textContent).toContain(FOLLOW_WHY)
	})
})

describe("Start a session › the genre star", () => {
	test("keeps one name and says what it does in its title", async () => {
		await render({ twoGenres: true })
		const star = host.querySelector<HTMLButtonElement>('[data-genre-card="' + GENRE + '"] button[aria-pressed]')!
		expect(star.getAttribute("aria-label")).toBe("Make Troupe your usual start")
		expect(star.getAttribute("aria-pressed")).toBe("false")
		expect(star.title).toBe("Make Troupe your usual start: it is chosen for you next time.")
		star.click()
		await settle()
		const after = host.querySelector<HTMLButtonElement>('[data-genre-card="' + GENRE + '"] button[aria-pressed]')!
		expect(after.getAttribute("aria-label")).toBe("Make Troupe your usual start")
		expect(after.getAttribute("aria-pressed")).toBe("true")
		expect(after.title).toBe(
			"Troupe is your usual start: it is chosen for you each time. Press to unstar."
		)
	})
})

describe("Start a session › a surfaced book (owner 2026-11-09, own: start on; shared: copy)", () => {
	const RULESET = "core:ruleset/freeform@1"
	async function renderWithBooks() {
		await render()
		feed("lorebooks:list", {
			lorebookList: [
				{ id: 31, name: "Ordinary", kind: "book", primaryRuleset: RULESET },
				{ id: 32, name: "Harbour story", kind: "book", primaryRuleset: RULESET, surfacedFromSessionId: 11 },
				{
					id: 33,
					name: "Their tale",
					kind: "book",
					primaryRuleset: RULESET,
					surfacedFromSessionId: 21,
					isSharedWithMe: true,
					ownerName: "Wren"
				}
			]
		})
		await settle()
	}
	const pick = async (id: number) => {
		host.querySelector<HTMLButtonElement>(`[data-book-row="${id}"]`)!.click()
		await settle()
	}
	const startRow = (which: string) => host.querySelector<HTMLButtonElement>(`[data-surfaced-start] [data-start="${which}"]`)!

	test("an own surfaced book lists under Your lorebooks; picking it keeps the new mode and shows the two starts", async () => {
		await renderWithBooks()
		expect(host.textContent).toContain("Harbour story")
		expect(host.querySelector('[data-surfaced-books] [data-book-row="32"]')).toBeNull()
		expect(host.querySelectorAll('[data-book-row="32"]')).toHaveLength(1)
		expect(host.querySelector("[data-surfaced-start]")).toBeNull()
		await pick(32)
		expect(mode("new").getAttribute("aria-checked")).toBe("true")
		expect(host.querySelector("[data-surfaced-start]")!.textContent).toContain("How it starts")
		expect(startRow("continue").getAttribute("aria-checked")).toBe("true")
		expect(startRow("branch-off").getAttribute("aria-checked")).toBe("false")
		// An ordinary book shows no start choice.
		await pick(31)
		expect(host.querySelector("[data-surfaced-start]")).toBeNull()
	})

	test("Continue sends no line and no flag", async () => {
		await renderWithBooks()
		await pick(32)
		startButton().click()
		flushSync()
		const sent = created()[0]
		expect(sent.lorebookId).toBe(32)
		expect(sent).not.toHaveProperty("lineOnFirstWrite")
		expect(sent).not.toHaveProperty("lorebookBranchId")
		expect(createdParams()[0].mode ?? "new").toBe("new")
	})

	test("Branch off shows the line and clock controls and sends the flag and the line", async () => {
		await renderWithBooks()
		await pick(32)
		expect(host.querySelector('[data-testid="session-lorebook-reading"]')).toBeNull()
		startRow("branch-off").click()
		await settle()
		expect(host.querySelector('[data-surfaced-start] [data-testid="session-lorebook-reading"]')).not.toBeNull()
		startButton().click()
		flushSync()
		expect(created()[0]).toMatchObject({ lorebookId: 32, lineOnFirstWrite: true, lorebookBranchId: null })
	})

	test("a shared surfaced book lists in the shared group and picking it starts in the copy mode", async () => {
		await renderWithBooks()
		const group = host.querySelector("[data-surfaced-books]")!
		expect(group.textContent).toContain("Shared by Wren")
		expect(group.textContent).toContain("Their session's lorebook")
		expect([...group.querySelectorAll("[data-book-row]")].map((b) => b.getAttribute("data-book-row"))).toEqual(["33"])
		expect(host.querySelectorAll('[data-book-row="33"]')).toHaveLength(1)
		await pick(33)
		expect(mode("new-world").getAttribute("aria-checked")).toBe("true")
		startButton().click()
		flushSync()
		expect(createdParams()[0]).toMatchObject({ mode: "new-world", session: { lorebookId: 33 } })
	})
})
