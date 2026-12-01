/**
 * `scripts/check-db-lock.js`, run the way `npm run db:generate` runs it.
 *
 * This script is plain JavaScript that no typechecker or bundler ever sees, and
 * it writes the same `meta.lock` the app reads — which is how the two came to
 * disagree about how long a lock lasts (5s there, 10s in the app) without
 * anything noticing. These run the real file with a real `node`, so a broken
 * import or a drifted constant fails here rather than in someone's `db:generate`.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"
import { spawn, type ChildProcess } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { PGlite } from "@electric-sql/pglite"
import { FIXTURES } from "../src/lib/server/attic/testFixture"
import { DEFAULT_LOCK_LENGTH, getIdentity } from "../src/lib/server/db/lock.js"
import { RUNNING_ENGINE_MAJOR } from "../src/lib/server/db/engineConversion/record"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const projectRoot = fileURLToPath(new URL("..", import.meta.url))
const script = path.join(projectRoot, "scripts", "check-db-lock.js")
const lockModule = path.join(projectRoot, "src/lib/server/db/lock.js")

/**
 * The script loads the project's own .env over the environment it inherits, so
 * a developer who points one at a real data directory would otherwise get a
 * confusing failure here rather than a skip.
 */
const envOverridesDataDir = (() => {
	const envPath = path.join(projectRoot, ".env")
	if (!fs.existsSync(envPath)) return false
	return /^\s*SERENE_PUB_DATA_DIR\s*=/m.test(
		fs.readFileSync(envPath, "utf-8")
	)
})()

let root: string
let dataDir: string
let metaPath: string
let holder: ChildProcess | null = null

function run(args: string[]) {
	return new Promise<{ code: number; stdout: string; stderr: string }>(
		(resolve) => {
			const child = spawn(process.execPath, [script, ...args], {
				cwd: projectRoot,
				env: {
					...process.env,
					SERENE_PUB_DATA_DIR: root,
					// The script resolves CI before the override, exactly as the
					// app does; under CI it would otherwise ignore `root`.
					CI: ""
				}
			})
			let stdout = ""
			let stderr = ""
			child.stdout.on("data", (c) => (stdout += c))
			child.stderr.on("data", (c) => (stderr += c))
			child.once("exit", (code) =>
				resolve({ code: code ?? -1, stdout, stderr })
			)
		}
	)
}

/** A live process holding the lock, the way a running app does. */
async function startHolder() {
	const holderPath = path.join(root, "holder.mjs")
	fs.writeFileSync(
		holderPath,
		`import { createLockHeartbeat } from ${JSON.stringify(lockModule)}
const heartbeat = createLockHeartbeat({
	metaPath: ${JSON.stringify(metaPath)},
	dataDir: ${JSON.stringify(dataDir)},
	label: "app",
	lockLength: 4000,
	interval: 500
})
heartbeat.start()
process.stdout.write("ready\\n")
setInterval(() => {}, 10_000)
`
	)
	const child = spawn(process.execPath, [holderPath], {
		stdio: ["ignore", "pipe", "inherit"]
	})
	holder = child
	await new Promise<void>((resolve, reject) => {
		child.stdout!.setEncoding("utf-8")
		child.stdout!.on(
			"data",
			(c: string) => c.includes("ready") && resolve()
		)
		child.once("exit", () => reject(new Error("holder exited early")))
	})
	return child.pid!
}

beforeEach(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-cli-lock-"))
	dataDir = path.join(root, "data")
	fs.mkdirSync(dataDir)
	metaPath = path.join(dataDir, "meta.json")
	fs.writeFileSync(
		metaPath,
		JSON.stringify(
			{ version: "0.0.0", cryptoSecretKey: "keep-me" },
			null,
			2
		)
	)
})

afterEach(async () => {
	if (holder && holder.exitCode === null) {
		holder.kill("SIGTERM")
		await new Promise((resolve) => holder!.once("exit", resolve))
	}
	holder = null
	fs.rmSync(root, { recursive: true, force: true })
})

describe.skipIf(envOverridesDataDir)("check-db-lock.js", () => {
	test("holds a lock that the app can read, in the app's own spelling", async () => {
		// The wrapped command snapshots meta.json while the lock is held. It
		// runs through the script's own `shell: true`, so it is kept to bare
		// arguments rather than anything a second shell would re-interpret.
		const snapshot = path.join(root, "held.json")
		const result = await run(["cp", metaPath, snapshot])
		expect(result.code).toBe(0)

		const held = JSON.parse(fs.readFileSync(snapshot, "utf-8"))
		expect(held.lock.lockLength).toBe(DEFAULT_LOCK_LENGTH)
		expect(held.lock.owner.label).toBe("db-cli")
		expect(held.lock.owner.hostId).toBe(getIdentity().hostId)
		expect(held.lock.owner.pid).toEqual(expect.any(Number))
		// It did not trample the rest of the file on the way in.
		expect(held.cryptoSecretKey).toBe("keep-me")

		// And it released the lock when the command finished.
		expect(
			JSON.parse(fs.readFileSync(metaPath, "utf-8")).lock
		).toBeUndefined()
	})

	test("refuses to run while the app holds the lock, and says who", async () => {
		const pid = await startHolder()
		const result = await run(["true"])
		expect(result.code).toBe(1)
		expect(result.stderr).toContain(`pid ${pid}`)
		expect(result.stderr).toContain("Stop the other Serene Pub instance")
	})

	test("runs straight through a lock whose owner is gone", async () => {
		// A crash leaves this behind. It is inside its window, so timestamps
		// alone would have blocked `db:generate` for the rest of the lock's
		// life; the owner being gone settles it immediately.
		const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
		meta.lock = {
			timestamp: Date.now(),
			lockLength: DEFAULT_LOCK_LENGTH,
			owner: {
				// Above every platform's pid_max, so it cannot ever be running.
				pid: 0x7ffffffe,
				hostId: getIdentity().hostId,
				hostname: getIdentity().hostname,
				instanceId: "a-run-that-crashed",
				label: "app"
			}
		}
		fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))

		const result = await run(["true"])
		expect(result.stdout).toContain("Found stale database lock")
		expect(result.code).toBe(0)
	})

	describe("the engine refusal", () => {
		const OLDER =
			"This data folder's database was made by an older database engine (Postgres 16). Start Serene Pub once so it can convert it (a development server needs SERENE_PUB_DEV_ENGINE_CONVERSION=1), then run this command again."
		const UNFINISHED =
			"A database engine conversion in this data folder did not finish. Start Serene Pub so it can finish it or report what stopped it, then run this command again."

		function writePgVersion(major: number) {
			const dbDir = path.join(dataDir, "serene-pub.db")
			fs.mkdirSync(dbDir, { recursive: true })
			fs.writeFileSync(path.join(dbDir, "PG_VERSION"), `${major}\n`)
		}

		/** Every path under `root` with its content hash: nothing created, nothing written. */
		function snapshot(): string {
			const hash = createHash("sha256")
			const walk = (dir: string) => {
				for (const entry of fs
					.readdirSync(dir, { withFileTypes: true })
					.sort((a, b) => a.name.localeCompare(b.name))) {
					const full = path.join(dir, entry.name)
					hash.update(path.relative(root, full) + "\0")
					if (entry.isDirectory()) walk(full)
					else hash.update(fs.readFileSync(full))
				}
			}
			walk(root)
			return hash.digest("hex")
		}

		test("the script's engine major is the running one", () => {
			const text = fs.readFileSync(script, "utf8")
			expect(text).toContain(
				`const RUNNING_ENGINE_MAJOR = ${RUNNING_ENGINE_MAJOR}`
			)
		})

		test("a newer engine is told it cannot be opened", async () => {
			writePgVersion(RUNNING_ENGINE_MAJOR + 1)
			const before = snapshot()
			const result = await run(["drizzle-kit", "migrate"])
			expect(result.code).toBe(1)
			expect(result.stderr).toContain(
				`This data folder's database was made by a newer database engine (Postgres ${RUNNING_ENGINE_MAJOR + 1}), which this version of Serene Pub cannot open.`
			)
			expect(snapshot()).toBe(before)
		})

		test("an engine older than 16 is told it cannot be opened, not to start the app", async () => {
			writePgVersion(15)
			const before = snapshot()
			const result = await run(["drizzle-kit", "migrate"])
			expect(result.code).toBe(1)
			expect(result.stderr).toContain(
				"This data folder's database was made by an older database engine (Postgres 15), which this version of Serene Pub cannot open."
			)
			expect(result.stderr).not.toContain("Start Serene Pub once")
			expect(snapshot()).toBe(before)
		})

		test.each([
			["swap"],
			["export"]
		])(
			"refuses `drizzle-kit migrate` for a failed %s record with no database folder, writing nothing",
			async (stage) => {
				const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
				meta.engineConversion = {
					stage,
					failure: { stage, reason: "x", appVersion: null }
				}
				fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
				const before = snapshot()
				const result = await run(["drizzle-kit", "migrate"])
				expect(result.code).toBe(1)
				expect(result.stderr).toContain(UNFINISHED)
				expect(fs.existsSync(path.join(dataDir, "serene-pub.db"))).toBe(
					false
				)
				expect(snapshot()).toBe(before)
			}
		)

		test.each([
			["drizzle-kit studio"],
			["node scripts/db-recover.js --backup"]
		])("refuses `%s` for a failed record", async (command) => {
			const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
			meta.engineConversion = {
				stage: "swap",
				failure: { stage: "swap", reason: "x", appVersion: null }
			}
			fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
			const before = snapshot()
			const result = await run(command.split(" "))
			expect(result.code).toBe(1)
			expect(result.stderr).toContain(UNFINISHED)
			expect(snapshot()).toBe(before)
		})

		test.each([
			["drizzle-kit migrate"],
			["drizzle-kit studio"],
			["node scripts/db-recover.js --backup"]
		])(
			"refuses `%s` over a Postgres 16 folder, touching nothing",
			async (command) => {
				writePgVersion(16)
				const before = snapshot()
				const result = await run(command.split(" "))
				expect(result.code).toBe(1)
				expect(result.stderr).toContain(OLDER)
				expect(snapshot()).toBe(before)
			}
		)

		test("refuses `drizzle-kit migrate` while a conversion is unfinished, touching nothing", async () => {
			writePgVersion(18)
			const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
			meta.engineConversion = { stage: "restore", from: 16, to: 18 }
			fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
			const before = snapshot()
			const result = await run(["drizzle-kit", "migrate"])
			expect(result.code).toBe(1)
			expect(result.stderr).toContain(UNFINISHED)
			expect(snapshot()).toBe(before)
		})

		test("lets a Postgres 18 folder through", async () => {
			writePgVersion(18)
			const result = await run(["echo", "drizzle-kit", "migrate"])
			expect(result.code).toBe(0)
			expect(result.stderr).not.toContain("database engine")
		})

		test("lets a finished conversion record through", async () => {
			writePgVersion(18)
			const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
			meta.engineConversion = { stage: "done", from: 16, to: 18 }
			fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
			const result = await run(["echo", "drizzle-kit", "migrate"])
			expect(result.code).toBe(0)
		})

		test("does not refuse `drizzle-kit generate` over a Postgres 16 folder", async () => {
			writePgVersion(16)
			const result = await run(["echo", "drizzle-kit", "generate"])
			expect(result.code).toBe(0)
		})

		test("does not refuse `db-recover --retry-conversion` over a Postgres 16 folder, and it clears the failure", async () => {
			writePgVersion(16)
			const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
			meta.engineConversion = {
				stage: "export",
				failure: { stage: "export", reason: "x", appVersion: null }
			}
			fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
			const result = await run([
				"node",
				"scripts/db-recover.js",
				"--retry-conversion"
			])
			expect(result.code).toBe(0)
			expect(result.stdout).toContain(
				"Cleared. The next start converts the database again."
			)
			expect(
				JSON.parse(fs.readFileSync(metaPath, "utf-8")).engineConversion
			).toBeUndefined()
		})
	})
})

describe.skipIf(envOverridesDataDir)("db:recover under tsx", () => {
	const RECOVER = ["node", "scripts/db-recover.js"]
	const S1 =
		"A database engine conversion in this data folder has not finished, so no backup can be restored over it yet. Start Serene Pub so it can finish the conversion or report what stopped it, then try again."
	const S9 =
		"This backup was made by the older database engine, so it is converted first, which can take several minutes."
	const L1 =
		"the original database, kept when it moved to a newer database engine"
	const C1 =
		"This is your database as it was before Serene Pub moved it to a newer database engine. Without a backup file, it is the last way back to the older version of Serene Pub."
	const KEPT = "serene-pub.db.pg16-2026-11-20T00-00-00-000"
	const ARCHIVE = "old-engine.tgz"

	function writeKeptOriginal() {
		const dir = path.join(dataDir, KEPT)
		fs.mkdirSync(dir, { recursive: true })
		fs.writeFileSync(path.join(dir, "PG_VERSION"), "16\n")
	}

	function placeArchive() {
		fs.mkdirSync(path.join(dataDir, "backups"), { recursive: true })
		fs.copyFileSync(
			path.join(FIXTURES, "tiny", "serene-pub.db.tgz"),
			path.join(dataDir, "backups", ARCHIVE)
		)
	}

	function writeEngineConversion(record: object) {
		const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"))
		meta.engineConversion = record
		fs.writeFileSync(metaPath, JSON.stringify(meta, null, 2))
	}

	/** Every path under `root` with its content hash. */
	function snapshot(): string {
		const hash = createHash("sha256")
		const walk = (dir: string) => {
			for (const entry of fs
				.readdirSync(dir, { withFileTypes: true })
				.sort((a, b) => a.name.localeCompare(b.name))) {
				const full = path.join(dir, entry.name)
				hash.update(path.relative(root, full) + "\0")
				if (entry.isDirectory()) walk(full)
				else hash.update(fs.readFileSync(full))
			}
		}
		walk(root)
		return hash.digest("hex")
	}

	test("--list prints the data folder, and labels a kept original", async () => {
		const plain = await run([...RECOVER, "--list"])
		expect(plain.code).toBe(0)
		expect(plain.stdout).toContain(dataDir)
		expect(plain.stdout).not.toContain(KEPT)

		writeKeptOriginal()
		const listed = await run([...RECOVER, "--list"])
		expect(listed.code).toBe(0)
		expect(listed.stdout).toContain(KEPT)
		expect(listed.stdout).toContain(L1)
	})

	test("--backup over a Postgres 18 database folder writes a backup", async () => {
		const client = new PGlite(path.join(dataDir, "serene-pub.db"))
		await client.waitReady
		await client.close()
		const result = await run([...RECOVER, "--backup"])
		expect(result.code).toBe(0)
		expect(result.stdout).toContain("Backed up to")
	})

	test(
		"--restore converts a backup made by the older database engine",
		async () => {
			placeArchive()
			const result = await run([...RECOVER, "--restore", ARCHIVE, "--yes"])
			expect(result.code).toBe(0)
			expect(result.stdout).toContain(S9)
			expect(result.stdout).toContain("Restored.")
			expect(
				fs
					.readFileSync(
						path.join(dataDir, "serene-pub.db", "PG_VERSION"),
						"utf-8"
					)
					.trim()
			).toBe("18")
			expect(
				fs
					.readdirSync(dataDir)
					.filter((name) => name.startsWith("serene-pub.db.restoring-"))
			).toEqual([])
		},
		300_000
	)

	test("--restore is refused while a conversion is unfinished, writing nothing", async () => {
		placeArchive()
		writeEngineConversion({
			stage: "export",
			failure: { stage: "export", reason: "x", appVersion: null }
		})
		const before = snapshot()
		const result = await run([...RECOVER, "--restore", ARCHIVE, "--yes"])
		expect(result.code).toBe(1)
		expect(result.stderr).toContain(S1)
		expect(snapshot()).toBe(before)
	})

	test("--delete-aside names what deleting a kept original loses", async () => {
		writeKeptOriginal()
		const result = await run([...RECOVER, "--delete-aside", KEPT, "--yes"])
		expect(result.code).toBe(0)
		expect(result.stdout).toContain(C1)
		expect(fs.existsSync(path.join(dataDir, KEPT))).toBe(false)
	})

	test("--delete-aside refuses the original of an unfinished conversion", async () => {
		writeKeptOriginal()
		writeEngineConversion({ stage: "export", keptAs: KEPT })
		const result = await run([...RECOVER, "--delete-aside", KEPT, "--yes"])
		expect(result.code).toBe(1)
		expect(result.stderr).toContain(
			"is the original database of a database engine conversion that has not finished"
		)
		expect(fs.existsSync(path.join(dataDir, KEPT))).toBe(true)
	})
})
