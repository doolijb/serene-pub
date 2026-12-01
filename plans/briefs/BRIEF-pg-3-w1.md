# BRIEF pg-3-w1 — the small Postgres 16 fixture — 2026-11-19

Worker of lane pg-3 (supervisor: pg-3). App repo `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Build `scripts/fixtures/populate-pg16.ts`: through **the 16 engine** (`@electric-sql/pglite` 0.2.17, the app's engine), a small synthetic Postgres 16 PGlite data directory that the engine converter (lane pg-3; contract `plans/briefs/BRIEF-pg-3-design.md`, read "Installed", "Names" and "Rules every worker's code holds") is tested against. Commit it as `src/lib/server/db/fixtures/pg16/small/` only if small enough (below); otherwise it is built at test time.

## Files owned (create; edit nothing else)
- `scripts/fixtures/populate-pg16.ts`
- `src/lib/server/db/fixtures/pg16/small/serene-pub.db.tgz` and `src/lib/server/db/fixtures/pg16/small/MANIFEST.json` — only under the size rule below.

## Files readable
`plans/briefs/BRIEF-pg-3-design.md`; `scripts/fixtures/populate-0.5.3.ts` (header style, how a fixture is dumped); `src/lib/server/utils/testDb.ts` (`migratedTestDb`: how the shipped migrations are applied with `drizzle-orm/pglite/migrator`); `src/lib/server/db/schema.ts` (generated columns at ~1746, 2525, 3179, 9185, 9208; lorebooks / lorebook_entries); `src/lib/server/attic/testFixture.ts` (how a committed tgz is extracted: `tar xzf … -C <dir>`); `plans/prototypes/pg-0/common.mjs`; `plans/INVENTORY-pglite-conversion-prototype-2026-11-18.md` §1 (column types seen).

## What to build
Exports (plain names; list them in your report):
- `populatePg16(dir: string): Promise<Pg16FixtureFacts>` — `dir` must not exist. Opens the 16 engine on `dir` with `const { PGlite } = await import(resolveEngineEntry("engine16"))` (`resolveEngineEntry` from `src/lib/server/db/engineConversion/engines.ts`, written by a parallel worker; if it is not there yet when you first run, build the rest and run once it exists — do not import `@electric-sql/pglite` directly: the swap lane later flips which package is the 16 engine, in that one file). Applies **the shipped migrations** (`drizzle/`, `migrate(drizzle(pg), { migrationsFolder })` as `migratedTestDb` does), then the synthetic content below, then `CHECKPOINT` and a clean `close()`. Returns counts per table (`"schema.table" → rows`), the last migration tag, and the engine / server versions.
- `placePg16Small(dest: string): Promise<void>` — puts the small fixture at `dest` (must not exist): extracts the committed tgz when it exists, else calls `populatePg16(dest)`. Tests call only this.
- `makeUncleanPg16Copy(from: string, to: string): Promise<void>` — `cpSync` `from` → `to`, then spawns its own `node` child (`process.execPath`, `--input-type=module -e <script>`, the engine entry URL from `resolveEngineEntry("engine16")` as an argument) that opens `to`, writes some rows in a transaction it commits, reports over stdout that it committed, and is then **SIGKILLed by this helper** (the child this helper spawned, on that temp directory — the only process you may ever signal). Leaves a stale `postmaster.pid` and WAL not checkpointed. Verify both and say so.
- CLI: `npx tsx scripts/fixtures/populate-pg16.ts [--out <dir>]` builds into a scratch dir under `os.tmpdir()` (prefix `serene-pub-vitest-pg3-fixture-`), writes `serene-pub.db.tgz` (the engine's own `dumpDataDir("gzip")`, reopened after the clean close, then closed again) and `MANIFEST.json` to `--out` (default `src/lib/server/db/fixtures/pg16/small/`), removes the scratch dir by exact path.

Synthetic content (all invented; no names or text from any real pub; no real data in any form):
1. **Every column type in the schema, by construction**: after migrating, read the distinct `format_type(atttypid, atttypmod)` of every column of every `public` table, and create `pg16_fixture.type_matrix` with one column per type found (plus an `id` identity). A type your value generator does not know makes the script throw (so a future type cannot be skipped silently). Insert ~10 rows per type: typical values, edge values (empty string, empty array, `{}` / `[]` JSON, negative and fractional numbers, `real` values like `0.1` and `3.4028235e38`, `numeric` with many digits, timestamps with fractions and far dates, timestamptz in several offsets), and NULLs.
2. **Generated and identity columns**: in `pg16_fixture`, a `GENERATED ALWAYS AS (…) STORED` column whose expression holds a backslash in a standard string literal (e.g. `replace(body, '\', '/')`), an `IDENTITY BY DEFAULT` and an `IDENTITY ALWAYS` column. Also real rows in the app's tables that have generated columns (schema.ts lines above) and in `public.lorebooks` and `public.lorebook_entries` (the restore probe reads those two; they must have rows) — the minimum parent rows their foreign keys and NOT NULLs need.
3. **COPY escapes**: `pg16_fixture.escapes` text / json / jsonb / text[] values holding tabs, newlines, carriage returns, backslashes, the literal two characters `\N`, quotes, `,{}"` in array elements and NULL elements, emoji and CJK, a 100 KB line. NUL cannot be stored in `text` / `json` / `jsonb`: say so in the MANIFEST `notes` and the file header, and use `\u0001` and `\x7f` as the nearest control characters.
4. **An empty table** `pg16_fixture.empty_table`, and **a never-called sequence** `pg16_fixture.untouched_seq` (never `nextval`'d: `is_called` false).
5. **Dead tuples**: in one synthetic table, insert rows then update half and delete a quarter (no `VACUUM`).
6. **A window above 16 MB of repetitive text**: `pg16_fixture.bulk_text`, ≥ 100 rows of ~200 KB of repetitive text each, so 100 consecutive rows exceed 16 MB as text (the converter's 4 MiB pages must split it).
MANIFEST.json: `generator`, `generatedAt`, engine + server version, last migration tag, `counts`, `notes` (what was used for NUL; what each synthetic table covers), `tgzBytes`, `directoryBytes`.

## Size rule
Commit (`src/lib/server/db/fixtures/pg16/small/serene-pub.db.tgz` + `MANIFEST.json`) only if the tgz is **≤ 5.5 MB**. If larger: commit nothing there, keep `placePg16Small` building at test time, and report the tgz size and how long `populatePg16` takes. Either way report: tgz bytes, directory bytes, build time.

## Rules (quoted from the lane brief, CLAUDE.md and the guide)
- Lane brief, Fixture: "`scripts/fixtures/populate-pg16.ts` builds, through the 16 engine, a small Postgres 16 directory: the shipped migrations plus synthetic rows covering every column type in the schema, generated and identity columns, COPY escapes (tabs, newlines, backslashes, NULs are not storable: say what you used), an empty table, a never-called sequence, dead tuples, and a window of rows above 16 MB of repetitive text. Committed as `db/fixtures/pg16/small/` only if it is about 5 MB or less; otherwise built at test time and say so. No real data, no names or text from any real pub. An unclean variant (a stale `postmaster.pid`, an unflushed WAL) is built at test time."
- **Real data is off limits**: never open, copy or read anything under `~/.local/share/SerenePub/` or `/home/jody/Serene Pub/`.
- Never signal a process you did not start; never `kill -9` anything except the child process your own helper spawned on a temp directory.
- Vitest leaves PGlite temp directories in `/tmp`: do not glob-delete in `/tmp`; delete only directories your own runs created, by exact path.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" as narration). No other product's name in any repo file. It is a session, never a chat.
- No top-level await (the module is imported by tests).
- New files only with the Write tool; changes to files you created with Edit. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. Repo style: tabs, double quotes, no semicolons (`npx prettier --check <file>`).
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`, no `npm install`, no app build.)
- Stop and ask (in your report, and stop that part) when a file outside **Files owned** must change.

## Running
Every run of the builder or of a scratch check that opens an engine goes under the shared lock and memory scope, logs in the scratchpad:
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx tsx scripts/fixtures/populate-pg16.ts --out <dir> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w1-<n>.log 2>&1"
```
Scratch scripts (to check the unclean copy, the type list, sizes) go in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w1/`, never in the repo. There is no vitest file for you to write: the converter's int test (another worker) uses `placePg16Small` and `makeUncleanPg16Copy`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` does not include `scripts/`; check your file with `npx tsc --noEmit --module esnext --moduleResolution bundler --target es2022 --strict --skipLibCheck --allowImportingTsExtensions false scripts/fixtures/populate-pg16.ts` or an equivalent, and report what you ran.

## Done means
The builder runs clean; the fixture opens again with the 16 engine and its counts match `MANIFEST.json`; `makeUncleanPg16Copy` leaves a stale `postmaster.pid` and an uncheckpointed WAL (show how you checked); size rule applied.

## Report (return it as your final message; do not save a report file)
Files created; exports; the column types found and how each is generated; what replaced NUL; tgz and directory bytes; build time; committed or built at test time; how you checked the unclean copy; anything you could not build as written and why; Noticed, not done.
