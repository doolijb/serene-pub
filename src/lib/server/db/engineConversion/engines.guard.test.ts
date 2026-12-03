import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import {
	engine18CreateOptions,
	engine18OpenOptions,
	resolveEngineEntry,
	resolvePageinspectBundle
} from "./engines"
import { PGlite as PGlite18 } from "@electric-sql/pglite"

const ROOT = path.resolve(
	path.dirname(fileURLToPath(import.meta.url)),
	"../../../../.."
)
const THIS_FILE = fileURLToPath(import.meta.url)

describe("engine18OpenOptions", () => {
	it("drops -F, adds open_datasync, keeps the other defaults in order", () => {
		const { startParams } = engine18OpenOptions()
		expect(startParams).toBeDefined()
		expect(startParams).not.toContain("-F")
		const joined = (startParams ?? []).join(" ")
		expect(joined).toContain("-c wal_sync_method=open_datasync")
		const kept = PGlite18.defaultStartParams.filter((x) => x !== "-F")
		expect((startParams ?? []).slice(0, kept.length)).toEqual(kept)
		expect((startParams ?? []).slice(kept.length)).toEqual([
			"-c",
			"wal_sync_method=open_datasync"
		])
	})

	it("merges extra options and refuses extra startParams", () => {
		const o = engine18OpenOptions({ postgresqlconf: "max_wal_size = 64MB" })
		expect(o.postgresqlconf).toBe("max_wal_size = 64MB")
		expect(o.startParams).toBeDefined()
		expect(() => engine18OpenOptions({ startParams: ["-F"] })).toThrow()
	})

	it("creates with the WAL cap and the same start flags", () => {
		const o = engine18CreateOptions()
		expect(o.postgresqlconf).toBe(
			"max_wal_size = 64MB\nmin_wal_size = 32MB"
		)
		expect(o.startParams).toEqual(engine18OpenOptions().startParams)
	})

	it("bulkLoad keeps the WAL cap and the shipped start flags", () => {
		const o = engine18CreateOptions({ bulkLoad: true })
		expect(o.postgresqlconf).toBe(
			engine18CreateOptions().postgresqlconf
		)
		expect(o.startParams).toEqual(PGlite18.defaultStartParams)
		expect(JSON.parse(JSON.stringify(o))).toEqual(o)
	})

	it("round-trips through JSON", () => {
		const o = engine18OpenOptions({ postgresqlconf: "x = 1" })
		expect(JSON.parse(JSON.stringify(o))).toEqual(o)
	})
})

describe("resolveEngineEntry", () => {
	it.each([
		["engine16", "node_modules/pglite-pg16/"],
		["tools16", "node_modules/pglite-tools-pg16/"],
		["engine18", "node_modules/@electric-sql/pglite/"]
	] as const)(
		"%s resolves to a file URL inside its package",
		(which, dir) => {
			const url = resolveEngineEntry(which)
			expect(url.startsWith("file:")).toBe(true)
			expect(url).toContain(dir)
		}
	)
})

/** Text from just after the opening parenthesis at `open` to its matching close. */
function callArguments(text: string, open: number): string {
	let depth = 0
	let quote: string | null = null
	for (let i = open; i < text.length; i++) {
		const c = text[i]
		if (quote) {
			if (c === "\\") i++
			else if (c === quote) quote = null
			continue
		}
		if (c === '"' || c === "'" || c === "`") quote = c
		else if (c === "(") depth++
		else if (c === ")" && --depth === 0) return text.slice(open + 1, i)
	}
	return text.slice(open + 1)
}

/**
 * Files that may open the engine with its shipped flags or by hand: tests, the
 * test database helpers, the helper itself, and the 0.5.3 fixture builder (it
 * builds the fixture from a 0.5.3 bundle's own engine).
 */
function isExempt(rel: string): boolean {
	return (
		rel.endsWith(".test.ts") ||
		rel.endsWith("src/lib/server/utils/testDb.ts") ||
		rel.endsWith("scripts/testDbTemplate.ts") ||
		rel.endsWith("engineConversion/engines.ts") ||
		rel.endsWith("scripts/fixtures/populate-0.5.3.ts")
	)
}

/** Violations of the rules: every open of the 18 engine goes through `engine18OpenOptions` or `engine18CreateOptions`, and no `drizzle(` takes a path. */
function scanEngineOpens(relPath: string, text: string): string[] {
	const rel = relPath.split(path.sep).join("/")
	const isChild =
		rel.endsWith("engineConversion/children/restore.mjs") ||
		rel.endsWith("engineConversion/children/probe.mjs")
	const out: string[] = []
	if (isExempt(rel)) return out
	const drizzleRe = /\bdrizzle\s*\(/g
	let d: RegExpExecArray | null
	const code = text
		.split("\n")
		.filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
		.join("\n")
	while ((d = drizzleRe.exec(code))) {
		const first = callArguments(code, d.index + d[0].length - 1)
			.split(",")[0]
			.trim()
			.replace(/\s+as\s+[\w.]+$/, "")
		// A client handle (`drizzle(client)`) or options (`drizzle({ client })`)
		// pass; a string, or a name that reads as a path, is an open by path.
		if (
			!first.startsWith("{") &&
			(/^["'`]/.test(first) || /(?:path|dir|url)$/i.test(first))
		)
			out.push(
				`${rel}: drizzle( is given a path or a string, not { client }`
			)
	}
	const opens16Helper =
		rel.endsWith("engineConversion/children/export.mjs") ||
		rel.endsWith("engineConversion/children/schema.mjs") ||
		rel.endsWith("engineConversion/children/common.mjs")
	if (!opens16Helper && text.includes("openEngine16(")) {
		out.push(
			`${rel}: openEngine16 is called outside export.mjs and schema.mjs`
		)
	}
	if (
		/@electric-sql\/pglite["']/.test(text) ||
		text.includes('resolveEngineEntry("engine18")') ||
		isChild
	) {
		const isRecovery = rel.endsWith("src/lib/server/db/recovery.ts")
		const re = /(?:new\s+PGlite(?:18)?\s*\(|PGlite(?:18)?\.create\s*\()/g
		let m: RegExpExecArray | null
		while ((m = re.exec(code))) {
			const args = callArguments(code, m.index + m[0].length - 1)
			const ok =
				args.includes("engine18OpenOptions(") ||
				args.includes("engine18CreateOptions(") ||
				(isChild && args.includes("job.openOptions")) ||
				(isRecovery &&
					args.includes("...openOptions") &&
					text.includes("openOptions: engine18OpenOptions("))
			if (!ok)
				out.push(
					`${rel}: ${m[0].trim()} does not use engine18OpenOptions or engine18CreateOptions`
				)
		}
	}
	if (rel.endsWith("engineConversion/stages.ts")) {
		const re = /openOptions:/g
		let m: RegExpExecArray | null
		while ((m = re.exec(text))) {
			const after = text.slice(m.index + m[0].length).trimStart()
			if (
				!after.startsWith("engine18OpenOptions(") &&
				!after.startsWith("engine18CreateOptions(")
			) {
				out.push(
					`${rel}: a job's openOptions is not built by engine18OpenOptions or engine18CreateOptions`
				)
			}
		}
	}
	return out
}

function walk(dir: string, into: string[]) {
	if (!fs.existsSync(dir)) return
	for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
		if (e.name === "node_modules") continue
		const p = path.join(dir, e.name)
		if (e.isDirectory()) walk(p, into)
		else if (/\.(ts|js|mjs)$/.test(e.name)) into.push(p)
	}
}

describe("scanEngineOpens", () => {
	it("flags a bad open of the 18 engine", () => {
		const bad = `import { PGlite } from "@electric-sql/pglite"\nconst db = new PGlite(dir)\n`
		expect(scanEngineOpens("src/lib/server/x.ts", bad)).toHaveLength(1)
		const bad2 = `import { PGlite } from "@electric-sql/pglite"\nconst db = await PGlite.create(dir, { startParams: [] })\n`
		expect(scanEngineOpens("src/lib/server/x.ts", bad2)).toHaveLength(1)
		expect(scanEngineOpens("scripts/x.ts", bad)).toHaveLength(1)
	})

	it("passes a good open, including nested parentheses", () => {
		const good = `import { PGlite as PGlite18 } from "@electric-sql/pglite"\nconst db = new PGlite18(dir, engine18OpenOptions({ a: f(1) }))\n`
		expect(scanEngineOpens("src/lib/server/x.ts", good)).toEqual([])
		const create = `import { PGlite } from "@electric-sql/pglite"\nconst db = new PGlite(dir, engine18CreateOptions())\n`
		expect(scanEngineOpens("src/lib/server/x.ts", create)).toEqual([])
	})

	it("ignores a file of the 16 engine", () => {
		const old = `import { PGlite } from "pglite-pg16"\nconst db = new PGlite(dir)\n`
		expect(scanEngineOpens("src/lib/server/x.ts", old)).toEqual([])
	})

	it("flags drizzle( on a path and passes drizzle({ client })", () => {
		const imp = `import { PGlite } from "@electric-sql/pglite"\n`
		expect(
			scanEngineOpens(
				"src/lib/server/x.ts",
				`${imp}drizzle(dir, { schema })`
			)
		).toHaveLength(1)
		expect(
			scanEngineOpens("scripts/x.ts", `drizzle("memory://")`)
		).toHaveLength(1)
		expect(
			scanEngineOpens(
				"src/lib/server/x.ts",
				`drizzle({ client: new PGlite(d, engine18OpenOptions()), schema })`
			)
		).toEqual([])
		expect(
			scanEngineOpens(
				"scripts/x.ts",
				"drizzle(client)\ndrizzle(pg as never)\n"
			)
		).toEqual([])
		expect(
			scanEngineOpens("scripts/x.ts", "drizzle(dbConfig.dbPath)\n")
		).toHaveLength(1)
	})

	it("does not read an open of the 18 engine in a comment", () => {
		const doc = `import { PGlite } from "@electric-sql/pglite"\n * \`PGlite.create({ loadDataDir })\` accepts a blob\n`
		expect(scanEngineOpens("src/lib/server/x.ts", doc)).toEqual([])
	})

	it("does not read drizzle( in a comment", () => {
		const commented = "// call drizzle(dir) never\n * drizzle(dir)\n"
		expect(scanEngineOpens("src/lib/server/x.ts", commented)).toEqual([])
	})

	it("exempts tests, the test database helpers, engines.ts and the 0.5.3 fixture builder", () => {
		const bad = `import { PGlite } from "@electric-sql/pglite"\nnew PGlite(dir)\ndrizzle(dir)\n`
		for (const rel of [
			"src/lib/server/x.test.ts",
			"src/lib/server/utils/testDb.ts",
			"scripts/testDbTemplate.ts",
			"src/lib/server/db/engineConversion/engines.ts",
			"scripts/fixtures/populate-0.5.3.ts"
		])
			expect(scanEngineOpens(rel, bad)).toEqual([])
	})

	it("accepts ...openOptions in recovery.ts only when the parent passes the helper's options", () => {
		const rel = "src/lib/server/db/recovery.ts"
		const child = `import { PGlite } from "@electric-sql/pglite"\nconst b = await PGlite.create(dir, { ...openOptions })\nconst a = new PGlite(dir, { ...openOptions })\n`
		expect(scanEngineOpens(rel, child)).toHaveLength(2)
		expect(
			scanEngineOpens(
				rel,
				`${child}const w = { openOptions: engine18OpenOptions() }\n`
			)
		).toEqual([])
		expect(
			scanEngineOpens(
				"src/lib/server/x.ts",
				`${child}const w = { openOptions: engine18OpenOptions() }\n`
			).length
		).toBeGreaterThan(0)
	})

	it("treats the two children as 18-engine files and accepts job.openOptions", () => {
		const child = "const pg = new PGlite(job.target, job.openOptions)\n"
		const bad = "const pg = new PGlite(job.target)\n"
		const rel = "src/lib/server/db/engineConversion/children/restore.mjs"
		expect(scanEngineOpens(rel, child)).toEqual([])
		expect(scanEngineOpens(rel, bad)).toHaveLength(1)
		expect(
			scanEngineOpens(
				"src/lib/server/db/engineConversion/children/export.mjs",
				bad
			)
		).toEqual([])
	})

	it("treats a dynamic import of the 18 engine as an 18-engine file", () => {
		const bad = `const mod = await import(resolveEngineEntry("engine18"))\nconst db = new PGlite(dir)\n`
		const good = `const mod = await import(resolveEngineEntry("engine18"))\nconst db = new PGlite(dir, engine18OpenOptions())\n`
		expect(scanEngineOpens("src/lib/server/x.ts", bad)).toHaveLength(1)
		expect(scanEngineOpens("src/lib/server/x.ts", good)).toEqual([])
	})

	it("allows openEngine16( only in export.mjs, schema.mjs and common.mjs", () => {
		const call = "pg = await openEngine16(job.entry, job.dataDir)\n"
		const dir = "src/lib/server/db/engineConversion/children/"
		expect(scanEngineOpens(`${dir}export.mjs`, call)).toEqual([])
		expect(scanEngineOpens(`${dir}schema.mjs`, call)).toEqual([])
		expect(
			scanEngineOpens(
				`${dir}common.mjs`,
				"export async function openEngine16(entry) {}\n"
			)
		).toEqual([])
		expect(scanEngineOpens(`${dir}restore.mjs`, call)).toHaveLength(1)
		expect(scanEngineOpens("src/lib/server/x.ts", call)).toHaveLength(1)
	})

	it("requires engine18OpenOptions after openOptions: in stages.ts", () => {
		const rel = "src/lib/server/db/engineConversion/stages.ts"
		expect(
			scanEngineOpens(
				rel,
				"const job = { openOptions: engine18OpenOptions({}) }"
			)
		).toEqual([])
		expect(
			scanEngineOpens(
				rel,
				"const job = { openOptions: { startParams: [] } }"
			)
		).toHaveLength(1)
	})
})

describe("the guard", () => {
	it("no open of the 18 engine under src/lib/server or scripts bypasses engine18OpenOptions", () => {
		const files: string[] = []
		walk(path.join(ROOT, "src/lib/server"), files)
		walk(path.join(ROOT, "scripts"), files)
		const violations: string[] = []
		for (const f of files) {
			if (f === THIS_FILE) continue
			violations.push(
				...scanEngineOpens(
					path.relative(ROOT, f),
					fs.readFileSync(f, "utf8")
				)
			)
		}
		expect(violations).toEqual([])
	})
})

describe("resolvePageinspectBundle", () => {
	it("is a file: URL of a file that exists, beside the 16 engine's entry", () => {
		const url = resolvePageinspectBundle()
		expect(url).not.toBeNull()
		expect(url!.startsWith("file:")).toBe(true)
		const file = fileURLToPath(url!)
		expect(fs.existsSync(file)).toBe(true)
		expect(path.basename(file)).toBe("pageinspect.tar.gz")
		expect(path.dirname(file)).toBe(
			path.dirname(fileURLToPath(resolveEngineEntry("engine16")))
		)
	})
})
