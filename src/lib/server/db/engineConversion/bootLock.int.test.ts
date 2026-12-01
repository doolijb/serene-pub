/**
 * The lock a conversion holds: a second process is refused while the converter
 * lives, and a dead converter's lock is taken at once even though it was
 * written with the long conversion lock length.
 */
import { spawn } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { getIdentity } from "../lock.js"
import { CONVERSION_LOCK_LENGTH } from "./boot"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const projectRoot = fileURLToPath(new URL("../../../../..", import.meta.url))
const script = path.join(projectRoot, "scripts", "check-db-lock.js")

let root: string

beforeAll(() => {
	root = fs.mkdtempSync(
		path.join(os.tmpdir(), "serene-pub-vitest-pg4b-lock-")
	)
})
afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true })
})

function writeLock(pid: number) {
	const dataDir = path.join(root, "data")
	fs.mkdirSync(dataDir, { recursive: true })
	const me = getIdentity()
	fs.writeFileSync(
		path.join(dataDir, "meta.json"),
		JSON.stringify({
			version: "0.0.0",
			lock: {
				timestamp: Date.now() - 20_000,
				lockLength: CONVERSION_LOCK_LENGTH,
				owner: {
					pid,
					hostId: me.hostId,
					hostname: me.hostname,
					instanceId: "converter-instance",
					label: "app"
				}
			}
		})
	)
}

function runCheck() {
	return new Promise<number>((resolve) => {
		const child = spawn(process.execPath, [script, "node", "-e", "0"], {
			cwd: projectRoot,
			stdio: "ignore",
			env: { ...process.env, SERENE_PUB_DATA_DIR: root, CI: "" }
		})
		child.once("exit", (code) => resolve(code ?? -1))
	})
}

describe("the conversion lock length", () => {
	it("refuses a second process while the converter is alive", async () => {
		// This test process stands in for the converter: alive, lock 20 s old.
		// A lock the ten-second default would have called expired is still held.
		writeLock(process.pid)
		expect(await runCheck()).not.toBe(0)
	})

	it("takes the lock of a converter that has died", async () => {
		const dead = spawn(process.execPath, ["-e", "0"], { stdio: "ignore" })
		const pid = dead.pid!
		await new Promise((resolve) => dead.once("exit", resolve))
		writeLock(pid)
		expect(await runCheck()).toBe(0)
	})
})
