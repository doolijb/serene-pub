# REPORT cpl-H1 — the genre names the fields core enforces play rules from — 2026-11-20

All five brief items built. The reference (recorded before any edit) green and unchanged. `tsc` 0. `sdk:test` 5060 of 5064 (the three standing failures). No migration, no stored value changes. Not seen in a browser. Scope review: no objection on scope; four findings folded in.

## Design (full note: `plans/briefs/BRIEF-cpl-H1-design.md`)
- `SessionShape.provisos` 🚧: `turnKeeping` (a boolean field), `sheetLatitude: { owner?, player? }`, `itemMoveLatitude: { owner?, player? }`, `toolKinds` (a `string[]` field). Each value is the key of one of the genre's own fields, or of a value it pins in `settings`. A rule the genre names no field for does not apply. "Rule" avoided: it is the ruleset's word.
- Validation: `genre()` refuses a bad declaration (seven fault sentences); `genreWarnings` warns about a field spelled like a core key that the genre does not name (SDK build and install).
- Installed genres (item 4, option a): a genre with no `provisos` gets the core spelling back from `provisoFieldOf`; nothing is written; no History note.
- Web tools keep the `family === 'assistant'` test.
- Core genres: Story and the Lair `sheetLatitude.owner`; Chat `toolKinds: 'tools'`; Dungeon Crawler `turnKeeping`, `sheetLatitude.owner` and `.player`, `itemMoveLatitude.player`; Guide `{}`.

## Built
- SDK: new `sdk/src/provisos.ts`; `descriptors.ts` ~1164; `genres.ts` (`assertProvisos` ~1216, warnings); one export. Catalogue: `core-catalog/src/registry/genres.ts` (five declarations).
- Host reader: new `pipelines/entities/genreProvisos.ts` (`provisoValueOf`, `sessionProvisoValue`). Sites: `sessions/settings.ts` ~371; `state/handEdits.ts` ~183–203 (`SHEET_KEYS`, `MOVE_KEYS` gone); `tools/webTools.ts` ~215; `tools/writeTools.ts` ~165; `sockets/sessions.pipelines.ts` ~1209–1229; `SessionPresetControl.svelte` (prop `toolKindsField`); `EditSessionForm.svelte` ~399, ~3663.
- Tests: `sessions/provisoReference.int.test.ts` (23); `genreProvisos.test.ts`, `.guard.test.ts`, `.int.test.ts` (made-up genre naming other keys; stored genre with no provisos: warned, two boots write nothing); `sdk-tests/genreProvisos.test.ts`.
- Docs: `docs/genres.md` § *Settings Serene Pub enforces*; guide `genres-presets-and-routines.md`; INTEGRATING §1q; NOMENCLATURE §9 row **proviso**, §25.

## Moved pins (from `provisos` alone)
Create-spec hashes of Story, Chat, Lair, Dungeon Crawler, Guide; the core catalogue's golden digest. Recorded in `specHashes.test.ts` and the SDK's `coreCatalog`, `lair`, `writes` tests.

## ★ for the owner
- **A preset pin of a core-spelled key that a declaring genre does not name is no longer read.** No core preset does this and the admin editor refuses undeclared keys; a plugin preset for Story or the Lair pinning `keepEveryTurn: true` or `playerSheetLatitude: no-edits` would lose that at upgrade with no warning. (a) accept as built (docs say it); (b) a warning when a plugin preset pins such a key.
- Names: `provisos`, `turnKeeping`, `sheetLatitude`, `itemMoveLatitude`, `toolKinds`, `GENRE_PROVISOS`, `GenreProviso`, `ProvisoSide`, `GenreProvisos`, `provisoFieldOf`, `assertProvisos`, `provisoWarnings`, `provisoValueOf`, `sessionProvisoValue`, prop `toolKindsField`.
- The seven fault sentences and two warning sentences (design note); item 4 without a History note; the family test kept; the Guide declares `{}` (its hash moves); `docs/genres.md` copy.

## Tests
Reference 23/23; 15 files 175/175; 18 `editSession*.dom` files 148/148; tsc 0; sdk:test 5060/5064.

## Deviations
The guard's `["tools"]` pattern narrowed to a fields object (the bare pattern flagged three unrelated sites). Design revised once (a first fallback dropped a preset-only pin; the Guide gained `{}`). Supervisor's own edits: SDK test pins, comment wording in `provisos.ts`, the docs. `handEdits.int.test.ts` fixture now uses a made-up genre naming the player levels.

## Noticed, not done
`writeToolsAllowed` has no genre check. Genres made in-app (Admin › Genres) are never validated against `provisos`. `SHOW_OUTCOMES_FIELD` and deprecated `HONOR_MODE_FIELD` still say "a key core reads" (cpl-H2). The archex cache is corrupt.
