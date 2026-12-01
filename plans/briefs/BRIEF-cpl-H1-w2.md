# BRIEF cpl-H1-w2 — SDK + catalogue: `SessionShape.provisos` — 2026-11-20

Supervisor: cpl-H1. Report: your final message. **Read `plans/briefs/BRIEF-cpl-H1-design.md` first and in full: it is the spec.** Build its sections *The property*, *The reader*, *Validation at genre()*, *Warning*, and *The five core genres*, exactly as written (names, signatures, sentences). Owner ruling behind it (G3D, 2026-11-18): "something like honor mode would be a genre setting that it's pipelines can reference". Standing: genres expect, never lock; a published SDK name is never removed or renamed (nothing here removes one); no `@2` version bumps.

## Files owned (only these)
- NEW `../serene-pub-sdk/sdk/src/provisos.ts` — `GENRE_PROVISOS`, `GenreProviso`, `ProvisoSide`, `GenreProvisos`, `provisoFieldOf`, `assertProvisos`, `provisoWarnings(decl)` (string[]), the ⏳ legacy spellings (not exported). Module header in the style of `sdk/src/sheetLatitude.ts` (Purpose / Why it exists / Owns / Does NOT own; pure, never throws except `assertProvisos`; runs in the browser). Every export `@experimental`, 🚧 in its doc. Import levels from `./sheetLatitude.js` (`SHEET_LATITUDES`, `ITEM_MOVE_LATITUDES`).
- `../serene-pub-sdk/sdk/src/index.ts` — ONE line: `export * from './provisos.js'` next to the `sheetLatitude.js` export.
- `../serene-pub-sdk/sdk/src/descriptors.ts` — ONLY add `provisos?: GenreProvisos` to `interface SessionShape` (after `turnControls`, ~line 1162) with a doc comment: what it is, absent = ⏳ core reads the core spellings, validated at `genre()`; `import type { GenreProvisos } from './provisos.js'`. Nothing else in this file.
- `../serene-pub-sdk/sdk/src/genres.ts` — call `assertProvisos(props.shape, props.settings, id)` in `genre()` right after `assertTurnControls(props.shape, id)` (~line 1212); in `genreWarnings` push `...provisoWarnings(decl)` and add one sentence to its doc comment. **This file carries cpl-D2's unstaged changes (summarize-scene warning etc.): build on them, never revert or reformat them.** Check that `provisos` survives into the frozen declaration `genre()` returns (it copies `shape`; verify).
- `../serene-pub-sdk/core-catalog/src/registry/genres.ts` — the four declarations in the design note (Story, Chat, Lair, Dungeon Crawler; NOT the Guide). And rewrite the doc comments of `OWNER_SHEET_LATITUDE_FIELD`, `PLAYER_SHEET_LATITUDE_FIELD`, `OWNER_ITEM_MOVES_FIELD`, `PLAYER_ITEM_MOVES_FIELD`, `KEEP_EVERY_TURN_FIELD`, and the `tools` field / `CHAT_TOOL_KINDS` comment where they say "a key core reads, the way it reads autoAdvance: a genre opts in by placing this object under `<key>`" → a genre declares the field under any key and names it in `shape.provisos.<proviso>` (or pins a value in `settings` and names that key); ⏳ an undeclared genre's field under the core spelling is still read. Do not change any field object, label, default or member.
- NEW `../serene-pub-sdk/sdk-tests/genreProvisos.test.ts` — look at `sdk-tests/genreSummarizeSceneWarning.test.ts` and `genreSeatChanges.test.ts` for style. Cover: every fault sentence (1–7) refused by `genre()` (`expect(() => genre(...)).toThrow(/…/)`); a valid declaration naming another key (`hardcore` boolean field as `turnKeeping`; a pinned `settings` level as `sheetLatitude.owner`) accepted; `provisoFieldOf` declared, declared-but-unnamed (`null`), absent → legacy spelling from fields and from settings, absent with no spelling → `null`, side missing → `null`; both warning sentences; the five core-catalog genres (`storyGenre`, `chatGenre`, `guideGenre`, `lairGenre`, `dungeonCrawlerGenre` from `@serene-pub/core-catalog`) draw NO proviso warning and `provisoFieldOf` answers for each exactly what the design note lists.

## Files readable
All of `../serene-pub-sdk/`, and the app (read only).

## Out of scope
The app (another worker). NOMENCLATURE, docs, INTEGRATING, guides (the supervisor). Any change to what a rule does, its sentences, fields, labels or defaults. Inlet `register()` validation (not asked).

## Rules (quoted; obey every one)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. **In this task you do NOT run `sdk:build` or `sdk:test` at all: the supervisor runs them under the shared lock after you report.**
- Never `prettier --write`, never `git checkout` / `restore` in either repo. Never `kill -9`. Edit with the Edit/Write tools only — never `cat >>`, `sed -i`, heredoc redirects or scripts that write source files.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" — the app's ratchet reads comments). No other product's name. It is a session, never a chat.
- Typecheck the SDK package only, from the app root: `cd /home/jody/github/serene-pub && npx tsc --noEmit -p /home/jody/github/serene-pub-sdk/sdk/tsconfig.build.json` (and the same for `core-catalog/tsconfig.build.json` if it exists; if a `tsconfig.build.json` is absent, use `tsconfig.json` in that package). The core-catalog typecheck may resolve `@serene-pub/sdk` from its built dist, which does not yet carry your types: if so, say so and do not work around it with casts — the supervisor builds.

## Stop and ask when
A name, key or sentence not in the design note is needed; a file outside Files owned must change; a fault the design note lists cannot be told apart in practice (say which).

## Done means
The files above edited; SDK typecheck clean (or the dist caveat stated); `npx prettier --check` clean on each touched file. Report: per file the line ranges changed, every exported name, every sentence exactly as built, anything you could not verify.
