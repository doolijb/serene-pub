# BRIEF pg-5-w3 — `npm run db:recover`: old-engine restore under tsx, the kept original, the refusal

Read `plans/briefs/BRIEF-pg-5-common.md` FIRST and whole: its safety rules, commands and THE DESIGN bind you (§7 is yours), and its sentences and labels are the only new words you may use, exactly as written there. The server side is built and green: `src/lib/server/db/recovery.ts` exports `restoreBlockedReason(paths)`, `backupNeedsConversion(name, paths)`, `KEPT_ORIGINAL_PREFIX`, and `BrokenDirEntry.kind` includes `"kept-original"`; `restoreBackup` converts a Postgres 16 archive, refuses while a conversion record is unfinished (S1), and `deleteBrokenDir` refuses the record's unfinished `keptAs` (S2). Read those functions before you start; never edit them.

## Goal
`npm run db:recover -- --restore <file>` restores an old-engine backup (converting it), says so in its confirmation (S9), refuses up front while a conversion is unfinished (S1); `--list` labels a kept original (L1); `--delete-aside` on a kept original says what is lost (C1). Every other command keeps working under tsx.

## Files owned (edit only these)
- `scripts/db-recover.entry.ts`:
  1. **The `?raw` load hook (§7).** At the top of the module body (after the imports), register the same load hook that `src/lib/server/db/engineConversion/boot.int.test.ts` lines 167–184 proves under tsx, inline, through `register` from `node:module` with a `data:text/javascript,` URL (`encodeURIComponent` the hook source). Why it is enough: static imports are evaluated first, but `restoreBackup` loads `engineConversion/run` and `engineConversion/boot` (and through them `stages.ts`, whose child scripts are `?raw` imports) only by `await import(...)` when it meets an old-engine archive, which is after the hook is registered. A comment states that rule in one or two sentences (rule, not history). `stages.ts` is not touched.
  2. `--list`: the set-aside label becomes a three-way choice; `kept-original` → L1 (other kinds keep their words).
  3. `--restore`: right after the backup is found, `const blocked = restoreBlockedReason(paths)`; when set, `console.error(blocked)` and return 1 (nothing written; no confirmation asked). Then `const converts = await backupNeedsConversion(backup.name, paths)`; when true, S9 is one more line of the confirmation list, right after the first line. Nothing else in `--restore` changes.
  4. `--delete-aside`: when the named directory is listed by `listBrokenDirs(paths)` with `kind === "kept-original"`, the confirmation's second line is `  ` + C1 + ` It cannot be undone.` in place of `  This is the only copy of whatever was in that database. It cannot be undone.`; other kinds unchanged. A refusal from `deleteBrokenDir` (S2) reaches the existing top-level error handler, which prints it and exits 1: keep that.
- `scripts/db-recover.js` — ONLY its header comment: one line saying `--restore` converts a backup made by the older database engine first, and one sentence that the entry registers a `?raw` load hook so that conversion runs under tsx.
- `scripts/check-db-lock.int.test.ts` — add tests (below). The file runs the real scripts with `SERENE_PUB_DATA_DIR` set to its own temp `root` (see its `run()` helper); keep that.

## Files readable (never edit)
`src/lib/server/db/recovery.ts`, `src/lib/server/db/engineConversion/boot.int.test.ts` (the hook), `scripts/check-db-lock.js`, `src/lib/server/attic/testFixture.ts` (`FIXTURES`), `src/lib/server/db/recoveryEngine.int.test.ts` (how the server tests make 18 folders and check `PG_VERSION`).

## Out of scope
`scripts/check-db-lock.js` (the refusal lives in `restoreBackup`, which the CLI calls; no change there). `stages.ts` or any server file. New flags, a `USAGE` rewrite, progress lines during the conversion, new sentences beyond the common brief.

## Tests to write (`scripts/check-db-lock.int.test.ts`, a new `describe("db:recover under tsx")`; each conversion test gets its own timeout of 300_000 ms as the third argument of `test`)
Run every command the way the file already does: `run(["node", "scripts/db-recover.js", ...args])` through `check-db-lock.js`.
1. `--list` exits 0 and prints the data folder; with a `serene-pub.db.pg16-2026-11-20T00-00-00-000` folder (holding a `PG_VERSION` of `16`) in the data folder it prints that name and L1.
2. `--backup` over a Postgres 18 database folder exits 0 and prints `Backed up to`. Make the folder in the test with the app's engine (`new PGlite(path.join(dataDir, "serene-pub.db"))` from `@electric-sql/pglite`, `waitReady`, `close`); if `backupNow` needs the schema to read its setting, apply the migrations first as `src/lib/server/attic/restorePath.int.test.ts` does (`drizzle` + `migrate` from `drizzle-orm/pglite/migrator`, folder `drizzle/`). Find out by running it; report which.
3. `--restore <copy of the tiny 0.5.3 archive> --yes` (copy `path.join(FIXTURES, "tiny", "serene-pub.db.tgz")` into `data/backups/`): exits 0, stdout contains S9 (trimmed of its leading spaces) and `Restored.`, `data/serene-pub.db/PG_VERSION` reads `18`, and no `serene-pub.db.restoring-*` folder is left. This is the test that proves the hook.
4. `--restore` of that copy while `meta.json` has `engineConversion: { stage: "export", failure: { stage: "export", reason: "x", appVersion: null } }`: exits 1, stderr contains S1, and the file's `snapshot()` (or the data folder's listing plus `meta.json` bytes) is unchanged.
5. `--delete-aside <kept original> --yes`: stdout contains C1 and the folder is gone; with `engineConversion: { stage: "export", keptAs: <that name> }` in `meta.json` it exits 1, stderr (or stdout, whichever the handler uses: check) contains S2's opening `is the original database of a database engine conversion that has not finished`, and the folder stays.

## Done means
- `scripts/check-db-lock.int.test.ts` green, every existing test in it unchanged and passing (report counts and duration).
- `tsc`: 0 errors in your files.

## Report (your final message)
Changed files with what changed (file:line for each item); the hook code exactly as placed; whether `--backup` needed the migrations; tests run with exact counts, durations and every failure's output; `tsc` result; any rule you broke; **Noticed, not done**. One line answering any relayed status question.
