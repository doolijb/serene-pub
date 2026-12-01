# BRIEF rg-1c-w2 — routine groups at runtime: the integration tests — 2026-11-20

Worker of lane rg-1c. App repo `/home/jody/github/serene-pub` only. Return your report as your final message (you cannot write report files).

## Goal
Write the integration tests that pin the routine-group runtime rules below, on real Story turns and the real system tick. **The runtime that makes them pass is being built in parallel by other workers**, so several of your new assertions will fail on today's tree: that is expected. Your job is tests that are correct against the rules and the API stated here, whose setup demonstrably works (groups resolve, members fire, rows are where you look).

## Rulings and rules the tests pin (owner; quoted)
- RG2 (2026-11-18): "One counter and one run limit per group" — every kind of group, including a group of one (a routine with no declared group).
- RN3: the first routine's settings win. At runtime: for each of `caps`, `allowStacking`, `when`, the first member in `order` then key that carries a value gives the group's value; where none does, the group's own value stands.
- RN4: Run now runs that routine alone, group counter untouched. Run now still counts as an interaction (R39): it resets every run count, as today.
- The run limit's reach is today's: only **system-clock** firings that are not Run now are counted and capped. Its unit is the **group key**: counts live in `sessions.routine_group_runs` (jsonb map group key → count; a group of one's key is its registration key), reset to `{}` by every interaction. `sessions.routine_runs_since_interaction` is never written.
- The unit is a **group firing**: one queue entry per firing of a declared group, its members run one after another (in `order`, then key), each its own run with its own `pipeline_runs` row under its own registration key. A member that is Off is skipped inside the firing (no line); the group still fires for the others, and its counter keeps step.
- **One cadence counter per (session, group)**: a declared group's cadence state is on its **session-scope `routine_groups` row** (origin `routine-state`, `is_change` true, key = the group key); its members' `registrations.state` stays null.
- A paused group says why **once** (one halted line under its first member's registration key, `haltReason` "Paused after 1 run in a row"), not once per member; when the group has a label, that line's routine-log name is the group's label (`routineLog(...)[i].name`).
- `sessionRoutineGroups(db, sessionId, known?)` (`registrations/resolve.ts`) is cached like `effectiveRegistrations` (off under Vitest unless `setRegistrationCacheEnabled(true)`); a hit with `known` given costs no statement; `invalidateRegistrations()` forgets it; a cadence-state write (a firing) does not.
- A session with no declared group pays no `routine_groups` statement per turn.

## Files owned (edit only these)
- `src/lib/server/pipelines/routines/routineGroups.int.test.ts` — **exists** (the supervisor wrote its harness and the first test, "pays nothing"; measured numbers are in its comment). Keep that test unchanged; add yours below it with the **Edit tool** (never `cat >>`, never a rewrite).
- `src/lib/server/pipelines/routines/routines.int.test.ts`

## Files readable
Everything. Read first: all of `routineGroups.int.test.ts` and `routines.int.test.ts` (copy their patterns: `living()`, `send()`, `runsOf`, `ownRoutine`, the system tick test at ~278); `routines/run.ts` 481–534 (`runRoutineNow`); `routines/tick.ts` 46–85 (`systemTick`); `routines/log.ts` (`routineLog`, `sessionRoutines`); `registrations/groupRows.ts` (`rowOfGroupDecl`, `upsertGroupRow`); `registrations/rows.ts` (`rowOfDecl` writes `groupKey` from `decl.group`); `registrations/write.ts` (`upsertRow`); SDK `../serene-pub-sdk/sdk/src/registrations.ts` 300–360 (`routineGroup(cadence, { key, label?, when?, allowStacking?, caps?, run? })`) and `register(group, pipeline, opts)` (a group as the trigger gives the same key as `register(group.cadence, …)` plus `group`).

## How to set a test up
- Declare a group at the Living preset's scope as an administrator would: `upsertGroupRow(db, rowOfGroupDecl(routineGroup(systemCron({ every: 5, unit: "minutes" }), { key: "pair", label: { en: "The pair" } }), { kind: "preset", presetId }, "admin"))`. Every test uses its **own group key** (the preset is shared by every session in the file). For the RN3 test use origin `"preset"` (as a shipped preset's projection would write it).
- Members: session-scope registering rows, as `ownRoutine` writes them, but with the group as the trigger: `register(groupDecl, STORY_SWEEP_SPEC_ID)` / `register(groupDecl, STORY_RECKONING_SPEC_ID)` through `rowOfDecl(decl, { kind: "session", sessionId }, "admin")` + `upsertRow`. Use `order` (opts) to fix member order where it matters. A group of one: `ownRoutine(sessionId, systemCron(...), pipeline)` as in `routines.int.test.ts`.
- Switch a member Off / On: update that registering row's `mode` (`"off"` / `null`) and call `invalidateRegistrations()`.
- Drive the clock with `systemTick(db, t)` after `noteInteraction(db, sessionId, "line")`, on the 5-minute grid (`TICK_MS`), with `await settle()` after each tick; set `systemSettings.cronMaxRunsInRow` in a `try/finally` that restores 12, as the existing test does. Call `interaction._resetInteractions()` where a test needs a clean pause map.
- Read rows straight from the tables (`schema.routineGroups`, `schema.registrations`, `schema.sessions.routineGroupRuns`, `schema.pipelineRuns`).
- Every `it` that opens sessions gets a 180 000 ms timeout.

## Tests to add to `routineGroups.int.test.ts`
1. **One counter on the group's session row; a member switched Off keeps step and runs again with the other on the same tick.** Group of two on `systemCron` every 5 minutes (A, B). After the first interaction, a tick sets the counter: the `routine_groups` session row for the key holds `state.cadence` (non-empty), A's and B's session `registrations.state` are null. The next due tick runs both (A then B, two `pipeline_runs` rows with their own registration keys, `outcome` "ok"). Switch A Off: the next due tick runs B only. Switch A On: the next due tick runs A and B again (same tick).
2. **A group firing counts once against the run limit; two groups count separately.** `cronMaxRunsInRow` 1. A declared group of two (with a label) and a group of one (an own system-clock routine) in one session. One due tick: three runs; `routine_group_runs` equals `{ <group key>: 1, <lone routine's key>: 1 }`. The next due tick: both paused — exactly one "Paused after 1 run in a row" line for the declared group (under its first member's key) and one for the lone routine; `routineLog` shows the declared group's line named by its label. An interaction resets `routine_group_runs` to `{}`.
3. **Run now leaves the group's cadence counter untouched and still counts as an interaction.** Group of two; tick until the counter is set; read the group's session-row `state`; `runRoutineNow` on member B → only B runs (one new `pipeline_runs` row, B's key, `meta.routine.runNow` true); the group row's `state` deep-equals what it was; `routine_group_runs` is `{}`.
4. **RN3 at runtime: a member's leftover `caps` give the group's run limit.** A group declared with origin `"preset"` and no caps; its first member's registering row carries `caps: { maxRunsInRow: 1 }` (set the column directly after writing the row: a row the fold left alone); system `cronMaxRunsInRow` stays 12. Due tick: both run; next due tick: the group pauses ("Paused after 1 run in a row", once).
5. **The groups resolution is cached and forgotten only by an invalidation.** `setRegistrationCacheEnabled(true)` in a `try/finally` that sets it back to `false`. For a session with a declared group: `sessionRoutineGroups(db, id, { genreId, presetId })` twice — the second call sends **0** statements (use the file's `statementsOf`); after a firing writes the group's cadence state (or a direct `saveGroupCadenceState` from `./state`) still 0; after `invalidateRegistrations()` the next call sends ≥ 1.

## Changes to `routines.int.test.ts` (plan §5 lines; find them by name)
- "Run now: …" (~251): the last check reads `schema.sessions.routineGroupRuns` and expects `{}` (instead of `routineRunsSinceInteraction` being 0).
- "the system tick: …" (~278): after the one run, `routine_group_runs` equals `{ [key]: 1 }` (the lone routine counts under its own key); the rest as is.
- "Allow stacking off: …" (~352): assertions unchanged; the title says the firing finds the same routine group waiting (a lone routine is a group of one).

## Running
Once, at the end, under the shared lock, exactly (paths first, never `-u`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/routines/routineGroups.int.test.ts src/lib/server/pipelines/routines/routines.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1c-w2-1.log 2>&1"`
Other workers are editing the runtime at the same time, so a failure can be theirs mid-edit. In your report, for each test: passes / fails, and for a failure the assertion and whether it is a rule today's runtime does not yet keep (expected) or a setup problem (yours: fix it). Typecheck your two files with `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` and report only errors in your files (others' files may be mid-edit).

## Out of scope (never build)
Any source file. Keep running while nobody is playing (`idle_run_minutes`, tick-started chains): another lane's. A per-message group pausing at the run limit: not this lane (the reach stays system-clock only). Any reader of the `remarked` note kind.

## Stop and ask (in your report) when
A test cannot be set up with the APIs named here; a name not given here is needed; a file outside Files owned must change.

## Rules (verbatim from the guide and the common brief)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This task needs no `sdk:build`: do not run one.)
- Changes to existing files **only with the Edit tool** (no `sed -i`, no `cat >>`, no python or scripted rewrites). No git command that changes the index or working tree. No migration, no SDK change, no app build, no npm install. Never `kill -9`. Never pipe vitest into `head`.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.

## Report (final message, under 400 words)
Changed files; each test with its status and, for a failure, why; tsc errors in your files; assumptions; Noticed, not done; any rule you broke.
