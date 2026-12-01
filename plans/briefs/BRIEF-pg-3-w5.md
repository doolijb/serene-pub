# BRIEF pg-3-w5 — review fixes: one rename and a tighter engine guard — 2026-11-19

Worker of lane pg-3 (supervisor: pg-3). App repo `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Three small changes the lane's scope review asked for, then the lane's full targeted run. Context: `plans/briefs/BRIEF-pg-3-design.md` ("Names", "Rules every worker's code holds").

1. **Rename `ConversionStop` → `EngineConversionStop`** everywhere it appears (`src/lib/server/db/engineConversion/stages.ts`, `run.ts`; grep the folder). Reason: NOMENCLATURE R3 — "conversion" alone is the rulesets' word; the design says "Qualify with 'engine conversion'". Keep its `name` property in step (`"EngineConversionStop"`).
2. **Rename the children's `openEngine` → `openEngine16`** in `children/common.mjs` and its callers (`children/export.mjs`, `children/schema.mjs`). Its doc comment states the rule: it opens the 16 engine only; the 18 engine is opened only in `restore.mjs` and `probe.mjs`, with `job.openOptions` (built by `engine18OpenOptions` in the parent).
3. **Tighten `engines.guard.test.ts`** (`scanEngineOpens` and the walk):
   - A file also "opens the 18 engine" when it contains `resolveEngineEntry("engine18")` (a dynamic import of the 18 engine never names the package). `stages.ts` contains it and is already checked by the `openOptions: engine18OpenOptions(` rule; it holds no `new PGlite(` — keep that file passing.
   - `openEngine16(` may be called only from `children/export.mjs` and `children/schema.mjs` (and defined in `children/common.mjs`); a call anywhere else fails the guard.
   - Prove both new rules on inline samples first, as the existing scanner tests do (a sample calling `openEngine16(` from a restore-like file is flagged; a sample with `import(resolveEngineEntry("engine18"))` + a bare `new PGlite(dir)` is flagged; with `engine18OpenOptions()` it passes).

## Files owned (edit with the Edit tool only)
`src/lib/server/db/engineConversion/{stages.ts, run.ts, children/common.mjs, children/export.mjs, children/schema.mjs, engines.guard.test.ts}`. Nothing else.

## Rules (quoted from the lane brief, CLAUDE.md and the guide)
- Lane rule 7: "**Every open of the new engine goes through the one helper in `engines.ts`** … `engines.guard.test.ts` fails on a `new PGlite(` of the 18 engine anywhere under `src/lib/server` or `scripts` that does not use it."
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "was once", "now" as narration). No other product's name in any repo file.
- Changes to existing files only with the Edit tool. No `sed -i`, no `cat >>`, no scripted rewrites (no python or node patching), **no `prettier --write`** (not even on one file). Repo style: tabs, double quotes, no semicolons; check with `npx prettier --check <file>` and fix by hand with Edit.
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`, no `npm install`, no app build.)
- **Real data is off limits** (`~/.local/share/SerenePub/`, `/home/jody/Serene Pub/`). Never signal a process you did not start.
- Stop and ask (in your report, and stop that part) when a file outside **Files owned** must change.

## Tests — only this way (shared lock, memory scope, paths first, never pipe vitest into `head`)
First the fast check: `src/lib/server/db/engineConversion/engines.guard.test.ts` alone. Then the full lane folder (about 7 minutes):
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && /usr/bin/time -v npx vitest run src/lib/server/db/engineConversion --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-3-w5-<n>.log 2>&1"
```
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the count). `src/lib/shared/conformance/commentHistory.test.ts` once under the same lock.

## Done means
The folder green (95 tests before this change, plus your new guard samples); `tsc` 0; prettier check clean on every file you touched; commentHistory green; `grep -rn "ConversionStop\b\|openEngine(" src/lib/server/db/engineConversion` shows only the new names.

## Report (return it as your final message; do not save a report file)
Files changed; test counts with log paths and GNU time's maximum resident set size; anything you could not do as written and why; Noticed, not done.
