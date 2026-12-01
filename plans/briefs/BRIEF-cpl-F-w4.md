# BRIEF cpl-F-w4 — F2: the scene hook follows Scene keeping

Supervisor: cpl-F. Repo: `/home/jody/github/serene-pub` (app).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner rulings (quoted): CF3 "They come and go together: the hook is part of Scene keeping, not a separate thing to drop"; CP3 "A genre has only what it registers"; CF7 (the lead's applied guess) "the group being there. A session whose effective registrations include the Scene keeping group runs the hook, even with both routines off (Story · Minimal keeps the cast refresh and the *End scene here* follow-up). Only a genre with no Scene keeping at all skips it."

The scene hook = `watchSceneBoundaries` → `watch()` (binds a pending *End scene here* cue / a time action's marker to the landed line, opens or offers the next scene) and `followOpenSceneCast()` (refreshes the open scene's stored cast), `src/lib/server/scenes/boundaryWatcher.ts` 735–850, 866–965. Both read `sessionSceneContext` first. Make both do nothing for a session without Scene keeping, at **zero extra statements** for every session (with the registration cache on or off).

## Design (the supervisor's; follow it)
1. `src/lib/server/sessions/sceneSettings.ts`, `sessionSceneContext` (~138–230): it calls `sessionRoutineMode(db, sessionId, SCENE_SUMMARIES_SPEC_ID)`, which is exactly one `effectiveRegistrations(db, sessionId)` call (`pipelines/routines/sessionRoutines.ts` 26–40). Replace that call with ONE direct `effectiveRegistrations` call (import as the file imports others, lazily) and derive from it:
   - `summaryRoutine`: the first `effective` registration with `trigger.family === "routine"` and `pipeline === SCENE_SUMMARIES_SPEC_ID`, its `mode ?? "full"`, else null — exactly `sessionRoutineMode`'s answer; the `settings.summary = "onRequest"` rule and the catch stay as they are;
   - new `sceneKeeping: boolean` = `sceneKeepingIn(resolved)`.
2. New exported pure function in the same file, `sceneKeepingIn(lists: { defaults, offered, effective })`: true when any registration in any of the three lists has `trigger.family === "routine"` and `pipeline` equal to `SCENE_BOUNDARIES_SPEC_ID` or `SCENE_SUMMARIES_SPEC_ID` (both exported by `@serene-pub/core-catalog`), whatever its mode. Docblock: Scene keeping is there when any layer registers one of its two routines — the genre's defaults keep them when a preset or the session drops or switches off both (Story · Minimal), so only a genre with no Scene keeping at all reads false; found by what the routines run, never by a group key. On a read error `sceneKeeping` is false (the posture of `scenesRoutineOn`).
3. `SessionSceneContext` gains `sceneKeeping: boolean` with a docblock (🚧, the ruling it follows: "the scene hook is part of Scene keeping").
4. `boundaryWatcher.ts`: in `watch()` change the first guard to `if (!ctx || !ctx.sceneKeeping || !ctx.mayPlace || ctx.settings.mode === "manual") return null`; in `followOpenSceneCast()` add `!ctx.sceneKeeping` to its first guard. Update the docblocks of `watchSceneBoundaries` and `followOpenSceneCast` to say a session without Scene keeping gets neither. Do NOT change `followEndedScene`, `noteTimeAction`, `decideSceneCue`, the *End scene here* socket handler or any other caller of the context.
5. `src/lib/server/pipelines/runtime/sessionEvents.ts` (b5) comment (~317–325): say the hook runs for a session with Scene keeping and does nothing for one without (one context read, as for a Manual session). Comment only; no code change in that file.

## Files owned (the only files you may edit)
- `src/lib/server/sessions/sceneSettings.ts`
- `src/lib/server/scenes/boundaryWatcher.ts`
- `src/lib/server/pipelines/runtime/sessionEvents.ts` (the (b5) comment only)
- new `src/lib/server/scenes/boundaryWatcher.sceneKeeping.int.test.ts`
- new `src/lib/server/sessions/sceneKeeping.test.ts` (pure test of `sceneKeepingIn`)
- any existing test file that fails to type-check only because a `SessionSceneContext` literal lacks `sceneKeeping` (add the field; change nothing else in it)

## Files readable
`pipelines/registrations/resolve.ts` 128–152 (`SessionRegistrations`: `effective`, `offered`, `defaults`), 496–616 (`effectiveRegistrations`, `invalidateRegistrations`, `setRegistrationCacheEnabled`); `scenes/sceneLaneReference.int.test.ts` (harness); `pipelines/registrations/replyEndReference.scenes.int.test.ts` (the lane's fixed reference for the hook — must stay green unchanged).

## Tests to write
- `sessions/sceneKeeping.test.ts` (pure): true with a scenes routine in `defaults` only (dropped by the preset/session), true with only the summaries routine, true with mode "off", false with neither, false when only an action or event registration names a scene spec.
- `scenes/boundaryWatcher.sceneKeeping.int.test.ts` (copy the reference's harness): a Story session (Automatic) whose genre has NO Scene keeping — simulate it by deleting the genre-scope `registrations` rows whose `spec_slug` is the scenes or scene-summaries spec, then `invalidateRegistrations()` — with an open scene: a send that brings a new character leaves the scene's stored cast unchanged and pushes no scene frame; *End scene here* at the newest line then a send leaves the `endedHere` cue with no line (`atMessageId` null) and opens no scene. The same flow on an untouched Story session does refresh and bind (the contrast). Record the statement total of one send in each; assert the "without" session sends exactly as many statements as before your change would have — i.e. compare against the same flow with the hook present minus nothing: assert the counts are equal between a session with Scene keeping and one without for a send in which the hook has nothing to do (no open scene, no pending cue), proving the presence check costs nothing. Use a 60 s timeout per `it`.

## Must stay green, unchanged (run them)
`src/lib/server/pipelines/registrations/replyEndReference.scenes.int.test.ts`, `src/lib/server/scenes/sceneLaneReference.int.test.ts`, `src/lib/server/scenes/sceneSummaryReference.int.test.ts`, every `src/lib/server/scenes/boundaryWatcher*.int.test.ts`, every `src/lib/server/sessions/sceneSettings*` test, and your two new files. Never re-record any fixture (`CPL_F_RECORD`, `CPL_D_RECORD` stay unset).

## Out of scope (written down, never built)
The *End scene here* button and its socket handler; any new registration, setting, name beyond `sceneKeeping` / `sceneKeepingIn`; any SDK or catalogue change; `storyLaneReplay` (never touch it or its fixture; its failure is standing).

## Rules you must follow (quoted from the lane's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build`.)
- Never `git checkout/restore/add/commit`; never `kill -9`; never start a dev server; no `npm install`; no `prettier --write`. Edit with the Edit tool only (Write only for your two new files).
- Do not touch `src/lib/server/db/**`, `vitest.config.ts`, `src/routes/recovery/**` (another lane's).
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Tests only in this form (one command at a time; several paths in one command are fine; never piped into `head`; never `-u`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-F-w4-<n>.log 2>&1"`
  Type check: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in files you touched; other lanes may have their own).
- Another worker is editing the SDK sibling at the same time and the supervisor may run `sdk:build` between your runs; if a run fails in a way that looks like a missing dist file, wait and rerun once.

## Stop and ask (in your report) when
The reference moves; a statement count moves; a file outside Files owned must change.

## Done means
All "must stay green" files and your two new files pass; tsc clean for your files.

## Report (your final message)
Changed files with line ranges; statement totals of your new test's sends (with and without Scene keeping); logs and counts; Noticed, not done.
