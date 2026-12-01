# BRIEF cpl-F-w3 — F1 in the catalogue: read aloud gets a registration of its own

Supervisor: cpl-F. Repo: the SDK sibling `/home/jody/github/serene-pub-sdk` (catalogue + SDK tests). You run NO `sdk:build` (the supervisor builds once, after you). You never run npm at the SDK root.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner rulings (quoted): G3C "Read aloud, the scene hook and goals become registrations a genre or preset can drop" — "they should registered to the event at the end of a reply"; CF1 "By being there: core calls its function only when the genre's registration is present"; CF4 "also give read aloud and goals a registration of their own, separate from the action and the sweep"; CF8 (the lead's applied guess) "an action-kind registration that core finds by key, as the summarizer does. No new SDK mechanism, no run per reply."

So: the speak-message spec contributes a THIRD action that nobody presses — the summarize precedent (`core-catalog/src/shared/summarize/summarizeSpec.ts` 50–86: `summarizeAction`, `closeOutAction`: the `form` venue, which no listing offers, and an audience that names nobody) — and exactly the genres that have the automatic *Read aloud* setting today (Story, Guide, The Lair: the genres declaring the `speechReadAloud` field) register it. Core (another worker, later) will start the automatic speech run only when the session's effective registrations hold it.

## Files owned (the only files you may edit)
- `core-catalog/src/shared/speakMessage.ts`
- `core-catalog/src/genres/defaults.ts`
- SDK tests under `sdk-tests/` that pin what you change (expected: `coreGenreDefaults.test.ts`, `speechCatalog.test.ts`, and whichever test pins the catalogue's golden digest — find it by running the suite). Edit only assertions your change moves, and add the new assertions below.

## Files readable
`core-catalog/src/shared/summarize/summarizeSpec.ts` 40–90; `core-catalog/src/genres/defaults.ts` whole (registrations are objects, `register(handle, doc)`; `actionRegistrations(...)` registers EVERY action a spec contributes; the five genres' `…Registrations` objects; `listOf`; `coreGenres`); `sdk/src/registrations.ts` 136–300 (RegistrationDecl, ActionHandle).

## Exact changes
1. `speakMessage.ts`:
   - `SPEAK_MESSAGE_ACTION_KEYS` gains `readAloudOnSettle: 'read-aloud-on-settle'`.
   - `contributes.actions` gains, after the two existing verbs: `{ key: SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle, venue: { kind: 'form' }, audience: { see: [], act: [] }, label: { en: 'Read replies aloud' }, description: { en: 'Speaks each reply once it has settled, while the session’s Read replies aloud is on. Nobody presses it: a genre or preset that leaves it out reads nothing aloud by itself.' } }`.
   - Keep `SPEAK_MESSAGE_VERSION` at `'1.0.0'` (a published document change at the same version has precedent; the hash pin moves, which the supervisor records).
   - Update the file's docblock and the keys' docblock: the two verbs are a message's ⋮; the third is the automatic trigger's registration — "core starts the automatic run only for a session whose effective registrations hold it (`read-aloud-on-settle`); the session's own *Read aloud* setting stays the person's on and off". State rules, never history.
2. `defaults.ts`:
   - `readAloud` registers only the two press verbs (filter out `SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle`), so Chat and Dungeon Crawler hold exactly what they hold today.
   - New `const readAloudOnSettle = lazy(() => { const doc = speakMessageSpec(); return register(doc.actions[SPEAK_MESSAGE_ACTION_KEYS.readAloudOnSettle]!, doc) })` with a docblock: the automatic Read aloud's registration, registered by the genres that declare the *Read aloud* setting; a preset or a session drops it like any registration.
   - Story, Guide and The Lair registration objects each gain `readAloudOnSettle: readAloudOnSettle()` right after `readAloud`. Chat and Dungeon Crawler do not.
   - Import `SPEAK_MESSAGE_ACTION_KEYS` from `../shared/speakMessage.js`. `defaults.ts` imports stay leaf (no new import of anything outside the catalogue/SDK it already imports from).
3. SDK tests: in `sdk-tests/coreGenreDefaults.test.ts` add: Story, Guide and The Lair each hold exactly one registration on `core:spec/speak-message#read-aloud-on-settle`; Chat and Dungeon Crawler hold none; all five still hold `#read-aloud` and `#say-it-as`. In `speechCatalog.test.ts` (or wherever the speak spec's actions are pinned) the third action is `form`-venue with an empty audience. Update the golden digest pin and any registration-count pins that move, and only those; write in your report each pin old → new.

## Out of scope (written down, never built)
Anything in the app repo; any other catalogue file; any change to the speak pipeline's nodes or what speech says; `sdk:build`; INTEGRATING and guides (the supervisor does docs).

## Rules you must follow (quoted from the lane's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build`.)
- Never `git checkout/restore/stash/add/commit` in `../serene-pub-sdk` (most of it is uncommitted) or the app; never `kill -9`; no `npm install`; no `prettier --write`. Edit with the Edit tool only.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name in any file. It is a session, never a chat (the genre is Chat).
- SDK tests only from the app root, in this form: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npm run sdk:test > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-F-w3-<n>.log 2>&1"`. Three failures are known and standing; name them in your report. A failing `assert` on a happy-dom element has OOM-killed the editor: never add DOM tests.

## Stop and ask (in your report) when
The SDK refuses the action declaration; a test outside the speak/genre-defaults/digest pins moves; a new name beyond `readAloudOnSettle` / `read-aloud-on-settle` seems needed.

## Done means
`npm run sdk:test` shows only the three standing failures (name them), and the new assertions pass.

## Report (your final message)
Changed files with line ranges; each moved pin old → new; the sdk:test log path and totals; Noticed, not done.
