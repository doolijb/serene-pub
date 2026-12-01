# BRIEF cpl-H1-w4 — host follow-up: the revised fallback, the Guide's pin, the hand-edit fixture — 2026-11-20

Supervisor: cpl-H1. Report: your final message. Read `plans/briefs/BRIEF-cpl-H1-design.md` (revised) and `plans/briefs/BRIEF-cpl-H1-w3.md` (the previous worker's brief: its Rules section applies to you word for word). The previous worker built the host side; the supervisor then changed two things in the SDK (built, in the dist):
1. `provisoFieldOf(genre, proviso, side?)`: when `shape.provisos` is ABSENT it returns the core spelling unconditionally (also for a `null`/`undefined` genre), no longer only when the genre's fields/settings hold the key. The session's cascade decides the value. A declared `provisos` is read alone, as before.
2. The Guide declares `provisos: {}`, so its create spec's hash moved.

## What to do
1. `src/lib/server/pipelines/entities/genreProvisos.test.ts`: update the expectations that assumed the old fallback (e.g. "no genre is null" → `{ field: "keepEveryTurn", value: undefined }`; an undeclared genre asked for `toolKinds` → `{ field: "tools", value: undefined }`). Keep every declared-genre case as it is. Rename tests whose names no longer say what they assert.
2. `src/lib/server/pipelines/boot/specHashes.test.ts`: record the Guide's create-spec hash (`core:spec/guide-create`) in the file's style: `/* (was "<old>" before cpl-H1, owner G3D 2026-11-18: the Guide declares provisos: {}, naming no rule core enforces; no prompt changed) … */`. If any other pin moves, STOP and report it.
3. `src/lib/server/state/handEdits.int.test.ts` (now owned by you for this): two tests fail by design — `a level the genre pins reads 'in this genre' where the session's owner cannot change it` (~489) and `a player at no-moves cannot give; at any-items the same give is direct` (~766). Both, and the `moving` helper (~616) and the member-form test (~998), put player levels on a **Story** session through `presetSettings` (`playerSheetLatitude`, `playerItemMoves`). Story's `provisos` names only the owner's sheet latitude, so those pins are not read for players: the ruled design (a rule the genre names no field for does not apply; the admin preset editor refuses a key the genre does not declare, `sessions/presetEditor.ts` `normalizePresetSettings`, so only test data and plugin presets could carry such a pin). Port the fixture so the player levels are carried by a genre that names them, keeping each test's intent and assertions:
   - Preferred: the Dungeon Crawler (`DUNGEON_CRAWLER_GENRE_ID`), which declares `playerSheetLatitude` / `playerItemMoves` fields and pins the owner `all-any` like Story — IF the tests' slots (HP, FREE, inventory) work in a Crawler session (the reference test `src/lib/server/sessions/provisoReference.int.test.ts` used `core:slot/crawl-consumables@1` for the Crawler's item moves and `core:slot/inventory@1` for Story — read it).
   - Otherwise: a made-up genre stored the way `src/lib/server/pipelines/entities/genreProvisos.int.test.ts` stores one, whose declaration is valid under `genre()`: the player keys declared as fields or pinned in its `settings` at the default values (`as-ruled`, `follow-sheet`) and named in `provisos`, so a preset's pin over them is read.
   - The "in this genre" test must still reach the sentence `Players don't edit sheets by hand in this genre.` (a level the genre layer or preset pins with no field exposed to the owner). If a field is exposed (the Crawler's), that test needs the made-up genre with the levels pinned in `settings` and no field.
   - Add ONE test that pins the design's consequence: on a Story session, a preset pin of `playerSheetLatitude: "no-edits"` is not read (the player's own free value is allowed). Name it plainly.
   Touch nothing else in that file.
4. Run green under the lock: `provisoReference.int.test.ts` (unchanged), the three `genreProvisos*` tests, `handEdits.int.test.ts`, `handEdits.cardless*`/`handEdits.cardOwner.int.test.ts`, `specHashes.test.ts`, `registryHashes.test.ts`, `contentAddressing.int.test.ts`, `commentHistory.test.ts`, `sockets/sessions.presetSwitchAtomic*.int.test.ts`, `sockets/sessions.dungeonCrawler.int.test.ts`, `sockets/sessions.chatMemory*.int.test.ts`, and every `src/lib/client/components/sessionForms/editSession*.dom.test.svelte.ts` (heavy DOM: run them in their own lock run). Then `tsc` under the lock.

## Files owned (only these)
`src/lib/server/pipelines/entities/genreProvisos.test.ts`, `src/lib/server/pipelines/entities/genreProvisos.int.test.ts` (only if a case depends on the old fallback), `src/lib/server/pipelines/boot/specHashes.test.ts` (the Guide's pin only), `src/lib/server/state/handEdits.int.test.ts` (item 3 only).

## Out of scope
Every other file, the SDK, docs. Never edit `provisoReference.int.test.ts`.

## Stop and ask when
The reference test fails; a hash other than the Guide's moves; a test cannot keep its intent under either fixture (say which and why); a file outside Files owned must change.

## Done means
All of item 4 green (report the standing failures separately if any appear in those files and are unrelated), `tsc` 0. Report: per file what changed (line ranges), which fixture you chose and why, every log path with counts, the Guide's old → new hash.
