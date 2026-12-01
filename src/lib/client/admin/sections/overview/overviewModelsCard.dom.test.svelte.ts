/** The Overview's Models card: a connection that fills a loadout and is not answering is a red line with its own link; one that fills none is not listed; the green line is only for a pub with nothing failing or missing. */
import { afterEach, describe, expect, test, vi } from "vitest"
import { flushSync, mount, unmount } from "svelte"

vi.mock("$app/environment", () => ({ dev: true, building: false }))

const { health } = vi.hoisted(() => ({
	health: {
		overview: null as any,
		attention: [] as any[],
		loading: false,
		connect: () => () => {},
		refresh: () => {}
	}
}))
vi.mock("$lib/client/admin/adminHealth.svelte", () => ({ adminHealth: health }))
vi.mock("$lib/shared/constants/version", () => ({
	appVersion: "0",
	appVersionDisplay: "0"
}))
vi.mock("$lib/client/admin/adminRouter.svelte", async (importOriginal) => ({
	...(await importOriginal<object>()),
	adminPage: { data: {} }
}))

import Page from "./Page.svelte"

let app: ReturnType<typeof mount> | null = null
afterEach(() => {
	if (app) unmount(app)
	app = null
	document.body.innerHTML = ""
})

const overview = (models: object) => ({
	app: { accountsEnabled: false, uptimeSeconds: 100 },
	people: { userCount: 1, sessionCount: 0 },
	models: { missing: [], refusedDefaults: [], ...models },
	pipelines: {
		published: 1,
		enabled: 1,
		runs24h: { ok: 0, failed: 0, total: 0 },
		stepTimeLimitsOff: false
	},
	network: {
		tunnelAvailable: true,
		tunnelConfigured: false,
		tunnelRunning: false,
		tunnelHostname: null,
		allowedHostCount: 0,
		wildcard: false
	},
	data: {
		lastBackupAt: null,
		backupCount: 0,
		dailyBackups: true,
		lastBackupFailure: null,
		castLiftCount: 0
	},
	extensions: {
		componentCount: 0,
		pluginCount: 0,
		sandboxEnabled: false,
		scriptCount: 0
	},
	attention: []
})

const render = (models: object) => {
	health.overview = overview(models)
	app = mount(Page, {
		target: document.body,
		context: new Map([["userCtx", { user: { isAdmin: true } }]])
	})
	flushSync()
	return [...document.querySelectorAll("a")].find(
		(a) =>
			a.textContent?.includes("Models") &&
			!a.textContent?.includes("Data and backups")
	)!
}

const FILLED = "Every loadout this pub needs is filled"
const failing = (capabilities: string[]) => ({
	syncErrors: [
		{ connectionId: 7, name: "Ollama", error: "fetch failed", capabilities }
	]
})

describe("Overview Models card", () => {
	test("a failing connection that fills a loadout is red and leads to its Models card", () => {
		const card = render(failing(["reply"]))
		expect(card.textContent).toContain("Ollama is not answering")
		expect(card.textContent).not.toContain(FILLED)
		expect(card.getAttribute("href")).toBe("/admin/connections/7#models")
	})

	test("a failing connection that fills no loadout leaves the green line", () => {
		const card = render(failing([]))
		expect(card.textContent).toContain(FILLED)
		expect(card.textContent).not.toContain("is not answering")
	})

	test("missing and failing show both lines", () => {
		const card = render({ ...failing(["reply"]), missing: ["reply"] })
		expect(card.textContent).toContain("Ollama is not answering")
		expect(card.textContent).toContain("1 loadout needs a model")
		expect(card.textContent).not.toContain(FILLED)
	})

	test("no sync errors field (an older payload) is the green line", () => {
		const card = render({})
		expect(card.textContent).toContain(FILLED)
	})

	test("no check time says nothing about a check", () => {
		const card = render({ checkedAt: null })
		expect(card.textContent).not.toContain("hecked")
	})

	test("a check time is said on the card", () => {
		const earlier = new Date(Date.now() - 10 * 60_000).toISOString()
		const card = render({ checkedAt: earlier })
		expect(card.textContent).toContain("Connections last checked 10 minutes ago")
	})
})
