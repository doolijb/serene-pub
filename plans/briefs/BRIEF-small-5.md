# BRIEF small-5 — WK2 (a lock passes added art) and SM3 (no genre means every field) — 2026-11-18

Single worker, app only. Read `plans/briefs/BRIEF-r4-common.md` (every rule applies) and `plans/PLAN-provided-mirror-wk2-sm-2026-11-18.md` §1 and §4: they are the brief (rulings, sites with line numbers, the fix, tests, docs). Runs after `sp-1-fix` has finished with `pipelines/runtime/host.ts`. A lane may be editing the SDK and running `sdk:build`: every vitest run goes through the shared flock; never run `sdk:build`; do not touch the SDK repo. Exact-string edits only.

Files owned: `pipelines/runtime/host.ts` (only the two outlet lock blocks ~5567–5589, ~5657–5681 and the four annex sites ~4887, 4907, 4974, 5030), `shared/lorebooks/runLocks.ts` (comment), `sprites/attach.ts` / `sprites/index.ts` (only what "never flips the default set on a locked member, and says so in the run's notes" needs), `sessions/annexFields.ts`, the tests named in the plan and new cases beside them, `docs/lorebook-cast.md`, `docs/pipelines.md`, NOMENCLATURE (row ~413 and §25 lines).
For SM3 also report the list of lorebook-scope annex fields, in the shipped genres, that become writable on a run with no session.
Done means: the touched test files green under the lock; `tsc` 0 errors. Report under 300 words: changed files, tests with counts, the SM3 field list, anything not done.
