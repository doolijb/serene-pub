/**
 * Admin › Genres — a genre made in-app (PLAN-pipeline-canvas-and-genre-
 * authoring §6.2): the Add form sends `sessionGenres:create` with exactly
 * the contract's params and lands on the new genre's change form; the
 * change form of a `pub` genre opens with its Readiness checklist, gold
 * until set, with the one action on the next line — and a shipped genre's
 * has none.
 */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, tick, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { emitted, socket, listeners, listen, request, gone, page, probes } = vi.hoisted(
	() => {
		const emitted: Array<[string, any]> = []
		const listeners = new Map<string, Set<(msg: any) => void>>()
		const listen = (key: string, handler: (msg: any) => void) => {
			let set = listeners.get(key)
			if (!set) listeners.set(key, (set = new Set()))
			set.add(handler)
			return () => set!.delete(handler)
		}
		const request = (
			key: string,
			params: unknown,
			handler: (msg: any) => void
		) => {
			emitted.push([key, params])
			return listen(key, handler)
		}
		return {
			emitted,
			request,
			socket: {
				emit: (event: string, payload: unknown) =>
					emitted.push([event, payload]),
				on: () => {},
				off: () => {}
			},
			listeners,
			listen,
			gone: [] as Array<[string, unknown]>,
			probes: [] as Array<() => boolean>,
			page: {
				url: new URL("http://localhost/admin/session-genres/new"),
				params: {} as Record<string, string>
			}
		}
	}
)
vi.mock("$lib/client/sockets/typedSocket", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/loadSockets.client", () => ({
	useTypedSocket: () => socket
}))
vi.mock("$lib/client/sockets/interest.svelte", () => ({
	declareInterest: listen,
	useInterest: listen,
	requestWithInterest: request,
	getAdminInterestContext: () => ({
		declareInterest: listen,
		useInterest: listen,
		requestWithInterest: request
	})
}))
vi.mock("$lib/client/utils/toaster", () => ({
	toaster: {
		error: () => {},
		warning: () => {},
		info: () => {},
		success: () => {}
	}
}))
vi.mock("$lib/client/admin/adminRouter.svelte", () => ({
	adminGoto: (path: string, opts?: unknown) => {
		gone.push([path, opts])
		return Promise.resolve()
	},
	adminPage: page,
	adminUnsavedEdits: (probe: () => boolean) => void probes.push(probe),
	adminRouter: { setQuery: () => {}, path: "/admin/session-genres" },
	interceptAdminLink: () => {}
}))
// Node's own `localStorage` global has no methods without a backing file;
// AdminList remembers its page size there.
const store = new Map<string, string>()
vi.stubGlobal("localStorage", {
	getItem: (k: string) => store.get(k) ?? null,
	setItem: (k: string, v: string) => void store.set(k, v),
	removeItem: (k: string) => void store.delete(k)
})

import NewPage from "./NewPage.svelte"
import IdPage from "./IdPage.svelte"

const feed = (key: string, msg: unknown) => {
	for (const h of listeners.get(key) ?? []) h(msg)
	flushSync()
}
/** The server's answer about the pub's owner slug: set, or unset with what it suggests. */
const feedOwner = (ownerSlug: string | null, suggested: string | null = null) =>
	feed("systemSettings:getOwnerSlug", { ownerSlug, suggested })
const ownerField = () => document.getElementById("genre-new-owner") as HTMLInputElement | null
const ctx = () =>
	new Map<string, unknown>([["userCtx", { user: { id: 1, isAdmin: true } }]])

let app: Record<string, any> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
	listeners.clear()
	emitted.length = 0
	gone.length = 0
	probes.length = 0
})

function type(id: string, value: string) {
	const el = document.getElementById(id) as
		| HTMLInputElement
		| HTMLTextAreaElement
	el.value = value
	el.dispatchEvent(new Event("input", { bubbles: true }))
	flushSync()
}
const saveButton = () =>
	[...document.querySelectorAll("button")].find(
		(b) => b.textContent?.trim() === "Save"
	) as HTMLButtonElement | undefined

const GENRES = [
	{
		slug: "core:genre/story",
		name: "Adventure",
		description: "",
		family: "roleplay",
		enabled: true,
		defaultPresetId: 1,
		presetCount: 1,
		createSpecSlug: "core:spec/story-create"
	},
	{
		slug: "core:genre/story",
		name: "Chat",
		description: "",
		family: "chat",
		enabled: true,
		defaultPresetId: 2,
		presetCount: 1,
		createSpecSlug: "core:spec/story-create"
	}
]

describe("Admin › Genres › Add genre", () => {
	test("sends sessionGenres:create with the contract's params and lands on the new genre", async () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, null)

		type("genre-new-owner", "acme.lab")
		type("genre-new-name", "quest")
		type("genre-new-label", "Quest")
		type("genre-new-description", "A party on the road.")
		;(
			document.querySelector(
				'input[name="genre-new-scope"][value="create"]'
			) as HTMLInputElement
		).click()
		flushSync()
		expect(document.body.textContent).toContain("acme.lab:genre/quest")

		saveButton()!.click()
		flushSync()
		const sent = emitted.filter(([e]) => e === "sessionGenres:create")
		expect(sent).toEqual([
			[
				"sessionGenres:create",
				{
					ownerSlug: "acme.lab",
					name: "quest",
					label: "Quest",
					description: "A party on the road.",
					family: undefined,
					// Chat is the default starting point.
					from: "core:genre/story",
					scope: "create"
				}
			]
		])

		feed("sessionGenres:create", { genreId: "acme.lab:genre/quest" })
		await tick()
		expect(gone).toEqual([
			[
				"/admin/session-genres/acme.lab%3Agenre%2Fquest",
				{ replaceState: true }
			]
		])
	})

	test("refuses `core` as an owner and sends nothing", () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, null)
		type("genre-new-owner", "core")
		type("genre-new-name", "quest")
		type("genre-new-label", "Quest")
		saveButton()!.click()
		flushSync()
		expect(emitted.some(([e]) => e === "sessionGenres:create")).toBe(false)
		expect(document.body.textContent).toContain("'core' is Serene Pub's own name")
	})

	const OWNER_SENTENCES = [
		"An owner slug is needed — every id you make lives under it.",
		"'core' is Serene Pub's own name — choose an owner slug of your own.",
		"The owner slug takes lowercase letters and digits, joined by single dots or hyphens.",
		"'authored' is reserved for authored components — choose another owner slug.",
		"'acme.lab' is an installed plugin's name — a genre made here needs an owner slug no plugin uses.",
		"This pub's owner slug is 'acme.lab': everything made here is named under it. Reopen this form to use it."
	]
	function fillAndSave() {
		type("genre-new-name", "quest")
		type("genre-new-label", "Quest")
		saveButton()!.click()
		flushSync()
	}

	test("every owner-slug refusal lands on the owner field while it is shown; a name refusal does not", () => {
		for (const sentence of OWNER_SENTENCES) {
			app = mount(NewPage, { target: document.body, context: ctx() })
			flushSync()
			feed("sessionGenres:list", { genres: GENRES })
			feedOwner(null, "acme.lab")
			fillAndSave()
			feed("sessionGenres:create:error", { error: sentence })
			expect(ownerField()!.getAttribute("aria-invalid"), sentence).toBe("true")
			expect(
				document.getElementById("genre-new-name")!.getAttribute("aria-invalid"),
				sentence
			).not.toBe("true")
			unmount(app)
			app = null
			document.body.innerHTML = ""
			listeners.clear()
			emitted.length = 0
		}
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, "acme.lab")
		fillAndSave()
		feed("sessionGenres:create:error", { error: "A genre named that already exists." })
		expect(
			document.getElementById("genre-new-name")!.getAttribute("aria-invalid")
		).toBe("true")
		expect(ownerField()!.getAttribute("aria-invalid")).not.toBe("true")
	})

	test("the first save, owner slug typed, leaves nothing unsaved when it moves to the new genre", () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, null)
		type("genre-new-owner", "acme.lab")
		type("genre-new-name", "quest")
		type("genre-new-label", "Quest")
		expect(probes.some((p) => p())).toBe(true)
		saveButton()!.click()
		flushSync()
		feed("sessionGenres:create", { genreId: "acme.lab:genre/quest" })
		expect(probes.some((p) => p())).toBe(false)
	})

	test("a refusal clears when the owner slug is retyped, and the id preview names only a usable slug", () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, null)
		type("genre-new-name", "quest")
		type("genre-new-owner", "Bad Slug!")
		expect(document.body.textContent).not.toContain("Bad Slug!:genre/quest")
		type("genre-new-owner", "core")
		type("genre-new-label", "Quest")
		saveButton()!.click()
		flushSync()
		expect(ownerField()!.getAttribute("aria-invalid")).toBe("true")
		type("genre-new-owner", "acme.lab")
		expect(ownerField()!.getAttribute("aria-invalid")).not.toBe("true")
		expect(document.body.textContent).toContain("acme.lab:genre/quest")
	})

	test("a set pub shows its owner slug as a line, no field, and sends none", () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		expect(ownerField()).toBeNull()
		expect(document.querySelector("[data-owner-slug-line]")).toBeNull()
		feedOwner("acme.lab")
		expect(ownerField()).toBeNull()
		const line = document.querySelector("[data-owner-slug-line]")!
		expect(line.textContent).toContain("acme.lab")
		expect(line.querySelector("a")!.getAttribute("href")).toBe("/admin/general")
		type("genre-new-name", "quest")
		expect(document.body.textContent).toContain("acme.lab:genre/quest")
		fillAndSave()
		const sent = emitted.filter(([e]) => e === "sessionGenres:create")
		expect(sent).toHaveLength(1)
		expect("ownerSlug" in sent[0]![1]).toBe(false)
	})

	test("with the line shown, an owner-slug refusal goes to the form's errors", () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner("acme.lab")
		fillAndSave()
		feed("sessionGenres:create:error", { error: OWNER_SENTENCES[5]! })
		expect(document.body.textContent).toContain("This pub's owner slug is 'acme.lab'")
		expect(ownerField()).toBeNull()
	})

	test("an unset pub prefills the owner field from the suggestion; with none it is empty", () => {
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, "acme")
		expect(ownerField()!.value).toBe("acme")
		unmount(app)
		app = null
		document.body.innerHTML = ""
		listeners.clear()
		app = mount(NewPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:list", { genres: GENRES })
		feedOwner(null, null)
		expect(ownerField()!.value).toBe("")
	})
})

const headerButtons = () =>
	[...document.querySelectorAll("header button, header a")].map((b) =>
		b.textContent?.replace(/\s+/g, " ").trim()
	)

const RESPOND = "core:event/message-respond@1"
function detail(over: Record<string, unknown> = {}) {
	return {
		genre: {
			genreId: "acme.lab:genre/quest",
			name: "Quest",
			description: "A party on the road.",
			family: "roleplay",
			shape: {},
			createSpecSlug: "acme.lab:spec/quest-create",
			enabled: true,
			defaultPresetId: 7,
			origin: "pub",
			editable: true,
			fields: {},
			hasState: true,
			layout: { id: 3, slug: "quest", name: "Quest layout" },
			pluginsEnabled: true,
			...over
		},
		slots: [
			{
				event: RESPOND,
				required: true,
				open: false,
				candidates: [
					{ slug: "acme.lab:spec/quest-respond", name: "Reply" }
				]
			}
		],
		presets: [
			{
				id: 7,
				name: "Quest",
				description: null,
				genreId: "acme.lab:genre/quest",
				bindings: {},
				primarySlug: null,
				configSelections: {},
				includedActions: null,
				enabled: true,
				isDefault: true,
				isImmutable: false
			}
		],
		sessionCount: 0,
		swaps: []
	}
}

describe("Admin › Genres › one genre — Readiness", () => {
	test("a pub genre opens with its checklist; only the next line carries the action", () => {
		page.params = { id: encodeURIComponent("acme.lab:genre/quest") }
		app = mount(IdPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:detail", detail())

		const lines = [...document.querySelectorAll("[data-readiness]")]
		expect(lines.map((l) => l.getAttribute("data-readiness"))).toEqual([
			"name",
			"fields",
			"create",
			"reply",
			"preset",
			"state",
			"layout",
			"events",
			"export"
		])
		const done = Object.fromEntries(
			lines.map((l) => [
				l.getAttribute("data-readiness"),
				l.getAttribute("data-done")
			])
		)
		expect(done).toMatchObject({
			name: "true",
			fields: "false",
			create: "true",
			reply: "false",
			preset: "true",
			state: "true",
			layout: "true"
		})
		const withAction = lines.filter((l) => l.querySelector("button"))
		expect(withAction.map((l) => l.getAttribute("data-readiness"))).toEqual(
			["fields"]
		)
		expect(
			withAction[0]!.querySelector("button")!.textContent?.trim()
		).toBe("Add a field")

		// The authoring cards and Export are there for a pub genre.
		expect(document.getElementById("about")).not.toBeNull()
		expect(document.getElementById("session-fields")).not.toBeNull()
		expect(headerButtons()).toContain("Export as plugin…")
	})

	test("a shipped genre has no checklist and keeps the read-only shape", () => {
		page.params = { id: encodeURIComponent("acme.lab:genre/quest") }
		app = mount(IdPage, { target: document.body, context: ctx() })
		flushSync()
		feed(
			"sessionGenres:detail",
			detail({ origin: "core", editable: false })
		)

		expect(document.querySelector("[data-readiness]")).toBeNull()
		expect(document.getElementById("about")).toBeNull()
		expect(document.body.textContent).toContain("Shape")
		expect(headerButtons()).not.toContain("Export as plugin…")
	})

	test("adding a session field and saving sends sessionGenres:update {fields}", async () => {
		page.params = { id: encodeURIComponent("acme.lab:genre/quest") }
		app = mount(IdPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:detail", detail())

		const add = [...document.querySelectorAll("button")].find(
			(b) =>
				b.textContent?.trim() === "Add a field" &&
				!b.closest("[data-readiness]")
		)!
		add.click()
		flushSync()
		const key = document.querySelector(
			'#session-fields input[placeholder="goal"]'
		) as HTMLInputElement
		key.value = "goal"
		key.dispatchEvent(new Event("input", { bubbles: true }))
		flushSync()
		const label = document.querySelector(
			'#session-fields input[placeholder="What people read"]'
		) as HTMLInputElement
		label.value = "Goal"
		label.dispatchEvent(new Event("input", { bubbles: true }))
		flushSync()

		saveButton()!.click()
		await tick()
		flushSync()
		const sent = emitted.filter(([e]) => e === "sessionGenres:update")
		expect(sent).toEqual([
			[
				"sessionGenres:update",
				{
					slug: "acme.lab:genre/quest",
					fields: { goal: { type: "string", label: "Goal" } }
				}
			]
		])
	})

	test("Export as plugin… with Include the source sends scaffold: true", async () => {
		page.params = { id: encodeURIComponent("acme.lab:genre/quest") }
		app = mount(IdPage, { target: document.body, context: ctx() })
		flushSync()
		feed("sessionGenres:detail", detail())

		const open = [...document.querySelectorAll("header button")].find(
			(b) =>
				b.textContent?.replace(/\s+/g, " ").trim() ===
				"Export as plugin…"
		) as HTMLButtonElement
		open.click()
		flushSync()
		await tick()
		const box = [...document.querySelectorAll("label")]
			.find((l) => l.textContent?.trim() === "Include the source")
			?.querySelector("input") as HTMLInputElement
		expect(box).toBeTruthy()
		expect(box.checked).toBe(false)
		box.click()
		flushSync()
		const before = emitted.length
		const go = [...document.querySelectorAll("button")].find(
			(b) => b.textContent?.trim() === "Export"
		) as HTMLButtonElement
		go.click()
		flushSync()
		expect(emitted.slice(before)).toEqual([
			[
				"plugins:exportPackage",
				{
					genreId: "acme.lab:genre/quest",
					version: "1.0.0",
					scaffold: true
				}
			]
		])
	})
})
