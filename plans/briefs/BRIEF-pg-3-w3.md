# BRIEF pg-3-w3 — the children, the stages and `convertDirectory` — 2026-11-19

Worker of lane pg-3 (supervisor: pg-3). App repo `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Build the converter's child scripts, the parent-side stages and `convertDirectory`, exactly as specified in **`plans/briefs/BRIEF-pg-3-design.md`** (read it in full first). Port the prototype (`plans/prototypes/pg-0/common.mjs`, `exportB.mjs`, `importB.mjs`; pg-2a scratch scripts `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-2a/{schema.mjs,archive.mjs,exportBYield.mjs,importBwal.mjs,probe.mjs}`); do not redesign. Then prove the happy path end to end with one int test.

## Already built (read, do not edit; tell the supervisor if one needs a change)
`src/lib/server/db/engineConversion/{engines.ts, splitSql.ts, preflight.ts, verify.ts}` and their tests; `scripts/fixtures/populate-pg16.ts` (`placePg16Small(dest)` builds the small Postgres 16 fixture at `dest` in ~8 s; `makeUncleanPg16Copy(from, to)`).

## Files owned (create; edit nothing else)
- `src/lib/server/db/engineConversion/children/common.mjs`
- `src/lib/server/db/engineConversion/children/export.mjs`
- `src/lib/server/db/engineConversion/children/schema.mjs`
- `src/lib/server/db/engineConversion/children/restore.mjs`
- `src/lib/server/db/engineConversion/children/probe.mjs`
- `src/lib/server/db/engineConversion/stages.ts`
- `src/lib/server/db/engineConversion/run.ts`
- `src/lib/server/db/engineConversion/convert.int.test.ts` — **one** happy-path test only (another worker adds the rest later): place the small fixture in a temp dir, convert it with `workDir`, `target = workDir/target`, `archiveTo`, a synthetic `archiveMeta` (`{ version: "0.0.0-test", cryptoSecretKey: "test-not-a-secret", lock: { pid: 1 } }`), assert `ok: true`, the stages reported by `onStage` in order, the target's `PG_VERSION` reads `18`, the archive and companion exist and the companion has no `lock`, `workDir/source` and `workDir/export` are gone; `console.log` the `measurements` as one JSON line. Timeout 300 s for that test.

## Points the contract leaves to you, decided here
- Child sources reach the parent with Vite raw imports: `import commonSource from "./children/common.mjs?raw"` etc. (the app already uses `?raw` in server code). The `BOOTSTRAP` string is a `const` in `stages.ts`; children are spawned with `stdio: ["pipe", "pipe", "pipe", "ipc"]`; the parent writes exactly one JSON line `{ common, script, job }` + `"\n"` to the child's stdin and keeps stdin open until the child exits.
- In the children, import the engine as `const mod = await import(job.entry); const PGlite = mod.PGlite ?? mod.default?.PGlite` (the parent's resolution gives the package's CommonJS file; `db/recovery.ts` imports 0.2.17 the same way). The 16 tools: `const { pgDump } = await import(job.toolsEntry)` likewise.
- Jobs (all paths absolute): export `{ entry, dataDir, outDir, pageBytes: 4 * 1024 * 1024, failAt }`; schema `{ mode: "schema", entry, toolsEntry, dataDir, outDir, failAt }` and `{ mode: "archive", entry, dataDir, partialPath, failAt }`; restore `{ entry, target, openOptions: engine18OpenOptions({ postgresqlconf: "max_wal_size = 64MB\nmin_wal_size = 32MB" }), exportDir, statementsFile, failAt }`; probe `{ entry, target, openOptions: engine18OpenOptions(), tables: [...RESTORE_PROBE_TABLES], failAt }`. Write `openOptions: engine18OpenOptions(` literally in `stages.ts` (the guard test greps for it).
- `RESTORE_PROBE_TABLES` and `BACKUP_META_SUFFIX` are imported from `../recovery` (both exported).
- Check in your smoke run (and report): the restore child's target reports `SHOW max_wal_size` = `64MB` and `SHOW fsync` = `on` and `SHOW wal_sync_method` = `open_datasync` (log them from the restore child to stderr once, or add them to a scratch check — do not add fields to `RestoreReport`). If `engine18OpenOptions()`'s start params make initialising a fresh target fail, **stop** and report exactly what failed (pg-2a saw custom `startParams` fail at initdb; pg-2c measured this set working on open).
- `measurements.bytes`: `source` (preflight), `exportText` (export result), `target` and `archive` (`directoryBytes` / file size after each), `peakWorking` = the largest of `directoryBytes(workDir)` + target bytes (when the target is outside `workDir`) + archive bytes, sampled after export, after restore and after archive.
- Reasons: one plain sentence per failure kind, no raw error text (list every reason string you wrote in your report; the boot lane reviews them). Raw errors and the child's stderr tail go to `console.error` with the prefix `[engine conversion]`.

## Rules (quoted from the lane brief, CLAUDE.md and the guide)
- Lane rule 1: "**The original is never opened.** An old engine only ever opens the working copy (`workDir/source`): opening a 16 directory writes to it (pg-2a §5). The library takes `source` read-only: it copies it (reflink where offered) and hashes nothing in place."
- Lane rule 2: "**Stages and order**: `preflight`, `copy`, `export`, `schema`, `restore`, `verify`, `seal`, `archive`, `swap`-ready. The export folder is deleted after `verify` and before `archive` (correction 5). This lane ends at a sealed, verified target plus a written archive; the two renames of `swap` and `meta.json` are the boot lane's. `onStage` reports each stage start; no stage name is shown to a person here."
- Lane rule 3: "**Children**: each engine in its own child process, `process.execPath` with the script on stdin and entry URLs resolved by the parent (as `db/recovery.ts` does today). Children never write `meta.json`. Each child yields to the event loop per page/statement batch and exits when its stdin closes (pg-2a: the prototype's export did not notice a dead parent until it finished). The parent forwards SIGTERM and waits."
- Lane rule 4: "**Export** (old engine): byte-bounded COPY pages as `exportB.mjs` (4 MiB; 1 MiB saved nothing), sequences (`last_value`, `is_called`), the migrations ledger, per-table row counts and row hashes, catalog lists. A database without `drizzle.__drizzle_migrations` is exported without it and says so in the manifest (pg-2a: the prototype failed silently there)."
- Lane rule 5: "**Schema** (old engine + 16 tools, own process): in-memory clone, `pg_dump` pre-data and post-data. This is the memory peak (1.5 GiB at 300 MB)."
- Lane rule 6: "**Archive (PG2, required)**: the old engine's own `dumpDataDir("gzip")` from the working copy, written as `<name>.partial` then renamed, with a `.meta.json` companion built from the `meta.json` content the caller passes in (the library does not read the data folder's `meta.json` itself). A failure to write it fails the conversion."
- Lane rule 7: "**Restore** (new engine): fresh target initialised with a WAL cap (`max_wal_size = 64MB`, `min_wal_size = 32MB` via `postgresqlconf`; pg-2a: 418 → 284 MB); the header rewrites, split statements, one COPY per table transaction, `setval`, post-data, `RESET ALL`, `ANALYZE`, verification queries, clean close. **Every open of the new engine goes through the one helper in `engines.ts`**."
- Lane rule 8: "**Verify, all required** … clean close, then the **probe** child reopens the closed target and reads the probe tables (`RESTORE_PROBE_TABLES`, `db/recovery.ts` 1177; import it, do not copy the list)."
- Lane rule 9: "**Seal**: the parent fsyncs every file of the target, then its folder. This is the only real file sync in the path (pg-2c)."
- Lane rule 11: "**Failure and rerun**: any failure, or `failAt` (a test seam naming a stage or a point inside a child), leaves the source untouched, deletes the working folder, and returns a typed failure `{ stage, reason }` with a plain-words reason and no raw stack in it ("never publish raw errors"; the stack goes to the server log only). A killed child (test: SIGKILL to the child the test's own run spawned) is such a failure. A rerun after any failure succeeds."
- Lane rule 12: "No top-level await in any module `db/index.ts` could import. Nothing in this lane is imported by `db/index.ts`." (Top-level await inside a child `.mjs` is fine: it runs in its own process; but use the `default export async function (job, common)` shape the design gives.)
- **Real data is off limits**: never open, copy or read anything under `~/.local/share/SerenePub/` or `/home/jody/Serene Pub/`. All data is synthetic or the repo's committed fixtures.
- Never signal a process you did not start; never `kill -9` anything except, inside a test, the child process that test's own run spawned on a temp directory.
- Vitest leaves PGlite temp directories in `/tmp`: do not glob-delete in `/tmp`; delete only directories your own tests created, by exact path. Test temp dirs: `fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg3-"))`, removed by that exact path in `afterAll`.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "was once", "now" as narration). No other product's name in any repo file. It is a session, never a chat.
- New files only with the Write tool; changes to files you created with Edit. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. Repo style: tabs, double quotes, no semicolons (`npx prettier --check <file>`).
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`, no `npm install`, no app build.)
- Stop and ask (in your report, and stop that part) when a name not in the design contract is needed for something exported, a file outside **Files owned** must change, or a rule cannot be built as written.

## Tests — only this way (shared lock, memory scope, paths first, never pipe vitest into `head`)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/db/engineConversion --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w3-<n>.log 2>&1"
```
Scratch scripts go in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w3/`, never in the repo. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the count; only errors in your files are yours). Run `src/lib/shared/conformance/commentHistory.test.ts` once at the end under the same lock.

## Done means
`src/lib/server/db/engineConversion` green under the lock (the four existing unit files, the guard test now scanning your children and `stages.ts`, and your happy-path int test); `tsc` 0; prettier clean on your files; commentHistory green.

## Report (return it as your final message; do not save a report file)
Files created; the job shapes and IPC messages as built; every failure reason string; the smoke run's `measurements` JSON line, the `SHOW` values, and the restore child's statement counts; test counts with log paths; anything you could not build as written and why; Noticed, not done.
