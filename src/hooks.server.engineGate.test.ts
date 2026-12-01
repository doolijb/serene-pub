/**
 * The not-ok database gate in `handle`: a local peer gets the engine page (or
 * the unopenable page) on every path, a remote peer gets the bare 503, and an
 * ok database reaches the app. While a conversion runs, the same split applies
 * without waiting for `appReady`.
 */
import {
	afterEach,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
	vi
} from "vitest"
import { DatabaseUnopenableError } from "$lib/server/db/errors"
import { ENGINE_TRY_AGAIN_PATH } from "$lib/server/db/engineConversion/page"
import { setActiveEngineConversion } from "$lib/server/db/engineConversion/state"
import type {
	EngineBootState,
	EngineConvertingState
} from "$lib/server/db/engineConversion/state"
import {
	beginStartupProgress,
	endStartupProgress,
	startStartupStep
} from "$lib/server/startup/progress"

const hoisted = vi.hoisted(() => {
	const h = {
		state: { ok: true } as unknown,
		ready: Promise.resolve() as Promise<void>,
		onStartupImport: null as (() => void) | null,
		evaluations: 0,
		retry: vi.fn(async () => ({ started: true })),
		startupModule: () => {
			h.evaluations++
			const once = h.onStartupImport
			h.onStartupImport = null
			once?.()
			return {
				get appReady() {
					return h.ready
				},
				getDatabaseState: () => h.state,
				retryEngineConversion: h.retry
			}
		}
	}
	return h
})

vi.mock("$lib/server/config/bootstrapEnv", () => ({}))
vi.mock("$lib/shared/constants/version", () => ({
	appVersion: "0.0.0-test",
	appVersionDisplay: "0.0.0-test"
}))
// Evaluating the module is what starts a pass (and a conversion) in the real
// one: `onStartupImport` runs then.
vi.mock("$lib/server/startup", () => hoisted.startupModule())

import { handle } from "./hooks.server"

const DATA_DIR = "/home/ada/SerenePubData/data"
const DB_PATH = "/home/ada/SerenePubData/data/serene-pub.db"
const LOCAL = "127.0.0.1"
const REMOTE = "203.0.113.5"
const NEVER = new Promise<void>(() => {})
const STEP = "Step 3 of 8: copying your data out."

const latched: EngineBootState = {
	kind: "latched",
	cause: { what: "engine", found: "16", running: 18 },
	dataDir: DATA_DIR,
	dbPath: DB_PATH
}
const failed: EngineBootState = {
	kind: "failed",
	stage: "export",
	reason: "the export process was killed",
	dataDir: DATA_DIR,
	dbPath: DB_PATH
}
const active: EngineConvertingState = {
	kind: "converting",
	stage: "export",
	dataDir: DATA_DIR,
	dbPath: DB_PATH,
	archive: "/home/ada/SerenePubData/archive.tgz",
	keptAs: "/home/ada/SerenePubData/kept",
	lowMemory: false,
	startedAt: "2026-11-23T00:00:00.000Z"
}

function unopenable() {
	return new DatabaseUnopenableError({
		dataDir: DATA_DIR,
		dbPath: DB_PATH,
		backupsDir: `${DATA_DIR}/backups`,
		backupCount: 2,
		newestBackup: "serene-pub-0.5.9-2026-02-02T00-00-00.tgz",
		lastShutdown: "unclean",
		cause: new Error("Aborted()")
	})
}

async function run(path: string, address: string, method = "GET") {
	const resolve = vi.fn(async () => new Response("app"))
	const event = {
		url: new URL("http://localhost" + path),
		request: new Request("http://localhost" + path, { method }),
		getClientAddress: () => address,
		platform: undefined,
		locals: {}
	}
	const response = await handle({ event, resolve } as unknown as Parameters<
		typeof handle
	>[0])
	return { response, resolve, body: await response.text() }
}

function expectHeaders(response: Response) {
	expect(response.headers.get("X-Frame-Options")).toBe("DENY")
	expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff")
}

/** A pass running with a running `engine` step: the record the gate answers from. */
function convertingPass() {
	beginStartupProgress()
	startStartupStep("engine")
	setActiveEngineConversion(active)
}

let savedAddressHeader: string | undefined

// The first request starts the start-up import and is answered from the record;
// once the import has settled, requests reach the database state. One request
// settles it for the tests that look at the database state.
beforeAll(async () => {
	await run("/", LOCAL)
	await new Promise((done) => setTimeout(done, 20))
})

beforeEach(() => {
	savedAddressHeader = process.env.ADDRESS_HEADER
	delete process.env.ADDRESS_HEADER
	hoisted.state = { ok: true }
	hoisted.ready = Promise.resolve()
	hoisted.onStartupImport = null
	hoisted.retry.mockClear()
	setActiveEngineConversion(null)
})

afterEach(() => {
	endStartupProgress("ok")
	if (savedAddressHeader === undefined) delete process.env.ADDRESS_HEADER
	else process.env.ADDRESS_HEADER = savedAddressHeader
	setActiveEngineConversion(null)
})

describe("the engine gate", () => {
	test("a latched engine shows its page to a local peer", async () => {
		hoisted.state = { ok: false, engine: latched }
		const { response, resolve, body } = await run("/", LOCAL)
		expect(response.status).toBe(503)
		expect(body).toContain(
			"This data folder was made by a different database engine."
		)
		expect(body).toContain("SERENE_PUB_DEV_ENGINE_CONVERSION=1")
		expect(body).toContain(DB_PATH)
		expect(body).not.toContain("<form")
		expect(resolve).not.toHaveBeenCalled()
		expectHeaders(response)
	})

	test("the engine page covers /recovery too", async () => {
		hoisted.state = { ok: false, engine: latched }
		const { body, resolve } = await run("/recovery", LOCAL)
		expect(body).toContain(
			"This data folder was made by a different database engine."
		)
		expect(resolve).not.toHaveBeenCalled()
	})

	test("a stopped conversion names the reason and offers Try again", async () => {
		hoisted.state = { ok: false, engine: failed }
		const { response, body } = await run("/", LOCAL)
		expect(body).toContain("The database engine conversion stopped.")
		expect(body).toContain("the export process was killed")
		expect(body).toContain(
			`<form method="post" action="${ENGINE_TRY_AGAIN_PATH}"><button class="primary" type="submit">Try again</button></form>`
		)
		expectHeaders(response)
	})

	test("a local GET of the Try again path gets the failed page, not a retry", async () => {
		hoisted.state = { ok: false, engine: failed }
		const { response, body } = await run(ENGINE_TRY_AGAIN_PATH, LOCAL)
		expect(response.status).toBe(503)
		expect(body).toContain("Try again</button>")
		expect(hoisted.retry).not.toHaveBeenCalled()
		expectHeaders(response)
	})

	test("a local POST to the Try again path retries once and redirects to /", async () => {
		hoisted.state = { ok: false, engine: failed }
		const { response, resolve } = await run(
			ENGINE_TRY_AGAIN_PATH,
			LOCAL,
			"POST"
		)
		expect(hoisted.retry).toHaveBeenCalledTimes(1)
		expect(response.status).toBe(303)
		expect(response.headers.get("location")).toBe("/")
		expect(resolve).not.toHaveBeenCalled()
		expectHeaders(response)
	})

	test("a retry that did not start still redirects", async () => {
		hoisted.state = { ok: false, engine: failed }
		hoisted.retry.mockResolvedValueOnce({ started: false })
		const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
		const { response } = await run(ENGINE_TRY_AGAIN_PATH, LOCAL, "POST")
		expect(response.status).toBe(303)
		expect(warn).toHaveBeenCalledTimes(1)
		warn.mockRestore()
	})

	test("a POST to the Try again path in the latched state does not retry", async () => {
		hoisted.state = { ok: false, engine: latched }
		const { response } = await run(ENGINE_TRY_AGAIN_PATH, LOCAL, "POST")
		expect(response.status).toBe(503)
		expect(hoisted.retry).not.toHaveBeenCalled()
	})

	test("a remote POST to the Try again path gets the bare 503 and never retries", async () => {
		hoisted.state = { ok: false, engine: failed }
		const { response, body } = await run(
			ENGINE_TRY_AGAIN_PATH,
			REMOTE,
			"POST"
		)
		expect(response.status).toBe(503)
		expect(body).toBe("Service Unavailable\n")
		expect(hoisted.retry).not.toHaveBeenCalled()
		expectHeaders(response)
	})

	test.each([
		["latched", latched],
		["failed", failed]
	])(
		"a remote peer gets the bare 503 for a %s engine",
		async (_kind, engine) => {
			hoisted.state = { ok: false, engine }
			const { response, body } = await run("/", REMOTE)
			expect(response.status).toBe(503)
			expect(body).toBe("Service Unavailable\n")
			expect(response.headers.get("content-type")).toContain("text/plain")
			expect(body).not.toContain("/home/ada")
			expect(body).not.toContain("Postgres")
			expect(body).not.toMatch(/\bat .*\(.*:\d+:\d+\)/)
		}
	)

	test("an unopenable database keeps its own page and bare 503", async () => {
		hoisted.state = { ok: false, error: unopenable() }
		const local = await run("/", LOCAL)
		expect(local.body.toLowerCase()).toContain(
			"the database could not be opened"
		)
		expect(local.body.toLowerCase()).not.toContain("database engine")
		const remote = await run("/", REMOTE)
		expect(remote.response.status).toBe(503)
		expect(remote.body).toBe("Service Unavailable\n")
	})

	test("an unopenable database serves /recovery to a local peer", async () => {
		hoisted.state = { ok: false, error: unopenable() }
		const { resolve, body } = await run("/recovery", LOCAL)
		expect(resolve).toHaveBeenCalledTimes(1)
		expect(body).toBe("app")
	})

	test("an ok database reaches the app", async () => {
		hoisted.state = { ok: true }
		const { resolve } = await run("/", LOCAL)
		expect(resolve).toHaveBeenCalledTimes(1)
	})
})

describe("the gate while a conversion runs", () => {
	beforeEach(() => {
		hoisted.ready = NEVER
		convertingPass()
	})

	test("a local GET of /api/anything gets the bare 503 with Retry-After", async () => {
		const { response, body } = await run("/api/anything", LOCAL)
		expect(response.status).toBe(503)
		expect(body).toBe("Service Unavailable\n")
		expect(response.headers.get("Retry-After")).toBe("5")
		expectHeaders(response)
	})

	test.each(["/", "/recovery"])(
		"a local GET of %s gets the progress page without waiting for appReady",
		async (path) => {
			const { response, resolve, body } = await run(path, LOCAL)
			expect(response.status).toBe(503)
			expect(body).toContain(STEP)
			expect(body).toContain(DB_PATH)
			expect(response.headers.get("Refresh")).toBe("5")
			expect(resolve).not.toHaveBeenCalled()
			expectHeaders(response)
		}
	)

	test.each(["/", "/recovery", "/api/anything"])(
		"a remote GET of %s gets the bare 503 and no path",
		async (path) => {
			const { response, resolve, body } = await run(path, REMOTE)
			expect(response.status).toBe(503)
			expect(body).toBe("Service Unavailable\n")
			expect(body).not.toContain("/home/ada")
			expect(body).not.toContain(STEP)
			expect(resolve).not.toHaveBeenCalled()
			expectHeaders(response)
		}
	)

	test("the first request starts the startup import and answers at once", async () => {
		endStartupProgress("ok")
		setActiveEngineConversion(null)
		vi.resetModules()
		vi.doMock("$lib/server/startup", () => hoisted.startupModule())
		const { handle: fresh } = await import("./hooks.server")
		hoisted.evaluations = 0
		hoisted.onStartupImport = convertingPass
		for (const address of [LOCAL, REMOTE]) {
			const resolve = vi.fn(async () => new Response("app"))
			const event = {
				url: new URL("http://localhost/"),
				request: new Request("http://localhost/"),
				getClientAddress: () => address,
				platform: undefined,
				locals: {}
			}
			const response = await fresh({
				event,
				resolve
			} as unknown as Parameters<typeof handle>[0])
			const body = await response.text()
			expect(response.status).toBe(503)
			expect(resolve).not.toHaveBeenCalled()
			if (address === LOCAL)
				expect(body).toContain("Serene Pub is starting.")
			else expect(body).toBe("Service Unavailable\n")
			expectHeaders(response)
		}
		expect(hoisted.evaluations).toBe(1)
	})

	test("a POST to the Try again path while converting does not retry", async () => {
		const { response, body } = await run(
			ENGINE_TRY_AGAIN_PATH,
			LOCAL,
			"POST"
		)
		expect(response.status).toBe(503)
		expect(body).toBe("Service Unavailable\n")
		expect(response.headers.get("Retry-After")).toBe("5")
		expect(hoisted.retry).not.toHaveBeenCalled()
	})
})
