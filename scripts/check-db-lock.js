#!/usr/bin/env node

import fs from "fs"
import os from "os"
import path from "path"
import { fileURLToPath } from "url"
import { spawn } from "child_process"
import envPaths from "env-paths"

/**
 * The lock protocol itself is shared with the app, not restated here.
 *
 * This script and `src/lib/server/db/index.ts` write the same `meta.lock` and
 * read each other's, and they used to describe it differently: 5 seconds here,
 * 10 there. A drizzle-kit run therefore advertised a lock with half the life
 * the app assumed, and neither side recorded who was holding it. One module,
 * imported by both, is what stops that recurring.
 *
 * `../src/lib/server/db/lock.js` is deliberately plain JavaScript with no
 * dependencies beyond node builtins, so this stays runnable by bare `node`,
 * outside any build.
 */
import {
	LOCK_DELEGATE_ENV,
	checkDatabaseLock,
	createLockHeartbeat,
	describeLockHolder
} from "../src/lib/server/db/lock.js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// Get the project root directory
const projectRoot = path.resolve(__dirname, "..")

// Load environment variables from .env file if it exists
function loadEnvFile() {
	const envPath = path.join(projectRoot, ".env")
	if (fs.existsSync(envPath)) {
		const envContent = fs.readFileSync(envPath, "utf-8")
		const envLines = envContent.split("\n")

		for (const line of envLines) {
			const trimmedLine = line.trim()
			if (trimmedLine && !trimmedLine.startsWith("#")) {
				const [key, ...valueParts] = trimmedLine.split("=")
				if (key && valueParts.length > 0) {
					const value = valueParts
						.join("=")
						.replace(/^["']|["']$/g, "")
					process.env[key.trim()] = value
				}
			}
		}
	}
}

// Load .env before doing anything else
loadEnvFile()

let lockHeartbeat = null

// Get data directory with the same logic as the utility function
function getDataDirectory() {
	// CI first, then the override, matching getDbDataDir() in
	// src/lib/server/db/drizzle.config.ts exactly. This used to check the
	// override first, so with both CI=true and SERENE_PUB_DATA_DIR set the two
	// locked different meta.json files — the one case where the lock protected
	// nothing at all.
	const isCI = process.env.CI === "true"
	if (isCI) {
		return path.join(os.homedir(), "SerenePubData")
	}

	// Check for custom data directory from environment
	const envDataDir = process.env.SERENE_PUB_DATA_DIR
	if (envDataDir) {
		return path.join(envDataDir, "data")
	}

	// The same resolution as getAppDataDir() in
	// src/lib/server/utils/appDataDir.ts: `env-paths` itself, not a hand copy
	// of its table. The hand copy put Windows under %APPDATA%\SerenePub\data,
	// while the app keeps its data in %LOCALAPPDATA%\SerenePub\Data — so on
	// Windows this locked a directory nothing else ever opened.
	return path.join(envPaths("SerenePub", { suffix: "" }).data, "data")
}

/**
 * The Postgres major this build opens databases with. Keep equal to
 * `RUNNING_ENGINE_MAJOR` in `src/lib/server/db/engineConversion/record.ts`
 * (this script imports no TypeScript; `check-db-lock.int.test.ts` proves the
 * two agree).
 */
const RUNNING_ENGINE_MAJOR = 18

/** The commands that open the database with the app's engine and so must not meet a folder another engine made. */
function opensDatabase(args) {
	const text = args.join(" ")
	if (/\bdrizzle-kit\s+(migrate|studio)\b/.test(text)) return true
	return /\bdb-recover(\.js)?\b/.test(text) && args.includes("--backup")
}

/**
 * Why this command must not open the folder, or null. Read-only; absent or
 * damaged files are read as "nothing to refuse".
 */
function engineRefusal(dataDir) {
	let major = null
	try {
		const text = fs
			.readFileSync(
				path.join(dataDir, "serene-pub.db", "PG_VERSION"),
				"utf8"
			)
			.trim()
		const n = Number(text)
		if (text && Number.isInteger(n)) major = n
	} catch {
		// No database folder yet.
	}
	if (major !== null && major > RUNNING_ENGINE_MAJOR) {
		return `This data folder's database was made by a newer database engine (Postgres ${major}), which this version of Serene Pub cannot open.`
	}
	if (major !== null && major < RUNNING_ENGINE_MAJOR && major !== 16) {
		return `This data folder's database was made by an older database engine (Postgres ${major}), which this version of Serene Pub cannot open.`
	}
	if (major === 16) {
		return `This data folder's database was made by an older database engine (Postgres ${major}). Start Serene Pub once so it can convert it (a development server needs SERENE_PUB_DEV_ENGINE_CONVERSION=1), then run this command again.`
	}
	try {
		const meta = JSON.parse(
			fs.readFileSync(path.join(dataDir, "meta.json"), "utf8")
		)
		const record = meta?.engineConversion
		if (
			record &&
			typeof record === "object" &&
			!Array.isArray(record) &&
			typeof record.stage === "string" &&
			record.stage !== "done"
		) {
			return "A database engine conversion in this data folder did not finish. Start Serene Pub so it can finish it or report what stopped it, then run this command again."
		}
	} catch {
		// No meta.json, or one that cannot be read.
	}
	return null
}

function startLockUpdates(dataDir) {
	// A data directory nothing has started against yet has no folder, and the
	// heartbeat's first write used to fail with ENOENT — leaving the command
	// running with no lock at all. Take the directory so the lock is real.
	fs.mkdirSync(dataDir, { recursive: true })
	lockHeartbeat = createLockHeartbeat({
		metaPath: path.join(dataDir, "meta.json"),
		dataDir,
		// Recorded in the lock so the app can say who is holding it.
		label: "db-cli"
	})
	lockHeartbeat.start()
	console.log("Database locked for db operation.")
}

function stopLockUpdates() {
	if (!lockHeartbeat) return
	const heartbeat = lockHeartbeat
	lockHeartbeat = null
	heartbeat.stop()
	console.log("\nDatabase lock released.")
}

/**
 * Refuse to run against a directory somebody else has open.
 *
 * Deliberately does not wait: this is a developer command, and a lock held by a
 * running app is not going to clear on its own. What ownership adds is the
 * other half — a lock left behind by a process that has since died is now
 * recognised as stale on the spot, instead of blocking `db:generate` for the
 * rest of the lock's life after a crash.
 */
async function checkForExistingLock(dataDir) {
	const metaPath = path.join(dataDir, "meta.json")
	const result = await checkDatabaseLock({ metaPath, waitTimeout: 0 })

	if (!result.ok) {
		console.error(result.message)
		process.exit(1)
	}

	switch (result.evaluation.state) {
		case "unreadable":
			console.error(
				`Failed to read ${metaPath}: ${result.evaluation.reason}`
			)
			process.exit(1)
			break
		case "stale":
			console.log(
				`Found stale database lock (${describeLockHolder(result.evaluation)}). Continuing...`
			)
			break
		case "self":
			console.log(
				result.evaluation.reason === "delegated"
					? `Database lock is held for this command by ${describeLockHolder(result.evaluation)}. Continuing...`
					: "Database lock belongs to this process. Continuing..."
			)
			break
		default:
			console.log("No database lock found. Continuing...")
	}
}

async function runWithLock() {
	// Get command line arguments (everything after the script name)
	const args = process.argv.slice(2)

	if (args.length === 0) {
		console.error("No command provided to run with lock")
		process.exit(1)
	}

	try {
		const dataDir = getDataDirectory()

		// Before anything is written: the lock below creates the folder.
		if (opensDatabase(args)) {
			const refusal = engineRefusal(dataDir)
			if (refusal) {
				console.error(refusal)
				process.exit(1)
			}
		}

		// Check for existing lock first
		await checkForExistingLock(dataDir)

		// Start maintaining our lock
		startLockUpdates(dataDir)

		// Set up cleanup handlers
		process.on("exit", stopLockUpdates)
		process.on("SIGINT", () => {
			stopLockUpdates()
			process.exit(0)
		})
		process.on("SIGTERM", () => {
			stopLockUpdates()
			process.exit(0)
		})

		// Run the actual command
		const command = args[0]
		const commandArgs = args.slice(1)

		console.log(`Running: ${command} ${commandArgs.join(" ")}`)

		const child = spawn(command, commandArgs, {
			stdio: "inherit",
			shell: true,
			// Name ourselves as the holder the command works under. Commands
			// that open the database through the app's own module
			// (`plugin:install`) take the lock again at import time, and
			// without this they found our live lock, not their pid, and
			// refused it — the wrapper refusing itself. See
			// `isDelegatedHolder` in lock.js: only a descendant carrying this
			// value, whose ancestor we are, is let through. A dev server
			// started anywhere else never is.
			env: { ...process.env, [LOCK_DELEGATE_ENV]: String(process.pid) }
		})

		child.on("close", (code) => {
			stopLockUpdates()
			process.exit(code)
		})

		child.on("error", (error) => {
			console.error("Failed to start command:", error.message)
			stopLockUpdates()
			process.exit(1)
		})
	} catch (error) {
		console.error("Error running command with lock:", error.message)
		stopLockUpdates()
		process.exit(1)
	}
}

// Run the command with lock
runWithLock()
