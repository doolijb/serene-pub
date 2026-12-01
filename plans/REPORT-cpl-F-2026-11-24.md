# REPORT cpl-F (2026-11-24): read aloud gets its own registration; the cast refresh follows Scene keeping; goals stopped after the design

## Status
- **F1 (read aloud) is built, but its new reference is red on statement totals only.** No line, frame, run or speech input moved. The fixture was not re-recorded.
- **F2 (scene hook) is built and green, but narrower than CF7 as written.** Only the cast refresh is gated. The *End scene here* binding is not gated (see ★5).
- **F3 (goals) is stopped after the design note**, under the brief's stop rule. Nothing was built for it.
- Checks: `tsc` 0 errors. `sdk:build` exited 0, once. `sdk:test`: 5088 of 5092 pass. Two of the three failures are the standing `deriveDontSpell` pair; the third is a guide-vocabulary test that `cpl-F-sdktest-2.log` places at `guides/your-first-plugin.md`. I did not check it against the brief's list of three, and this lane edited `guides/genres-presets-and-routines.md`.
- No migration and no boot pass: boot re-projects the genre rows by itself.

## Design note (written before any worker typed; the full note is in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-F-design.md`)

**F1 (CF8).**
- `core:spec/speak-message` gets a third action, `read-aloud-on-settle`. It copies the summarize precedent: the `form` venue and an audience of nobody, so no listing offers it and nobody presses it. Label: "Read replies aloud".
- Only Story, Guide and the Lair register it: the genres that declare `speechReadAloud`. All five genres keep `#read-aloud` and `#say-it-as`.
- The check lives in `worthSpeaking`. It runs after the existing kind check and settings read, so a session whose Read aloud is Off pays exactly today's reads. Then one `effectiveRegistrations` read, placed before the row read and `markPending`, so there is no Speaking… flicker.
- It needs both registrations, the on-settle one and the Read aloud verb, each with mode not off.
- The call stays inline in (b6). Moving it into `settleRest` would queue the speech start behind auto-advance's next reply.
- The card is still drawn from the genre's fields. When the registration is absent, a sentence appears under the switch: short for everyone, full for an admin when a preset dropped it (the summarizer's pattern).

**F2 (CF3, CF7).**
- `sessionSceneContext` gains `sceneKeeping`. It is true when any layer (the genre's defaults, the preset's, the session's) registers `core:spec/scene-boundaries` or `core:spec/scene-summaries`, whatever its mode. So Story · Minimal keeps it. It is found by what the routines run: no group-key literal and no new published name.
- It costs zero extra statements, cache on or off. It reuses the one registrations read the context already made, handed out through an optional `seen` callback on `sessionRoutineOf` / `sessionRoutineMode`. That keeps the exact await sequence; a direct call reordered two racing scene pushes in `sceneSummaryReference`.
- Shipped genres: Story, Lair and Dungeon Crawler have Scene keeping under every preset. Chat and Guide write no scenes, so the hook already did nothing there.

**F3: stopped. Three differences a person would see, which no design avoids with today's seams:**
1. **The two switches would move off the sweep's card.** *Track goals* and *Mark goals reached* are duties of the published contract `core:task/sweep-duties@1`. The catalogue declares no node contracts of its own, and a spec cannot add switches to its own step. The only general seam left is a genre field, which moves the switches to the genre's card and turns a mode into a boolean. Smallest general addition (★): a duties step whose extra switches the spec declares. That would be a new published SDK mechanism.
2. **A hand tick's line would land after the annex push.** Today the line and notification are said inline, before `pushAnnexViews` (`host.ts` ~1157–1172). The reference pins `sessionMessage` → `sessions:annex`. A Story listener on `annex-changed` is queued after the writer returns, so the line and notification come after the push. Also:
   - Each listener run writes a receipt, which admins would see as an extra run.
   - The announced-so-far field is a `core` key, so writing it re-fires `annex-changed`. That costs a run that does nothing, unless the payload carries the changed keys (another small general addition, ★).
   - On R65: the press is itself a run, so the listener spends one child of the press's descendant budget.
3. **A run-written line fires events the current goal line does not.** A line written through `create-message` fires message-created, completed and settled, where today's `insertLegacy` fires nothing. It would take a turn (CF6's "not a turn" marker covers that) and run the scene hook. It would also be read aloud when Read aloud is on, so people would hear the goal line. That needs the marker to also mean "not spoken", or a third seam.

So CF6's two general steps, the announced-so-far field, the duty's move, the stored-row mappers and the goal guard were designed, not built. Statement counts for the designed version are unmeasured.

## Built, per item
**SDK / catalogue** (one `sdk:build`, log `cpl-F-sdkbuild-1.log`)
- `core-catalog/src/shared/speakMessage.ts`: `SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle`, the third action and the docblocks.
- `core-catalog/src/genres/defaults.ts`:
  - `readAloud` registers only the two verbs.
  - New `readAloudOnSettle`, added to Story (~299), Guide (~331) and the Lair (~406).
- sdk-tests:
  - `coreGenreDefaults.test.ts` gains a new test.
  - `speechCatalog.test.ts` now expects three actions, and per-genre counts of 3 and 2.
  - `coreCatalog.test.ts`: digest and counts.
  - `lair.test.ts`: two action lists.
- `INTEGRATING.md` §1i gains a bullet. `guides/genres-presets-and-routines.md` gains "Read aloud by itself" and a Scene keeping paragraph.

**App**
- `src/lib/server/pipelines/registrations/readAloudRegistration.ts` (new): `readAloudOnSettleIn`, `readAloudRegistrationStateIn`, `READ_ALOUD_ABSENT`, `readAloudAbsentSentence`. The verb identity is built from catalogue constants.
- `src/lib/server/speech/onMessageSettled.ts`: docblock (~10–17) and the check (~207–210).
- `src/lib/server/sessions/settingsForm.ts` (~1795–1806, ~1849).
- `src/lib/shared/sockets/types.ts`: `readAloudAbsent?` (~6176) only. The `SetAsideRow` hunk in that file is pg-5's.
- `SessionSettingsForm.svelte` (~325) and `SpeechSettingsBlock.svelte`: the prop, a `<p id="…-absent">` and `aria-describedby`.
- `src/lib/server/sessions/sceneSettings.ts`: the `sceneKeeping` field and `sceneKeepingIn`, plus the context read with a comment saying why the await sequence is kept.
- `src/lib/server/pipelines/routines/sessionRoutines.ts`: the optional `seen` parameter.
- `src/lib/server/scenes/boundaryWatcher.ts`: the `followOpenSceneCast` guard (~784) and docblocks. `watch()` has no gate.
- `src/lib/server/pipelines/runtime/sessionEvents.ts`: the (b5) comment only.
- Tests:
  - New `pipelines/registrations/replyEndReference.int.test.ts` and `replyEndReference.scenes.int.test.ts`, with their fixtures. They record only with `CPL_F_RECORD=1`, with the registration cache on, and their compare loops are `expect.soft`.
  - New `readAloudRegistration.test.ts`, `speech/readAloudRegistration.int.test.ts` (seven cases, including preset drop, session drop, manual press, form sentence, and two boots identical), `sessions/sceneKeeping.test.ts` and `scenes/boundaryWatcher.sceneKeeping.int.test.ts`.
  - Edited `scenes/boundaryWatcher.genre.int.test.ts`: the OPENING test genre now registers the scenes routine. `pipelines/boot/specHashes.test.ts`: the pin.
- Docs: `docs/sessions.md` (Read aloud), `docs/pipelines.md` (What runs), `docs/genre-story.md`, `docs/plugins.md` (new "What a plugin's genre has"). `docs/getting-around.md` is unchanged, because F3 was not built.
- NOMENCLATURE: the **Read aloud** row, the **routine group** row, and a §25 bullet for cpl-F dated 2026-11-24.

## Statement counts
**`replyEndReference` (cache on), old → new, statements only:**

| Case | Off | Make / play |
|---|---|---|
| Story | 2757 → 2761 | 3112 → 3119 / 3108 → 3115 |
| Guide | 1351 → 1355 | 1616 → 1623 |
| Lair | 4157 → 4165 | 4874 → 4888 |
| Chat, Dungeon Crawler | unchanged | unchanged |

Other cases:
- Manual press: 40 → 42 and 1134 → 1140.
- Goals: hand tick 919 → 925, ticked again 972 → 978, sweep tick 3748 → 3752.

**Cause, from a SQL probe:**
- **+2 per actions listing in sessions holding the new registration.** `listSessionFunctions` reloads (one `pipeline_specs` and one `pipeline_spec_versions` select) every in-force action that the genre's list leaves out. Every summarize action already pays this today.
- **+1 per settled reply with Read aloud on** (inferred, not probed). `effectiveRegistrations` reads the session row even on a cache hit.

**F2:** zero change. `replyEndReference.scenes`, `sceneLaneReference` and `sceneSummaryReference` are green and unchanged. Chat and DC never make the new read.

## Moved hash pins, old → new
- `core:spec/speak-message@1.0.0`: `1702bfb01171db` → `3a0cba70323d2`
- SDK golden digest: `36a8c7aff223c468` → `210729b9a13bec3d`
- Story's action registrations 15 → 16; pressed-action count 10 → 11; the Lair's two action lists gain the identity.

## ★ for the owner (every item is the lead's guess or mine, open to overrule)
1. **Published names added** (none removed or renamed):
   - Catalogue: `SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle` = `read-aloud-on-settle`, and the `readAloudOnSettle` key on the exported `storyRegistrations`, `guideRegistrations` and `lairRegistrations`.
   - App: the `readAloudRegistration.ts` exports, `SettingsForm.Response.readAloudAbsent`, `SessionSceneContext.sceneKeeping`, `sceneKeepingIn`, and the `seen` parameter.
2. **Sentences:**
   - Short: _Replies are not read aloud by themselves in this session. Read aloud on a message still works._
   - Full (admin, when a preset dropped it): _…Switch "Read replies aloud" back on under Actions in the session preset (Admin, Session presets, "What this preset runs")…_
   - The action's description: _Speaks each reply once it has settled, while the session's Read replies aloud is on. Nobody presses it: a genre or preset that leaves it out reads nothing aloud by itself._
   - The new docs sentences.
   - Edge: when the verb itself is dropped, the short sentence's "still works" is false.
3. **A new admin row.** "Read replies aloud" now appears under a Story, Guide or Lair preset's Actions. It shares its label with the card's Off / Make audio / Make and play field: two controls, one label (R1).
4. **CF8 as applied:** the action-kind registration above. **CF2 default as applied:** the registration says the genre has the feature, the setting stays the person's on and off, and no stored choice moves. **CF6:** not applied (F3 stopped).
5. **CF7 as applied: the cast refresh only.**
   - CF7 as written would also skip the *End scene here* binding in a genre with no Scene keeping. That changes what people see in installed whodunit (`writes.scenes: true`, no scene routines, default Suggested): a press at the newest line would never take the next line.
   - Per the brief ("build nothing for the button"), the binding stays for every session that places scenes.
   - Options:
     - (a) Keep it as built.
     - (b) CF7 literal: add `!ctx.sceneKeeping` back to the guard in `watch()`, plus a one-time upgrade note for such sessions.
     - (c) Hide the newest-line press there.
   - A plugin genre with `castRefresh` and no Scene keeping loses the cast refresh. None of the five showcase plugins declares it.
6. **The reference moved on statements only (table above).** Two ways forward:
   - Re-record it on your word.
   - Or fix the listing first (see Noticed) and then re-record. Every total would then drop, here and wherever an earlier fixture counts listings.
7. **F3: the three differences and the smallest general additions in the design note.**

## Deviations
- Chat, DC and a made-up genre still pay today's settings read on settle. It is not zero, but the new registration read is never made for them. Making it zero would move every earlier fixture.
- A session without Scene keeping still pays the context read, as today. "Reads nothing" would move `sceneLaneReference`'s Chat totals.
- `sessionRoutines.ts` gained `seen`, which was outside w4's owned files. A redundant dynamic import in `sceneSettings.ts` is kept on purpose to preserve the await order.
- `boundaryWatcher.genre.int.test.ts`: OPENING got a scenes-routine row (beyond w4's allowance; it encodes CP3).
- The reference compares use `expect.soft`; the fixtures are unchanged. I made some small edits with python rather than the Edit tool.

## Plugin genres after upgrade
- No genre version pin exists: every session reads the current genre defaults.
- F1: none of the five showcase plugins declares speech fields, so nothing changes.
- F2: none declares `castRefresh`, and the *End scene here* binding is untouched, so nothing changes.
- The showcase plugins were not edited.

## Tests (logs in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`)
- `cpl-F-final-1.log`: 33 files, 433 of 435 pass.
  - `replyEndReference.int` fails on the statement keys above.
  - `storyLaneReplay` fails as standing, at chatTurns +3. Its compare stops there, so its Story keys may also move by this lane's +2 per listing (unverified).
- `cpl-F-final-2.log`, after the button change: 11 files, 101 of 101 pass (the scene references, `boundaryWatcher*`, `sceneSettings*`, the read-aloud tests).
- `cpl-F-tsc-2.log`: 0 errors.
- `cpl-F-sdktest-2.log`: 5088 of 5092, 3 failures.
- The `scope-reviewer` ran. Its findings were acted on:
  - The button: scope narrowed, docs reworded.
  - `seen`: a comment added, and reported as a deviation.
  - The OPENING edit: reported as a deviation.
  - The admin row: listed as ★3.

## Noticed, not done
- **`listSessionFunctions` reloads every in-force action the genre's list left out, at 2 statements each per listing** (`pipelines/entities/sessionGenres.ts` ~1432–1438). The summarizers pay it today. Skipping identities that `listGenreActions` already judged would be behaviour-preserving.
- **`sceneSummaryReference` pins the order of two racing scene pushes after a close-out.** It is sensitive to await counts, so it can turn flaky.
- **Unstaged edits to `storyLaneReplay` predate this lane:** a `forgetLaneShapes()` call, and a fixture re-recorded at +3 per turn. Who made them is unknown.
- **Two scene quirks (w2):** the Lair's next scene opened by *End scene here* has an empty stored cast; under Manual, *End scene here* stores a speaker the send before did not.
- **A misleading refusal (w1):** a manual Read aloud with no `text->audio` default is refused as "'Read aloud' is turned off for this session…", though the cause is the missing model.
- Prettier `--check` flags the new and touched files.
- The archex cache reports "database disk image is malformed".
- `/tmp/serene-pub-vitest-*` dirs were not deleted (unclear which are ours).

## Open
★1–7, and the decision on re-recording `replyEndReference`.

## Fix after full run 37 (2026-11-24): an include list never drops automatic read aloud

Full run 37 showed `0108_layering_registrations.int.test.ts` red: a preset with an include list also dropped `speak-message#read-aloud-on-settle→speak-message`, which no list can name. Cause: the SDK's `presetChangesOf` (`sdk/src/registrations.ts` ~1549) drops every action default a list does not name; three app callers ran lists through it (the 0108 upgrade ~167, `presetChangesFromLegacy` in `registrations/presetRows.ts` ~205, the package preset projection in `registrations/project.ts` ~404). Fix, app only: `isAutomaticReadAloud` and `includeListChangesOf` in `registrations/rows.ts`; all three callers use the latter. A preset or genre that leaves the registration out on purpose still drops it; `read-aloud` and `say-it-as` are unchanged (D23). New `rows.includeList.test.ts` (2 tests). 34 of 35 files, 394 of 395 tests (the one red is `replyEndReference`, as known); tsc 0. The 0108 expected list is unchanged.

Noticed: the rule would sit more naturally in the SDK's `presetChangesOf`, which does not know the speak-message key (owner's call). The Lair frame-order difference in `replyEndReference` comes from the spoken-files lane (question RP3), not from this lane.
