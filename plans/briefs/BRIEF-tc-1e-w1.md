# BRIEF tc-1e-w1 — SDK: Auto-advance becomes an on / off switch on every genre; Story adds how far it runs; `TURN_MODE_FIELD` goes — 2026-11-18

Worker of lane `tc-1e` (supervisor wrote this). Repo: `/home/jody/github/serene-pub-sdk` (the SDK). Report back in your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

In `core-catalog/src/registry/genres.ts`:

1. **`AUTO_ADVANCE_FIELD`** (~line 77) becomes a boolean field:
   - `type: "boolean"`, `label: { en: "Auto-advance" }`, `group: "Turns"`, `reach: "owner"`, `default: true`,
   - `description: { en: "After you send, the next reply starts by itself. Off: nothing starts until you press Continue." }`,
   - no `members`. Rewrite its doc comment to state the rule as it is now (see "Comments" below): one boolean switch every core genre declares; how far "on" runs is the genre's second key `autoAdvanceRuns` (`next` · `round`), which Story declares as its own field and the other four pin to `next`; a genre that declares the switch and states no extent fires nothing; a genre that does not declare the switch never auto-advances. Drop the sentence about pinning `settings: { autoAdvance: 'off' }` (line ~71).
2. **Every one of the five genres declares it** under `shape.fields`, as the FIRST key of `fields`, plainly `autoAdvance: AUTO_ADVANCE_FIELD` (default `true` for all five):
   - Story (~618): replace `autoAdvance: { ...AUTO_ADVANCE_FIELD, default: "round" }` with `autoAdvance: AUTO_ADVANCE_FIELD`, and directly after it add Story's own extent field, inline (NOT a new exported constant):
     ```ts
     autoAdvanceRuns: {
     	type: "enum",
     	label: { en: "Auto-advance runs" },
     	group: "Turns",
     	reach: "owner",
     	members: [
     		{ key: "next", label: { en: "Next turn" } },
     		{ key: "round", label: { en: "Whole round" } }
     	],
     	default: "round",
     	description: { en: "How far it goes before waiting for you." },
     	showIf: { field: "autoAdvance", equals: true }
     },
     ```
     Check `FieldDecl` in `sdk/src/settings.ts` (`showIf?: { field: string; equals: unknown }` ~323; `of` may be required beside `members` for an enum — copy whatever shape the neighbouring enum fields such as `tone` use, e.g. add `of: ["next", "round"]` if they do).
   - Chat (`chatGenre`, ~796 `fields: {`), the Guide (`guideGenre`, ~967 `fields: { ...SPEECH_FIELDS }` → `fields: { autoAdvance: AUTO_ADVANCE_FIELD, ...SPEECH_FIELDS }`, and fix the "No fields" comment above it so it states what is there now), the Lair (`lairGenre`, ~1308), Dungeon Crawler (`dungeonCrawlerGenre`, ~1714): add `autoAdvance: AUTO_ADVANCE_FIELD` first.
3. **The extent is pinned to `next` with no control** on Chat, the Guide, the Lair and Dungeon Crawler: in each genre's top-level `settings` pins (the Lair ~1188 and Dungeon Crawler ~1561 already have `settings: { ownerSheetLatitude: "all-any" }` → add `autoAdvanceRuns: "next"`; Chat and the Guide have no `settings` key: add `settings: { autoAdvanceRuns: "next" }` in the same position Story / the Lair put theirs, i.e. after `members`). A pinned key with no field renders no control and is what every run reads; that is the existing mechanism, add nothing new.
4. **Remove `TURN_MODE_FIELD`** (~106, the whole export and its doc comment) and Story's `turnMode: TURN_MODE_FIELD` line (~619). Update Story's `fields` doc comment (~605–611, "Chat's four (auto-advance on `round`, R16; the turn-order model path; …") so it states what Story declares now (the switch and how far it runs; character detail; the author's note; …) — rule, not history.

Each genre's effective default must equal today's: Story today `round` → after: switch `true` + `autoAdvanceRuns` `round`. Chat, Guide, Lair, Dungeon Crawler today declare nothing and the app's reader falls back to `next` → after: switch `true` + pinned `autoAdvanceRuns: "next"`. Do not change any other field, default or genre property.

## Tests to update (SDK, `sdk-tests/`)

- `modderPass.test.ts` ~879: the test `chat declares turnMode (rules | model), rules by default` goes; replace it with one test: every core genre declares `autoAdvance` as a boolean defaulting to `true`; Story declares `autoAdvanceRuns` (`next` · `round`, default `round`, `showIf: { field: 'autoAdvance', equals: true }`); Chat, the Guide, the Lair and Dungeon Crawler declare no `autoAdvanceRuns` field and pin `settings.autoAdvanceRuns === 'next'`; no genre declares `turnMode`.
- Any test that pins a genre's hash, field list or exports and moves because of this change (find them: `grep -rln "storyGenre\|chatGenre\|guideGenre\|lairGenre\|dungeonCrawlerGenre\|genreHash\|hashGenre" sdk-tests/*.test.ts`, and `writes.test.ts` ~217 "Story hashes as it was moved; Chat (the assistant) is pinned"). For a moved hash pin: update the pin and add one line to the existing history comment in the same style: `// Moved 2026-11-18 (tc-1e, Auto-advance a switch on every genre; Story's extent; turnMode gone). (was '<old>')`. Never loosen an assertion to make it pass.
- `turnOrder.test.ts` ~431 (`fields: { autoAdvance: 'round' }` in a document literal) is a fixture of a settings document, not a declaration: leave it.
- `writes.test.ts` ~225 and `sheetLatitudeFields.test.ts` ~5 comments that mention `turnMode` / `autoAdvance` as history: leave them.

Run the targeted SDK tests you touched plus `coreGenreDefaults.test.ts`, `coreCatalog.test.ts`, `writes.test.ts`, `modderPass.test.ts`, `extendingCensus.test.ts` (if it exists), `surface.test.ts`, each through the shared lock, from `sdk-tests/`:

`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsx --test modderPass.test.ts writes.test.ts coreGenreDefaults.test.ts coreCatalog.test.ts surface.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1e-w1-<n>.log 2>&1"`

Then read the log (never pipe test output into `head`). Also run `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit -p .` (under the same lock) and report its result. Do NOT run `npm run sdk:build`, `npm run sdk:test`, or anything at the SDK root: the supervisor runs the build and the full suite.

## Files owned (edit only these)

- `/home/jody/github/serene-pub-sdk/core-catalog/src/registry/genres.ts`
- `/home/jody/github/serene-pub-sdk/sdk-tests/modderPass.test.ts`
- SDK test files whose genre hash / field-list / census pin moves because of this change (name each in your report with the old and new pin).

## Files readable

Anything in either repo. `sdk/src/settings.ts` (`FieldDecl`, `isVisible`), `core-catalog/src/index.ts` (it does `export * from './registry/genres.js'`, so removing the export removes the published name; nothing else to edit there).

## Out of scope (never do)

Any app (`/home/jody/github/serene-pub`) file; `INTEGRATING.md`, `NOMENCLATURE.md`, guides, docs (the supervisor does the words); `core-catalog/src/shared/chains.ts` (its comment mentioning `v.fields.turnMode` stays; mention it in your report); any new exported name; any other genre change.

## Rules (quoted from the lane's rules; follow them exactly)

- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never `prettier --write`, never pipe prettier output into a file." (Both halves: check only with `npx prettier --check <file>`; never write with prettier.)
- **Exact-string edits only (the Edit tool), never `sed -i` or a scripted rewrite.**
- "Never `git checkout` / `restore` in either repo." Never `git checkout` / `restore` / `stash` in `../serene-pub-sdk` — most of it is uncommitted; other lanes' uncommitted work is there: build on it, never revert it.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no sdk:build.)
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." The one exception is the existing hash-pin history comments in tests, which you extend in their own style.
- "No other product's name in any repo file. It is a session, never a chat."
- New names: none. `autoAdvanceRuns` is the ruled key (owner TN1, 2026-11-18); the labels and descriptions above are the ruled copy (plan §2). If you find you need any other name, a new export, or a file outside **Files owned**, stop and say so in your report.
- Never pipe a test run into `head`.

## Done means

`genres.ts` as above; the targeted SDK tests pass except failures you can show existed before your change (name them); `sdk-tests` `tsc --noEmit` clean or its errors listed; `npx prettier --check` clean on each file you edited. Report: changed files (+ `git diff --stat` for them), each moved pin old → new, tests run with pass/fail counts, anything you could not do.
