# BRIEF pg-5-w1 — the seam, the converting restore, the kept-original kind, the lock setter (server core)

Read `plans/briefs/BRIEF-pg-5-common.md` FIRST and whole: its safety rules, commands and THE DESIGN bind you, and its sentences are the only ones you may use. This brief adds only what is yours.

## Goal
Build §1–§6 of the design in the common brief, in the server, with tests. An old-engine (Postgres 16) backup restores through `restoreBackup` by running the same conversion stages the boot uses; a failure leaves everything as it was; the kept original `serene-pub.db.pg16-<stamp>` joins the set-aside listing as kind `kept-original`.

## Files owned (edit only these)
- `src/lib/server/db/engineConversion/run.ts` — ONLY to extract `convertWorkFolder` (§1). No behaviour change for `convertDirectory`.
- `src/lib/server/db/recovery.ts` — §2, §3, §5, §6, and the one-line `applyCompanionMeta` change (§2 "The record after a restore").
- `src/lib/server/db/lock.js` — ONLY the registry and `setRunningLockLength` (§4). No other behaviour change.
- `src/lib/server/db/recoveryEngine.int.test.ts` — new.
- `src/lib/server/db/recovery.int.test.ts` — add tests; do not weaken existing ones.
- `src/lib/server/attic/restorePath.int.test.ts` — rewrite to assert restores that work (below).
- `vitest.config.ts` — ONLY the `serialInt` array: add `"src/lib/server/db/recoveryEngine.int.test.ts"`, `"src/lib/server/attic/restorePath.int.test.ts"`, `"scripts/check-db-lock.int.test.ts"` (conversions peak around 1 GB each; the last one gains a CLI conversion in a later step).

## Files readable (read, never edit)
`engineConversion/{stages,boot,preflight,record,state,engines,verify}.ts`, `engineConversion/convert.int.test.ts` (how it builds 16 folders, opens the old engine, hashes folders), `engineConversion/boot.int.test.ts`, `scripts/fixtures/populate-pg16.ts`, `attic/testFixture.ts` (`FIXTURES`), `git show HEAD:src/lib/server/attic/restorePath.int.test.ts` (the version before the refusal: the restore flow it asserted is what the rewrite returns to), `src/lib/server/db/lock.test.ts`, `scripts/check-db-lock.js` 98–149.

## Out of scope (written down, never built)
Any page, socket, CLI or doc change (another worker). Any edit to `boot.ts`, `stages.ts`, `preflight.ts`, `state.ts`, `record.ts`, `page.ts`, `db/index.ts`, `hooks.server.ts`, `startup/index.ts`, `lock.test.ts`. A progress page or progress events. A new setting, table, event family or migration. Changing `extractAndVerify`, the 18 path, or the refusal sentences for other majors.

## Details
1. **run.ts.** Move the export→seal block into `convertWorkFolder` as specified; give it its own `begin`/`end` stage clock with the same `failAt` behaviour (`end` throws `EngineConversionStop` "the conversion was stopped on purpose at the <stage> stage (test)" when `failAt === stage`; child points are passed to the stage functions as today). Keep the `working()` measurement (work folder plus the target when it lies outside it). `convertDirectory` keeps its preflight (the `PG_VERSION` and existence checks, memory, disk), copy, then calls `convertWorkFolder({ workDir, target, sourceBytes, archiveTo, onStage, failAt })`, merges `stageMs`, `peakRssMB`, the export bytes and the peak into its own measurements, runs `archive`, then its tail exactly as today. Stage names in the failure must be what they are today (for example a `failAt: "seal"` failure reports `stage: "seal"`).
2. **recovery.ts restore.** Follow §2 step by step. Keep `extractTarGz` private (it already is); call it directly. `directoryBytes` and `preflightDisk` come from `./engineConversion/preflight` (node builtins only: a static import is fine). `convertWorkFolder` and `CONVERSION_LOCK_LENGTH` come ONLY from `await import("./engineConversion/run")` and `await import("./engineConversion/boot")` inside the 16 branch. `CONVERSION_FROM_MAJOR` from `./engineConversion/record` (already imported module). `setRunningLockLength` from `./lock.js` (already imported module). Update `restoreBackup`'s doc comment to state the converting path and the failure rule (rule, not history).
3. **recovery.ts listing.** §5 and §6 exactly. Update the `BrokenDirEntry.kind` doc comment and `listBrokenDirs`' comment so they name all three kinds. The `deleteBrokenDir` "not a set-aside database directory" error must list the new prefix too.
4. **lock.js.** §4 exactly. Keep the module plain JavaScript with JSDoc types (it is run by bare `node` from `scripts/check-db-lock.js`).

## Tests to write
`src/lib/server/db/recoveryEngine.int.test.ts` (top: `vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })`; temp root via `fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg5-"))`, removed in `afterAll`; a data folder inside it per case via `recoveryPaths(dir)`; never the default data folder):
- **The conversion's own old-format backup restores (item 4).** Place a small 16 folder (`placePg16Small`), copy it, run `convertDirectory` on the copy as the boot does (`archiveTo` inside the case's `backups/`, `archiveMeta: { version: "0.0.0-test", cryptoSecretKey: "k" }`). Then: (a) the archive passes `inspectArchive`; (b) restores on the 0.2.17 engine: `PGlite.create({ dataDir: <temp>, loadDataDir: new Blob([fs.readFileSync(archive)]) })` from `await import(resolveEngineEntry("engine16"))`, per-table row counts of every `public` table equal the original fixture's (read the original's counts by opening a COPY with the old engine, never the placed folder itself); (c) `restoreBackup(archiveName, paths, { restoreUsers: false })` resolves; `serene-pub.db/PG_VERSION` reads `18`; opening it with `new PGlite(paths.dbPath)` gives the same per-table counts; no `serene-pub.db.restoring-*` folder is left; `backups/` holds exactly what it held before; the success `recoveryLog` line's detail ends with or contains `; converted from the older database engine first`; a seeded `engineConversion: { stage: "done", id: "x", keptAs: "serene-pub.db.pg16-x" }` record is byte-identical before and after.
- **The lock is long while it converts and put back after.** Start `createLockHeartbeat({ metaPath: paths.metaPath, dataDir: paths.dataDir, interval: 60_000 })` in the test, poll `meta.json` `lock.lockLength` every ~100 ms during a converting restore: it reaches `CONVERSION_LOCK_LENGTH`, and after the restore it is back to `DEFAULT_LOCK_LENGTH`. Stop the heartbeat after. Also assert `setRunningLockLength` returns null for a `meta.json` path no heartbeat runs for.
- **Failure leaves everything as it was (item 2).** For `conversionFailAt` in `"export:page"` (child kills itself), `"schema"`, `"restore:data"` (child kills itself), `"verify"`, `"seal"`: with a live 18 database at `paths.dbPath` (make one with `new PGlite(paths.dbPath)` + a table + rows, then close) the restore rejects with `Restoring "<name>" failed: converting it to the newer database engine stopped at the ` …; the live folder's file hashes are unchanged; `meta.json` is unchanged except `recoveryLog` (which gained a failed `restore` line); the archive and its companion are byte-identical; no `serene-pub.db.restoring-*` and no `serene-pub.db.restore-failed-*` folder exists; the lock length is back.
- **The disk preflight refuses.** `vi.spyOn(fs, "statfsSync")` returning a tiny `bavail` makes the restore reject with the S5 words (`there is not enough free space on this drive: about `), leaving nothing behind and the live database untouched. Restore the spy after.
- **Refused while a conversion record is unfinished.** For `engineConversion.stage` in `"export"` (with a `failure`) and `"swap"`: `restoreBackup` rejects with S1 exactly; `meta.json` is byte-identical (no recoveryLog line); no folder was created.

`src/lib/server/db/recovery.int.test.ts` (cheap, no conversion; follow the file's existing helpers for new-engine archives):
- A `serene-pub.db.pg16-<stamp>` folder is listed by `listBrokenDirs` with `kind: "kept-original"`, its size and date; `deleteBrokenDir` deletes it; with `engineConversion: { stage: "export", keptAs: <that name> }` in `meta.json` the delete is refused with S2 and the folder stays; with `stage: "done"` it deletes; another kept original not named by the record deletes even while the record is unfinished.
- `restoreBlockedReason` returns S1 for stages `"export"`, `"swap"`, `"preflight"`; null for `"done"`, an absent record, a record with no stage, and an unreadable `meta.json`.
- `backupNeedsConversion`: true for a copy of the committed tiny 0.5.3 archive (`path.join(FIXTURES, "tiny", "serene-pub.db.tgz")`) placed in `backups/`; false for a new-engine backup, a non-gzip file, a missing name and `"../x.tgz"`.
- Item 3: a restore whose companion carries `engineConversion: { stage: "export" }` leaves the live record as it was (absent stays absent; a `done` record stays byte-identical); with an unreadable live `meta.json` (`"{not json"`) the written `meta.json` has the companion's key and version and no `engineConversion`.

`src/lib/server/attic/restorePath.int.test.ts`: return to the flow `git show HEAD:` shows (raw 0.5.3 archive restores and keeps the live meta.json; the gate says equal and pending migrations catch it; the companion carries 0.5.3's version and key; booting the restored database stashes the attic, a backup taken then passes `inspectArchive`, and the upgrade finishes), adapted to today: after each restore `serene-pub.db/PG_VERSION` is `18`, and no `serene-pub.db.restoring-*` folder is left. Keep the "newer engine is refused in words that say newer" test. Header comment states the rule (a 0.5.3 backup is converted to the newer engine as it is restored, then enters the same upgrade a first boot does), never history. Add `vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 })`.

## Done means (run in this order; report exact counts, durations and every failure's output)
1. `src/lib/server/db/recovery.int.test.ts src/lib/server/db/lock.test.ts src/lib/server/db/engineConversion/engines.guard.test.ts src/lib/server/db/engineConversion/boot.test.ts`
2. `src/lib/server/db/recoveryEngine.int.test.ts`
3. `src/lib/server/attic/restorePath.int.test.ts`
4. `src/lib/server/db/engineConversion/convert.int.test.ts` (about 8 minutes alone; the boot path must stay green unchanged)
5. `src/lib/server/db/engineConversion/boot.int.test.ts src/lib/server/db/engineConversionBoot.int.test.ts`
6. `tsc` with 0 errors in your files.
If a test outside your files fails, report it with its output; do not fix it.

## Report (your final message)
Changed files with what changed (file:line for each item); the exact signature of `convertWorkFolder`, `restoreBlockedReason`, `backupNeedsConversion`, `setRunningLockLength`; tests run with exact counts and durations and every failure's output; `tsc` result; any rule you broke; any name you introduced beyond the common brief (there should be none); **Noticed, not done**. One line answering any relayed status question.
