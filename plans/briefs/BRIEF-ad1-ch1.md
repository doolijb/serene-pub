# BRIEF ad1-ch1 — two small ruled tasks — 2026-11-21

Two independent worker tasks (one `lane-worker` each, model sonnet); the lead checks both. Read `plans/briefs/BRIEF-r4-common.md` first. Return a report per task: file:line, tests run and their result, ★ list, Noticed, not done.

## Task A — AD1: Admin › Sessions, a session with no character
**Ruling (owner, 2026-11-21):** "Add a third option: No character".
- `src/lib/client/admin/sections/sessions/sessionKind.ts` `sessionKindOf` answers `"group"`, `"single"` or null (no character); `Page.svelte` ~107–108 labels the filter options *Group* / *One character*. Build: a session with no character is its own kind, offered in the filter as **No character** and shown in the row where the kind shows. Keep `sessionKind.test.ts` and extend it. Read `STYLE-GUIDE.md`'s filter/copy section and NOMENCLATURE §1 before naming the kind id (propose under ★; the label is ruled).
- Files: those two, the test. App only. Tests: the folder, under the lock; tsc.

## Task B — CH1: warn at install when a plugin preset pins a rule its genre does not name
**Ruling (owner, 2026-11-21):** "Keep the name provisos; accept the preset change, and warn at install when a plugin preset pins such a setting".
- Context: `plans/REPORT-cpl-H1-2026-11-20.md`, `plans/briefs/BRIEF-cpl-H1-design.md`. `sdk/src/provisos.ts` has `provisoWarnings` (a GENRE with a field spelled like a core rule key that it does not name). Missing: a PRESET (a plugin's session preset for some genre) whose `settings` pin a key spelled like a core proviso key (`keepEveryTurn`, the sheet and item-move latitude keys, `tools`) that the preset's genre does not name in `shape.provisos`: the value is not read. Build a warning for that case, in the SDK beside `provisoWarnings` (so it shows at plugin build) AND surfaced at install/load in the app where genre warnings are printed today (`src/lib/server/plugins/install.ts` ~845, `src/lib/server/sockets/plugins.ts` ~670: find how warnings reach the administrator and reuse it; no new surface, no new table).
- ★ the sentence. Default: "preset '‹id›': it sets '‹key›', which its genre '‹genre id›' does not name as a proviso, so the setting is not read. Name the field in the genre's provisos, or remove it from the preset."
- A preset for a genre that DOES name the field: no warning. A core preset: none fire (test over the core catalogue). A preset whose genre is not in the same package (a preset for a core genre): resolve the genre from the registry at install; at SDK build, when the genre is unknown, say nothing.
- SDK lane rules apply: `npm run sdk:build` / `npm run sdk:test` from the app root only, never npm at the SDK root; before `sdk:build` check no `vite dev` / `node build/index.js` has its cwd in the app repo; ANOTHER SDK lane may be running: Task B starts only when the lead says the SDK is free.
- Docs, same change: `docs/genres.md` (the provisos section), the SDK plugin guide section cpl-H1 wrote, NOMENCLATURE §25.
