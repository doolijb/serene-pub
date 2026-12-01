# BRIEF pg-3-w2 — engines seam, SQL splitting, preflight, verification (pure modules) — 2026-11-19

Worker of lane pg-3 (supervisor: pg-3). App repo `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Build the parent-side pure modules of the engine converter and their unit tests, exactly as specified in **`plans/briefs/BRIEF-pg-3-design.md`** (read it in full first; sections "Installed", "Names", `engines.ts`, `splitSql.ts`, `preflight.ts`, `verify.ts`, and "Rules every worker's code holds"). Port from `plans/prototypes/pg-0/splitSql.mjs` and `importB.mjs` (header rewrites); do not redesign.

## Files owned (create; edit nothing else)
- `src/lib/server/db/engineConversion/engines.ts`
- `src/lib/server/db/engineConversion/splitSql.ts`
- `src/lib/server/db/engineConversion/preflight.ts`
- `src/lib/server/db/engineConversion/verify.ts`
- `src/lib/server/db/engineConversion/splitSql.test.ts`
- `src/lib/server/db/engineConversion/preflight.test.ts`
- `src/lib/server/db/engineConversion/verify.test.ts`
- `src/lib/server/db/engineConversion/engines.guard.test.ts`

## Files readable
The design contract; `plans/prototypes/pg-0/*`; `src/lib/server/db/recovery.ts` (`resolvePgliteEntry` ~1264 is the pattern for `resolveEngineEntry`); `node_modules/pglite-pg18/dist/*.d.ts`; `src/lib/shared/conformance/commentHistoryLib.js`.

## What each test must prove
- `splitSql.test.ts`: statements split on `;` outside quotes; `'it''s'`; `E'a\'b;c'`; backslash escapes honoured only while a preceding `SET standard_conforming_strings = off;` is in force and not after `= on`; `"semi;colon"` identifiers; `$$…;…$$` and `$tag$…$tag$` bodies (with `$1` params not mistaken for tags); `--` line comments and nested `/* /* */ */`; comment-only chunks dropped; a trailing statement without `;`. `rewriteDumpHeader` rewrites exactly the two header lines and nothing else (a body line containing the same text inside a string literal elsewhere is left alone only if not at line start — keep the prototype's `^…$`/m first-occurrence behaviour and test that). `dumpStatements` = both. Include one realistic pg_dump-shaped header (the `SET …` / `SELECT pg_catalog.set_config('search_path', '', false);` block) and a `GENERATED ALWAYS AS (… '\x1f' …) STORED` column whose single-backslash literal must survive as one statement intact after the rewrite.
- `preflight.test.ts`: `measureMemory` returns the smaller of the two figures and treats `0` / `undefined` / above-totalmem as no constraint (stub with `vi.spyOn(process, "constrainedMemory")` and `vi.spyOn(os, "totalmem")`), never refuses (`belowRule` true for a tiny machine, still no throw / no `ok:false` field); `ruleBytes` = max(2 GiB, 1 GiB + 3×source). `preflightDisk`: the need is the sum (check the arithmetic for a given source size with and without `exportBytes`), refuses with a plain-words GB reason when free < need (stub `fs.statfsSync`), passes otherwise, finds the nearest existing ancestor for a `workDir` that does not exist yet. `directoryBytes` on a temp dir with nested files. Temp dirs only under `os.tmpdir()` with a `serene-pub-vitest-pg3-` prefix, removed by exact path in `afterEach`.
- `verify.test.ts`: build a matching `ExportManifest` / `RestoreReport` / `ProbeReport` trio in the test → `ok: true, problems: []`. Then one test per check flipping exactly one thing → `ok: false` and a problem naming that check: restore error; page mismatch; page rows not summing to table rows; missing table; extra table; row count; row hash; sequence value; sequence `isCalled`; missing sequence; ledger hash; ledger present on one side only; both ledgers null → ok; each catalog list (missing, extra, changed key); database not `postgres`; major not 18; encoding not UTF8; not closed cleanly; probe null; probe not opened; probe row count differs from restored facts; probe table absent → ok. Problems never contain row values (assert a planted hash string does not appear in any `detail`).
- `engines.guard.test.ts`: (a) `engine18OpenOptions()` has no `-F` in `startParams`, has `-c` `wal_sync_method=open_datasync`, keeps every other default start param in order, merges `extra`, throws when `extra.startParams` is given, round-trips through `JSON.stringify`. (b) `resolveEngineEntry` returns a `file:` URL for each of the three entries and the URLs point into `node_modules/@electric-sql/pglite/`, `node_modules/pglite-tools-pg16/`, `node_modules/pglite-pg18/`. (c) **The guard**: walk `src/lib/server` and `scripts` (`.ts`, `.js`, `.mjs`; skip `node_modules`). A file "opens the 18 engine" when it contains the string `pglite-pg18`, or it is `engineConversion/children/restore.mjs` or `engineConversion/children/probe.mjs`. In such a file (other than `engines.ts` itself) every `new PGlite(` / `new PGlite18(` / `PGlite.create(` / `PGlite18.create(` call's argument text (match parentheses to the closing one) must contain `engine18OpenOptions(` — or, in the two children, `job.openOptions`. In `engineConversion/stages.ts`, every object literal that builds a restore or probe job must contain `openOptions: engine18OpenOptions(` (search for the text `openOptions:` and require `engine18OpenOptions(` right after it). Missing files (children and `stages.ts` are written by another worker after you) are skipped, not failures. Put the scanner in the test file as a function and prove it on inline sample strings first: a bad sample is flagged, a good sample passes, a 16-engine file (`@electric-sql/pglite`) is ignored.

## Rules (quoted from the lane brief, CLAUDE.md and the guide)
- Lane rule 7 (brief): "**Every open of the new engine goes through the one helper in `engines.ts`**: `startParams` = the engine's defaults without `-F`, plus `-c wal_sync_method=open_datasync` (pg-2c). `engines.guard.test.ts` fails on a `new PGlite(` of the 18 engine anywhere under `src/lib/server` or `scripts` that does not use it."
- Lane rule 10 (brief): "**Preflight**: disk is a refusal computed as a sum (working copy + export estimate + target + archive + margin, factors from pg-2a: 3.53× at verify without the WAL cap, 3.10× with it) and rechecked when the export reports its text bytes; memory is a **measurement only**, returned to the caller with the starting rule's verdict (PG6: "Always try, and report if it fails": never a refusal). `os.totalmem()` and `process.constrainedMemory()`, the smaller."
- Lane rule 8 (brief): "**Verify, all required** (plan §2 "Verification gate"): zero statement errors and every page's row count; table set, per-table row counts and row hash; sequences and ledger (count + hash); catalog lists for indexes, columns, constraints (excluding `contype = 'n'`), enums, views, triggers, extensions, functions, sequence owners; database `postgres`, major 18, UTF8; clean close, then the **probe** child reopens the closed target and reads the probe tables."
- Lane rule 12: "No top-level await in any module `db/index.ts` could import. Nothing in this lane is imported by `db/index.ts`."
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" as narration). No other product's name in any repo file.
- New files only with the Write tool; changes to files you created with Edit. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. Repo style: tabs, double quotes, no semicolons (check with `npx prettier --check <file>`).
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`, no `npm install`, no app build.)
- Never signal a process you did not start. No real data (`~/.local/share/SerenePub/`, `/home/jody/Serene Pub/` are off limits).
- Stop and ask (in your report, and stop that part) when a name not in the design contract is needed for something exported, or a file outside **Files owned** must change.

## Tests — only this way (shared lock, memory scope, paths first, never pipe into `head`)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/db/engineConversion/splitSql.test.ts src/lib/server/db/engineConversion/preflight.test.ts src/lib/server/db/engineConversion/verify.test.ts src/lib/server/db/engineConversion/engines.guard.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w2-<n>.log 2>&1"
```
Typecheck your files: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . 2>&1 | grep engineConversion` (report whether the whole run has other errors, not yours to fix). Also run `src/lib/shared/conformance/commentHistory.test.ts` once at the end under the same lock.

## Done means
The four test files green; `tsc` clean for your files; prettier check clean; conformance commentHistory green.

## Report (return it as your final message; do not save a report file)
Files created; each test file with pass counts and its log path; any exported name beyond the design contract; anything you could not build as written and why; Noticed, not done.
