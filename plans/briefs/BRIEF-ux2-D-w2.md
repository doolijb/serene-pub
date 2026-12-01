# BRIEF ux2-D-w2 — SDK cost sentences, Lore over an empty book, and five wordings — 2026-11-29

Worker for lane ux2-D (supervisor writes this; you type). App repo `/home/jody/github/serene-pub`; SDK repo `/home/jody/github/serene-pub-sdk`. Always use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (every sentence below is decided — type it exactly)

### A. SDK: cost words inside purpose sentences, in story terms (no new SDK field)
Members read these in a session's settings and the genre's card; the per-turn call count stays where it is a separate field for administrators (another worker handles that). In `/home/jody/github/serene-pub-sdk/core-catalog/src/registry/genres.ts` and `/home/jody/github/serene-pub-sdk/core-catalog/src/seed/presets.ts`, change only these strings:
1. `genres.ts` ~228 (`SIDE_CAST_FIELD.description.en`): `After everyone has had their turn, one more character may speak up on their own before it is yours again. Each is another model call.` → `After everyone has had their turn, one more character may speak up on their own before it is yours again. Each is one more reply to wait for.`
2. `genres.ts` ~252 (`NARRATOR_INTERJECTIONS_FIELD.description.en`): `How often the narrator takes a turn of its own, after everyone else's. Each is another model call.` → `How often the narrator takes a turn of its own, after everyone else's. Each is one more reply to wait for.`
3. `genres.ts` ~801 (Chat's `tools` field description): `What the Assistant may use while it answers. Each tool it uses is another model call; none means one call a turn.` → `What the Assistant may use while it answers. Each tool it uses adds a moment to the answer.`
4. `genres.ts` ~535 (Story's `about`, the "What it costs" paragraph): `What it costs: one model call a turn on Minimal; two on Living and Rule Based (the reply, then a short look at what changed), plus a summary every few turns.` → `What it costs: time. On Minimal the reply is all there is; Living and Rule Based take a moment more after each round to note what changed, and every few turns to look back over the story.`
5. `presets.ts` ~64 (Story Minimal's `description`): `Just the story: one model call a turn. On a lorebook with a timeline, the clock moves on a few minutes each round; nothing else changes unless you change it.` → `Just the story, nothing kept in the background. On a lorebook with a timeline, the clock moves on a few minutes each round; nothing else changes unless you change it.`
Do not touch code comments, other genres' copy, labels, keys or any other field. (These texts reach existing installs at the next boot by the existing projection — no boot pass needed; do not add one.)

### B. SDK: Lore entries hides its filters and Sort over an empty book (and adds no sentence)
Rule (STYLE-GUIDE §6.7, ruled 2026-11-05, R10): "**A session widget with nothing to show draws nothing** … not placeholder text". So no new sentence of any kind.
In `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/lore-entries/LoreEntriesWidget.svelte`: wrap the `lore-entries.filter-bar` block (the filter radios and the Sort `sp-combobox`, ~line 220-255) in a condition so it draws only when `answer && (answer.total > 0 || searched || filter !== "all")`. (`answer.total` is the count of what the current search and filter match; `searched` is the debounced query, line ~87.) Keep the search bar, the refresh button, the list and everything else as is. Add a one-line comment stating the rule.
Test (`/home/jody/github/serene-pub-sdk/sdk-tests/coreLoreEntriesComponent.test.ts`, ~line 387-398): the "empty book" case currently clicks the `off` radio on an empty book; that radio no longer exists there. Rewrite that case: an empty book with no search draws no `input[type="radio"]` and no `sp-combobox`, and no `lore-entries.empty`; then `await empty.view.input('[data-widget-part~="lore-entries.search-input"]', 'zz')` (the harness has `input(selector, value)`; the query is debounced 250 ms, so settle/wait as other cases in this file do after typing) and it says `Nothing matches.` and now draws the filter radios. Keep the comment's R10 reference. This suite runs against the BUILT `dist`, which this lane may not build: you cannot run it. Typecheck it instead (see Rules) and say so in your report.

### C. Wordings in the app
1. `src/routes/api/login/+server.ts` ~87: `{ error: "Invalid credentials" }` → `{ error: "That username and passphrase don't match." }`. One message for both wrong name and wrong passphrase (keeps usernames from being probed). Nothing else in the file.
2. `src/lib/client/admin/sections/general/Page.svelte` ~44 `purpose=`: `What this pub is called in, who may sign in to it, and the switches that apply to everyone on it.` → `The language this pub speaks, who may sign in to it, and the switches that apply to everyone on it.`
3. `src/lib/client/components/sidebars/characterRowsView.ts` `notesLine`: a notes book with a session name reads `In the session '‹session name›'` (straight single quotes, the trimmed session name), e.g. `In the session 'Session with Nell Haverly'`; with no name it still reads `In a session's notes`. Drop the `sessionNotesName` import if it becomes unused. Update `characterRowsView.test.ts` (lines ~79 and ~103 expect `In Crawl 4b's notes` / `In Rainy night's notes`) to the new form; keep the other cases.
4. `src/routes/document-view/+page.svelte` (Document View Home):
   - `allStepsComplete` treats an optional step as not blocking: `loaded && steps.every((s) => s.done || s.skippable)`. The rule, for the comment: owner ruling 2026-09-27, embeddings are not a setup step and nothing waits on them (the main Home's wizard already follows it, `src/routes/+page.svelte:702-710`). Update the file's header comment if it says otherwise.
   - `A persona represents you in conversations. It is a character with Persona switched on.` → `A persona represents you in sessions. It is a character with Persona switched on.`
   - `Pick a character and begin a conversation.` → `Pick a character and start playing.`
5. `src/lib/client/components/settingsTabs/UserSettingsTab.svelte` (~line 655-692): the two cards **Lorebook writes from sessions** and **Library write mode** become ONE `SettingCard` with one heading and one explanation, two rows inside. Both settings, their pickers, socket emits, radio `name`s and stored values stay exactly as they are.
   - Card: `title="What sessions may change"`, `titleId="user-session-writes-heading"`, `helpId="user-session-writes-note"`, `layout="stack"`, `help="How your sessions may change the lorebooks you own and add to your library; a lorebook can allow less, and a session adds to your library only when its genre or preset does."`
   - Inside, two rows stacked with a gap (`flex flex-col gap-4`), **no rule or border between them** (STYLE-GUIDE §6.4: "Two settings are two cards, never one card with a rule between them"; this card is the "card holding several" case, same title and help sizes over its own body). Each row: a heading `<h4 class="text-sm font-medium">` then its `LoreWriteModePicker`. Row 1 heading `Lorebook writes from sessions` with `id="user-lore-write-mode-heading"` (this name is canon, quoted by server refusals and docs — it must stay visible); its picker unchanged except `describedBy="user-session-writes-note"`. Row 2 heading `{LIBRARY_WRITE_MODE_TITLE}` with `id="user-library-write-mode-heading"`; its picker unchanged except `describedBy="user-session-writes-note"`.
   - The two old help sentences (`How your sessions may change the lorebooks you own; a lorebook can allow less, never more.` and `LIBRARY_WRITE_MODE_HELP`) are no longer drawn. Do NOT edit `src/lib/shared/library/libraryWriteMode.ts`; if `LIBRARY_WRITE_MODE_HELP` becomes unused in this file, drop its import here only.
   - Update the HTML comments to state the rule.
   - Test: add `src/lib/client/components/settingsTabs/sessionWritesCard.ssr.test.ts`, copying the render and mocks of `displayNameField.ssr.test.ts` beside it: the body has `What sessions may change` once, both `Lorebook writes from sessions` and `Library write mode` as headings, the new help sentence once, neither old help sentence, and both radio groups (`name="user-lore-write-mode"`, `name="user-library-write-mode"`). Also run `src/lib/client/components/modals/loreWritesOff.dom.test.svelte.ts` (it reads `name: "user-library-write-mode"`) and `displayNameField.ssr.test.ts`.
6. Docs `docs/session-layout.md` line 53 (the **Lore entries** row): after `After a search that finds nothing it says *Nothing matches.*` add ` Over an empty lorebook it draws only the search box; the filters and **Sort** appear once there is an entry.` (one cell; keep the table intact).

## Files owned (edit only these)
- SDK: `core-catalog/src/registry/genres.ts` (the four strings only), `core-catalog/src/seed/presets.ts` (the one string only), `core-catalog/components/shared/lore-entries/LoreEntriesWidget.svelte`, `sdk-tests/coreLoreEntriesComponent.test.ts`
- App: `src/routes/api/login/+server.ts`, `src/lib/client/admin/sections/general/Page.svelte`, `src/lib/client/components/sidebars/characterRowsView.ts` + `characterRowsView.test.ts`, `src/routes/document-view/+page.svelte`, `src/lib/client/components/settingsTabs/UserSettingsTab.svelte` + new `sessionWritesCard.ssr.test.ts`, `docs/session-layout.md`

## Files readable
Anything. Notably `STYLE-GUIDE.md` §6.4 (setting cards) and §6.7, `src/lib/client/components/settingsTabs/SettingCard.svelte`, `src/lib/client/components/inputs/LoreWriteModePicker.svelte`, `/home/jody/github/serene-pub-sdk/cli/src/testing.ts` (the widget harness).

## Out of scope
Any empty-state sentence ("No notes yet" is held for the owner). The passphrase rules. `LoginForm.svelte`'s own fallback words. `widgets.css`, `STYLE-GUIDE.md`, `NOMENCLATURE.md`, other docs, other genres' copy, `src/lib/shared/**`, anything under `sessionPage/**`, `components/shared/messages|composer`, `shared/ui/conversation`, `turn-order` (another lane's). No new name, setting, prop, socket event, migration, published SDK name.

## Stop and ask when
A change needs a file outside the list; a sentence other than the ones above would have to change; a test outside the list fails because of your change.

## Rules
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (In this lane: never `sdk:build`, `npm run build`, `npm run sdk:test` or vite at all; the lead builds and runs the SDK suite once at the end.)
- Never `git checkout`/`restore`/`clean` in either repo, never `prettier --write`, never `kill -9`, never `pkill -f`. Never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- App tests only as (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into `head`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-D-w2-N.log 2>&1"` (N = 1, 2, …), then read the log.
- SDK test file typecheck, same lock and scope: `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit > …/scratchpad/ux2-D-w2-sdktsc.log 2>&1`; report errors in your file only (it type-checks against the built types, so a type that changed only in source may show stale — say so if it does).
- App typecheck once at the end, same lock and scope: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > …/scratchpad/ux2-D-w2-tsc.log 2>&1`; report only errors in your files.
- Match each file's formatting; `npx prettier --check` each touched file (from the repo that holds it) and report the result.

## Done means
App tests named above green (`characterRowsView.test.ts`, `sessionWritesCard.ssr.test.ts`, `displayNameField.ssr.test.ts`, `loreWritesOff.dom.test.svelte.ts`); the SDK test file type-checks; app tsc clean in your files; prettier check reported.

## Report
Your final message: changed files; for each item what it became; every sentence a person can read that changed, old → new; tests run with results and log paths; what you could not run and why; Noticed, not done.
