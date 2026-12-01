# BRIEF nav-1c-fix — two fixes from the scope review — 2026-11-20

One worker. App repo `/home/jody/github/serene-pub`. Read the "Scope review" section of `plans/REPORT-nav-1c-2026-11-20.md`. Files: `src/lib/client/lorebooks/navigator/lineDrawing.ts`, `lineDrawing.test.ts`, `STYLE-GUIDE.md` (the line navigator entry, ~1392), `NOMENCLATURE.md` (the *line navigator* row, ~412, Purpose only). Anything else: stop and report. Another lane has unstaged hunks elsewhere in `NOMENCLATURE.md` (routine group rows): do not touch them.

1. `cursorAt` (`lineDrawing.ts` ~494–497): the cursor is placed by day, so every comparison is day against day — compare `dayOnly(date)` with `dayOnly(tick.date)` for the range check and the on-tick check (the proportional step already uses `dateValue`, which ignores the clock). Tests: the first tick carries an hour and minute and the cursor is on that day (with and without a time) → the cursor sits on that tick; the same for the last tick; a cursor one day before a timed first tick → none.
2. Wording: the drawing runs "in date order (top to bottom, or left to right)" in `STYLE-GUIDE.md` ~1392 (the Tab sentence), the NOMENCLATURE row's Purpose, and the header comment of `lineDrawing.ts` (~7–8). State the rule; no history words ("no longer", "used to", "now").

Rules: Edit tool only (no `sed -i`, `cat >>`, scripts, `prettier --write`); no git command that changes index or tree; no build, no npm install. Tests under the lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/lorebooks/navigator src/lib/shared/conformance --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1c-fix.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (another lane is editing `src/lib/server/pipelines`; an error there is not yours, say so).

Done: both paths green. Report under 150 words with file:line and test totals.
