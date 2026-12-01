# REPORT st-1-w1

Status question: none relayed; all work done except one verification (below).

## Changed files
- `src/lib/server/db/index.ts` (step writes only), `src/lib/server/startup/index.ts` (step writes only), `src/lib/server/launcher/controlRoutes.ts`, `controlRoutes.test.ts`
- new `src/lib/server/startup/progress.test.ts`, `progress.int.test.ts`
- `progress.ts`: NOT changed.

## Writes (db/index.ts lines: 509 engine list, 553-560 lock, 697-716 backup/update, 795-816 engine run, 906 failed end, 1158 update end, 1239 reopen, 1272 retry; startup/index.ts lines 785-828)
1. First pass + lock: `beginStartupProgress()`, 1 s timer -> `startStartupStep("lock")`, `finishStartupStep("lock")` around the existing `await acquireDatabaseLock()` (inside the `!building && !engineLatch` block; timer cleared in a `finally`). No top-level await added.
2. `listStartupStep("engine")` after `setActiveEngineConversion(state)` in `applyEngineDecision`.
3. `runEngineConversion`: start at inner run start; fail on `!outcome.ok`; finish on ok.
4. `runMigrations()`: `hasPendingMigrations` (dynamic import from ./backup) at top; lists update / backup; start/finish backup around `backupBeforeMigrations`; start update before `runMigrationsWithUpgrades`.
5. `finishStartupStep("update")` last statement of `runInitialisation()`.
6. `initialiseDatabase()`: `catch (error) { endStartupProgress("failed"); throw error }` between try and finally (overlap throw stays outside).
7. `beginStartupProgress()` in `reopenDatabase()` (after the engineState guard, before `initialiseDatabase()`) and in `beginEngineConversionRetry()` (after `clearEngineConversionFailure`, before `decideAfterLockNow()`).

startup/index.ts `runStartupTasks()` (after `await dbReady`): `atticExists` check, old-data/finish steps, per-task progress, `endStartupProgress("failed")` before a critical rethrow, `finishStartupStep("finish")` + `endStartupProgress("ok")` after the loop.

Pass-end check: every pass begin (first, reopen, retry) ends on dbReady failure (write 6), critical task throw, or loop end. `restartAfterRecovery()` / `finishEngineRetry()` call `runStartupTasks()` and need no writes; their dbReady failures are ended by write 6. A `reopenDatabase()` early return (engineState) begins no pass.

## Choices
- `atticExists` is wrapped: `import(...).then(...).catch(() => false)`, so a failed look can never leave the pass running (it would reject appReady with the pass open). Costs only the old-data display.
- old-data -> finish handover happens after the `pipelines` task (found by name, `findIndex`); `finish` total = tasks after `pipelines` (or all tasks when no attic). If no task is named `pipelines` and an attic exists, old-data never ends (not the case today).
- Health: `healthStartupStep()` exported from controlRoutes.ts; `ControlDeps.startupStep` seam added (required field, defaultDeps uses the real reader); `attentionOf()` uses the existing `outcomes` map. Detail only for key `engine`.
- Import graph: `engineConversion/state.ts` imports node fs/path + `./record` (-> `../lock.js`, node-only); `engineConversion/page.ts` imports `../unopenablePage` (-> `./errors`: fs, drizzle-orm, type imports only). None opens a database.

## Tests
- `startup/progress.test.ts`, `startup/progress.int.test.ts`, `launcher/controlRoutes.test.ts`, `shared/conformance/commentHistory.test.ts`: 4 files, 81 tests passed (`scratchpad/st-1-w1-1.log`). The int test passes with `update`/`backup` allowed but not required (a template copy may be current); asserts nothing else but `finish`.
- `bootMarkers.int`, `recovery.int`, `engineConversion/boot.test.ts`: passed; `recoveryRestart.int.test.ts`: SKIPPED (its fixture dir in /tmp is absent, 2 skipped) (`st-1-w1-3.log`).
- `attic/upgrade.engine.int.test.ts`: 2 passed, 268 s (`st-1-w1-4.log`).
- `db/engineConversionBoot.int.test.ts`: NOT verified: my foreground 590 s limit expired (exit 124, no failure output; `st-1-w1-5.log`). Needs a longer run by the supervisor.
- tsc (`st-1-w1-tsc.log`): 2 errors, both in `src/hooks.server.startupGate.test.ts` (w2's file); none in mine.
- prettier: progress.test.ts, progress.int.test.ts, controlRoutes.ts clean. `startup/index.ts`, `db/index.ts`, `controlRoutes.test.ts` fail the check, but HEAD's versions already fail it (existing line-wrapping drift); I did not reformat them.

## Noticed, not done
- recoveryRestart.int.test.ts depends on a scratchpad fixture from another session and silently skips.
- Existing prettier drift in the three files above.
