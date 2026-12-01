# BRIEF pg-4a-w2 — wire the engine decision into the boot (db/index.ts, startup, hooks) — 2026-11-20

Worker of lane **pg-4a**. Serene Pub app repo `/home/jody/github/serene-pub` only. These are the app's boot path files: every edit is exact, small, and re-read by the supervisor line by line.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You never run `sdk:build` here.)

## Before EVERY edit to `src/lib/server/db/index.ts`, `src/lib/server/startup/index.ts` or `src/hooks.server.ts`
Run `pgrep -af "vite dev"`; for each pid that is not your own shell, `readlink /proc/<pid>/cwd`. If any `vite dev` runs from `/home/jody/github/serene-pub`, STOP, edit nothing more, and report "blocked on your dev server" (a running `vite dev` re-runs `db/index.ts` in place against the owner's default data folder).

## Hard rules (verbatim from the lane's rules)
- Existing files with the **Edit tool only**: no `sed -i`, no `cat >>`, no heredoc rewrites, no python/node scripted rewrites, no `prettier --write`. In `db/index.ts` a scripted rewrite is not tolerable. New files with Write.
- No git command that changes the index or working tree. `startup/index.ts` holds another lane's finished, unstaged `fork-dates` task (lines ~512–534): keep it; edit only the lines named below.
- **No new top-level `await` in `db/index.ts`.** The two that exist (`await acquireDatabaseLock()` ~346 and `if (dev) await dbReady…` ~895) stay the only ones.
- Inside `db.transaction` only `tx` (you add none). No migration, no `npm install`, no `package.json` change, no engine import change.
- Never open, copy, read or write `~/.local/share/SerenePub/` or `/home/jody/Serene Pub/`. Every test uses its own temp folder through `SERENE_PUB_DATA_DIR` (the data folder is `<that>/data`, the database `<that>/data/serene-pub.db`), removed in `afterAll`. Under `CI=true` that override is ignored, so the new boot suite is `describe.skipIf(process.env.CI === "true")` exactly as `src/lib/server/db/unopenableBoot.int.test.ts` 37–43 does.
- Comments state the rule, never history (ratchet: no "no longer", "used to", "previously", "now", and avoid "for now"/"yet"). It is a session, never a chat.

## Context you need (already built, read it first)
`src/lib/server/db/engineConversion/state.ts` (the decision functions, `EngineBootRefusal`, `isEngineBootRefusal`) and `page.ts` (`renderEngineBootPage`, `describeEngineBootState`). Read both whole. The decision table, in order:
- **Row 0, the dev latch** (owner ruling PG9: "Dev never converts by itself: in dev, an old-engine folder shows a page saying so, and converts only with an explicit switch"): `dev` and the switch `SERENE_PUB_DEV_ENGINE_CONVERSION` not "1", and either an unfinished conversion in `meta.json` or a `PG_VERSION` other than 16 → a stub `db`, the latch page, and **nothing written** to the data folder or `meta.json`: no meta.json created or repaired, no lock taken, no database opened.
- After the lock, re-read from disk: unfinished → the conversion seam; a recorded failure from the same app version → the failed state; `PG_VERSION` other than 16 → the conversion seam; else today's path, unchanged.
- **The conversion seam** (`convertEngineAtBoot`) in this lane returns the **refused** state for every cause. A later lane fills it.

## Edits — `src/lib/server/db/index.ts` (each one exactly; nothing else in this file changes)
1. Imports, after the `./errors` import block (~21–24): import from `"./engineConversion/state"`: `decideEngineAfterLock`, `decideEngineLatch`, `devEngineConversionAllowed`, `EngineBootRefusal`, `isEngineBootRefusal`, `readEngineBootFacts`, `type EngineBootCause`, `type EngineBootState`.
2. Directly after `const metaPath = dbConfig.dataDir + "/meta.json"` (~40), insert, with a doc comment saying it is row 0 of the engine decision (PG9 quoted above), decided before anything below writes, that latched means meta.json is not created or repaired, the lock is not taken, the database is not opened and `db` is a stub, and that `dev` is a build-time constant so production never latches:
   ```ts
   const engineLatch: EngineBootState | null =
   	!building && dev
   		? decideEngineLatch(
   				readEngineBootFacts({ dataDir: dbConfig.dataDir, dbPath: dbConfig.dbPath, metaPath }),
   				{ dev, allowed: devEngineConversionAllowed() }
   			)
   		: null
   ```
   and after it, with a one-line doc comment ("What the app serves instead of opening the database, or null for the ordinary path: set by the latch above or by the rows after the lock."):
   `let engineState: EngineBootState | null = engineLatch`
3. `if (isFreshInstall) {` (~71) → `if (isFreshInstall && !engineLatch) {`
4. `if (!meta.cryptoSecretKey) {` (~90) → `if (!meta.cryptoSecretKey && !engineLatch) {`
5. The `catch (error)` block (~94–104): assign `meta = { version: "0.0.0", cryptoSecretKey: crypto.randomUUID() }` first, then wrap the existing `console.warn(...)` and `fs.writeFileSync(...)` in `if (!engineLatch) { … }`, keeping their text. A comment line: a latched boot reads meta.json and writes nothing.
6. `} else if (!building) {` (~344) → `} else if (!building && !engineLatch) {`, with a comment above that branch: a latched dev boot takes no lock (it opens nothing and writes nothing). Inside that branch, after the existing `console.log(\`[db] previous shutdown: …\`)`, add:
   ```ts
   	// The engine rows after the lock (./engineConversion/state), read from
   	// disk again: the lock wait can outlast another process's conversion.
   	const engineDecision = decideEngineAfterLock(
   		readEngineBootFacts({ dataDir: dbConfig.dataDir, dbPath: dbConfig.dbPath, metaPath }),
   		// @ts-ignore — a Vite define; absent under vitest
   		{ appVersion: typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : null }
   	)
   	if (engineDecision.row === "failed") engineState = engineDecision.state
   	else if (engineDecision.row === "convert")
   		engineState = convertEngineAtBoot(engineDecision.cause)
   ```
   (Place the `@ts-ignore` where tsc needs it; follow how ~705–708 does it.)
7. Just above the `if (overlappingBootPass) {` block (~334), add the seam as a function declaration with this doc comment (words may be tightened, not changed in meaning): "The conversion seam: where a data folder made by another engine, or a conversion that did not finish, is acted on. This build carries no converter wiring, so every row that reaches it serves the refused page; the engine-swap lane fills it."
   ```ts
   function convertEngineAtBoot(cause: EngineBootCause): EngineBootState {
   	return { kind: "refused", cause, dataDir: dbConfig.dataDir, dbPath: dbConfig.dbPath }
   }
   ```
8. The module-scope handle (~380–385). Add, just above it:
   ```ts
   /** The one way this module opens a handle: guarded, with the schema. */
   function openDatabaseHandle(path: string) {
   	return guarded(drizzle(path, { schema }))
   }
   ```
   and a stub with a doc comment ("The `db` of a boot that serves an engine page: it opens nothing. `$client` reads as undefined, so `closeDatabase()` has nothing to close; any other property throws the `EngineBootRefusal`, so a query that skipped `dbReady` names the page's cause."):
   ```ts
   function engineStubDatabase(state: EngineBootState): ReturnType<typeof openDatabaseHandle> {
   	const refusal = new EngineBootRefusal(state)
   	return new Proxy({}, {
   		get(_target, property) {
   			if (typeof property === "symbol" || property === "$client" || property === "then") return undefined
   			throw refusal
   		}
   	}) as unknown as ReturnType<typeof openDatabaseHandle>
   }
   ```
   then change the declaration to
   ```ts
   export let db = engineState
   	? engineStubDatabase(engineState)
   	: openDatabaseHandle(building || overlappingBootPass ? "memory://" : dbConfig.dbPath)
   ```
   Keep the existing comment above it and add one sentence: a boot that serves an engine page gets the stub, so its data folder is never opened. Do not change `reopenDatabase`'s `drizzle(...)` line.
   If tsc rejects `ReturnType<typeof openDatabaseHandle>` before the declaration order allows it, report the exact error rather than restructuring.
9. `initialiseDatabase()` (~530): inside the existing `try {`, before `await runInitialisation()`, add `if (engineState) throw new EngineBootRefusal(engineState)` with a comment: the engine page is the outcome; nothing below may open the folder. (Inside the try so the `finally` still closes the dev boot pass.)
10. `reopenDatabase()` (~836): first statement, with a comment (a boot that serves an engine page refused to open this folder; reopening it is exactly that open): `if (engineState) return { ok: false, error: new EngineBootRefusal(engineState) }`
11. The bottom gate (~895–903): `if (!isDatabaseUnopenableError(error)) throw error` → `if (!isDatabaseUnopenableError(error) && !isEngineBootRefusal(error)) throw error`, and one sentence in its comment: an engine page is also a state the app boots into.

## Edits — `src/lib/server/startup/index.ts` (only these lines)
1. Imports: `isEngineBootRefusal` and `type EngineBootState` from `"$lib/server/db/engineConversion/state"`; `describeEngineBootState` from `"$lib/server/db/engineConversion/page"`.
2. `DatabaseState` (~715): add the variant `| { ok: false; engine: EngineBootState }`. In its doc comment replace "Only `DatabaseUnopenableError` lands here." with "`DatabaseUnopenableError` lands here as `error`; an `EngineBootRefusal` lands here as `engine`, the page served instead of opening a database made by another engine or after a conversion that stopped (`db/engineConversion`)." and keep the following sentence ("Anything else still rejects…").
3. `runStartupTasks()` catch (~748): before `if (!isDatabaseUnopenableError(error)) throw error`, add
   ```ts
   		if (isEngineBootRefusal(error)) {
   			databaseState = { ok: false, engine: error.state }
   			console.error(describeEngineBootState(error.state))
   			return
   		}
   ```
Nothing else in this file changes (`restartAfterRecovery` stays: `reopenDatabase` refuses for an engine state by itself).

## Edits — `src/hooks.server.ts` (only these lines)
In the `if (!databaseState.ok)` block (~181–205), between the `if (!isRecoveryRequestAllowed(event)) { response = renderUnavailablePage() }` branch and the `/recovery` branch, insert:
```ts
		} else if ("engine" in databaseState) {
			// A database made by another engine, or a conversion that stopped
			// (db/engineConversion): its page on every path, `/recovery`
			// included. Recovery's restart reopens the folder, which is what
			// this state refuses.
			const { renderEngineBootPage } = await import(
				"$lib/server/db/engineConversion/page"
			)
			response = renderEngineBootPage(databaseState.engine)
```
so the remote peer still gets the bare 503 from the existing first branch, untouched. If tsc then complains at `renderDatabaseUnopenablePage(databaseState.error, …)`, narrowing is wrong: report it; do not cast.

## New test — `src/lib/server/db/engineConversionBoot.int.test.ts` (Write)
Model it on `unopenableBoot.int.test.ts` (read it whole): `vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })`; save and restore `SERENE_PUB_DATA_DIR` and `SERENE_PUB_DEV_ENGINE_CONVERSION` (delete the switch in `beforeEach` unless a test sets it); `afterEach`: `vi.restoreAllMocks()`, `vi.doUnmock("$app/environment")`, `vi.resetModules()`; `afterAll` removes the temp root. Silence `console.log`/`console.error` with spies where the test does not read them.

Helpers:
- `placeFolder(name, { pgVersion?: string | null, meta?: object | null, dbFolder?: boolean = true, beside?: string })` → creates `<root>/<name>/data/serene-pub.db` (unless `dbFolder: false`) holding `PG_VERSION` (`${pgVersion}\n` when given), `global/pg_control` (64 random bytes from `crypto.randomBytes`) and `base/1/1259` (32 random bytes); writes `meta.json` (JSON) when `meta` is given; when `beside` is given creates `<data>/<beside>/PG_VERSION` = "16\n". Returns `{ appRoot, dataDir, dbPath, metaPath }`. These are fake folders: nothing ever opens them, and every test proves nothing did.
- `hashTree(dir)` → a sorted array of `relativePath + "\t" + (directory ? "dir" : sha256(content))` for every entry under `dir`, recursively (content hashes, never sizes: a rewritten `global/pg_control` keeps its size).

Tests (each sets `process.env.SERENE_PUB_DATA_DIR = appRoot`, `vi.resetModules()`, then `await import("./index")`, which must RESOLVE):
1. **latch, Postgres 15, meta.json present** (`{ version: "0.6.0", cryptoSecretKey: "keep-me" }`): `hashTree(dataDir)` before == after (after `dbReady` settled and `closeDatabase()` awaited); `dbReady` rejects with `isEngineBootRefusal` true, `state.kind` "latched", `state.cause` `{ what: "engine", found: "15", running: 16 }`; `() => (mod.db as any).select` throws an `EngineBootRefusal`; meta.json parsed has no `lock` and no `lastShutdown`.
2. **latch, Postgres 18, no meta.json**: hashes equal; `meta.json` does not exist afterwards; state latched, found "18".
3. **latch, an unfinished swap**: `meta = { version: "0.6.0", cryptoSecretKey: "keep-me", engineConversion: { stage: "swap" } }`, `dbFolder: false`, `beside: "serene-pub.db.pg16-20261120"`: hashes equal; `serene-pub.db` still does not exist (never a fresh install); state latched, cause `{ what: "unfinished", stage: "swap" }`.
4. **dev with the switch, Postgres 15**: `SERENE_PUB_DEV_ENGINE_CONVERSION = "1"`, meta present: `hashTree(dbPath)` unchanged (meta.json takes the lock here, which is expected); `dbReady` rejects refused, cause engine found "15"; after `closeDatabase()` meta.json has no `lock`, `cryptoSecretKey` still "keep-me".
5. **a recorded failure, same app version**: meta with `engineConversion: { stage: "export", failure: { stage: "export", reason: "the export process was killed", appVersion: null } }`, `pgVersion: "16"`: `dbReady` rejects with state `{ kind: "failed", stage: "export", reason: "the export process was killed" }` (plus paths); `hashTree(dbPath)` unchanged.
6. **production, Postgres 15, no switch**: `vi.doMock("$app/environment", () => ({ building: false, dev: false, browser: false, version: "test" }))` before the import: the import resolves; `dbReady` rejects refused (NOT latched), cause engine found "15"; `hashTree(dbPath)` unchanged; `closeDatabase()`. (The mock is undone in `afterEach`; that also restores the transaction guard's mode, which follows `dev`.)
7. **startup over a latched folder** (Postgres 15, meta present): `await import("$lib/server/startup")`; `appReady` resolves; `getDatabaseState()` is `{ ok: false, engine: { kind: "latched", … } }`; exactly one `console.error` call contains "This data folder was made by a different database engine." and "SERENE_PUB_DEV_ENGINE_CONVERSION=1"; `hashTree(dbPath)` and meta.json's bytes unchanged; then `closeDatabase()` from `./index`.

## Done means
Run each, under the shared lock (one at a time; never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/db/engineConversionBoot.int.test.ts src/lib/server/db/unopenableBoot.int.test.ts src/lib/server/db/engineConversion/state.test.ts src/lib/server/db/engineConversion/page.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4a-w2-1.log 2>&1"`
Then `npx prettier --check` on the four files you touched, and `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4a-w2-tsc.log 2>&1`: report every error in your four files (none expected) and name, without fixing, any in other files. The supervisor runs the wider suites.

## Stop and ask (in your report, and stop that part) when
a property access on the stub at import time breaks a test (report which property and which module; do not widen the stub's list), tsc needs a cast or a restructure beyond this brief, any other file must change, or a dev server is up.

## Report
Final message, under 500 words: files touched; each numbered edit done (or why not); test counts and log paths; prettier, tsc; the `pgrep` results you saw; deviations; Noticed-not-done.
