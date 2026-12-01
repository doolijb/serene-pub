/**
 * The start-up status page, the stopped page, and the two environment facts.
 * No database: the record is driven with its writers.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import {
	beginStartupProgress,
	endStartupProgress,
	finishStartupStep,
	listStartupStep,
	markStartupFreshInstall,
	setStartupStepProgress,
	startStartupStep,
	startupProgress,
	STARTUP_STEP_LABELS
} from "./progress"
import type { StartupProgress } from "./progress"
import {
	renderStartupStatusPage,
	renderStartupStoppedPage,
	requestsWaitDuringStartup,
	startupLogPlace
} from "./statusPage"
import type { EngineConvertingState } from "$lib/server/db/engineConversion/state"

const RAW = `/data/<b>&"'`
const ESCAPED = "/data/&lt;b&gt;&amp;&quot;&#39;"
const T0 = new Date("2026-11-24T10:00:00.000Z")

const converting: EngineConvertingState = {
	kind: "converting",
	stage: "export",
	dataDir: RAW,
	dbPath: `${RAW}/db`,
	archive: `${RAW}/archive.tgz`,
	keptAs: `${RAW}/kept`,
	lowMemory: false,
	startedAt: "2026-11-24T10:00:00.000Z"
}

function endedAt(seconds: number): Date {
	return new Date(T0.getTime() + seconds * 1000)
}

async function text(response: Response): Promise<string> {
	return await response.text()
}

beforeEach(() => {
	vi.useFakeTimers()
	vi.setSystemTime(T0)
	beginStartupProgress()
})

afterEach(() => {
	endStartupProgress("ok")
	vi.useRealTimers()
})

describe("the status page", () => {
	test("503, HTML, uncached, refreshing every five seconds", () => {
		const response = renderStartupStatusPage({
			progress: startupProgress(),
			engine: null,
			now: T0
		})
		expect(response.status).toBe(503)
		expect(response.headers.get("Refresh")).toBe("5")
		expect(response.headers.get("cache-control")).toBe("no-store")
		expect(response.headers.get("content-type")).toContain("text/html")
	})

	test("title, heading and refresh line", async () => {
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
		expect(html).toContain("<title>Serene Pub — starting</title>")
		expect(html).toContain("<h1>Serene Pub is starting.</h1>")
		expect(html).toContain(
			'<p class="muted">This page refreshes by itself.</p>'
		)
		expect(html).not.toContain("<script")
	})

	test("no record, or no steps: the heading and the refresh line only", async () => {
		for (const progress of [
			null,
			{ ...startupProgress()!, steps: [] } as StartupProgress
		]) {
			const html = await text(
				renderStartupStatusPage({ progress, engine: null, now: T0 })
			)
			expect(html).toContain("<h1>Serene Pub is starting.</h1>")
			expect(html).toContain("This page refreshes by itself.")
			expect(html).not.toContain("<ul")
		}
	})

	test("a fresh install's update step says Setting up your pub, on the page and the stopped page", async () => {
		markStartupFreshInstall()
		startStartupStep("update")
		const page = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
		expect(page).toContain("<strong>Setting up your pub</strong>")
		expect(page).not.toContain(STARTUP_STEP_LABELS.update)
		endStartupProgress("failed")
		const stopped = await text(
			renderStartupStoppedPage({
				progress: startupProgress(),
				logPlace: { kind: "terminal" }
			})
		)
		expect(stopped).toContain(
			"<p><strong>Setting up your pub</strong> did not finish.</p>"
		)
	})

	test("each state in words, steps in record order", async () => {
		listStartupStep("engine")
		listStartupStep("backup")
		listStartupStep("update")
		startStartupStep("lock")
		finishStartupStep("lock")
		startStartupStep("engine")
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: endedAt(12)
			})
		)
		const at = (key: keyof typeof STARTUP_STEP_LABELS) =>
			html.indexOf(STARTUP_STEP_LABELS[key])
		expect(at("lock")).toBeGreaterThan(-1)
		expect(at("lock")).toBeLessThan(at("engine"))
		expect(at("engine")).toBeLessThan(at("backup"))
		expect(at("backup")).toBeLessThan(at("update"))
		expect(at("update")).toBeLessThan(at("finish"))
		expect(html).toContain("— Done</span>")
		expect(html).toContain("— Running for 12 s</span>")
		expect(html).toContain("— Waiting</span>")
	})

	test.each([
		[5, "5 s"],
		[125, "2 min 5 s"],
		[3780, "1 h 3 min"]
	])("a step running for %s s says %s", async (seconds, words) => {
		startStartupStep("lock")
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: endedAt(seconds)
			})
		)
		expect(html).toContain(`Running for ${words}`)
	})

	test("a failed start-up attempt: Stopped and Not started", async () => {
		listStartupStep("update")
		startStartupStep("lock")
		endStartupProgress("failed")
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
		expect(html).toContain("— Stopped</span>")
		expect(html).toContain("— Not started</span>")
	})

	test("finish with progress counts its tasks", async () => {
		startStartupStep("finish")
		setStartupStepProgress("finish", 2, 6)
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
		expect(html).toContain("Getting things ready (2 of 6)")
	})

	test("the engine detail sits under a running engine step with a converting state", async () => {
		startStartupStep("engine")
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: converting,
				now: T0
			})
		)
		expect(html).toContain("Step 3 of 8: copying your data out.")
		expect(html).toContain(
			"Your current database is not being changed; a copy is being converted."
		)
		expect(html).toContain("<h3>Where things are</h3>")
		const li = html.slice(html.indexOf("<li>"), html.indexOf("</li>"))
		expect(li).toContain(STARTUP_STEP_LABELS.engine)
		expect(li).toContain("Step 3 of 8")
	})

	test("no engine detail without a converting state, or when the engine step is not running", async () => {
		startStartupStep("engine")
		const without = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
		expect(without).not.toContain("Step 3 of 8")
		finishStartupStep("engine")
		const done = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: converting,
				now: T0
			})
		)
		expect(done).not.toContain("Step 3 of 8")
		expect(done).not.toContain("Where things are")
	})

	test("the outer list has no heading and no 'Step' of its own", async () => {
		listStartupStep("engine")
		listStartupStep("backup")
		startStartupStep("lock")
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
		expect(html).not.toContain("Step")
		expect(html).not.toMatch(/<h[23]>/)
		expect(html).not.toContain("<ol")
		const withEngine = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: converting,
				now: T0
			})
		)
		expect(withEngine).not.toContain("Step")
	})

	test("every value is escaped", async () => {
		startStartupStep("engine")
		const html = await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: converting,
				now: T0
			})
		)
		expect(html).toContain(`<code>${ESCAPED}</code>`)
		expect(html).toContain(`<code>${ESCAPED}/db</code>`)
		expect(html).not.toContain(RAW)
	})
})

describe("the stopped page", () => {
	function stopped(
		logPlace: Parameters<typeof renderStartupStoppedPage>[0]["logPlace"]
	) {
		listStartupStep("update")
		startStartupStep("lock")
		finishStartupStep("lock")
		startStartupStep("engine")
		endStartupProgress("failed")
		return renderStartupStoppedPage({
			progress: startupProgress(),
			logPlace
		})
	}

	test("503, no Refresh, uncached", () => {
		const response = stopped({ kind: "terminal" })
		expect(response.status).toBe(503)
		expect(response.headers.get("Refresh")).toBeNull()
		expect(response.headers.get("cache-control")).toBe("no-store")
	})

	test("names the failed step, lists the steps, says nothing retries by itself", async () => {
		const html = await text(stopped({ kind: "terminal" }))
		expect(html).toContain("<title>Serene Pub — start-up stopped</title>")
		expect(html).toContain("<h1>Serene Pub could not finish starting.</h1>")
		expect(html).toContain(
			`<p><strong>${STARTUP_STEP_LABELS.engine}</strong> did not finish.</p>`
		)
		expect(html).toContain("— Stopped</span>")
		expect(html).toContain("— Not started</span>")
		expect(html).toContain(
			"<p>Serene Pub does not try again by itself.</p>"
		)
		expect(html).not.toContain("<form")
		expect(html).not.toContain("<script")
	})

	test("a file log place shows the path escaped", async () => {
		const html = await text(
			stopped({ kind: "file", path: `${RAW}/logs/server.log` })
		)
		expect(html).toContain(
			`<p>The start-up log says why: <code>${ESCAPED}/logs/server.log</code>. <strong>View Logs</strong> in the tray menu opens its folder.</p>`
		)
		expect(html).not.toContain(RAW)
	})

	test("a terminal log place says where the output went", async () => {
		const html = await text(stopped({ kind: "terminal" }))
		expect(html).toContain(
			"<p>The start-up log says why: it is the output of the terminal or service that started Serene Pub.</p>"
		)
		expect(html).not.toContain("View Logs")
	})

	test("carries no error text", async () => {
		const html = await text(stopped({ kind: "terminal" }))
		expect(html).not.toMatch(/Error|ECONN|stack|at .*:\d+:\d+/)
	})

	test("without a failed step it names none", async () => {
		const html = await text(
			renderStartupStoppedPage({
				progress: null,
				logPlace: { kind: "terminal" }
			})
		)
		expect(html).not.toContain("did not finish")
		expect(html).toContain("<h1>Serene Pub could not finish starting.</h1>")
	})
})

describe("requestsWaitDuringStartup", () => {
	test("true on Android only", () => {
		expect(
			requestsWaitDuringStartup({ SERENE_PUB_PLATFORM: "android" })
		).toBe(true)
		expect(
			requestsWaitDuringStartup({ SERENE_PUB_PLATFORM: "linux" })
		).toBe(false)
		expect(requestsWaitDuringStartup({})).toBe(false)
	})
})

describe("startupLogPlace", () => {
	test("the launcher's log file when the launcher started this process", () => {
		const place = startupLogPlace({
			SERENE_PUB_LAUNCHER_VERSION: "1.0.0"
		})
		expect(place.kind).toBe("file")
		if (place.kind === "file") {
			expect(place.path.endsWith(path.join("logs", "server.log"))).toBe(
				true
			)
			expect(path.isAbsolute(place.path)).toBe(true)
		}
	})

	test("the terminal otherwise", () => {
		expect(startupLogPlace({})).toEqual({ kind: "terminal" })
	})

	test("a launcher version of only spaces is not started from the launcher", () => {
		expect(
			startupLogPlace({ SERENE_PUB_LAUNCHER_VERSION: "   " })
		).toEqual({ kind: "terminal" })
	})
})

describe("the table check's warning under the finished engine step", () => {
	let folder: string
	let savedDataDir: string | undefined

	beforeEach(() => {
		savedDataDir = process.env.SERENE_PUB_DATA_DIR
		folder = fs.mkdtempSync(path.join(os.tmpdir(), "status-page-check-"))
		fs.mkdirSync(path.join(folder, "data"))
		process.env.SERENE_PUB_DATA_DIR = folder
		listStartupStep("engine")
		startStartupStep("engine")
		finishStartupStep("engine")
	})

	afterEach(() => {
		if (savedDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
		else process.env.SERENE_PUB_DATA_DIR = savedDataDir
		fs.rmSync(folder, { recursive: true, force: true })
	})

	function writeMeta(tableCheck: unknown): void {
		fs.writeFileSync(
			path.join(folder, "data", "meta.json"),
			JSON.stringify({ engineConversion: { tableCheck } })
		)
	}

	async function page(): Promise<string> {
		return await text(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: null,
				now: T0
			})
		)
	}

	test("one table: its name in code, the sentence in the singular, the original kept", async () => {
		writeMeta({
			checked: true,
			suspectTables: ["chat_messages"],
			uncheckedTables: 0
		})
		const html = await page()
		expect(html).toContain(
			"the index of <code>chat_messages</code> lists rows that the table's file no longer holds, so some of its rows may be missing."
		)
		expect(html).toContain("do not delete them until this has been looked at")
		expect(html).toContain("Admin › History has the details.")
	})

	test("several tables are joined a, b and c, in the plural", async () => {
		writeMeta({
			checked: true,
			suspectTables: ["a", "b", "c"],
			uncheckedTables: 0
		})
		const html = await page()
		expect(html).toContain(
			"the indexes of <code>a</code>, <code>b</code> and <code>c</code> list rows that the tables' files no longer hold, so some of their rows may be missing."
		)
	})

	test("a table name is escaped", async () => {
		writeMeta({
			checked: true,
			suspectTables: ["<b>&x"],
			uncheckedTables: 0
		})
		const html = await page()
		expect(html).toContain("<code>&lt;b&gt;&amp;x</code>")
		expect(html).not.toContain("<code><b>")
	})

	test("no suspect table, no record, a broken meta.json or an unfinished step: no warning, the page still renders", async () => {
		writeMeta({ checked: true, suspectTables: [], uncheckedTables: 0 })
		expect(await page()).not.toContain("may be missing")
		fs.rmSync(path.join(folder, "data", "meta.json"))
		expect(await page()).not.toContain("may be missing")
		fs.writeFileSync(path.join(folder, "data", "meta.json"), "{not json")
		const html = await page()
		expect(html).not.toContain("may be missing")
		expect(html).toContain("<h1>Serene Pub is starting.</h1>")
		writeMeta({
			checked: true,
			suspectTables: ["x"],
			uncheckedTables: 0
		})
		endStartupProgress("ok")
		beginStartupProgress()
		listStartupStep("engine")
		startStartupStep("engine")
		expect(await page()).not.toContain("may be missing")
	})
})
