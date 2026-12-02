/**
 * The old tools' `pgDump` finds its wasm file under an install path that
 * needs URL escaping. Every macOS install has one (`Serene Pub.app`), and so
 * has any folder a person named with a space; on Linux CI nothing does, which
 * is how the schema stage passed there and failed on macOS and Windows.
 */
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { createRequire } from "node:module"
import { pathToFileURL } from "node:url"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { resolveEngineEntry } from "./engines"

const require = createRequire(import.meta.url)
// The stage helpers are a plain module the Workers run as text: loaded by URL,
// so the typecheck does not take it for part of the program.
const COMMON_URL = new URL("./children/common.mjs", import.meta.url).href
type Engine = {
	exec(sql: string): Promise<unknown>
	dumpDataDir(compression: string): Promise<Blob>
	close(): Promise<void>
}
let importPgDump: (
	entry: string
) => Promise<(o: { pg: Engine; args: string[] }) => Promise<Blob>>
let openEngine16: (entry: string, ...args: unknown[]) => Promise<Engine>
let dir: string
let spacedEntry: string

beforeAll(async () => {
	;({ importPgDump, openEngine16 } = await import(
		/* @vite-ignore */ COMMON_URL
	))
	const real = require.resolve("pglite-tools-pg16/pg_dump")
	dir = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg dump "))
	for (const name of ["pg_dump.cjs", "pg_dump.wasm"])
		fs.copyFileSync(path.join(path.dirname(real), name), path.join(dir, name))
	spacedEntry = pathToFileURL(path.join(dir, "pg_dump.cjs")).href
})
afterAll(() => {
	fs.rmSync(dir, { recursive: true, force: true })
})

describe("importPgDump", () => {
	test("the folder really needs escaping, and the tools alone cannot read their wasm there", async () => {
		expect(spacedEntry).toContain("%20")
		const pg = await openEngine16(resolveEngineEntry("engine16"))
		try {
			const { pgDump } = await import(/* @vite-ignore */ spacedEntry)
			// The read of the wasm file is what fails: the path still has `%20`.
			await expect(
				pgDump({ pg, args: ["--section=pre-data"] })
			).rejects.toThrow(/ENOENT/)
		} finally {
			await pg.close()
		}
	}, 120_000)

	test("it dumps from a folder with a space in its name, and leaves readFile as it found it", async () => {
		const before = fs.promises.readFile
		// The tools dump a clone loaded from a data-folder archive, as the
		// schema stage does; an instance opened any other way is not what
		// they were built against.
		const entry = resolveEngineEntry("engine16")
		const source = await openEngine16(entry)
		await source.exec("create table t (id int primary key, name text)")
		const archive = await source.dumpDataDir("none")
		await source.close()
		const pg = await openEngine16(entry, { loadDataDir: archive })
		try {
			const pgDump = await importPgDump(spacedEntry)
			const file = await pgDump({ pg, args: ["--section=pre-data"] })
			const sql = Buffer.from(await file.arrayBuffer()).toString("utf8")
			expect(sql).toContain("CREATE TABLE public.t")
		} finally {
			await pg.close()
		}
		expect(fs.promises.readFile).toBe(before)
	}, 120_000)
})
