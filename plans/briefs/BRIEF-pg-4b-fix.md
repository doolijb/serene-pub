# BRIEF pg-4b-fix — scope review findings on pg-4b — 2026-11-23

One `lane-worker`. Read `plans/briefs/BRIEF-pg-4b.md` (corrections block), `plans/briefs/BRIEF-pg-4b-common.md` and `plans/REPORT-pg-4b-2026-11-23.md` §4, §7 first. Edit-tool edits only. A full test run is in progress: make the edits, then run your tests under the lock (they wait their turn). Never start a server, never open any data folder outside a temp folder made by a test, never `git` anything but `diff`/`status`.

Files: `scripts/check-db-lock.js`, `scripts/check-db-lock.int.test.ts`, `src/lib/server/db/engineConversion/{record.ts,state.ts,state.test.ts}`, `src/lib/server/db/recovery.ts` (ONLY the archive refusal ~1415–1425 and its constant), `src/lib/server/attic/restorePath.int.test.ts` (only if a sentence it asserts changes), `scripts/db-recover.js` (ONLY the header's flag list).

1. **A failed conversion record is unfinished too.** `scripts/check-db-lock.js` ~138 lets a record with `failure` through; `state.ts` ~168 defines unfinished as any stage other than `done`, with or without a failure. Refuse `migrate`, `studio` and `db:recover -- --backup` for EVERY record whose stage is not `done`; only `db:recover -- --retry-conversion` passes. The danger it closes: a failed swap can leave no `serene-pub.db`; a migrate would create a fresh one there, and the next resume would read it as a finished swap and delete the converted copy. Tests: a record `{stage:"swap", failure:…}` with no database folder refuses `migrate` and writes nothing (hash the folder before and after); the same for a failed record at an earlier stage; `--retry-conversion` still passes.
2. **Sentences say the direction that is true.**
   - `scripts/check-db-lock.js` ~126: only a Postgres 16 folder is told "Start Serene Pub once so it can convert it (…)". A folder older than 16 gets: "This data folder's database was made by an older database engine (Postgres ‹n›), which this version of Serene Pub cannot open." The newer-engine sentence (~123) stays as it is.
   - `src/lib/server/db/recovery.ts` ~1420–1423: an archive newer than the running major says "…holds a database from a newer database engine (Postgres ‹n›), which this version of Serene Pub cannot restore."; an older one keeps the existing sentence.
   Tests for each direction.
3. **One value for the running major (R1).** Define it once in `record.ts`; `state.ts` re-exports it under the existing name `RUNNING_ENGINE_MAJOR`; remove `CONVERSION_TO_MAJOR` (update its importers, `recovery.ts` included). `scripts/check-db-lock.js` cannot import TypeScript, so its literal stays, and its test pins it to `RUNNING_ENGINE_MAJOR`.
4. `state.ts` ~11: the comment states the rule, with no date or provenance.
5. `scripts/db-recover.js` header lists `--retry-conversion` beside the other flags, in one line of purpose.

Tests (under the lock, one run): `scripts/check-db-lock.int.test.ts src/lib/server/db/engineConversion/state.test.ts src/lib/server/db/engineConversion/boot.test.ts src/lib/server/db/engineConversion/engines.guard.test.ts src/lib/server/attic/restorePath.int.test.ts`. `tsc` 0.

Report: per item file:line; test counts; anything not done and why; Noticed, not done.
