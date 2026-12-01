# cpl-H1 design note — genre provisos (supervisor, 2026-11-20)

Every cpl-H1 worker brief quotes this note. Names marked 🚧 are proposed under ★ to the owner; build them as written.

## The property
`SessionShape.provisos` 🚧 — which of the genre's OWN fields carries each rule core enforces. "Rule" is not used in the name: in this codebase "rules" means the ruleset (R1). "Proviso" is unused across app, SDK and catalogue (grepped).

```ts
/** sdk/src/provisos.ts */
export const GENRE_PROVISOS = ['turnKeeping', 'sheetLatitude', 'itemMoveLatitude', 'toolKinds'] as const
export type GenreProviso = (typeof GENRE_PROVISOS)[number]
export type ProvisoSide = 'owner' | 'player'
export interface GenreProvisos {
  /** A boolean field (or a pinned boolean): on = nobody deletes the latest turn (Keep every turn). */
  turnKeeping?: string
  /** Per side role, an enum field over SHEET_LATITUDES (or a pinned level). */
  sheetLatitude?: { owner?: string; player?: string }
  /** Per side role, an enum field over ITEM_MOVE_LATITUDES (or a pinned level). */
  itemMoveLatitude?: { owner?: string; player?: string }
  /** A string[] field of tool kinds (or a pinned string[]). */
  toolKinds?: string
}
```
Proviso names deliberately differ from the core field keys (`keepEveryTurn`, `ownerSheetLatitude`, `playerSheetLatitude`, `ownerItemMoves`, `playerItemMoves`, `tools`): the proviso is the rule, the value is the genre's field that carries it.

## The reader (pure, SDK, browser-safe)
`provisoFieldOf(genre: { shape?: unknown; settings?: unknown } | null | undefined, proviso: GenreProviso, side?: ProvisoSide): string | null`
- `shape.provisos` is a plain object → the named key for that proviso (and side), a non-empty string, else `null`. No fallback once a genre declares `provisos`: a genre that names none of a rule has none of it.
- ⏳ `shape.provisos` absent (an undeclared or stored genre written before provisos) → the core spelling for that proviso (`keepEveryTurn`, `ownerSheetLatitude` / `playerSheetLatitude`, `ownerItemMoves` / `playerItemMoves`, `tools`), unconditionally: the session's cascade then decides the value (fields, settings, a preset's pin), exactly as core read it before. This keeps installed plugin genres identical (item 4, option (a)); nothing is written. (Revised after w3: the first version checked fields/settings and so lost a preset-only pin.)
- `sheetLatitude` / `itemMoveLatitude` without a `side` → `null`.
The legacy spellings live only in the SDK (a non-exported const in `provisos.ts`) and the catalogue.

## Validation at `genre()` (refused, thrown like `assertTurnControls`)
`assertProvisos(shape, settings, who)`; `settings` = `GenreDecl.settings` (read a value through `settingValueOf` if the type allows `{ value, lock }`). Faults, each one sentence, joined by newline, prefixed `${who}: `:
1. not a plain object → `provisos is { turnKeeping?, sheetLatitude?: { owner?, player? }, itemMoveLatitude?: { owner?, player? }, toolKinds? } — each names one of this genre's fields or settings`
2. unknown proviso → `provisos.<k>: not a proviso core enforces — one of turnKeeping, sheetLatitude, itemMoveLatitude, toolKinds`
3. `sheetLatitude` / `itemMoveLatitude` not a plain object, or a key other than owner/player → `provisos.<k>: { owner?, player? } — each names one of this genre's fields or settings` / `provisos.<k>.<side>: not a side — owner or player`
4. value not a non-empty string → `provisos.<path>: the key of one of this genre's fields or settings, as a string`
5. key in neither → `provisos.<path>: names '<key>', which is neither one of this genre's fields (shape.fields) nor one of its settings — declare the field, or pin the value in settings`
6. field of the wrong kind → `provisos.<path>: names the field '<key>', which is <a TYPE field> — <proviso> needs <EXPECTED>`; EXPECTED: turnKeeping "a boolean field"; sheetLatitude "an enum field of as-ruled, no-edits, all-own, all-any"; itemMoveLatitude "an enum field of follow-sheet, no-moves, own-items, any-items"; toolKinds "a string[] field". An enum whose values (`of`, else the `members` keys) include one outside the levels → `provisos.<path>: the field '<key>' offers '<value>', which is not one of <levels>`.
7. a pinned setting (no field of that key) of the wrong value → `provisos.<path>: names the setting '<key>', pinned to <JSON> — <proviso> needs <a boolean | one of LEVELS | a list of strings>`.
When the key is both a field and a pinned setting, check the field.

## Warning (`genreWarnings`, so SDK build via `declarations.ts` and app install/load)
For each proviso and side whose core spelling K is a key of `shape.fields` or `settings`:
- `provisos` absent → `genre '<id>': '<K>' is spelled like a rule core enforces (<RULE>), and provisos names no field for it — core reads it by that spelling for now. Name it: provisos: { <SNIPPET> }.`
- `provisos` present and the proviso (side) does not name K → `genre '<id>': '<K>' is spelled like a rule core enforces (<RULE>), and provisos does not name it, so core does not enforce it from that field. Name it: provisos: { <SNIPPET> }, or rename the field.`
RULE: turnKeeping "Keep every turn"; sheetLatitude owner "the session owner's sheet editing", player "players' sheet editing"; itemMoveLatitude owner "the session owner's item moves", player "players' item moves"; toolKinds "the tools a session may use". SNIPPET e.g. `turnKeeping: 'keepEveryTurn'`, `sheetLatitude: { player: 'playerSheetLatitude' }`, `toolKinds: 'tools'`.

## The five core genres (catalogue) declare exactly what they rely on today
- Story: `provisos: { sheetLatitude: { owner: 'ownerSheetLatitude' } }` (pinned in settings, `all-any`).
- Chat: `provisos: { toolKinds: 'tools' }`.
- Guide: `provisos: {}` (relies on none; declared so no core genre takes the ⏳ path; its hash moves).
- Lair: `provisos: { sheetLatitude: { owner: 'ownerSheetLatitude' } }`.
- Dungeon Crawler: `provisos: { turnKeeping: 'keepEveryTurn', sheetLatitude: { owner: 'ownerSheetLatitude', player: 'playerSheetLatitude' }, itemMoveLatitude: { player: 'playerItemMoves' } }`.
`genre_fields` keys and stored values do not change. The four create-spec hashes move (the genre carry is hashed); record them.

## Host (app)
One reader module `src/lib/server/pipelines/entities/genreProvisos.ts` beside `genreFieldsFor`: `provisoValueOf(genre, fields, proviso, side?)` → `{ field, value } | null` (pure) and `sessionProvisoValue(db, sessionId, proviso, side?)` (one session + genre read, the cascade, best-effort: a failed read is `null`). Every site reads through it: `sessions/settings.ts` `sessionKeepsEveryTurn`; `state/handEdits.ts` (latitude, item moves, the two `exposed` checks); `tools/webTools.ts`, `tools/writeTools.ts`; the preset reset in `sockets/sessions.pipelines.ts` (deletes `tasks` and the genre's tool-kinds field). Client `SessionPresetControl.svelte` and `EditSessionForm.svelte` call the SDK's `provisoFieldOf({ shape })` (the client holds the shape, not the genre's settings). Public signatures of `sessionKeepsEveryTurn`, `turnDeleteVerdict`, `turnDeleteRefusedThrough`, `handEditJudge`, `webToolsAllowed`, `writeToolsAllowed` do not change.

**Web tools keep the family test** (`family === 'assistant'` AND the named tool-kinds field includes `web`): dropping it would give web tools to an installed non-assistant plugin genre with a `tools` field that has none today (write tools never had the family test). Listed under Noticed.

A guard test fails on a literal core field key (`keepEveryTurn`, `ownerSheetLatitude`, `playerSheetLatitude`, `ownerItemMoves`, `playerItemMoves`, and `tools` read off a fields/pins object) in `src/lib/{server,client,shared}` outside tests, generated docs, and the two exempt stored-data mappers (`sessions/honorModeRetired.ts`, `db/defaults.ts`).

## Item 4 (installed plugin genres): option (a)
The ⏳ fallback above derives the proviso at read time from the core spelling when the stored genre's shape has no `provisos`. Warning at install and plugin load through `genreWarnings`. No History note (★: the owner may want one; `writeUpgradeNotes` does not de-duplicate, so it would need its own once-only guard). Nothing is written; a test boots twice and the plugin genre's stored row is unchanged.

## Not changed
What each rule does, its sentences, the settings UI, presets' values. ★ risk: a preset that pins one of these keys for a genre that does not name it (no core preset does) is no longer read for that rule; the cascade still carries the value.
