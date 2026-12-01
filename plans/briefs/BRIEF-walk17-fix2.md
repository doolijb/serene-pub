# BRIEF walk17-fix2 — three low findings from the walk17-fix scope review — 2026-11-20

One worker. App repo. Read `plans/briefs/BRIEF-r4-common.md`, `plans/REPORT-walk17-fix-2026-11-20.md` (its Scope review section). Files: `src/lib/client/lorebooks/navigator/lineDrawing.ts`, `lineDrawing.test.ts`, `LineDrawing.svelte`, `LineNode.svelte`, `lineNavigator.dom.test.svelte.ts`; STYLE-GUIDE §6.6 and the NOMENCLATURE line navigator row (+§25) only if a recorded rule or name changes. Anything else: stop and report.

1. **Top to bottom name room** (`lineDrawing.ts` ~226): return the room per stretch of the line's box (y-range → room, from the later lines actually beside that stretch); `LineNode` uses the room at the label's current place. Left to right unchanged. Pure tests: Main's name has full room where no fork runs beside it and the capped room where one does.
2. **No pinned tick:** `LineDrawing.svelte` passes no cursor tick to `thinTicks` (the kept labels must not change while the date cursor moves; the cursor's date keeps its own label). Remove the `pin` argument and its tests if nothing else uses it; update the recorded rule.
3. **Label width estimate** (`lineDrawing.ts` ~367): count by code point; a wide glyph (East Asian wide or fullwidth ranges — state the ranges in one comment) counts double. Pure test.
4. The edges accessibility dom check: assert at least one edge is present, or, if the test DOM draws none, say so in a comment that states the rule and keep the pure test as the proof.

Rules: Edit tool only for existing files (no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`); no git that changes index or tree; no build, no npm install. Comments state the rule, never the history (no "no longer", "used to", "now"). Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/lorebooks src/lib/shared/conformance --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk17-fix2.log 2>&1"`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — run it for real and paste the output.

Done: tsc 0, that test run green. Report under 250 words: what changed per item (file:line), totals, anything not done.
