/**
 * Test-only: put a 0.5.3 fixture where the app looks for its data, and boot
 * the app's own database module over it.
 *
 * The fixture (`db/fixtures/0.5.3/`, MANIFEST.json beside it) is a real 0.5.3
 * data directory: the PGlite folder as a tarball, the users' files, and the
 * `meta.json` whose secret its API keys are encrypted under. They land in the
 * per-file throwaway data dir `vitest.setup.ts` hands every test file — never
 * in `/tmp` directly — in the layout 0.5.3 itself writes
 * (`<SERENE_PUB_DATA_DIR>/data/{serene-pub.db,users,meta.json}`).
 *
 * The fixture folders are Postgres 16 and are never committed in any other
 * form. `placeFixture` lays a converted (Postgres 18) copy: converted lazily,
 * one fixture at a time, on first use, inside the worker (where the data
 * folder is already redirected), into the run's template directory under an
 * exclusive-create lock. A run that boots no old fixture pays nothing, and the
 * global setup imports no application code. `bootFixture` then opens a folder
 * of the running engine and needs no switch.
 *
 * Import nothing that opens the database before `placeFixture` has run.
 *
 * `bootFixture` then imports `$lib/server/db`, which does exactly what a boot
 * does: the pre-migration backup, the migrations with their data upgrades
 * (the attic stash), and `defaults.sync()`. `runUpgradeTasks` runs the startup
 * tasks the upgrade spans, in the order `startup/index.ts` lists them. One
 * fixture per test file: the database module is a per-file singleton.
 */
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { inject } from "vitest"
import { convertDirectory } from "$lib/server/db/engineConversion/run"

export const FIXTURES = path.resolve(
	process.cwd(),
	"src/lib/server/db/fixtures/0.5.3"
)

export type FixtureName = "big" | "tiny"

export interface FixtureManifest {
	counts: Record<string, number>
	credentials: Record<string, [string, string]> | null
	ids: Record<string, any>
	detail: Record<string, any>
	edgeCases: Array<{ id: string; table: string; note: string; rowIds?: number[] }>
	files: { entries: string[] }
}

const dirOf = (name: FixtureName) =>
	name === "big" ? FIXTURES : path.join(FIXTURES, "tiny")

export function fixtureManifest(name: FixtureName): FixtureManifest {
	return JSON.parse(
		fs.readFileSync(path.join(dirOf(name), "MANIFEST.json"), "utf8")
	)
}

function providedTemplateDir(): string | undefined {
	try {
		return inject("testDbTemplateDir")
	} catch {
		return undefined
	}
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * The converted copy of a fixture's database folder: `fixture-<name>.pg18`
 * in `dir`, made once by whichever worker takes `fixture-<name>.lock` first.
 * The others poll for the result or for `fixture-<name>.failed`.
 */
async function convertedFixture(name: FixtureName, dir: string): Promise<string> {
	const done = path.join(dir, `fixture-${name}.pg18`)
	const failed = path.join(dir, `fixture-${name}.failed`)
	const lock = path.join(dir, `fixture-${name}.lock`)
	const refused = () =>
		new Error(
			`the ${name} fixture could not be converted: ${fs.readFileSync(failed, "utf8")}`
		)
	if (fs.existsSync(done)) return done
	if (fs.existsSync(failed)) throw refused()
	let held = false
	try {
		fs.closeSync(fs.openSync(lock, "wx"))
		held = true
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error
	}
	if (!held) {
		const deadline = Date.now() + 10 * 60_000
		while (Date.now() < deadline) {
			if (fs.existsSync(done)) return done
			if (fs.existsSync(failed)) throw refused()
			await sleep(250)
		}
		throw new Error(`timed out waiting for the ${name} fixture to be converted`)
	}
	const scratch = path.join(dir, `fixture-${name}.scratch`)
	try {
		const started = Date.now()
		const source = path.join(scratch, "source")
		fs.mkdirSync(source, { recursive: true })
		const src = dirOf(name)
		execFileSync("tar", ["xzf", path.join(src, "serene-pub.db.tgz"), "-C", source])
		const result = await convertDirectory({
			source,
			workDir: path.join(scratch, "work"),
			target: path.join(scratch, "target"),
			archiveTo: path.join(scratch, "archive.tgz"),
			archiveMeta: JSON.parse(
				fs.readFileSync(path.join(src, "meta.json"), "utf8")
			)
		})
		if (!result.ok) throw new Error(`${result.stage}: ${result.reason}`)
		fs.renameSync(result.target, done)
		process.stderr.write(`[fixture] converted ${name} in ${Date.now() - started} ms\n`)
		return done
	} catch (error) {
		fs.writeFileSync(failed, String((error as Error)?.message ?? error))
		throw error
	} finally {
		fs.rmSync(scratch, { recursive: true, force: true })
	}
}

/** The data root vitest made for this file, with the converted fixture laid out in it. */
export async function placeFixture(
	name: FixtureName,
	opts: { meta?: "meta.json" | "meta.dev.json" } = {}
): Promise<{ appDataDir: string; dataDir: string; secret: string }> {
	const appDataDir = process.env.SERENE_PUB_DATA_DIR
	if (!appDataDir) throw new Error("vitest.setup.ts did not set SERENE_PUB_DATA_DIR")
	const dataDir = path.join(appDataDir, "data")
	const dbDir = path.join(dataDir, "serene-pub.db")
	fs.mkdirSync(dataDir, { recursive: true })
	let templateDir = providedTemplateDir()
	if (!templateDir) {
		templateDir = path.join(appDataDir, "fixture-convert")
		fs.mkdirSync(templateDir, { recursive: true })
	}
	const converted = await convertedFixture(name, templateDir)
	const copied = Date.now()
	fs.cpSync(converted, dbDir, { recursive: true })
	process.stderr.write(`[fixture] placed ${name} in ${Date.now() - copied} ms\n`)
	const src = dirOf(name)
	execFileSync("tar", ["xzf", path.join(src, "users.tgz"), "-C", dataDir])
	const meta = fs.readFileSync(path.join(src, opts.meta ?? "meta.json"), "utf8")
	fs.writeFileSync(path.join(dataDir, "meta.json"), meta)
	return { appDataDir, dataDir, secret: JSON.parse(meta).cryptoSecretKey }
}

/**
 * A fixture laid out as a 0.5.3 install leaves it, UNCONVERTED (Postgres 16
 * database folder, the fixture's own `meta.json`, the users' files), under
 * `<appRoot>/data`. The caller points `SERENE_PUB_DATA_DIR` at `appRoot`.
 */
export function placeUnconvertedFixture(
	name: FixtureName,
	appRoot: string
): { dataDir: string; dbPath: string; metaPath: string } {
	const dataDir = path.join(appRoot, "data")
	const dbPath = path.join(dataDir, "serene-pub.db")
	const metaPath = path.join(dataDir, "meta.json")
	const src = dirOf(name)
	fs.mkdirSync(dbPath, { recursive: true })
	execFileSync("tar", ["xzf", path.join(src, "serene-pub.db.tgz"), "-C", dbPath])
	execFileSync("tar", ["xzf", path.join(src, "users.tgz"), "-C", dataDir])
	fs.copyFileSync(path.join(src, "meta.json"), metaPath)
	return { dataDir, dbPath, metaPath }
}

/** Boot the app's database module over the placed fixture. */
export async function bootFixture(): Promise<Db> {
	const mod = await import("$lib/server/db")
	await mod.dbReady
	return mod.db as unknown as Db
}

/** The startup tasks the upgrade spans, in `startupTasks` order. */
export async function runUpgradeTasks(db: Db) {
	const { restoreFromAttic } = await import("./restore")
	const restore = await restoreFromAttic(db)
	const { migrateMessages } = await import("$lib/server/messages/store")
	const messages = await migrateMessages(db)
	const { reconcileDerelictReplies } = await import(
		"$lib/server/sessions/derelictReplies"
	)
	const replies = await reconcileDerelictReplies({ db, enqueue: async () => {} })
	const { migrateEmbeddingConnection } = await import(
		"$lib/server/embedding/migrateEmbeddingConnection"
	)
	const embedding = await migrateEmbeddingConnection(db)
	const { bootstrapPipelines } = await import("$lib/server/pipelines/boot/bootstrap")
	const pipelines = await bootstrapPipelines(db)
	const { finishAtticUpgrade } = await import("./finish")
	const wiring = await finishAtticUpgrade(db)
	return { restore, messages, replies, embedding, pipelines, wiring }
}

export interface PreviewOutcome {
	outcome: string
	halt: string | null
	reason: string | null
	/** The rendered prompt, as one JSON string: what the model would be sent. */
	text: string
}

/**
 * A session's next reply as a preview — every step up to the model call, and
 * nothing sent: the run a person's first press would make. The speaker is
 * the session's first seated character.
 */
export async function previewTurn(db: Db, sessionId: number): Promise<PreviewOutcome> {
	const client = (db as any).$client
	const [session] = (
		await client.query(`SELECT user_id FROM sessions WHERE id = $1`, [sessionId])
	).rows
	const [seat] = (
		await client.query(
			`SELECT character_id FROM session_characters WHERE session_id = $1 AND character_id IS NOT NULL AND removed_at IS NULL ORDER BY position, character_id LIMIT 1`,
			[sessionId]
		)
	).rows
	const { runTurn } = await import("$lib/server/pipelines/runtime/runTurn")
	const receipt: any = await runTurn({
		db,
		sessionId,
		userId: session.user_id,
		currentCharacterId: seat?.character_id ?? null,
		text: "",
		preview: true,
		skipReceipt: true
	} as any)
	return {
		outcome: receipt.outcome,
		halt: receipt.haltNodeKey ?? null,
		reason: receipt.haltReason ?? null,
		text: JSON.stringify(receipt.preview?.context?.rendered ?? null)
	}
}

/**
 * What the pipeline layer holds for configurations, as comparable rows: the
 * configs, their values, every selection, every session override and every
 * session's registration values. Ids
 * are kept — a second boot that renumbered a row changed it.
 */
export async function configurationState(db: Db) {
	const client = (db as any).$client
	const rows = async (text: string) => (await client.query(text)).rows
	return {
		configs: await rows(
			`SELECT id, spec_id, name, seed_key, is_immutable FROM pipeline_configs ORDER BY id`
		),
		values: await rows(
			`SELECT config_id, node_key, slot, path, value::text AS value FROM pipeline_config_values ORDER BY config_id, node_key, slot, path`
		),
		selections: await rows(
			`SELECT spec_id, scope_kind, scope_id, config_id FROM pipeline_config_selections ORDER BY spec_id, scope_kind, scope_id`
		),
		overrides: await rows(
			`SELECT spec_id, scope_kind, scope_id, node_key, slot, path, value::text AS value FROM pipeline_node_overrides ORDER BY spec_id, scope_kind, scope_id, node_key, slot, path`
		),
		// A session's step values live on its own registration rows.
		sessionValues: await rows(
			`SELECT id, session_id, key, values::text AS values FROM registrations WHERE scope_kind = 'session' ORDER BY session_id, key, id`
		),
		connections: await rows(
			`SELECT id, name, type, base_url, preset, extra_json::text AS extra, capabilities::text AS caps FROM connections ORDER BY id`
		),
		// The transform defaults are default-flagged loadouts since I12.
		connectionDefaults: await rows(
			`SELECT default_for_input AS input, default_for_output AS output, connection_id, connection_model_id, sampling_config_id FROM loadouts WHERE default_for_input IS NOT NULL ORDER BY 1, 2`
		),
		sampling: await rows(
			`SELECT id, name, seed_key, values::text AS v, enabled::text AS e FROM sampling_configs ORDER BY id`
		),
		bindings: await rows(`SELECT id, name, binding FROM lorebook_bindings ORDER BY id`),
		relationships: await rows(
			`SELECT id, history_entry_id FROM narrative_relationships ORDER BY id`
		)
	}
}

/**
 * The step values a session's registrations hold at `slot` (and `path` when
 * given), one entry per registration key, with the pipeline the key runs.
 * Reads the effective registrations, so a change row and a registering row
 * are both found under the key they answer.
 */
export async function sessionStepValues(
	db: Db,
	sessionId: number,
	where: { slot: string; path?: string }
): Promise<Array<{ slug: string; key: string; nodeKey: string; path: string; value: unknown }>> {
	const { effectiveRegistrations } = await import("$lib/server/pipelines/registrations/resolve")
	const resolved = await effectiveRegistrations(db, sessionId)
	const client = (db as any).$client
	const rows = (
		await client.query(
			`SELECT key, values FROM registrations WHERE scope_kind = 'session' AND session_id = $1`,
			[sessionId]
		)
	).rows as Array<{ key: string; values: Record<string, Record<string, unknown>> | null }>
	const out: Array<{ slug: string; key: string; nodeKey: string; path: string; value: unknown }> = []
	for (const row of rows) {
		const slug = resolved?.effective.find((r) => r.key === row.key)?.pipeline
		if (!slug) continue
		for (const [nodeKey, slots] of Object.entries(row.values ?? {})) {
			const cur = slots[where.slot]
			if (cur === undefined) continue
			if (where.path === undefined) out.push({ slug, key: row.key, nodeKey, path: "", value: cur })
			else if (cur && typeof cur === "object" && where.path in (cur as object))
				out.push({ slug, key: row.key, nodeKey, path: where.path, value: (cur as Record<string, unknown>)[where.path] })
		}
	}
	return out
}
