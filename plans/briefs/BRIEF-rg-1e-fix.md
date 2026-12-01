# BRIEF rg-1e-fix — two low findings from the rg-1e scope review — 2026-11-20

One worker. App repo. Read `plans/briefs/BRIEF-r4-common.md`, `plans/REPORT-rg-1e-2026-11-20.md` (Scope review, findings 3 and 4 only; findings 1 and 2 are with the owner — do not touch them).

1. `src/lib/server/pipelines/registrations/groupRows.ts` ~315: `copyGroupRows` has no caller (confirm with a search over `src`): delete it and any test that only exercises it.
2. `src/lib/server/sessions/settingsForm.ts` ~1663: a group with no label shows `humanize(groupKey)` (the helper the file already uses), never the raw key; update the test "the label is the key when the group has none" (`settingsForm.routineGroups.int.test.ts` ~316) to the humanized words and rename it to state the rule.

Rules: Edit tool only (no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`); no git that changes index or tree; no build, no npm install. Comments state the rule, never the history. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/registrations src/lib/server/sessions/settingsForm.routineGroups.int.test.ts src/lib/shared/conformance --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1e-fix.log 2>&1"`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (for real; paste the output).

Report under 150 words: each change (file:line), totals, log path.
