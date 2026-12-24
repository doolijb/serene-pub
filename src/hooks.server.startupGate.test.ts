/**
 * The start-up gate in `handle`: while the start-up progress record says a
 * start is in progress, a local peer's page request gets the status page and
 * every other request the bare 503, with nothing waiting on `appReady`; a
 * start-up that stopped gets its own page; Try again is answered from its own
 * record; the Android app is answered the same way.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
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
	finishStartupStep,
	markStartupFreshInstall,
	startStartupStep,
	STARTUP_STEP_KEYS,
	STARTUP_STEP_LABELS
} from "$lib/server/startup/progress"
import type { StartupStepKey } from "$lib/server/startup/progress"

const hoisted = vi.hoisted(() => {
	const h = {
		state: { ok: true } as unknown,
		ready: Promise.resolve() as Promise<void>,
		evaluations: 0,
		importGate: null as Promise<void> | null,
		retry: vi.fn<() => Promise<{ started: boolean }>>(),
		startupModule: async () => {
			h.evaluations++
			if (h.importGate) await h.importGate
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
vi.mock("$lib/server/startup", () => hoisted.startupModule())

const DATA_DIR = "/home/ada/SerenePubData/data"
const DB_PATH = "/home/ada/SerenePubData/data/serene-pub.db"
const LOCAL = "127.0.0.1"
const REMOTE = "203.0.113.5"
const NEVER = new Promise<void>(() => {})
const PROGRESS_KEY = Symbol.for("serene-pub.startup.progress")

const active: EngineConvertingState = {
	kind: "converting",
	stage: "export",
	dataDir: DATA_DIR,
	dbPath: DB_PATH,
	archive: "/home/ada/SerenePubData/archive.tgz",
	keptAs: "/home/ada/SerenePubData/kept",
	lowMemory: false,
	startedAt: "2026-11-24T00:00:00.000Z"
}
const failed: EngineBootState = {
	kind: "failed",
	stage: "export",
	reason: "the export process was killed",
	dataDir: DATA_DIR,
	dbPath: DB_PATH
}

type Handle = typeof import("./hooks.server").handle

/** A handler with its own module state (the cached start-up import and what it logged) and a start-up module evaluated afresh. */
async function freshHandle(): Promise<Handle> {
	vi.resetModules()
	vi.doMock("$lib/server/startup", () => hoisted.startupModule())
	return (await import("./hooks.server")).handle
}

async function run(
	handle: Handle,
	path: string,
	address: string,
	method = "GET"
) {
	const resolve = vi.fn(async () => new Response("app"))
	const event = {
		url: new URL("http://localhost" + path),
		request: new Request("http://localhost" + path, { method }),
		getClientAddress: () => address,
		platform: undefined,
		locals: {}
	}
	const settled = await Promise.race([
		handle({ event, resolve } as unknown as Parameters<Handle>[0]),
		new Promise<"hung">((done) => setTimeout(() => done("hung"), 1500))
	])
	if (settled === "hung") throw new Error(`${method} ${path} hung`)
	return { response: settled, resolve, body: await settled.text() }
}

function expectHeaders(response: Response) {
	expect(response.headers.get("X-Frame-Options")).toBe("DENY")
	expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff")
}

function expectBare(response: Response, body: string, retryAfter = true) {
	expect(response.status).toBe(503)
	expect(body).toBe("Service Unavailable\n")
	expect(response.headers.get("Retry-After")).toBe(retryAfter ? "5" : null)
	expectHeaders(response)
}

function clearRecord() {
	;(globalThis as Record<symbol, unknown>)[PROGRESS_KEY] = null
}

/** A start-up attempt running with `key` as the running start-up step. */
function passRunning(key: StartupStepKey) {
	beginStartupProgress()
	startStartupStep(key)
}

let savedAddressHeader: string | undefined
let savedPlatform: string | undefined

beforeEach(() => {
	savedAddressHeader = process.env.ADDRESS_HEADER
	savedPlatform = process.env.SERENE_PUB_PLATFORM
	delete process.env.ADDRESS_HEADER
	delete process.env.SERENE_PUB_PLATFORM
	hoisted.state = { ok: true }
	hoisted.ready = Promise.resolve()
	hoisted.evaluations = 0
	hoisted.importGate = null
	hoisted.retry.mockReset()
	setActiveEngineConversion(null)
	clearRecord()
})

afterEach(() => {
	if (savedAddressHeader === undefined) delete process.env.ADDRESS_HEADER
	else process.env.ADDRESS_HEADER = savedAddressHeader
	if (savedPlatform === undefined) delete process.env.SERENE_PUB_PLATFORM
	else process.env.SERENE_PUB_PLATFORM = savedPlatform
	setActiveEngineConversion(null)
	endStartupProgress("ok")
	clearRecord()
	vi.restoreAllMocks()
})

describe("while a start-up step runs", () => {
	beforeEach(() => {
		hoisted.ready = NEVER
	})

	test.each(STARTUP_STEP_KEYS)(
		"a local GET of / gets the status page with %s running",
		async (key) => {
			passRunning(key)
			if (key === "engine") setActiveEngineConversion(active)
			const handle = await freshHandle()
			const { response, resolve, body } = await run(handle, "/", LOCAL)
			expect(response.status).toBe(503)
			expect(response.headers.get("Refresh")).toBe("5")
			expect(body).toContain("<h1>Serene Pub is starting.</h1>")
			expect(body).toContain(STARTUP_STEP_LABELS[key])
			expect(body).toContain("Running for")
			if (key === "engine") expect(body).toContain("Step 3 of 8")
			else expect(body).not.toContain("Step 3 of 8")
			expect(resolve).not.toHaveBeenCalled()
			expectHeaders(response)
		}
	)

	test("a remote peer gets the bare 503 with Retry-After", async () => {
		passRunning("update")
		const handle = await freshHandle()
		const { response, body } = await run(handle, "/", REMOTE)
		expectBare(response, body)
		expect(body).not.toContain("/home/ada")
	})

	test.each([
		["GET", "/api/x"],
		["GET", "/socket.io/?EIO=4"],
		["POST", "/"]
	])(
		"a local %s of %s gets the bare 503 with Retry-After",
		async (method, path) => {
			passRunning("update")
			const handle = await freshHandle()
			const { response, body, resolve } = await run(
				handle,
				path,
				LOCAL,
				method
			)
			expectBare(response, body)
			expect(resolve).not.toHaveBeenCalled()
		}
	)

	test("a control route still answers first", async () => {
		passRunning("update")
		const handle = await freshHandle()
		const { response, body } = await run(
			handle,
			"/api/launcher/health",
			LOCAL
		)
		expect(response.status).toBe(404)
		expect(body).not.toContain("starting")
		expectHeaders(response)
	})

	test("ten mixed requests all resolve", async () => {
		passRunning("old-data")
		const handle = await freshHandle()
		const requests: [string, string, string][] = [
			["/", LOCAL, "GET"],
			["/", REMOTE, "GET"],
			["/recovery", LOCAL, "GET"],
			["/api/anything", LOCAL, "GET"],
			["/api/anything", REMOTE, "POST"],
			["/socket.io/?EIO=4", LOCAL, "GET"],
			["/api/other", REMOTE, "GET"],
			["/sessions", LOCAL, "HEAD"],
			["/", LOCAL, "POST"],
			["/anything", REMOTE, "GET"]
		]
		const results = await Promise.all(
			requests.map(([path, address, method]) =>
				run(handle, path, address, method)
			)
		)
		expect(results).toHaveLength(10)
		for (const { response, resolve } of results) {
			expect(response.status).toBe(503)
			expect(resolve).not.toHaveBeenCalled()
		}
	})
})

describe("a data request during start-up", () => {
	function startData(handle: Handle, address: string) {
		const resolve = vi.fn(async () => new Response("app"))
		const path = "/x/__data.json"
		const event = {
			url: new URL("http://localhost" + path),
			request: new Request("http://localhost" + path),
			getClientAddress: () => address,
			platform: undefined,
			locals: {}
		}
		const done = Promise.resolve(
			handle({ event, resolve } as unknown as Parameters<Handle>[0])
		)
		const state = { settled: false }
		void done.then(() => {
			state.settled = true
		})
		return { done, state, resolve }
	}
	const tick = () => new Promise((r) => setTimeout(r, 50))

	test.each([
		["local", LOCAL],
		["remote", REMOTE]
	])("a %s one waits until start-up ends, then gets the app", async (_n, address) => {
		hoisted.ready = Promise.resolve()
		passRunning("update")
		const handle = await freshHandle()
		const { done, state, resolve } = startData(handle, address)
		await tick()
		expect(state.settled).toBe(false)
		expect(resolve).not.toHaveBeenCalled()
		finishStartupStep("update")
		endStartupProgress("ok")
		const response = await done
		expect(await response.text()).toBe("app")
		expect(resolve).toHaveBeenCalledTimes(1)
	})

	test("one waits through a Try again that begins before it resumes, on the current attempt", async () => {
		hoisted.ready = Promise.resolve()
		passRunning("update")
		const handle = await freshHandle()
		const { done, state } = startData(handle, LOCAL)
		await tick()
		endStartupProgress("failed")
		beginStartupProgress()
		startStartupStep("update")
		await tick()
		expect(state.settled).toBe(false)
		endStartupProgress("ok")
		expect(await (await done).text()).toBe("app")
	})

	test("one gets the stopped answer when start-up failed", async () => {
		hoisted.ready = Promise.reject(new Error("boom"))
		hoisted.ready.catch(() => {})
		passRunning("update")
		const handle = await freshHandle()
		const { done, state } = startData(handle, REMOTE)
		await tick()
		expect(state.settled).toBe(false)
		endStartupProgress("failed")
		const response = await done
		expect(response.status).toBe(503)
		expect(response.headers.get("Retry-After")).toBeNull()
	})
})

describe("the first request", () => {
	test("starts the import once, without awaiting it, and answers at once", async () => {
		hoisted.importGate = NEVER
		const handle = await freshHandle()
		expect(hoisted.evaluations).toBe(0)
		const first = await run(handle, "/", LOCAL)
		expect(first.response.status).toBe(503)
		expect(first.response.headers.get("Refresh")).toBe("5")
		expect(first.body).toContain("<h1>Serene Pub is starting.</h1>")
		expect(first.body).not.toContain("<ul")
		expectHeaders(first.response)
		const second = await run(handle, "/", REMOTE)
		expectBare(second.response, second.body)
		const third = await run(handle, "/api/x", LOCAL)
		expectBare(third.response, third.body)
		expect(hoisted.evaluations).toBe(1)
	})

	test("a start-up attempt that began during the import is answered from its record", async () => {
		hoisted.ready = NEVER
		const handle = await freshHandle()
		await run(handle, "/", LOCAL)
		passRunning("lock")
		const { body } = await run(handle, "/", LOCAL)
		expect(body).toContain(STARTUP_STEP_LABELS.lock)
		expect(hoisted.evaluations).toBe(1)
	})

	// SvelteKit imports a route's endpoint before `handle` runs, and an
	// endpoint that imports `$lib/server/db` begins the record on its own.
	test.each([
		["GET", "/api/system-settings"],
		["GET", "/api/socket-token"],
		["GET", "/"]
	])(
		"a %s of %s starts the import when the record began without it",
		async (method, path) => {
			beginStartupProgress()
			const handle = await freshHandle()
			expect(hoisted.evaluations).toBe(0)
			const first = await run(handle, path, LOCAL, method)
			expect(first.response.status).toBe(503)
			expect(first.resolve).not.toHaveBeenCalled()
			await vi.waitFor(() => expect(hoisted.evaluations).toBe(1))
			await run(handle, path, LOCAL, method)
			expect(hoisted.evaluations).toBe(1)
			endStartupProgress("ok")
			const { body, resolve } = await run(handle, path, LOCAL, method)
			expect(resolve).toHaveBeenCalledTimes(1)
			expect(body).toBe("app")
		}
	)

	test("a data request starts the import when the record began without it", async () => {
		beginStartupProgress()
		const handle = await freshHandle()
		const pending = run(handle, "/x/__data.json", LOCAL)
		await vi.waitFor(() => expect(hoisted.evaluations).toBe(1))
		endStartupProgress("ok")
		expect((await pending).body).toBe("app")
	})
})

describe("when start-up has ended", () => {
	test("an ok start-up attempt and a resolved appReady reach the app", async () => {
		passRunning("finish")
		const handle = await freshHandle()
		const during = await run(handle, "/", LOCAL)
		expect(during.resolve).not.toHaveBeenCalled()
		finishStartupStep("finish")
		endStartupProgress("ok")
		const { resolve, body } = await run(handle, "/", LOCAL)
		expect(resolve).toHaveBeenCalledTimes(1)
		expect(body).toBe("app")
	})

	test("no start-up attempt ever begun (the dev latch) reaches the database state once the import is here", async () => {
		hoisted.state = {
			ok: false,
			error: new DatabaseUnopenableError({
				dataDir: DATA_DIR,
				dbPath: DB_PATH,
				backupsDir: `${DATA_DIR}/backups`,
				backupCount: 0,
				newestBackup: null,
				lastShutdown: "unclean",
				cause: new Error("Aborted()")
			})
		}
		const handle = await freshHandle()
		await run(handle, "/", LOCAL)
		const { body } = await run(handle, "/", LOCAL)
		expect(body.toLowerCase()).toContain("the database could not be opened")
	})

	test("a converting database state shows the status page, not a page of its own", async () => {
		beginStartupProgress()
		startStartupStep("engine")
		endStartupProgress("ok")
		hoisted.state = { ok: false, engine: active }
		const handle = await freshHandle()
		const { body } = await run(handle, "/", LOCAL)
		expect(body).toContain("<h1>Serene Pub is starting.</h1>")
		expect(body).toContain("Step 3 of 8")
	})
})

describe("a start-up that stopped", () => {
	function stoppedPass() {
		beginStartupProgress()
		startStartupStep("lock")
		finishStartupStep("lock")
		startStartupStep("update")
		endStartupProgress("failed")
		const error = new Error("SECRET-DETAIL could not open")
		const rejected = Promise.reject(error)
		rejected.catch(() => {})
		hoisted.ready = rejected
		return error
	}

	test("a local page request gets the stopped page, with no error text", async () => {
		stoppedPass()
		vi.spyOn(console, "error").mockImplementation(() => {})
		const handle = await freshHandle()
		const { response, body, resolve } = await run(handle, "/", LOCAL)
		expect(response.status).toBe(503)
		expect(response.headers.get("Refresh")).toBeNull()
		expect(body).toContain("<h1>Serene Pub could not finish starting.</h1>")
		expect(body).toContain(
			`<strong>${STARTUP_STEP_LABELS.update}</strong> did not finish.`
		)
		expect(body).toContain("Serene Pub does not try again by itself.")
		expect(body).not.toContain("SECRET-DETAIL")
		expect(resolve).not.toHaveBeenCalled()
		expectHeaders(response)
	})

	test("a remote peer and a non-page request get the bare 503, and the error is logged once", async () => {
		const error = stoppedPass()
		const logged = vi.spyOn(console, "error").mockImplementation(() => {})
		const handle = await freshHandle()
		const remote = await run(handle, "/", REMOTE)
		expectBare(remote.response, remote.body, false)
		const api = await run(handle, "/api/x", LOCAL)
		expectBare(api.response, api.body, false)
		await run(handle, "/", LOCAL)
		expect(logged).toHaveBeenCalledTimes(1)
		expect(logged).toHaveBeenCalledWith(
			"[startup] Start-up stopped:",
			error
		)
	})

	test("an import that rejects gives the stopped page too", async () => {
		beginStartupProgress()
		endStartupProgress("failed")
		vi.spyOn(console, "error").mockImplementation(() => {})
		hoisted.importGate = Promise.reject(new Error("boom"))
		hoisted.importGate.catch(() => {})
		const handle = await freshHandle()
		await run(handle, "/", LOCAL)
		const { response, body } = await run(handle, "/", LOCAL)
		expect(body).toContain("<h1>Serene Pub could not finish starting.</h1>")
		expect(response.headers.get("Refresh")).toBeNull()
	})
})

describe("Try again", () => {
	test("each start-up step of the new start-up attempt is answered from its own record", async () => {
		hoisted.state = { ok: false, engine: failed }
		beginStartupProgress()
		startStartupStep("engine")
		endStartupProgress("failed")
		hoisted.retry.mockImplementation(async () => {
			beginStartupProgress()
			startStartupStep("engine")
			setActiveEngineConversion(active)
			hoisted.ready = NEVER
			hoisted.state = { ok: false, engine: active }
			return { started: true }
		})
		const handle = await freshHandle()

		const post = await run(handle, ENGINE_TRY_AGAIN_PATH, LOCAL, "POST")
		expect(hoisted.retry).toHaveBeenCalledTimes(1)
		expect(post.response.status).toBe(303)
		expect(post.response.headers.get("location")).toBe("/")

		const first = await run(handle, "/", LOCAL)
		expect(first.body).toContain("Step 3 of 8: copying your data out.")
		setActiveEngineConversion({ ...active, stage: "verify" })
		const second = await run(handle, "/", LOCAL)
		expect(second.body).toContain(
			"Step 6 of 8: checking the copy against the original."
		)
		expect(second.body).not.toContain("Step 3 of 8")

		finishStartupStep("engine")
		setActiveEngineConversion(null)
		startStartupStep("backup")
		const backup = await run(handle, "/", LOCAL)
		expect(backup.body).toContain(STARTUP_STEP_LABELS.backup)
		expect(backup.body).not.toContain("Where things are")
		finishStartupStep("backup")
		startStartupStep("update")
		expect((await run(handle, "/", LOCAL)).body).toContain(
			STARTUP_STEP_LABELS.update
		)
		finishStartupStep("update")
		startStartupStep("finish")
		expect((await run(handle, "/", LOCAL)).body).toContain(
			STARTUP_STEP_LABELS.finish
		)

		finishStartupStep("finish")
		endStartupProgress("ok")
		hoisted.state = { ok: true }
		hoisted.ready = Promise.resolve()
		const done = await run(handle, "/", LOCAL)
		expect(done.resolve).toHaveBeenCalledTimes(1)
	})
})

describe("the words of the update step", () => {
	test("a fresh install says Setting up your pub on the page and the stopped page", async () => {
		hoisted.ready = NEVER
		beginStartupProgress()
		markStartupFreshInstall()
		startStartupStep("update")
		const handle = await freshHandle()
		const page = await run(handle, "/", LOCAL)
		expect(page.body).toContain("Setting up your pub")
		expect(page.body).not.toContain(STARTUP_STEP_LABELS.update)
		endStartupProgress("failed")
		hoisted.ready = Promise.reject(new Error("boom"))
		hoisted.ready.catch(() => {})
		const stopped = await run(await freshHandle(), "/", LOCAL)
		expect(stopped.body).toContain(
			"<strong>Setting up your pub</strong> did not finish."
		)
	})

	test("an upgrade keeps the old words", async () => {
		hoisted.ready = NEVER
		passRunning("update")
		const page = await run(await freshHandle(), "/", LOCAL)
		expect(page.body).toContain(STARTUP_STEP_LABELS.update)
		expect(page.body).not.toContain("Setting up your pub")
	})
})

describe("Android", () => {
	beforeEach(() => {
		process.env.SERENE_PUB_PLATFORM = "android"
	})

	// The Android app's own wait reads these answers, so it is answered as
	// every other shell is: nothing waits on `appReady`.
	test("a start-up attempt in progress gets the status page at once", async () => {
		passRunning("update")
		hoisted.ready = NEVER
		const handle = await freshHandle()
		const local = await run(handle, "/", LOCAL)
		expect(local.response.status).toBe(503)
		expect(local.body).toContain(STARTUP_STEP_LABELS.update)
		expect(local.response.headers.get("Refresh")).toBe("5")
	})

	test("a running conversion gets the status page at once", async () => {
		passRunning("engine")
		setActiveEngineConversion(active)
		hoisted.ready = NEVER
		const handle = await freshHandle()
		const local = await run(handle, "/", LOCAL)
		expect(local.response.status).toBe(503)
		expect(local.body).toContain("Step 3 of 8")
		expect(local.response.headers.get("Refresh")).toBe("5")
		const remote = await run(handle, "/", REMOTE)
		expectBare(remote.response, remote.body)
	})
})
