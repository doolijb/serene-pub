# BRIEF st-1-w1 — the start-up progress record's writers, its tests, and health — 2026-11-24

Supervisor: lane st-1 (start-up status). Repo: `/home/jody/github/serene-pub` (app only). Use absolute paths; your cwd resets between shell calls.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`: the SDK is untouched.)

Also: never `prettier --write`; never `git checkout` / `restore` / `stage`; never start a server; never `kill -9` anything; never pipe vitest into `head`. You cannot wait on background work: run every command in the foreground.

## Goal

Start-up gains an in-memory record of what it is doing (the **start-up steps**). The record module already exists, written by your supervisor: `src/lib/server/startup/progress.ts`. **Read it first, whole.** Your job: (1) its unit test, (2) the writes at the existing step boundaries in `db/index.ts` and `startup/index.ts`, (3) two new fields in the launcher health body, (4) one int test that boots for real and checks the record.

A second worker (w2) is building the status page and the request gate in `hooks.server.ts` at the same time, against the same `progress.ts` API. **Do not change any exported name or signature in `progress.ts`.** If you find a bug in it, fix it minimally and say exactly what you changed in your report.

## Files owned (the only files you may edit)

- `src/lib/server/startup/progress.ts` (bug fixes only, see above)
- new `src/lib/server/startup/progress.test.ts`
- new `src/lib/server/startup/progress.int.test.ts`
- `src/lib/server/db/index.ts` — ONLY the step-boundary writes listed below. Nothing else changes there: not the engine decision table, not the conversion logic, not the order of anything.
- `src/lib/server/startup/index.ts` — ONLY the step writes listed below.
- `src/lib/server/launcher/controlRoutes.ts` and `src/lib/server/launcher/controlRoutes.test.ts`

## Files readable

Anything. In particular: `plans/briefs/BRIEF-st-1.md` (the lane brief; its corrections block rules), `src/lib/server/db/engineConversion/state.ts` (`activeEngineConversion`), `src/lib/server/db/engineConversion/page.ts` (`engineConversionStageText`, already exported), `src/lib/server/db/backup.ts` (`hasPendingMigrations`, `backupBeforeMigrations`), `src/lib/server/attic/index.ts` (`atticExists`), `src/lib/server/startup/recoveryRestart.int.test.ts` (a real-boot int test to model on).

## Out of scope (written down, never built)

`hooks.server.ts`, the status page, `engineConversion/page.ts` (w2's); docs and NOMENCLATURE (later); `engineConversion/{stages,run,engines,boot,state,record}.ts`, `children/**`, `db/recovery.ts`, `db/engineConversionBoot.int.test.ts` (another lane, pg-8, is editing those right now: do not touch them); `launcher/` (Go), `android/`; no migration, no setting, no new socket event. No finer progress inside `backupDatabase`, `runMigrationsWithUpgrades` or `restoreFromAttic`: do not add callbacks inside them.

## Rules you must keep (quoted from CLAUDE.md and the lane brief)

- "Never add a top-level `await` to `src/lib/server/db/index.ts`; await `dbReady`." The lane brief corrects it: "a top-level await already exists in `db/index.ts`; the rule is to ADD none." The existing `await acquireDatabaseLock()` (~line 540) and the dev `await dbReady` (~1263) stay exactly as they are; you add none.
- `progress.ts` is a leaf: it imports nothing. `db/index.ts` and `startup/index.ts` import from it statically; it must never import from `db/` or `startup/index.ts`.
- "Inside `db.transaction(async (tx) => …)` use only `tx`." (You should not need a transaction.)
- Comments state the rule, never history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses phrases like "no longer", "used to", "previously", a migration number cited as history. Run it.
- No raw error, id or internal task name to a person (the labels in `progress.ts` are the only words a person sees; task names never).
- PG8 (owner, 2026-11-19): a stopped engine conversion stays on the failure page and health answers `state: "ready"` for it. **That does not change.**

## The record's lifetime (decided; build exactly this)

One **pass** = one run of `initialiseDatabase()` plus the start-up tasks that follow it. A pass begins in `db/index.ts` and ends in `startup/index.ts` on success, or in `db/index.ts` when `initialiseDatabase()` throws. Every begin must be followed by an end on every path, or the request gate shows "starting" forever.

## Writes in `src/lib/server/db/index.ts` (static import from `$lib/server/startup/progress`)

1. **First pass begins, and the lock step** — inside the existing `} else if (!building && !engineLatch) {` block (~536), before the lock: call `beginStartupProgress()`. Around the existing `await acquireDatabaseLock()` line: start a timer of about 1 s that calls `startStartupStep("lock")` if the wait is still going; when the await resolves, clear the timer and call `finishStartupStep("lock")` (a no-op when the step never started). Rule from the lane brief: "A lock refusal ends the process (`lock.js` ~88, `db/index.ts` 270–273), so `lock` never shows as failed: do not build that state for it." Do not add `beginStartupProgress()` in the `overlappingBootPass` branch or the latched case: those evaluations must not wipe the record of a pass already running.
2. **Engine listed** — in `applyEngineDecision`, `case "convert"`, after `setActiveEngineConversion(state)`: `listStartupStep("engine")`.
3. **Engine runs** — in `runEngineConversion`, at the start of the inner run: `startStartupStep("engine")`; when `outcome.ok`: `finishStartupStep("engine")`; when not ok: `failStartupStep("engine")`. (Leave the stage writes as they are: the stage stays with its owner.)
4. **Backup and update listed, then run** — at the top of `runMigrations()`: `const pending = await hasPendingMigrations(db, dbConfig.migrationsDir)` (imported dynamically from `./backup` as its neighbours are; one cheap query). When `pending`: `listStartupStep("update")`, and when also `!treatAsFreshInstall`: `listStartupStep("backup")` (these are exactly the conditions under which `backupBeforeMigrations` takes a backup). Then: `startStartupStep("backup")` just before `backupBeforeMigrations(...)` and `finishStartupStep("backup")` after it (only when backup was listed); `startStartupStep("update")` just before `runMigrationsWithUpgrades(...)` (only when pending). Data upgrades are anchored to migrations, so "migrations or data upgrades pending" is `pending`.
5. **Update ends after the defaults sync** — the seed sync counts as part of the update step: call `finishStartupStep("update")` as the last statement of `runInitialisation()` (after the seed-sync block). A no-op when update never started.
6. **A pass that throws ends failed** — in `initialiseDatabase()`, add a `catch (error) { endStartupProgress("failed"); throw error }` to the existing `try { … } finally { … }` (the `overlappingBootPass` throw sits before the `try` and must stay outside it). `endStartupProgress("failed")` marks the step still running failed and the waiting ones skipped.
7. **Later passes begin afresh** — `reopenDatabase()`: `beginStartupProgress()` after its `if (engineState) return …` guard, before `initialiseDatabase()`. `beginEngineConversionRetry()`: `beginStartupProgress()` after all its guards and after `clearEngineConversionFailure` succeeded, BEFORE `decideAfterLockNow()` / `applyEngineDecision()` (so the engine listing lands in the new pass).

## Writes in `src/lib/server/startup/index.ts`

In `runStartupTasks()`, after `await dbReady` succeeded (the catch branches are already ended by `db/index.ts`; add nothing there):

- `const oldData = await atticExists(db)` (dynamic import from `$lib/server/attic`; one catalog query). Inventory fact: the attic is created by the 0.5.3 stash during the update step and dropped by the attic wiring, so it exists exactly while the 0.5 conversion has work left (restore, wiring, or both).
- When `oldData`: `listStartupStep("old-data")`; `startStartupStep("old-data")` before the first task. The 0.5 data conversion is the `attic` task AND the attic wiring, which runs inside the `pipelines` task; so `old-data` stays running from the `attic` task through the end of the `pipelines` task, then `finishStartupStep("old-data")` (whatever the `pipelines` task's outcome: its failure is health's business, as today), then `startStartupStep("finish")` and `setStartupStepProgress("finish", 0, remaining)` where `remaining` is the number of tasks after `pipelines`.
- When not `oldData`: `startStartupStep("finish")` and `setStartupStepProgress("finish", 0, startupTasks.length)` before the first task.
- After each task inside `finish` (success or a logged failure): `setStartupStepProgress("finish", done, total)`.
- A critical task that throws: `endStartupProgress("failed")` before the rethrow (this marks `old-data` failed when the `attic` task threw).
- After the loop: `finishStartupStep("finish")`, then `endStartupProgress("ok")`.
- `building`: nothing (it returns before any of this).

Name the choices you make in your report. `restartAfterRecovery()` and `finishEngineRetry()` call `runStartupTasks()`, so they need no writes of their own; check that every path of both ends the pass (their `dbReady` failures are ended by write 6).

## Health (`src/lib/server/launcher/controlRoutes.ts`)

`HealthBody` gains two fields (names ★, given by the lane brief: `startupStep` and `attention`); every existing field keeps its value and meaning; `state` logic (`healthStateOf`) is untouched.

```ts
export interface HealthStartupStep {
	key: StartupStepKey
	label: string        // STARTUP_STEP_LABELS words
	index: number        // 1-based among the listed start-up steps
	count: number        // start-up steps listed so far (may grow)
	startedAt: string
	detail: string | null // engine only: engineConversionStageText(activeEngineConversion()); else null
}
// HealthBody:
startupStep: HealthStartupStep | null   // runningStartupStep() of progress.ts; null when nothing runs
attention: "engine-stopped" | null      // "engine-stopped" when the startup module is loaded, its appReady settled ok
                                        // (the existing `outcomes` map), and getDatabaseState().engine?.kind === "failed"; else null
```

- Read the record with `runningStartupStep()` (static import of the leaf; health never awaits). `detail`: static import of `activeEngineConversion` from `$lib/server/db/engineConversion/state` and `engineConversionStageText` from `$lib/server/db/engineConversion/page` (both open no database: check their import graphs and say so in your report).
- `ControlDeps` gains test seams only if you need them (`startupStep: () => HealthStartupStep | null` defaulting to the real reader is fine); keep `defaultDeps` the real wiring.
- Purpose (for your doc comments): the launcher (lane st-2) reads `startupStep` to say what start-up is doing in its tray line, and `attention` to tell a stopped conversion apart without changing `state` (owner ST3: the tray says "Needs attention: the database move stopped"). Nothing else reads them.
- Update the module's doc comment and the field doc comments. Tests in `controlRoutes.test.ts`: `startupStep` null with no pass; the running step with its index/count/label during a pass (drive `progress.ts` writers directly); `detail` set for `engine` when `setActiveEngineConversion(...)` holds a converting state, null otherwise; `attention: "engine-stopped"` for a stopped conversion **with `state` still `"ready"` and `ready: true`**; `attention: null` for ready, recovery, failed, starting. Reset the record between tests (e.g. `beginStartupProgress()` + `endStartupProgress("ok")`, or clear `globalThis[Symbol.for("serene-pub.startup.progress")]`) and `setActiveEngineConversion(null)`.

## Tests

1. `src/lib/server/startup/progress.test.ts` (unit): order is always `lock, engine, backup, update, old-data, finish` whatever order steps are listed in; a step never listed is absent (not `skipped`); `finish` listed by `beginStartupProgress()`; `startStartupStep` lists an unknown step; `finishStartupStep`/`failStartupStep` act only on a running step; `endStartupProgress("failed")` → running→failed, pending→skipped, `failedStartupStep()` names it; writers are no-ops after the pass ended; `beginStartupProgress()` starts afresh (a Try again); `runningStartupStep()` index/count/label/progress; `startupProgress()` returns a copy (mutating it changes nothing); **survives a module reload**: write, `vi.resetModules()`, re-import `./progress`, read the same record.
2. `src/lib/server/startup/progress.int.test.ts` (real boot): import `$lib/server/startup` the way existing int tests do (find how the int-test setup points `SERENE_PUB_DATA_DIR` at a temp dir; e.g. read `vitest.config.ts` and an existing `*.int.test.ts` that imports `$lib/server/startup` or `$lib/server/db`), `await appReady`, then assert `startupProgress()`: `phase: "ended"`, `outcome: "ok"`, every listed step `done`, `finish` present with `progress.done === progress.total`, no `lock`/`engine`/`old-data` on a fresh test database. Whether `update` is listed depends on whether the test database had pending migrations when it booted: assert what is true and say why in a comment. Give it a 60 s timeout (`vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })`): int tests that open a DB need it under load.
3. `src/lib/server/launcher/controlRoutes.test.ts` (above).
4. Existing tests that must stay green (edit none of them): `src/lib/server/startup/recoveryRestart.int.test.ts`, `src/lib/server/startup/bootMarkers.int.test.ts`, `src/lib/server/startup/recovery.int.test.ts`, `src/lib/server/attic/upgrade.engine.int.test.ts`, `src/lib/server/db/engineConversion/boot.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts`. Also run `src/lib/server/db/engineConversionBoot.int.test.ts` once at the end (pg-8's file, read-only for you): if it fails, say whether the failure is in your writes or in pg-8's in-flight edits (look at the failing assertion), and do not edit it.

**How to run tests (the shared heavy-test lock; always at least one path; one command at a time; foreground):**

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/st-1-w1-<n>.log 2>&1"; echo exit=$?
```

Then read the log (use `tail -n 60` on the log file, never pipe vitest itself). Standing failing tests you may ignore: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.

Typecheck once at the end, under the same lock: `flock <lock> bash -c "cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/st-1-w1-tsc.log 2>&1"`, and report the errors in YOUR files (other lanes' in-flight files may show errors: list them separately, do not fix them). `npx prettier --check` on every file you touched.

## Stop and ask when

CLAUDE.md §Decisions applies: anything a user sees beyond the given labels, a new name not given here, a setting, a migration, a file outside **Files owned**, or a write that cannot be placed without adding a top-level await or an import cycle. Stop that part and say so in your report.

## Done means

`progress.test.ts`, `progress.int.test.ts`, `controlRoutes.test.ts` green; the existing tests in item 4 green (or a pg-8 cause named); no new tsc error in your files; prettier clean.

## Report

Write your report to `/home/jody/github/serene-pub/plans/briefs/REPORT-st-1-w1.md`: changed files; each write's location as `file:line`; test files run with pass/fail counts and log paths; choices you made; anything in `progress.ts` you changed and why; Noticed, not done.
