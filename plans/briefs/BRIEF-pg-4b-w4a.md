# BRIEF pg-4b-w4a — wire the conversion into the boot: the decision rows, the converting state, Try again, the second boot

Read `plans/briefs/BRIEF-pg-4b-common.md` first; every rule in it binds you. Worker id: `w4a`. Worker `w4b` runs at the same time on the pages, the hooks gate and the health mapping (disjoint files); the contract between you is below — keep to it exactly.

## Where the tree is when you start
- The app's engine is `@electric-sql/pglite` 0.5.15 (Postgres 18); `RUNNING_ENGINE_MAJOR = 18`; every app open passes `engine18OpenOptions()` / `engine18CreateOptions()` (`engineConversion/engines.ts`); the 0.5.3 fixtures are converted lazily in tests.
- `engineConversion/record.ts` (w2): `CONVERSION_FROM_MAJOR = 16`, `CONVERSION_TO_MAJOR = 18`, `patchEngineConversionRecord`, `clearEngineConversionFailure(metaPath) → { cleared, resumesSwap }`.
- `engineConversion/boot.ts` (w2): `CONVERSION_LOCK_LENGTH`, `planBootConversion(paths, { dataVersion })`, `convertAtBoot({ paths, plan, appVersion, archiveMeta, onStage, failAt }) → { ok: true, keptAs, archive } | { ok: false, stage, reason }` (never throws; writes the record; sweeps old working folders; swaps; deletes the working folder before flagging `done`), `resumeSwap(paths, record, appVersion)` (sync; shapes (a)/(b)/(c)), `recordInterruptedAttempt(paths, record, appVersion)` (sync). Read these files first.
- `lock.js`: the heartbeat has `setLockLength(ms)`; `DEFAULT_LOCK_LENGTH`.
- The supervisor has already added to `state.ts` the **contract** below (the `converting` kind, `EngineConvertingState`, `activeEngineConversion()`, `setActiveEngineConversion()`); you own `state.ts` from here.

## The decision table you implement (state it in comments the way `state.ts` does; this is the lane's ruling, from the lead's corrections of 2026-11-23, which win over older text)
Before the lock (`decideEngineLatch`, dev only — `esm-env`/`$app/environment` `dev`, true under vitest):
- **0a.** This process is already converting (`activeEngineConversion()` is set, e.g. a Vite SSR re-evaluation): the stub `db` with that converting state; no lock, no write, nothing decided again.
- **0b.** Dev and the switch `SERENE_PUB_DEV_ENGINE_CONVERSION` is not `"1"`: the record has any `stage` other than `"done"` (with or without a failure) → **latched, unfinished**; else a numeric `PG_VERSION` other than 18 → **latched, engine**. Latched = stub `db`, the latch page, nothing written (meta.json not created/repaired, no lock, no open). Owner ruling PG10 (2026-11-23): "Dev shows the latch page and does nothing, even with a half-finished conversion" — a recorded `swap` is NOT resumed in dev without the switch.
After the lock (`decideEngineAfterLock(facts, { appVersion })`, production, and dev with the switch — identical):
- **1.** `stage === "swap"`: no failure, or a failure recorded by a different app version → **resume the swap** (`resumeSwap`, synchronous, before anything constructs an engine); a failure from this app version → **failed**.
- **2.** Any other `stage` except `"done"`, no failure → **interrupted**: `recordInterruptedAttempt` (records "the previous attempt stopped at the ‹stage› step", deletes the working folder and the attempt's archive files) → **failed**. Owner ruling PG7: "The page has a "Try again" button; nothing retries by itself."
- **3.** A failure recorded by this app version (null equals null, as under vitest) → **failed**. A failure from a different version is history and falls through (an update is a deliberate act).
- **4.** `PG_VERSION` is `"16"` → **convert** (owner ruling PG4: "By itself at the first start of the new version").
- **5.** Otherwise → the ordinary open: a missing/damaged `PG_VERSION`, no folder, 18, and **any other major (15, 17, 19…)** — which then fails to open and lands on the unopenable page with `/recovery` exactly as pg-4a-fix made production do. There is **no refused page any more**: remove the `refused` kind, `convertEngineAtBoot` and every use of them in your files (w4b removes the refused copy from `page.ts`).

## The contract with w4b (already in `state.ts`; do not change these shapes)
```ts
export type EngineBootState =
  | { kind: "latched"; cause: EngineBootCause; dataDir: string; dbPath: string }
  | { kind: "failed"; stage: string; reason: string; dataDir: string; dbPath: string }
  | EngineConvertingState
export interface EngineConvertingState {
  kind: "converting"
  stage: EngineConversionStage | "swap"   // updated as the conversion moves
  dataDir: string; dbPath: string
  archive: string      // absolute path of the backup in the old format being written
  keptAs: string       // absolute path the original folder will be kept at
  lowMemory: boolean   // PG6: the memory measurement fell below the starting rule
  startedAt: string    // ISO
}
export function activeEngineConversion(): EngineConvertingState | null   // on globalThis
export function setActiveEngineConversion(state: EngineConvertingState | null): void
```
`$lib/server/startup` exports (you write it): `retryEngineConversion(): Promise<{ started: boolean }>` — resolves as soon as the new attempt has started (by then `activeEngineConversion()` is set for a conversion, or the swap was resumed synchronously); the rest continues in the background. `started: false` when the state is not `failed`, when a conversion is already running, or in dev without the switch.
w4b's health mapping: `getDatabaseState()` `{ ok: false, engine: { kind: "converting" } }` → `"starting"`; while the first boot converts, `appReady` is pending, which already reads `"starting"`.

## What to build
1. **`state.ts`**: the rows above (`decideEngineLatch`, `decideEngineAfterLock` returning `{ row: "open" } | { row: "failed"; state } | { row: "interrupted"; stage } | { row: "resume-swap" } | { row: "convert" }`); drop the `dev` option from `decideEngineAfterLock`; remove `refused`. Keep `readEngineBootFacts` read-only and never throwing; keep `isEngineBootRefusal` duck-typed. Update the module header (it holds the converting state on `globalThis` now; still opens nothing, takes no lock, writes no file).
2. **`db/index.ts`** (**`pgrep -af "vite dev|build/index.js"` and check each hit's cwd before EVERY edit**; a hit in this repo → stop and report "blocked on a dev server"):
   - Row 0a/0b at the existing latch site (~60–76). Rows 1–5 at the existing post-lock site (~411–428): one function applies a decision (used here and by the retry): resume-swap → `resumeSwap` now (outcome ok: recompute `treatAsFreshInstall = isFreshInstall || !fs.existsSync(dbConfig.dbPath)` — a missing `serene-pub.db` with a kept original beside it is never a fresh install; remember the outcome for the upgrade note; not ok → failed state); interrupted → `recordInterruptedAttempt` → failed; failed → that state; convert → `planBootConversion(paths, { dataVersion: meta.version })`, `archiveMeta` = `meta.json` as read now without `lock` (before anything is stamped), the converting state (`stage: "preflight"`), `setActiveEngineConversion(state)`.
   - `export let db` stays the stub while any engine state is set (the converting state included).
   - `initialiseDatabase()`: when converting, run the conversion first: `lockHeartbeat.setLockLength(CONVERSION_LOCK_LENGTH)`; `convertAtBoot` with `onStage` updating the converting state (a new object each time) and `setActiveEngineConversion`; afterwards (in `finally`) `setLockLength(DEFAULT_LOCK_LENGTH)` and `setActiveEngineConversion(null)`. Failure → the failed state, then `throw new EngineBootRefusal(state)` as today. Success → clear the engine state, recompute `treatAsFreshInstall` as above, re-read `meta` (`readMetaFile`), assign `db = openDatabaseHandle(dbConfig.dbPath)` (the live binding importers see), log the success sentence once (★ below), continue into `runInitialisation()` unchanged. Keep the conversion's promise in a module variable so `closeDatabase()` awaits a running conversion before it stops the heartbeat (pg-3: the converter re-raises SIGTERM only when its listener is the only one; the app's shutdown must wait for it).
   - After `runInitialisation()` succeeds in a boot that converted or resumed a swap: write one upgrade note (best effort: log and continue on error) with `writeUpgradeNotes` (`attic/notes.ts`, imported dynamically) — topic `"engine-conversion"` (🚧★; add it to `UpgradeNoteTopic` with a one-line comment), event `"upgrade:engine-conversion"` (🚧★), `objectLabel: "Database engine"`, summary ★ "The database was moved to a newer database engine (Postgres 16 to 18) and checked against the original. The original is kept as ‹keptAs file name› in the data folder, and a backup in the old format was written to backups/‹archive file name›." Only the boot that converted writes it (a second boot writes nothing). Admin › History is admin-only (`sockets/adminLogbook.ts`), so file names are fine there.
   - The dev `await dbReady` at the bottom (~1009): skip it while the converting state is set (cold-review correction 4: otherwise it blocks the module for the whole conversion and no page can show).
   - `export function beginEngineConversionRetry(): boolean` — synchronous; only from the `failed` state, never while a conversion runs, never in dev without the switch: `clearEngineConversionFailure(metaPath)`, re-read the facts, decide (`decideEngineAfterLock`), apply (the same function as boot), set `db` (stub while converting/failed; `openDatabaseHandle` when the decision is to open or the swap was resumed), `dbReady = initialiseDatabase()` with `void dbReady.catch(() => {})`; return true.
   - `reopenDatabase()` keeps refusing while any engine state is set. No new top-level `await`.
3. **`startup/index.ts`** (pgrep rule applies): `retryEngineConversion()` per the contract, modelled on `restartAfterRecovery()`: refuse unless `databaseState` is the engine `failed` state; call `beginEngineConversionRetry()`; set `databaseState` to `{ ok: false, engine: activeEngineConversion() }` when a conversion started; in the background await the new `dbReady`: ok → `databaseState = { ok: true }`, `appReady = runStartupTasks()`, then attach sockets as `restartAfterRecovery()` does; an `EngineBootRefusal` → its state (log `describeEngineBootState` once); a `DatabaseUnopenableError` → that state; anything else → logged, `databaseState` back to the failed state with reason "the conversion stopped unexpectedly". `DatabaseState` admits the converting state (it is an `EngineBootState`).
4. **Upgrade note topic**: `attic/notes.ts` — add `"engine-conversion"` to `UpgradeNoteTopic` only.
5. **`vitest.config.ts`**: add `src/lib/server/db/engineConversionBoot.int.test.ts` and `src/lib/server/db/engineConversion/boot.int.test.ts` to `serialInt` (they run conversions of ~1 GB peak each); extend the comment above `serialInt` with one sentence saying why.
6. **Tests** — `src/lib/server/db/engineConversionBoot.int.test.ts` (through the real module; `bootOn` pattern; `vi.setConfig` 60 s per test is not enough for a conversion: give conversion tests 180 s; skip under `CI=true` as the file does). The dev switch is set only inside this test file and restored (the file already does this). `SERENE_PUB_DATA_DIR` is redirected inside the test, never on a command line.
   - **PG10's proof:** dev, no switch, a recorded `swap` in each of the three on-disk shapes — (a) the flag written, `serene-pub.db` still Postgres 16, the working folder holding a target; (b) only `serene-pub.db.pg16-<stamp>` and the working folder present, no `serene-pub.db`; (c) `serene-pub.db` already Postgres 18 with the kept original and the working folder beside it ((c) is the one only the record stops) — each → latched (unfinished, `swap`), content hashes of every file of the data folder identical before and after, no lock, `serene-pub.db` never created in (b). Fake folders are fine (nothing opens them).
   - dev, no switch, Postgres 16, no record → latched (engine); hashes identical.
   - **Dev with the switch converts:** a real Postgres 16 folder (`placePg16Small`) → `await mod.dbReady` resolves; the record is `done`; `serene-pub.db` reads 18, `serene-pub.db.pg16-<stamp>` reads 16, the archive and companion are in `backups/` and pass `inspectArchive`; no working folder; the database's own rows are present (rows `placePg16Small` wrote in `public.users`/`lorebooks` are still there — nothing was seeded afresh); `SHOW fsync` = on, `wal_sync_method` = open_datasync, `max_wal_size` = 64MB on the app's open of the converted folder; one upgrade note with topic `engine-conversion`. Then `closeDatabase()`, a **second boot** of the same folder: `dbReady` resolves, no conversion (`activeEngineConversion()` stays null, the record's `id` unchanged, still exactly one kept folder and one archive, no second note).
   - **Production converts by itself:** `vi.doMock("$app/environment", () => ({ building: false, dev: false, browser: false, version: "test" }))` (undo after; it flips the transaction guard to warn), no switch, a real Postgres 16 folder → it converts and swaps and the result opens (`openDatabase` passes). The production path needs `__APP_VERSION__` (a build-time define absent under vitest: `vi.stubGlobal` it, restored) and checks the migration set: get as far as you can; if a production-only check unrelated to the conversion stops initialisation, assert conversion + swap + a clean open, and say exactly what stopped it in your report.
   - **Interrupted at each stage, next boot** (dev with the switch, and once in production): a hand-made record at each of `preflight … archive` with a working folder and an `archive.partial` → `failed` with "the previous attempt stopped at the ‹stage› step", the working folder and partial gone, the database folder's hashes unchanged, nothing converted; the same at `swap` in shapes (a), (b), (c) built from one real converted target (make it once per file with `planBootConversion` + `convertDirectory` or `convertAtBoot` on a copy, then copy folders to build each shape) → resumes, opens, `done`, never a fresh install (the original rows present).
   - **Try again:** a recorded failure from this app version on a real Postgres 16 folder → startup serves `failed`; `startup.retryEngineConversion()` → `{ started: true }`, `activeEngineConversion()` is set right after; wait for the new `appReady`/`dbReady` → `getDatabaseState().ok === true`, the folder converted. `retryEngineConversion()` from a non-failed state → `{ started: false }`.
   - Keep pg-4a's other tests meaningful under the new rows (dev + switch + Postgres 15 → the ordinary open → unopenable, never an engine state; production + 15/17 → unopenable with `/recovery`; a non-numeric `PG_VERSION` → today's path). Update `state.test.ts` for every row, including 0a and the swap-failure-from-another-version row.
   Remove only the test-made folders, by exact name.

## Supervisor notes on boot.ts (read before wiring)
- `recordInterruptedAttempt` throws if `meta.json` cannot be parsed (its record write refuses). It runs in a synchronous block at module scope: wrap it (and, defensively, `resumeSwap`) so a throw becomes the `failed` state with reason "the conversion stopped unexpectedly" — a throw at module scope would kill the module evaluation.
- `convertAtBoot` records a failure for an unexpected error too, so Try again can clear it.
- The current state of `state.ts` already has the contract added and `finishedAt?: string | null`; the `refused` kind is still there for you to remove. `page.ts` fails `tsc` on the new kind until w4b finishes.

## Logging
When a conversion starts, log `describeEngineBootState(state)` (from `engineConversion/page.ts`, w4b adds the `converting` case) once with `console.log`. A failure is logged once by startup as today.

## ★ sentences you write (exact)
- Console, success: `[db] Done. The database was moved to a newer database engine and everything was checked against the original. The original is kept as ‹keptAs path› and a backup in the old format is at ‹archive path›.`
- The upgrade note summary above.
(The page sentences are w4b's.)

## Files owned
`src/lib/server/db/engineConversion/state.ts`, `src/lib/server/db/engineConversion/state.test.ts`, `src/lib/server/db/index.ts`, `src/lib/server/startup/index.ts`, `src/lib/server/db/engineConversionBoot.int.test.ts`, `src/lib/server/attic/notes.ts` (the topic only), `vitest.config.ts` (`serialInt` only).

## Out of scope
`page.ts`, `hooks.server.ts`, `controlRoutes.ts` and their tests (w4b); `boot.ts`/`record.ts` (report a defect instead of fixing it); NOMENCLATURE; docs; recovery.

## Stop and ask when
A row cannot be built as stated; `boot.ts` misbehaves; a sentence a person reads is needed beyond the ★ list; a file outside Files owned must change.

## Done means
- `tsc` 0 except errors in w4b's files caused by its still-open work (name them).
- Under the lock, green: `src/lib/server/db/engineConversionBoot.int.test.ts src/lib/server/db/engineConversion/state.test.ts src/lib/server/db/engineConversion/boot.test.ts src/lib/server/startup src/lib/server/attic/upgrade.tiny.int.test.ts src/lib/server/db/unopenableBoot.int.test.ts src/lib/server/db/engineOpen.int.test.ts`. Report counts, each file's duration, and each failure's output.
- `npx prettier --check` on your edited files.

## Report
Common brief's shape, plus the decision table as built (file:line per row).
