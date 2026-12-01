# BRIEF pg-3-w4 — the converter's integration tests (and the fixes they force) — 2026-11-19

Worker of lane pg-3 (supervisor: pg-3). App repo `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Complete `src/lib/server/db/engineConversion/convert.int.test.ts` so it proves every rule below against the built library, and fix in the library whatever those tests show is wrong. Read **`plans/briefs/BRIEF-pg-3-design.md`** first (the contract), then the built code: `src/lib/server/db/engineConversion/{run.ts, stages.ts, verify.ts, preflight.ts, engines.ts, splitSql.ts, children/*.mjs}` and `scripts/fixtures/populate-pg16.ts` (`placePg16Small(dest)` builds the small Postgres 16 fixture in ~8 s; nothing is committed, so it is built at test time; `makeUncleanPg16Copy(from, to)`). The happy-path test already in `convert.int.test.ts` passes; keep it.

## Files owned
- `src/lib/server/db/engineConversion/convert.int.test.ts` (extend).
- Fixes only, each listed in your report with its reason: `src/lib/server/db/engineConversion/{run.ts, stages.ts, verify.ts, preflight.ts, splitSql.ts, children/*.mjs}` and `scripts/fixtures/populate-pg16.ts`. `engines.ts` and the four unit test files only if a fix needs it (say why). Nothing else. Do not change the exported API shapes in the design contract; if a test cannot be written without a new export or option, stop that test and report.

## Tests to write (all in `convert.int.test.ts`; `describe` blocks as you see fit)
Shared helpers in the test file: a temp root `fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-vitest-pg3-"))` removed by that exact path in `afterAll`; the small fixture placed **once** (`beforeAll`) at `root/small16` and every test working on its own `cpSync` copy where it must mutate; `dirHash(dir)` = sorted relative path + sha256 of every file (port `dirHash` from `plans/prototypes/pg-0/common.mjs`); a synthetic `archiveMeta` (`{ version: "0.0.0-test", cryptoSecretKey: "test-not-a-secret", lock: { pid: 1 } }`). Per-test timeouts large enough (a full conversion of the small fixture takes ~18 s, `seal` ~6 s of it).
1. **Rule 1 — the original is never opened.** `dirHash(source)` before and after: the successful run; every failed run in test 3; the killed-child runs. Same file list, same hashes.
2. **Rule 3 — children.** (a) Copy the fixture into a test-owned `workDir/source`, start the export child with `runChild` (from `stages.ts`; build its job as `exportStage` does, or call `exportStage` with `onSpawn` to get the process), poll every 10 ms until `workDir/export/data/` holds its first `.copy` file, then `child.stdin.end()`: the child exits within **2 s** of that and `workDir/export/manifest.json` does not exist. (b) The same, but send `SIGTERM` to that child (the child your test spawned): it exits (code 143) and writes no manifest. The test owns only these processes.
3. **Rule 11 — failure and rerun.** For each `failAt` of the eight stage names and each of the five child points (`export:page`, `schema:dump`, `archive:write`, `restore:data`, `probe:open`): `ok: false`; `stage` is the expected stage (`export:page` → `export`, `schema:dump` → `schema`, `archive:write` → `archive`, `restore:data` → `restore`, `probe:open` → `verify`); `reason` is a non-empty plain sentence with no `Error`, no `    at `, no `/` path, no newline; `workDir`, `target`, `archiveTo`, `archiveTo + ".partial"`, the companion and `companion + ".partial"` do not exist afterwards; source hash unchanged. The five child points are real killed children (each child SIGKILLs itself at the point — the child the test's own run spawned). Then **a rerun with the same paths succeeds**. Pick the cheapest source that still makes each point reachable (the small fixture is fine); keep the whole block reasonable in time.
4. **Rule 6 — the archive.** After a successful run: `inspectArchive(archiveTo)` (from `../recovery`) returns `{ ok: true }`; the archive restores with **the 16 engine** (`const { PGlite } = await import(resolveEngineEntry("engine16"))`, `PGlite.create({ dataDir: <temp dir>, loadDataDir: new Blob([fs.readFileSync(archiveTo)]) })`, as `db/recovery.ts` `extractAndVerify` does) and every table's row count there equals `result.facts.tables[...]`.rows; the companion carries `version` and `cryptoSecretKey` and no `lock`.
5. **Rule 7 — restore through the helper.** Open the sealed target with the 18 engine **through the helper** (`import { PGlite } from "pglite-pg18"`; `new PGlite(target, engine18OpenOptions())` — the guard test fails any other form): `SHOW max_wal_size` is `64MB` (persisted by the initialising open), `SHOW fsync` is `on`, `SHOW wal_sync_method` is `open_datasync`, `current_database()` is `postgres`, `server_version_num` major 18; close.
6. **Rule 8 — verification.** The success result's `facts` cover every table of the fixture, `facts.tables["public.lorebooks"].rows > 0` and `public.lorebook_entries` too (the probe tables, `RESTORE_PROBE_TABLES`), the generated columns' tables hash equal (covered by verification passing). A database **without the migrations ledger**: on a test-owned copy, drop `drizzle.__drizzle_migrations` with the 16 engine (opening your own copy is fine), then (a) run the export child on it and read `manifest.json`: `ledgerMissing: true`, `facts.ledger: null`; (b) `convertDirectory` on it succeeds with `facts.ledger === null`.
7. **Second conversion**: converting the same source twice (fresh paths) gives deep-equal `facts`.
8. **The unclean variant**: `makeUncleanPg16Copy(small16, <copy>)` then convert: `ok: true`, and the rows only the WAL carried are there (`facts.tables["pg16_fixture.unclean_marks"].rows === 3`); source hash unchanged.
9. **The 0.5.3 fixtures**: extract `db/fixtures/0.5.3/serene-pub.db.tgz` and `db/fixtures/0.5.3/tiny/serene-pub.db.tgz` (paths from `FIXTURES` exported by `src/lib/server/attic/testFixture.ts`; import it without changing it; extract with `tar xzf <tgz> -C <dir>` as `placeFixture` does) each into a temp source and convert: `ok: true`; `console.log` one JSON line per fixture with `measurements` and `preflight.memory`.
Also `console.log` one JSON line with the small fixture's `measurements`.

## Rules (quoted from the lane brief, CLAUDE.md and the guide)
- Lane rule 1: "**The original is never opened.** … A test proves the source's file list and hashes are identical before and after a successful run, a failed run at each stage, and a killed child."
- Lane rule 3: "… Each child yields to the event loop per page/statement batch and exits when its stdin closes … The parent forwards SIGTERM and waits. Test: parent stream closed mid-export → the child exits within 2 s and writes no manifest."
- Lane rule 6: "… Test: the archive passes today's `inspectArchive` (`db/recovery.ts` ~464–532) and restores with the 0.2.17 engine to the same row counts."
- Lane rule 11: "**Failure and rerun**: any failure, or `failAt` (a test seam naming a stage or a point inside a child), leaves the source untouched, deletes the working folder, and returns a typed failure `{ stage, reason }` with a plain-words reason and no raw stack in it ("never publish raw errors"; the stack goes to the server log only). A killed child (test: SIGKILL to the child the test's own run spawned) is such a failure. A rerun after any failure succeeds."
- Lane Done: "a second conversion of the same source gives a target with the same verification manifest; the 0.5.3 fixtures (`db/fixtures/0.5.3/`, read through `attic/testFixture.ts` without changing it) convert and verify."
- Hard rule: inside `db.transaction(async (tx) => …)` use only `tx`.
- **Real data is off limits**: never open, copy or read anything under `~/.local/share/SerenePub/` or `/home/jody/Serene Pub/`. All data is synthetic or the repo's committed fixtures.
- Never signal a process you did not start; never `kill -9` anything except, inside a test, the child process that test's own run spawned on a temp directory.
- Vitest leaves PGlite temp directories in `/tmp`: do not glob-delete in `/tmp`; delete only directories your own tests created, by exact path.
- An int test that opens a DB inside an `it` needs a 60 s timeout under load (yours need more: give each conversion test its own generous timeout).
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "was once", "now" as narration). No other product's name in any repo file. It is a session, never a chat.
- Changes to existing files only with the Edit tool. No `sed -i`, no `cat >>`, no scripted rewrites (no python or node patching of source files), no `prettier --write`. Repo style: tabs, double quotes, no semicolons (`npx prettier --check <file>`).
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`, no `npm install`, no app build.)
- Stop and ask (in your report, and stop that part) when a new exported name or option is needed, a file outside **Files owned** must change, or a rule cannot be built as written.

## Tests — only this way (shared lock, memory scope, paths first, never pipe vitest into `head`)
While iterating, `-t "<name>"` to run one test is fine. The final run, with the peak memory of the whole tree measured by GNU time (it reports the largest resident set among waited-for descendants):
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && /usr/bin/time -v npx vitest run src/lib/server/db/engineConversion --maxWorkers=3 --silent=false > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w4-<n>.log 2>&1"
```
(`--silent=false` so the measurement lines reach the log.) Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the count). Run `src/lib/shared/conformance/commentHistory.test.ts` once at the end under the same lock.

## Done means
`src/lib/server/db/engineConversion` green under the lock; `tsc` 0; prettier clean on every file you touched; commentHistory green.

## Report (return it as your final message; do not save a report file)
Files changed (each library fix and why); each numbered test above → its `it` name and result; test counts and wall time with log paths; the measurement lines (small fixture, 0.5.3 big, 0.5.3 tiny); GNU time's maximum resident set size; anything you could not build as written and why; Noticed, not done.
