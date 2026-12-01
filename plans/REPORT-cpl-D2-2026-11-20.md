# REPORT cpl-D2 — summaries, earlier scenes, settle and Close out per story lane; CP6 — 2026-11-20

All items built. References green (`sceneSummaryReference`, `sceneLaneReference`, `storyLaneReplay`). `tsc` 0. `sdk:test` 5030 of 5034 (the three standing failures). No migration, no stored data changed. Not seen in a browser. Supervisor's scope review: in scope, four findings folded in.

## Reference (recorded before any edit)
`scenes/sceneSummaryReference.int.test.ts` + `scenes/fixtures/sceneSummaryReference.json`: Story · Living over 11 sends, *Summarize all*, a settle, Close out twice, a world summary; Chat over 3 sends plus Close out; the Dungeon Crawler's table line; two boots change nothing. Gaps: the settle used a scene the line had passed (no move shown; `settle.storyLanes` covers per-lane filing); Chat's Close out is refused "does not open scenes" (recorded as data).

## Built (app paths under `src/lib/server/`)
1. SDK: `contracts/src/queries.ts` ~1672 `earlier-scenes@1` gains the optional `channel` in-port (INTEGRATING §1n; `sdk-tests/earlierScenesChannel.test.ts`).
2. Earlier scenes: `scenes/earlierScenes.ts` ~51 reads one lane, `main` by default; binding `bindings.outlets.ts` ~257 (absent or not a story lane → `main`).
3. Summary due: `scenes/sceneSummaryDue.ts` ~97, ~122: candidates on every story lane, each counted in its own rounds.
4. Close out (CP5): `sessions/closeOut.ts` ~31 `stretchOnLane`, ~93 `closeOutStretchesOf`; `sessionArchive.ts` ~62; `scenes.ts` ~3005 `fileClosingScenes` files each stretch on its own lane; one queue; a guest receives nothing of an owner-only lane (test).
5. Settle: `settle.ts` ~154, ~170 `historyEntryAt` files under the line's own lane; a line on a non-story channel files under `main`'s scene, else the newest entry.
6. `sessions:summarize` takes `channel` (`summarize.ts` ~156; `shared/sockets/types.ts`): a story lane the caller may read, else `main`.
7. Table line: `tableLine.ts` ~49 anchors to the newest line of a story lane every member reads (`sharedStoryChannelsOf`). Deviation from "the reader may read": the line is broadcast to all.
8. CP6: `summaryRegistration.ts` ~83 `summaryRegistrationStateIn` / `StateOf` (found, switched off by mode / session / preset, none), ~121 `SUMMARIZER_OFF`. Presses refuse before any activity card: `summarize.ts` ~96, `scenes:process` (`scenes.ts` ~2061), `processAll` (~3426), Close out (`sessionArchive.ts` ~48). Routine, On close and *Summarize all*'s queued runs unchanged. SDK warning `sdk/src/genres.ts` ~1100; `GenreDecl.summarize` marked ⏳; the four shipped genres get no warning.
9. NOMENCLATURE rows + §25; `docs/summarization.md`, `docs/sessions.md`.
10. rg-1g leftovers: `trigger-label` with *Choose a month*; no duration on a routine line; `./routine-log` export path removed; `MessageBlocksView` label.

## CP6: what was checked
Two stored forms (a session or preset `dropped` row; `mode: "off"`): in every form the scene path used to fall back to the genre's older `summarize.scene` and run. No on-screen control switches these off (actions have `see: []`; a session cannot drop them); only an admin's preset Actions list. An administrator who owns the session gets the full sentence naming that page when a preset dropped it; everyone else the short one. Routine and On close with a switched-off summarizer still run `story-summarize-scene` (reported, not changed).

## ★ for the owner
- **Where the session settles.** One `settled_message_id`: a summary applied on one story lane, filed through line N, settles every line up to N on every channel, the main channel's unsummarized lines and open scene included; a later Close out starts each lane's stretch after N, so those lines are never filed or summarized. Not changed.
- The `channel` port's doc sentence; the SDK warning sentence; the four short refusal sentences; the administrator's full sentence (names the action key and the preset page: no on-screen label exists); the close-out reading (refuses on the close-out registration; other reading: file the scenes, refuse the summaries); a switched-off mode or session drop has no undo for anyone; `sessions:summarize` on an owner-only lane writes world lore every member reads (CP8 tension; picked ids allowed it already); *Choose a month*; `HOST_ELEMENTS_VERSION` 1.8 → 1.9; provisional names.

## Moved pins
`registryHashes.test.ts`: `core:query/earlier-scenes@1` (new port); no spec hash moved. SDK `componentBuiltAgainst` pins 1.9; `sdk/host-elements.d.ts` regenerated. *Summarize all*'s statements: fixture plus a live-measured state read (+4); fixture JSON unchanged.

## Tests
34 files, 272 tests green (`cpl-D2-final-1.log`); pins; tsc 0; comment ratchet; sdk:build 0; sdk:test 5030 of 5034.

## Deviations
The table line anchor (7). The "member names a channel they cannot read" test is impossible (summarize is owner-only): asserts the refusal. Supervisor's own edits: the version bump and pin, the INTEGRATING line, the pressed spec reuse.

## Noticed, not done
`catchUpOfferFor` still reads `main` only; `sessions.create.ts` ~740 calls `closeOutSession` without `isAdmin`; `toggleSessionFunction` in `EditSessionForm` is never rendered; the world summary's `batchCount` is 0.

## cpl-D2-fix — done
- `catchUpOfferFor` (`sessions/closeOut.ts` ~110; only caller `sockets/sessions.shared.ts` ~1276) counts unfiled lines over every story lane (`closeOutStretchesOf`), same settle line; a `main`-only genre issues the same single select. The asker is always the older session's owner, who closes out every lane, so no per-reader filter (CP8 holds). No new sentence or payload field. Test `(d2)` in `sessions/closeOut.storyLanes.int.test.ts`.
- `sockets/sessions.create.ts` ~740 passes `isAdmin` to `closeOutSession` as `sessionArchive.ts` does; test in `sessions.creationModes.int.test.ts` (admin: the full sentence; member: the short one).
- 4 files, 41 tests green, the reference unchanged; tsc clean.
