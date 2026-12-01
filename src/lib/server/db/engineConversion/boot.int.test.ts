import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { placePg16Small } from "../../../../../scripts/fixtures/populate-pg16"
import { BACKUP_META_SUFFIX, inspectArchive } from "../recovery"
import {
	convertAtBoot,
	planBootConversion,
	recordInterruptedAttempt,
	type BootConversionPaths
} from "./boot"
import type { EngineConversionStage } from "./run"
import type { EngineConversionRecord } from "./state"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 300_000 })

const projectRoot = fileURLToPath(new URL("../../../../..", import.meta.url))

let root: string
let small16: string
let caseNo = 0

beforeAll(async () => {
	root = fs.mkdtempSync(
		path.join(os.tmpdir(), "serene-pub-vitest-pg4b-boot-")
	)
	small16 = path.join(root, "small16")
	await placePg16Small(small16)
})
afterAll(() => {
	if (root) fs.rmSync(root, { recursive: true, force: true })
})

function hashes(dir: string): Record<string, string> {
	const out: Record<string, string> = {}
	const walk = (d: string) => {
		for (const e of fs.readdirSync(d, { withFileTypes: true })) {
			const p = path.join(d, e.name)
			if (e.isDirectory()) walk(p)
			else if (e.isFile())
				out[path.relative(dir, p)] = createHash("sha256")
					.update(fs.readFileSync(p))
					.digest("hex")
		}
	}
	walk(dir)
	return out
}

const META = { version: "0.6.0", cryptoSecretKey: "test-not-a-secret" }

function newCase() {
	const dataDir = path.join(root, `case${++caseNo}`)
	fs.mkdirSync(dataDir, { recursive: true })
	const paths: BootConversionPaths = {
		dataDir,
		dbPath: path.join(dataDir, "serene-pub.db"),
		metaPath: path.join(dataDir, "meta.json"),
		backupsDir: path.join(dataDir, "backups")
	}
	fs.cpSync(small16, paths.dbPath, { recursive: true })
	fs.writeFileSync(paths.metaPath, JSON.stringify(META))
	return { paths, original: hashes(paths.dbPath) }
}

const readRecord = (paths: BootConversionPaths): EngineConversionRecord =>
	JSON.parse(fs.readFileSync(paths.metaPath, "utf8")).engineConversion

const pgVersion = (dir: string) =>
	fs.readFileSync(path.join(dir, "PG_VERSION"), "utf8").trim()

const workingFolders = (dataDir: string) =>
	fs
		.readdirSync(dataDir)
		.filter((n) => n.startsWith("serene-pub.db.converting-"))

const STAGES: EngineConversionStage[] = [
	"preflight",
	"copy",
	"export",
	"schema",
	"restore",
	"verify",
	"seal",
	"archive"
]

describe("convertAtBoot", () => {
	it("converts, swaps, keeps the original and records done", async () => {
		const { paths, original } = newCase()
		const plan = planBootConversion(paths, { dataVersion: "0.6.0" })
		const seen: string[] = []
		const out = await convertAtBoot({
			paths,
			plan,
			appVersion: "0.6.0",
			archiveMeta: { ...META },
			onStage: (s) => seen.push(s)
		})
		expect(out).toEqual({
			ok: true,
			keptAs: plan.keptAs,
			archive: plan.archiveTo
		})
		expect(seen).toEqual([...STAGES, "swap"])
		expect(pgVersion(paths.dbPath)).toBe("18")
		expect(pgVersion(plan.keptAs)).toBe("16")
		expect(hashes(plan.keptAs)).toEqual(original)
		expect(fs.existsSync(plan.archiveTo)).toBe(true)
		expect(fs.existsSync(plan.archiveTo + BACKUP_META_SUFFIX)).toBe(true)
		expect(await inspectArchive(plan.archiveTo)).toMatchObject({ ok: true })
		const record = readRecord(paths)
		expect(record.stage).toBe("done")
		expect(record.finishedAt).toBeTruthy()
		expect(record.failure).toBeNull()
		expect(record.keptAs).toBe(path.basename(plan.keptAs))
		expect(record.archive).toBe(path.basename(plan.archiveTo))
		expect(workingFolders(paths.dataDir)).toEqual([])
		const meta = JSON.parse(fs.readFileSync(paths.metaPath, "utf8"))
		expect(meta.cryptoSecretKey).toBe(META.cryptoSecretKey)
	})

	it("a SIGTERM while the export stage runs records a failure with the true reason", async () => {
		const noop = () => {}
		process.on("SIGTERM", noop)
		const listeners = process.listenerCount("SIGTERM")
		try {
			const { paths, original } = newCase()
			const plan = planBootConversion(paths, { dataVersion: "0.6.0" })
			let inExport = false
			const run = convertAtBoot({
				paths,
				plan,
				appVersion: "0.6.0",
				archiveMeta: { ...META },
				onStage: (s) => {
					if (s === "export") inExport = true
				}
			})
			const started = Date.now()
			for (;;) {
				if (Date.now() - started > 120_000)
					throw new Error("no first page")
				const folder = workingFolders(paths.dataDir)[0]
				const data = folder
					? path.join(paths.dataDir, folder, "export", "data")
					: null
				if (
					inExport &&
					data &&
					fs.existsSync(data) &&
					fs.readdirSync(data).some((f) => f.endsWith(".copy"))
				)
					break
				await new Promise((r) => setTimeout(r, 10))
			}
			process.emit("SIGTERM")
			const out = await run
			const stopped =
				"Serene Pub was stopped while this step was running."
			expect(out.ok).toBe(false)
			if (out.ok === false) expect(out.reason).toBe(stopped)
			const record = readRecord(paths)
			expect(record.failure?.stage).toBe("export")
			expect(record.failure?.reason).toBe(stopped)
			expect(hashes(paths.dbPath)).toEqual(original)
			expect(workingFolders(paths.dataDir)).toEqual([])
			expect(fs.readdirSync(paths.backupsDir)).toEqual([])
		} finally {
			process.off("SIGTERM", noop)
		}
		expect(process.listenerCount("SIGTERM")).toBe(listeners - 1)
	})

	const POINTS: Array<[string, string]> = [
		["export:page", "export"],
		["schema:dump", "schema"],
		["restore:data", "restore"],
		["probe:open", "verify"],
		["archive:write", "archive"]
	]
	const FAILURES: Array<[string, string]> = [
		...STAGES.map((s): [string, string] => [s, s]),
		...POINTS
	]

	it.each(FAILURES)(
		"failAt %s leaves the original untouched and records the failure at %s",
		async (failAt, stage) => {
			const { paths, original } = newCase()
			const plan = planBootConversion(paths, { dataVersion: "0.6.0" })
			const out = await convertAtBoot({
				paths,
				plan,
				appVersion: "0.6.0",
				archiveMeta: { ...META },
				failAt: failAt as never
			})
			expect(out.ok).toBe(false)
			expect(hashes(paths.dbPath)).toEqual(original)
			expect(workingFolders(paths.dataDir)).toEqual([])
			expect(fs.readdirSync(paths.backupsDir)).toEqual([])
			expect(fs.existsSync(plan.keptAs)).toBe(false)
			const record = readRecord(paths)
			expect(record.failure?.stage).toBe(stage)
			const reason = record.failure!.reason
			expect(reason.length).toBeGreaterThan(0)
			expect(reason).not.toMatch(/\n|[\\/]|\.(?:ts|js|mjs):\d+/)
			expect(reason).not.toContain(root)
			if (out.ok === false) expect(out.reason).toBe(reason)
		}
	)
})

/** Registers `?raw` imports as Vite does, so the converter's stage scripts load under tsx. */
const LOADER_HOOKS = `import fs from "node:fs"
import { fileURLToPath } from "node:url"
export async function load(url, context, next) {
	if (url.includes("?raw")) {
		const file = fileURLToPath(url.split("?")[0])
		return {
			format: "module",
			shortCircuit: true,
			source: "export default " + JSON.stringify(fs.readFileSync(file, "utf8"))
		}
	}
	return next(url, context)
}
`
const LOADER_REGISTER = `import { register } from "node:module"
register("./hooks.mjs", import.meta.url)
`

function runnerSource() {
	const boot = pathToFileURL(
		path.join(projectRoot, "src/lib/server/db/engineConversion/boot.ts")
	).href
	return `import { convertAtBoot } from ${JSON.stringify(boot)}
const args = JSON.parse(process.argv[2])
await convertAtBoot({
	...args,
	onStage: (stage) => process.stdout.write("stage:" + stage + "\\n")
})
process.stdout.write("finished\\n")
`
}

const groupAlive = (pid: number) => {
	try {
		process.kill(-pid, 0)
		return true
	} catch {
		return false
	}
}

describe("a process that dies mid-stage", () => {
	it("leaves a record the next boot turns into a plain failure, with everything of the attempt removed", async () => {
		const { paths, original } = newCase()
		const plan = planBootConversion(paths, { dataVersion: "0.6.0" })
		const dir = path.join(root, "runner")
		fs.mkdirSync(dir)
		fs.writeFileSync(path.join(dir, "hooks.mjs"), LOADER_HOOKS)
		fs.writeFileSync(path.join(dir, "register.mjs"), LOADER_REGISTER)
		fs.writeFileSync(path.join(dir, "runner.mts"), runnerSource())

		const child = spawn(
			process.execPath,
			[
				"--import",
				"tsx",
				"--import",
				pathToFileURL(path.join(dir, "register.mjs")).href,
				path.join(dir, "runner.mts"),
				JSON.stringify({
					paths,
					plan,
					appVersion: "0.6.0",
					archiveMeta: { ...META }
				})
			],
			{
				cwd: projectRoot,
				detached: true,
				stdio: ["ignore", "pipe", "pipe"],
				env: {
					...process.env,
					SERENE_PUB_DATA_DIR: root,
					CI: "",
					TSX_TSCONFIG_PATH: path.join(
						projectRoot,
						"scripts/tsconfig.script.json"
					)
				}
			}
		)
		let stdout = ""
		let stderr = ""
		child.stderr!.on("data", (c) => (stderr += c))
		const exited = new Promise<void>((resolve) =>
			child.once("exit", () => resolve())
		)
		const reachedRestore = await new Promise<boolean>((resolve) => {
			child.stdout!.on("data", (c) => {
				stdout += c
				if (stdout.includes("stage:restore")) resolve(true)
			})
			child.once("exit", () => resolve(false))
		})
		if (!reachedRestore) {
			throw new Error(
				`the runner never reached restore\n${stdout}\n${stderr}`
			)
		}
		// The test's own child process (the conversion's stages run in Workers inside it), killed as a group.
		process.kill(-child.pid!, "SIGKILL")
		await exited
		for (let i = 0; i < 100 && groupAlive(child.pid!); i++) {
			await new Promise((r) => setTimeout(r, 100))
		}
		expect(groupAlive(child.pid!)).toBe(false)

		const record = readRecord(paths)
		expect(record.stage).toBe("restore")
		expect(record.failure).toBeNull()
		expect(workingFolders(paths.dataDir)).toHaveLength(1)

		const out = recordInterruptedAttempt(paths, record, "0.6.0")
		expect(out).toEqual({
			stage: "restore",
			reason: "the previous attempt stopped at the restore step"
		})
		expect(hashes(paths.dbPath)).toEqual(original)
		expect(workingFolders(paths.dataDir)).toEqual([])
		expect(fs.readdirSync(paths.backupsDir)).toEqual([])
		expect(readRecord(paths).failure).toMatchObject({
			stage: "restore",
			reason: "the previous attempt stopped at the restore step"
		})
	})
	it("SIGTERM to a process whose only SIGTERM listener is the conversion's records the stop, cleans up, then ends by SIGTERM", async () => {
		const { paths, original } = newCase()
		const plan = planBootConversion(paths, { dataVersion: "0.6.0" })
		const dir = path.join(root, "runner-sigterm")
		fs.mkdirSync(dir)
		fs.writeFileSync(path.join(dir, "hooks.mjs"), LOADER_HOOKS)
		fs.writeFileSync(path.join(dir, "register.mjs"), LOADER_REGISTER)
		fs.writeFileSync(path.join(dir, "runner.mts"), runnerSource())

		const child = spawn(
			process.execPath,
			[
				"--import",
				"tsx",
				"--import",
				pathToFileURL(path.join(dir, "register.mjs")).href,
				path.join(dir, "runner.mts"),
				JSON.stringify({
					paths,
					plan,
					appVersion: "0.6.0",
					archiveMeta: { ...META }
				})
			],
			{
				cwd: projectRoot,
				detached: true,
				stdio: ["ignore", "pipe", "pipe"],
				env: {
					...process.env,
					SERENE_PUB_DATA_DIR: root,
					CI: "",
					TSX_TSCONFIG_PATH: path.join(
						projectRoot,
						"scripts/tsconfig.script.json"
					)
				}
			}
		)
		let stdout = ""
		let stderr = ""
		child.stderr!.on("data", (c) => (stderr += c))
		const ended = new Promise<{
			code: number | null
			signal: NodeJS.Signals | null
		}>((resolve) =>
			child.once("exit", (code, signal) => resolve({ code, signal }))
		)
		const reachedExport = await new Promise<boolean>((resolve) => {
			child.stdout!.on("data", (c) => {
				stdout += c
				if (stdout.includes("stage:export")) resolve(true)
			})
			child.once("exit", () => resolve(false))
		})
		if (!reachedExport) {
			throw new Error(
				`the runner never reached export\n${stdout}\n${stderr}`
			)
		}
		// Wait until the Worker has written its first export file, then stop the test's own process (it has no other SIGTERM listener).
		const hasExportFile = () =>
			workingFolders(paths.dataDir).some((n) => {
				try {
					return (
						fs.readdirSync(
							path.join(paths.dataDir, n, "export", "data")
						).length > 0
					)
				} catch {
					return false
				}
			})
		for (let i = 0; i < 6000 && !hasExportFile(); i++) {
			await new Promise((r) => setTimeout(r, 5))
		}
		expect(hasExportFile()).toBe(true)
		process.kill(child.pid!, "SIGTERM")
		const end = await ended
		for (let i = 0; i < 100 && groupAlive(child.pid!); i++) {
			await new Promise((r) => setTimeout(r, 100))
		}
		expect(groupAlive(child.pid!)).toBe(false)

		expect(end).toEqual({ code: null, signal: "SIGTERM" })
		const record = readRecord(paths)
		expect(record.failure).toMatchObject({
			stage: "export",
			reason: "Serene Pub was stopped while this step was running."
		})
		expect(workingFolders(paths.dataDir)).toEqual([])
		expect(hashes(paths.dbPath)).toEqual(original)
	})
})
