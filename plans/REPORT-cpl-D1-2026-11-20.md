# REPORT cpl-D1 — Phase 3.1: scene boundaries per story channel; the round tick on main only; the scene lists narrowed per person (2026-11-20)

Supervisor's report, saved by the lead. Built. Both references green; the only fixture change is the Lair guest's (intended). `tsc` 0. SDK changes additive. No migration.

## The reference (recorded before any code change)
`src/lib/server/scenes/sceneLaneReference.int.test.ts` + `scenes/fixtures/sceneLaneReference.json`, driving the real handlers and pushes through a recording socket server with an owner socket and a guest socket (the date pinned to 2026-11-20). Story · Living, 8 sends (scenes open for the opening, a time action, a place change; *End scene here* binds to the next line through an `endedHere` cue); Chat, 3 sends; the Lair with hand-started scenes on main and on the Sanctum plus a cue on each. Each send records statements, routine runs, clock, boundaries, cues and scenes rows, the four exits for owner and guest, and the pushes; two boots change nothing. Statements per send (Story 2151, 2771, 2520, 2958, 2519, 2962, 2371, 2953; Chat 1194, 1144, 1144) identical after the lane. `storyLaneReplay` green, not re-recorded. Before item 6 the Lair-guest comparison failed on Sanctum items only; after, green.

## Built
1. **SDK:** `SceneBoundary.channel` (`contracts/src/queries.ts`); the outlet's channel doc (`outlets.ts` ~837); spec part `lane`, `place` takes `channel: $.lane.text` (`core-catalog/src/shared/sceneBoundaries.ts`; node keys unchanged, still `@1.0.0`); INTEGRATING ~1444; `sdk-tests/coreSceneBoundaries.test.ts`.
2. `sessions/sceneSettings.ts:112,205` `storyLanes = storyChannelsOf(shape)` (no new statement).
3. `scenes/boundaryWatcher.ts:509` `sceneBoundariesOf` loops over the lanes, `main` first, a shared cap; `:534 laneBoundariesOf` is the old body with `replayStoryLane(…, lane)`; the opening stays on `main`; each boundary carries `channel`.
4. `watchesLane:844` also accepts a story lane.
5. `host.ts:4667`: an absent or blank `channel` → the lane of line `at` (one select, only then).
6. `channels/lanePush.ts:81–126,191` (`SCENE_EVENTS`, `scenePayloadFor`, `SCENED_LANES`) and `sockets/scenes.ts:299,1137,3050,3415` plus caller lines.
7. `core-catalog/src/genres/defaults.ts`: `roundTick` gets `when: { on: 'event.lane', equals: DEFAULT_CHANNEL }`.
8. NOMENCLATURE rows **round tick**, **scenes routine**, **story channel · story lane**, §25; `docs/sessions.md` ~559, `docs/pipelines.md` ~59.

## Item 6, per exit (the rule: the existing `laneViewAllows`)
Before: `scenes:list`, `scenes:cues`, `scenes:scenedMessageIds`, `scenes:openScenes` (replies and pushes) gave every member every scene and cue: names, ranges, cast, evidence words, line ids. After: the owner gets everything; a guest gets `main` plus public story channels; a lane member also their own personal lane. Push paths: `pushSceneList`, `pushSceneCues`, `afterBoundaryPlaced` (cues to the owner only, as before). Callers of `buildSceneCuesReply` pass the reader (`replyLiveScene`, `fileClosingScenes`, `afterBoundaryPlaced`, `sceneCuesHandler`, `sceneDecideCueHandler`). `openScenes` drops a hidden scene before any name, cause or cast is computed. Everything on `main`: no read, the same object. `sockets/scenes.visibility.int.test.ts`: payloads hold no hidden name, channel or line id; the `scenedLanes` key never goes out (one leak fixed by the supervisor: an empty `scenedLanes: {}`).

## Scene verbs by id
create, update, delete, process, open, close, moveBoundary, merge, decideCue, processAll are owner- or book-owner-gated: for a guest or a lane member each is refused, changes no row, leaks nothing. Reported only: the refusal wording tells whether an id exists ("Scene not found." vs "…access denied."; decideCue says "suggestion is gone" before its owner check).

## Round tick
Fires only when `round-ended` has `lane === 'main'` (`roundTick.mainLane.int.test.ts`). Digest proof (`cpl-D1-digest-proof.mjs`): drop the `when` and swap in the pre-edit scene-boundaries doc and the new document hashes back to `cef97f4a3a70680f`. Story clocks per send match the reference.

## Moved pins
SDK digest `cef97f4a3a70680f` → `41fc02efd1a5f315`; `specHashes.test.ts` `core:spec/scene-boundaries@1.0.0` `1e8c550568e1f5` → `1936bf35b19709`; five expectations gain `channel: "main"` (`sceneBoundaries.int.test.ts:210`, `boundaryWatcher.int.test.ts:168`, `boundaryWatcher.genre.int.test.ts:268,401,576`).

## ★ open
The label *Its lane*; the docs for `SceneBoundary.channel`, the outlet `channel` default, `storyLanes`; the internal key `scenedLanes`; the docs sentence on the Lair guest.

## Tests (logs in the session scratchpad)
`cpl-D1-final-1.log` 7 files, 31/31. `cpl-D1-final-2.log` 37 files, 292/294: the 2 failures are `scenes.compileForksRiding.int.test.ts:360,384` (`sessionLineRefusal` returns null) — the forks lane's file, not touched by this lane; not checked against a tree without this lane. `cpl-D1-tsc.log` 0. `cpl-D1-sdkbuild.log` exit 0. `cpl-D1-sdktest.log` 5020/5025 (three standing; a fourth was the lane's own new test, fixed: `cpl-D1-sdktest-files.log` 34/34). `pipelines/boot/sceneBoundariesUpgrade.int.test.ts`: a session keeps its mode, `find.params.depth`, `boundary.item.place.params.ask`; a second boot identical. `scenes/sceneBoundaries.storyLanes.int.test.ts` 7/7.

## As built (lead's decisions)
A place change can begin a scene on every story lane (one place key). The walk runs when `main`'s round ends. A time action and the judged check stay on `main`. A branch's last copied line anchors every lane.

## Reported, not changed
A genre's own clock move on another channel still anchors to the session's newest message (`recordClockMove`), so Back on that lane may not take it.

## Noticed, not done
- `scenes:listByLorebook` gives any book reader every scene of the book, restricted-channel scenes included.
- When *End scene here* is taken at the newest line, the next scene opens only when the next line lands.

## Scope review (2026-11-20): in scope; the leak is closed on all four exits → `BRIEF-cpl-D1-fix.md`
Every reply goes through a builder that narrows for the asker; every push (`pushSceneList`, `pushSceneCues` incl. `sessions.update.ts:716`, `sessions.pipelines.ts:1244`; `afterBoundaryPlaced`) goes through the `SCENE_EVENTS` cut (`lanePush.ts:191`) with `laneViewAllows` per person; a guest gets nothing of a hidden scene or cue; scene numbering is per channel (`liveScenes.ts:1207`), so no gap gives one away; the dossier and `sessions:get`/`view` carry no scenes; the Chronicle reads `dossier.scenes` fed by `scenes:list`. The reference was recorded before the edits and holds concrete payloads. The round tick's `when` form already exists in the SDK; the only `round-ended` emitter always sets `lane`.
1. **(Medium) `scenes:listByLorebook` is still open** (`sockets/scenes.ts:1216–1264`): every scene of the book, scenes on owner-only and personal channels included (names, summary, notes, cast, `selectedMessageIds`), to share recipients, provided-book readers and administrators (a plain session guest is not a book reader, `utils/ownedBook.ts:104–138`).
2. **(Low) The cue default can start scenes on a non-story channel** (`host.ts:4687–4695`): a pub-made or plugin call that leaves `channel` out, `at` a Sanctum or personal-lane line, used to resolve to `main` and be refused; now it lands on that lane and under Automatic opens a scene there. Shipped genres pass the channel and are unchanged.
3. **(Low, latent)** `broadcastHelpers.ts:296–305` sends the raw payload to every member when a caller passes a `recipients` memo: for a scene event that would skip the per-person cut. No scene caller uses a memo today.
4. The two `scenes.compileForksRiding` failures (:360, :384) come from nav-1g-b-fix (unfiled scenes now date a line): the test's scenes are inserted unfiled and dated, so its "undated" book is dated and `sessionLineRefusal` returns null.

## cpl-D1-fix (2026-11-20): done
1. `scenes:listByLorebook` (`sockets/scenes.ts` ~1220–1243): scenes grouped by session; for a session with a scene off `main` the asker's lane view is read once (`laneViewFor`), a scene dropped when `laneViewAllows` is false. A session whose scenes are all on `main` costs no statement. Tests through the real handler: a share recipient and a member get `main`/public and the member's own lane, no owner-only or other-lane name or id; the owner all.
2. Cue default (`pipelines/runtime/host.ts` ~4690): the line's lane only when it is a story lane (`isStoryLane`), else `main` as before. Test 6b: a non-story and an owner-only non-story channel are refused, no cue, no scene.
3. `sockets/utils/broadcastHelpers.ts` ~296: for a `SCENE_EVENTS` event the recipients memo is ignored, so the per-person cut always runs. Test.
4. `scenes.compileForksRiding.int.test.ts`: the helper can insert a scene with no opening clock; the "undated" cases use it and keep their assertions; the case whose premise was false asserts that the session is forked at the unfiled scene's day, its scene moves to the new line, and the compile reads only the other scene.
- The lead added `channel: "main"` to one expectation in `scenes/liveScenes.autoApply.int.test.ts:320` (the boundary's new field).
- 33 of 34 files, 319 of 320 tests (that one expectation, since fixed) (`cpl-D1-fix-3.log`); `tsc` clean.
