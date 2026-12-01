# REPORT rg-1f-b — Scene keeping, a note is not a failure, RGN7, RGN8 (2026-11-20)

Supervisor's report, saved by the lead. Built; targeted tests green; one `sdk:build` (exit 0); `sdk:test` 5013 passed, the three standing failures; `tsc` 0. Not seen in a browser.

## Built
- **Part B (SDK):** `core-catalog/src/genres/defaults.ts:139` `sceneKeeping = routineGroup(everyNRounds({ n: 2 }), { key: 'scene-keeping', label: 'Scene keeping' })`; lines 142, 150 register both scene routines on it (registration keys, modes, values, `minAge` unchanged; key order puts boundaries first); 463, 465, 466 add `groups: [sceneKeeping()]` for Story, the Lair, Dungeon Crawler. Chat and the Guide declare no group. Test in `sdk-tests/coreGenreDefaults.test.ts`.
- **Prerequisite (a skip, pause or note is not a failure):** `routines/log.ts` `routineLineKindOf` (the one reader of the kind; `run.ts:272` derives it); `sockets/pipelines.ts` ~3305–3395 each runs row carries `routineKind`, `runsOnly` filtered in SQL before `limit`, the receipt read only on routine rows; admin Pipelines `Page.svelte` `isFailure` drives the last-runs count, **Failed only** and "N of M ok", a non-run line gets a neutral dot and reads *routine note / skipped / paused*; `RunInspector.svelte` draws no "halt" badge on a non-run line (`routineLineWords`); the Runs widget's read asks `runsOnly: true`; `widgets.css` comment, STYLE-GUIDE §6.16.
- **Story Minimal:** played to round 4 queues no Scene keeping firing and gets no fold line.
- **Part C (docs):** `docs/pipelines.md` ~71–72, `docs/sessions.md` ~465, ~559, the three genre pages; NOMENCLATURE *routine group* row, §25.

## RGN7
Presence is reliable: `usersHere(io, id)` (`sessions/attendance.ts`) is true while any connected socket holds `sessions:attendance#<id>`; it clears on disconnect; a background tab counts as open. There is no idle signal (the client reads `visibilityState` in some views and sends nothing). Built on **"open" alone**; no new signal, setting or number. New leaf `sessions/heldOpen.ts` (`installHeldOpen`, `sessionHeldOpen`; `sockets/index.ts:138` passes `io`); `interaction.ts:102` `pauseOf` treats a Keep-running-off pause as no pause while someone has the session open; `run.ts:433`: off + someone here → the firing runs under the existing limits; nobody here → the group pauses with one line, never one per tick or send. **"Active" is not built: open with the owner.**

## RGN8
Removed: `resolve.ts` `mergeGroupLayers` preset-scope `admin:` filter and layer; `presetRows.ts` `presetOwnGroupRows`; `presetGroups.int` test 7 and two tests in `resolve.test.ts`. Kept: the refusal sentence and Duplicate (both tested); the genre-scope `admin:` layer (not covered by RGN8; it has no writer).

## How an existing install gets the group
At boot `projectRegistrations` re-projects the genre-scope rows (the `routine_groups` row and each member's `group_key`); `routineGroupFold` folds what each session stored; no migration. `boot/sceneKeepingUpgrade.int.test.ts` resets the pub to the previous catalogue and boots: a session with both routines set differently takes the first routine's values and gets one note with the set-aside sentence; one with only the first set gets one note without it; one with nothing stored gets no note and runs both routines at round 4 (not 3), boundaries first; a second boot leaves `registrations` and `routine_groups` row-for-row identical and the `pipeline_runs` count unchanged.

## ★ for the owner
1. Fold sentences use the routines' own names: *“Find where scenes begin” and “Summarize finished scenes” now run together, with the settings of “Find where scenes begin”.* / *The settings of “Summarize finished scenes” were set aside.* (RGN3 quoted "Scene boundaries" / "Scene summaries".)
2. Pause sentence: *Paused: nobody has this session open.*
3. Help line: *Off, this session's real-time routines run only while someone has it open; on, they keep running after everyone has left, for at most the time below.*
4. The session **Runs** widget leaves out routine skips, pauses and notes (naming them would need a published `SessionRunV1.routineKind`).
5. Admin row words *routine note / skipped / paused*.

## Hashes and baselines moved
Golden digest `f3f752191d8bde77` → `fd5879984989b0ba` (stripping the three `groups` lists and six `group` keys hashes back to the old pin). `routineGroups.test.ts` "no group, no groups" pins Scene keeping only. Statements per turn, Story · Living, cache off (as under Vitest): 11 and 9 `routine_groups` reads per turn (every resolve re-reads the table), totals 2713/2500 → 2719/2509; cache on (the pub's default): 0. Each boot +2 statements for the fold. The "pays nothing" test moved to Story Minimal; `groupRows.int` 3–5 and the `resolve.int` three-scope test moved to Chat. The five other statement-pinning files did not move.

## Tests (logs in the session scratchpad)
`rg-1f-b-final-1.log`: 198 files, 1826 passed. `rg-1f-b-final-2.log`: 7 files, 53 passed. `rg-1f-b-sdktest-2.log`.

## Noticed, not done
- `src/lib/generated/docs/pages/*.html` carry the old Keep running words.
- The genre-scope `admin:` group layer has no writer.
- `pipelines:run` (a single run) carries no `routineKind`.
- Whether Minimal's empty group earns the "routine group empty" warning (owed by rg-1e).
- The admin page asks for 300 runs; the server caps the list at 100.

## Scope review (2026-11-20): five findings → `BRIEF-rg-1f-b-fix.md`
1. **(Medium)** `runsOnly` and the `routine` column parse the whole `receipt` (a `json` column) of every routine run (`sockets/pipelines.ts` ~3305–3336); the comment above records this pattern once crashed the engine. A routine-log line is always `outcome: "halt"` (`routines/run.ts:309`): guard both with it.
2. **(Medium)** The session Runs widget hides skips, pauses and notes (`sessionRuns.ts:102` `runsOnly: true`): not asked; with the owner as RGN9.
3. **(Medium)** On existing installs "set aside" deletes the second routine's stored values (`boot/routineGroupFold.ts:198–207`), with no way back; the preset branch (360–405) drops a pub-made preset's `allowStacking`/`caps`/`when` with no line, and no test seeds such a preset.
4. **(Low–medium, RGN7)** Any signed-in user whose socket holds `sessions:attendance#<id>` holds the session open (`sessions/heldOpen.ts:31`; `sockets/interest.ts` ~280 checks only the key's shape), and that now decides whether real-clock routines run.
5. **(Low, RGN8)** `genreLayerGroups` (`registrations/groupRows.ts:164–176`) still layers genre-scope `admin:` rows nothing writes.
Checked, no objection: same rounds and order as before in every genre and preset (both ran on every 2 rounds; `minAge: 0` kept; no counter, so no double fire or skipped round at upgrade); `io` on `globalThis` under a `Symbol.for` key; one line per pause, none per tick; the pause lifts on the first system tick after someone opens the session; Keep running on unchanged; Chat and the Guide read no group; the extra reads exist only with the cache off (under Vitest).

## rg-1f-b-fix (2026-11-20): done
1. `sockets/pipelines.ts` ~3308, ~3331: `receipt::jsonb` is read only inside `case when triggerFamily = 'routine' and outcome = 'halt'`. New test: a non-halt routine run with a 200k receipt is kept by `runsOnly` and answers `routineKind` "ran" (from the outcome).
2. Runs widget left as built (RGN9, with the owner).
3. Fold: the note carries the set-aside values exactly as stored under `meta.setAside` (★ key name; NOMENCLATURE §25 line owed by the lead). The preset branch writes a boot `console.warn` naming the preset, the group, the first member and the set-aside values; no admin surface exists for a preset fold (the routine log is per session, notifications per user): none created. Tests: `meta.setAside`; a pub-made preset copy folds, the line names it, a second boot writes no line and changes no rows.
4. Held open: `installHeldOpen({ io, mayOpen })`; `attendance.ts` passes `checkSessionAccess(...).hasAccess` (owner or guest). Nobody connected: no statement; otherwise one access read per holder, cached 60 s; an unjudged holder counts once the read lands (the pause lifts on the next tick, or at once through `settleHeldOpen` on the `run.ts` path). Tests: a stranger holding the key keeps the routine paused; a guest lifts it. Noticed: the 60 s cache can lag a guest's removal by up to a minute.
5. `genreLayerGroups` returns declarations only (nothing writes genre-scope `admin:` rows).
- 24 files, 200 tests green after one obsolete test was updated (`rg1fbfix-1.log`, `rg1fbfix-2.log`); `tsc`: only the live cpl-B lane's errors.
