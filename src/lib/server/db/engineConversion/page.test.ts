/**
 * The engine boot pages: status, headers, escaping, which pages name the dev
 * switch, the progress page's steps, and where the one form is. No database.
 */
import { describe, expect, test } from "vitest"
import {
	describeEngineBootState,
	ENGINE_TRY_AGAIN_PATH,
	renderEngineBootPage,
	renderEngineConvertingDetail
} from "./page"
import type { EngineBootState, EngineConvertingState } from "./state"

const RAW = `/data/<b>&"'`
const ESCAPED = "/data/&lt;b&gt;&amp;&quot;&#39;"
const paths = { dataDir: RAW, dbPath: `${RAW}/db` }

const engine = { what: "engine", found: "16", running: 18 } as const
const unfinished = { what: "unfinished", stage: "swap" } as const
const unfinishedEarly = { what: "unfinished", stage: "restore" } as const

const converting = (
	over: Partial<EngineConvertingState> = {}
): EngineConvertingState => ({
	kind: "converting",
	stage: "export",
	...paths,
	archive: `${RAW}/archive.tgz`,
	keptAs: `${RAW}/kept`,
	lowMemory: false,
	startedAt: "2026-11-23T00:00:00.000Z",
	...over
})

const failedState: EngineBootState = {
	kind: "failed",
	stage: "restore",
	reason: "out of <disk>",
	...paths
}

const cases: {
	name: string
	state: Exclude<EngineBootState, EngineConvertingState>
	h1: string
	switch: boolean
	form: boolean
}[] = [
	{
		name: "A latched engine",
		state: { kind: "latched", cause: engine, ...paths },
		h1: "This data folder was made by a different database engine.",
		switch: true,
		form: false
	},
	{
		name: "B latched unfinished",
		state: { kind: "latched", cause: unfinished, ...paths },
		h1: "A database engine conversion in this data folder did not finish.",
		switch: true,
		form: false
	},
	{
		name: "C failed",
		state: failedState,
		h1: "The database engine conversion stopped.",
		switch: false,
		form: true
	}
]

describe.each(cases)("$name", (c) => {
	test("503, HTML, uncached", () => {
		const response = renderEngineBootPage(c.state)
		expect(response.status).toBe(503)
		expect(response.headers.get("content-type")).toContain("text/html")
		expect(response.headers.get("cache-control")).toBe("no-store")
	})

	test("says its headline and escapes the paths", async () => {
		const html = await renderEngineBootPage(c.state).text()
		expect(html).toContain(c.h1)
		expect(html).toContain(`<code>${ESCAPED}</code>`)
		expect(html).toContain(`<code>${ESCAPED}/db</code>`)
		expect(html).not.toContain(RAW)
		expect(html).toContain(
			"docs/troubleshooting.md#the-database-engine-doesnt-match"
		)
	})

	test("names the dev switch only where it applies", async () => {
		const html = await renderEngineBootPage(c.state).text()
		expect(html.includes("SERENE_PUB_DEV_ENGINE_CONVERSION=1")).toBe(
			c.switch
		)
	})

	test("has no script, and a form only on the failed page", async () => {
		const html = await renderEngineBootPage(c.state).text()
		expect(html).not.toContain("<script")
		expect(html.includes("<form")).toBe(c.form)
	})
})

describe("C failed", () => {
	test("shows the reason escaped and the Try again form", async () => {
		const html = await renderEngineBootPage(failedState).text()
		expect(html).toContain("<strong>restore</strong>")
		expect(html).toContain("out of &lt;disk&gt;")
		expect(html).toContain("<h2>What to do next</h2>")
		expect(html).toContain(
			"Try again starts the conversion again. Your database stays exactly as it is until a conversion has finished and been checked."
		)
		expect(html).toContain(
			`<form method="post" action="/recovery/engine-conversion"><button class="primary" type="submit">Try again</button></form>`
		)
		expect(ENGINE_TRY_AGAIN_PATH).toBe("/recovery/engine-conversion")
	})

	test("a reason that is already a sentence ends in one full stop", async () => {
		const state = { ...failedState, reason: "Serene Pub was stopped while this step was running." }
		const html = await renderEngineBootPage(state).text()
		expect(html).toContain("step: Serene Pub was stopped while this step was running.</p>")
		expect(describeEngineBootState(state)).not.toContain("running..")
	})

	test("the console names the stage and reason", () => {
		const text = describeEngineBootState(failedState)
		expect(text).toContain("restore")
		expect(text).toContain("out of <disk>")
	})
})

describe("D converting", () => {
	const steps: [EngineConvertingState["stage"], string][] = [
		["preflight", "Step 1 of 8: checking there is room to work."],
		["copy", "Step 2 of 8: copying the database to work on."],
		["export", "Step 3 of 8: copying your data out."],
		["schema", "Step 4 of 8: writing down how the database is laid out."],
		["restore", "Step 5 of 8: loading your data into the new engine."],
		["verify", "Step 6 of 8: checking the copy against the original."],
		["seal", "Step 7 of 8: saving the converted copy to disk."],
		["archive", "Step 8 of 8: writing a backup in the old format."],
		["swap", "Finishing: putting the converted database in place."]
	]

	test.each(steps)("stage %s says %s", (stage, line) => {
		const html = renderEngineConvertingDetail(converting({ stage }))
		expect(html).toContain(line)
		const text = describeEngineBootState(converting({ stage }))
		expect(text).toContain(line)
		if (stage === "swap") expect(html).not.toContain("Step ")
	})

	test("a bar and its sentence while row data loads", () => {
		const state = converting({
			stage: "restore",
			progress: { phase: "data", done: 61, total: 100 }
		})
		const html = renderEngineConvertingDetail(state)
		expect(html).toContain('<progress max="100" value="61"')
		expect(html).toContain("Loading your data: 61%.")
		expect(describeEngineBootState(state)).toContain(
			"Step 5 of 8: loading your data into the new engine. Loading your data: 61%."
		)
	})

	test("the statement count while indexes are built", () => {
		const html = renderEngineConvertingDetail(
			converting({
				stage: "restore",
				progress: { phase: "statements", done: 40, total: 212 }
			})
		)
		expect(html).toContain('<progress max="100" value="18"')
		expect(html).toContain("Building indexes: 40 of 212.")
	})

	test("no bar for a stage that reports nothing, or an empty total", () => {
		expect(renderEngineConvertingDetail(converting())).not.toContain(
			"<progress"
		)
		expect(
			renderEngineConvertingDetail(
				converting({ progress: { phase: "data", done: 0, total: 0 } })
			)
		).not.toContain("<progress")
	})

	test("the hard-drive sentence is always shown", () => {
		expect(renderEngineConvertingDetail(converting())).toContain(
			"This can take a long time on a hard drive. Restarting starts the conversion over."
		)
	})

	test("the calm line, with no page chrome of its own", () => {
		const html = renderEngineConvertingDetail(converting())
		expect(html).toContain(
			"<strong>Your current database is not being changed; a copy is being converted.</strong>"
		)
		expect(html).toContain("<h3>Where things are</h3>")
		expect(html).toContain("docs/troubleshooting.md")
		expect(html).not.toContain("<title>")
		expect(html).not.toContain("<h1>")
		expect(html).not.toContain("refreshes by itself")
	})

	test("no page carries Refresh", () => {
		for (const c of cases) {
			expect(
				renderEngineBootPage(c.state).headers.get("Refresh")
			).toBeNull()
		}
	})

	test("the low-memory sentence appears only when lowMemory", async () => {
		const sentence =
			"This machine has little memory for this; it may take long or stop. Nothing is changed if it stops."
		const low = renderEngineConvertingDetail(
			converting({ lowMemory: true })
		)
		const ok = renderEngineConvertingDetail(converting())
		expect(low).toContain(sentence)
		expect(ok).not.toContain("little memory")
		expect(
			describeEngineBootState(converting({ lowMemory: true }))
		).toContain(sentence)
	})

	test("the four places are shown and escaped", async () => {
		const html = renderEngineConvertingDetail(converting())
		expect(html).toContain("<dt>Data folder</dt>")
		expect(html).toContain("<dt>Database</dt>")
		expect(html).toContain(`<dt>Original, kept afterwards as</dt>`)
		expect(html).toContain(`<dd><code>${ESCAPED}/kept</code></dd>`)
		expect(html).toContain("<dt>Backup in the old format</dt>")
		expect(html).toContain(`<dd><code>${ESCAPED}/archive.tgz</code></dd>`)
		expect(html).not.toContain(RAW)
	})

	test("the console names the headline, the calm line and the four places", () => {
		const text = describeEngineBootState(converting())
		expect(text.startsWith("[db] Serene Pub is moving your pub")).toBe(true)
		expect(text).toContain(
			"Your current database is not being changed; a copy is being converted."
		)
		expect(text).toContain(`${RAW}/kept`)
		expect(text).toContain(`${RAW}/archive.tgz`)
		expect(text).toContain("docs/troubleshooting.md")
	})
})

describe("the latch's next step", () => {
	const line = (
		cause: typeof engine | typeof unfinished | typeof unfinishedEarly
	) => renderEngineBootPage({ kind: "latched", cause, ...paths }).text()

	test("an interrupted swap says finish it", async () => {
		expect(await line(unfinished)).toContain(
			"To let this development server finish it,"
		)
	})

	test("an earlier stage says deal with it; an old engine says convert it", async () => {
		expect(await line(unfinishedEarly)).toContain(
			"To let this development server deal with it,"
		)
		expect(await line(engine)).toContain(
			"To let this development server convert it,"
		)
	})
})

describe("describeEngineBootState", () => {
	test("A names the switch and both paths", () => {
		const text = describeEngineBootState(cases[0].state)
		expect(text.startsWith("[db] ")).toBe(true)
		expect(text).toContain("SERENE_PUB_DEV_ENGINE_CONVERSION=1")
		expect(text).toContain(RAW)
		expect(text).toContain(`${RAW}/db`)
		expect(text).toContain("Postgres 16")
	})
})
