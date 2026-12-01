/**
 * Test-only: the parts of a production-mode boot that the boot tests share
 * (`engineConversionBoot.int.test.ts`, `attic/upgrade.engine.int.test.ts`).
 *
 * The caller redirects `SERENE_PUB_DATA_DIR`, calls `vi.resetModules()` and then
 * imports the module under test; `afterEach` undoes this with
 * `vi.doUnmock("$app/environment")` and `vi.unstubAllGlobals()`.
 */
import { vi } from "vitest"

/** `getDbDataDir()` ignores `SERENE_PUB_DATA_DIR` when `CI=true`; there is no way to redirect the module there, so it is not exercised there. */
export const underCI = process.env.CI === "true"

/** A production build: without it the dev latch converts nothing. */
export const production = (appVersion = "0.6.0") => {
	vi.doMock("$app/environment", () => ({
		building: false,
		dev: false,
		browser: false,
		version: "test"
	}))
	vi.stubGlobal("__APP_VERSION__", appVersion)
}

/** A SQL answer from the app's own open of the folder. */
export async function rows(
	mod: { db: unknown },
	query: string
): Promise<Record<string, any>[]> {
	const client = (
		mod.db as {
			$client: { query: (q: string) => Promise<{ rows: any[] }> }
		}
	).$client
	return (await client.query(query)).rows
}
