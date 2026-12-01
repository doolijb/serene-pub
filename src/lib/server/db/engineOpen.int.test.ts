/**
 * The app's own open of its database carries the engine helper's flags: a
 * fresh folder is created with the WAL cap and the synced WAL, and a second
 * boot of the same folder opens it with the same synced WAL, the cap persisted
 * in the folder.
 *
 * `SERENE_PUB_DATA_DIR` is redirected to a folder this test creates.
 */
import { afterAll, afterEach, beforeAll, expect, test, vi } from "vitest"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

vi.setConfig({ testTimeout: 180_000, hookTimeout: 60_000 })

/** `getDbDataDir()` ignores `SERENE_PUB_DATA_DIR` when `CI=true`; there is no way to redirect the module there. */
const underCI = process.env.CI === "true"

const originalDataDir = process.env.SERENE_PUB_DATA_DIR
let root: string

beforeAll(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "sp-engine-open-"))
})

afterEach(() => {
	vi.resetModules()
	if (originalDataDir === undefined) delete process.env.SERENE_PUB_DATA_DIR
	else process.env.SERENE_PUB_DATA_DIR = originalDataDir
})

afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true })
})

async function bootOn(appRoot: string) {
	process.env.SERENE_PUB_DATA_DIR = appRoot
	vi.resetModules()
	return import("./index")
}

async function show(
	mod: Awaited<ReturnType<typeof bootOn>>,
	name: string
): Promise<string> {
	const result = await mod.db.$client.query<Record<string, string>>(
		`SHOW ${name}`
	)
	return String(result.rows[0][name])
}

test.skipIf(underCI)(
	"a fresh folder is created with the helper's flags; a second boot keeps them",
	async () => {
		vi.spyOn(console, "log").mockImplementation(() => {})
		const appRoot = path.join(root, "app")
		fs.mkdirSync(appRoot, { recursive: true })

		const first = await bootOn(appRoot)
		await first.dbReady
		expect(await show(first, "fsync")).toBe("on")
		expect(await show(first, "wal_sync_method")).toBe("open_datasync")
		expect(await show(first, "max_wal_size")).toBe("64MB")
		expect(await show(first, "min_wal_size")).toBe("32MB")
		await first.closeDatabase()

		const second = await bootOn(appRoot)
		await second.dbReady
		expect(await show(second, "fsync")).toBe("on")
		expect(await show(second, "wal_sync_method")).toBe("open_datasync")
		expect(await show(second, "max_wal_size")).toBe("64MB")
		await second.closeDatabase()
	}
)
