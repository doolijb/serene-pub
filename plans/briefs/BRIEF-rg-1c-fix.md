# BRIEF rg-1c-fix — five small fixes from the scope review — 2026-11-20

One worker. App repo `/home/jody/github/serene-pub`. Read `plans/REPORT-rg-1c-2026-11-20.md` (the "Scope review" section) and `plans/briefs/BRIEF-rg-1c.md` (corrections 3 and 5). Files: `src/lib/server/pipelines/routines/run.ts`, `evaluate.ts`, `routineGroups.int.test.ts`. Anything else: stop and report.

1. **One answer per group.** At run time (`run.ts` ~393) `groupSettingsOf` receives the group's **full** member list from the resolved effective registrations (`r.trigger.family === "routine" && r.group === g.key`), as `runRoutineNow` (~617) and evaluate (~150) do, never the entry's filtered members. Test: a group whose first member carries `caps` and needs a model nothing serves; the limit applied at run time is that member's.
2. **A firing in which no member runs does not count.** `countSystemClockRun` (~420) runs only once at least one member is registered and not Off, matching a routine with no group (which returns before counting, ~366). No `sessions` write when nothing runs. Test: a system-clock group whose members are all Off leaves `routine_group_runs` unchanged and writes nothing.
3. **The RN3 test** (`routineGroups.int.test.ts` ~401): the member row carrying `caps` is a genre **admin** row (the `admin:` scope the resolver layers; see `registrations/resolve.ts` ~286–296), on the test genre's group. Keep the existing session-row case if it is cheap; say in a comment (the rule, not history) that the first member carrying a value gives the group's value at any scope.
4. Remove the alias `const firstOn = first` (`evaluate.ts` ~355): use `first`.
5. `labelNameOf` exists once (keep the one in `evaluate.ts` or wherever it can be exported without an import cycle) and the other file imports it.

Leave Run now's use of the group's Allow stacking as it is.

Rules: Edit tool only for existing files (no `sed -i`, `cat >>`, scripts, `prettier --write`); no git command that changes index or tree; no migration, SDK change, build or npm install. Comments state the rule, never history (no "no longer", "used to", "now"). Tests under the lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/routines src/lib/shared/conformance --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1c-fix.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`

Done: tsc 0, both paths green. Report under 200 words: each item as built with file:line, test totals, anything not done and why.
