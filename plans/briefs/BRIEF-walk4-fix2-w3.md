# BRIEF walk4-fix2-w3 — provided cards in the list, the member page's "comes with" line, minimap contrast, the picker's repeated sentence — 2026-11-18

Worker for lane `walk4-fix2` (supervisor reads your report). Repo: `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all, no SDK edits, and no `npm run build`.)

Four small items. Fix each at its cause.

## Item 3 — provided cards in the Characters list

A **provided card** (NOMENCLATURE: a card carrying its own genuine provided mark, its owner present; `providedCardProblem(db, { characterId } | { castMemberId })` in `src/lib/server/plugins/providedMarks.ts` ~192 returns the refusal sentence, or null) is shown in the Characters list with Edit and Delete in its row menu, though every card door refuses it.

**Use the existing wire word.** `characters:get` already marks it: `readOnly?: { reason: string }` on `Characters.Get.Response` (filled in `src/lib/server/sockets/characters.ts` ~543–551; NOMENCLATURE's ledger says "the list row and the editor do not carry it yet"). Give `CharacterRow` (`src/lib/shared/characters/characterRows.ts`) the same optional field, `readOnly?: { reason: string }`, with a doc comment saying it is the same mark as `characters:get`'s and is present exactly on a provided card's row (a card row whose card is provided, or a card-less cast member's row whose lorebook is a live provided lorebook — `providedCardProblem`'s two targets). No other new name.

**Server fill** in `buildRows` (`src/lib/server/cast/characterRows.ts` ~405–736). Don't add one `providedCardProblem` call per row blindly: pre-filter with the pure marks — `markedCharacter(extensions, uuid)` (`providedMarks.ts` ~370) for card rows (select `uuid`/`extensions` for the page's card ids, in a query you already run if one fits, else one batched query), and `markedBook(extraJson, uuid)` (~103) for cast member rows (add `uuid`/`extraJson` to the `books` select you already run). Only for rows that carry a mark, call `providedCardProblem` (it also checks the owner is present and builds the sentence) — so an ordinary page costs at most one extra statement. ⚠ This file "must not statically import `$lib/server/db`" (header comment ~line 25): keep to the `db` argument.

**Menu** in `src/lib/client/components/listItems/CharacterRowItem.svelte` (`menuItems` ~80–125): on a row with `readOnly`, **Edit** and **Delete** (and the separator before Delete) are absent. Every entry that does not change the card stays (View, Copy to my characters, Export). Check each remaining entry's server door: **Use as persona / Not a persona** goes through `characters:update` (`CharactersSidebar.svelte` ~608) → `saveCard`, which refuses a provided card (`characters.ts` ~947); check `characters:setDefaultPersona` and `characters:setFolder` too. An entry whose door refuses a provided card changes the card → absent on such a row as well; one whose door accepts it stays. List each entry with its door and the outcome in your report. Put the rule in `CharacterRowItem` (where "each menu item is offered only when its callback is given"), not in each caller.

**Tests:** row builder — extend `src/lib/server/cast/characterRows.int.test.ts` (or the closest existing int test; `src/lib/server/sockets/characters.providedCard.int.test.ts` has fixtures for a provided card — read it for how one is made) so a provided card's row and a provided lorebook's card-less member row carry `readOnly: { reason }` with the sentence `providedCardProblem` gives, and an ordinary card's row does not. Menu dom test — extend `src/lib/client/components/listItems/characterRowItem.dom.test.ts`: with `readOnly`, Edit and Delete are absent though their callbacks are given; View/Copy/Export present.

## Item 4 — "Comes with the pub" on the provided cast member page

The lorebook's header already says what a provided book comes with: `kitSubtitle` (~2799–2825 in `src/lib/client/lorebooks/LorebooksWorkspace.svelte`) shows `primerRowLine(book)` for a primer row (`bookIsReadOnlyStarter`), and `sharedSubtitle` (~2827–2840) shows `providedRowLine(book)` for another provided book (both from `src/lib/client/lorebooks/starterKitCards.ts`, words from `$lib/shared/lorebooks/primerRow`). The cast member page (`src/lib/client/lorebooks/CastWorkspace.svelte`, `data-cast-member-page` ~2316) of such a book says nothing of it.

**Change:** `BookData` (`src/lib/client/lorebooks/bookData.svelte.ts`) carries the open book's provided state to the lenses: add one getter **`providedLine: string | null`** — the line the open book's header says for a live provided lorebook (a primer row: `primerRowLine(book)`; another provided book: `providedRowLine(book)`; else null). It is computed in `LorebooksWorkspace.svelte`'s `setBookData({...})` (~857) from the book's existing `provided` / `readOnly.pluginName` by those same functions — never a second copy of the words. Default `null` wherever `BookData` is built elsewhere (fixtures, `createBookData`/values helper ~210). `CastWorkspace` shows it once on the member page when non-null, as a quiet line (`text-surface-600-400 text-xs`), placed with the page's other read-only signals (look at where walk4-fix removed the `{{char:1}}` line and the delete button for a read-only book, and where **Copy to my characters** sits); one line, no new copy.

**Test:** a dom test (extend `src/lib/client/lorebooks/cast/memberPage.dom.test.ts` or the walk4-fix test for the read-only member page — find it with `grep -rln "readOnly" src/lib/client/lorebooks/cast/*.dom.test.ts`) mounting the member page with a book whose `providedLine` is set: the sentence shows once; with `null` it is absent.

## Item 5 — minimap contrast

`src/lib/client/lorebooks/navigator/LineDrawing.svelte` ~184–192 colours the `MiniMap` nodes with `var(--color-surface-500)` / `secondary-500` / `tertiary-500`: faint in light mode. STYLE-GUIDE §6.6 (the line navigator paragraph) states the rule the rails follow: "coloured by fork depth in the line picker's rail tokens … in the stronger light/dark stop when selected and the weaker stop otherwise (never opacity; every rail and fork edge stop measures 3:1 or more on the dialog's `surface-100-900` ground in both modes)". The rail stops are in `LineNode.svelte` ~45–58: unselected `text-surface-600-400`, `text-secondary-800-200`, `text-tertiary-700-300`; selected `text-surface-800-200`, `text-secondary-900-100`, `text-tertiary-900-100`.

**Change:** the minimap nodes use the same depth → light/dark pairing (the weaker stop for an unselected line, the stronger for the selected one if the node data says which is selected). A `nodeColor` function returns one string for both modes, so use what the flow library offers for a class per node (`MiniMap`'s `nodeClass`; check `@xyflow/svelte`'s MiniMap props in `node_modules`) with fill utilities in both modes (`dark:` works here: `LineNode.svelte` uses `fill-surface-100 dark:fill-surface-900`), and make sure the library's own fill doesn't win over the class. One source for the depth → stop table if you can share it with `LineNode.svelte` without churn (Tailwind must see whole class strings). Check the minimap's own ground (`--xy-minimap-background-color` or the component's default) against these stops and say in the report what ground the nodes sit on; if it is not the dialog's `surface-100-900`, say so (don't restyle the minimap ground unless it is needed to reach 3:1, and then report it).

**Test:** if the depth → class choice is a pure function, unit-test it (`lineDrawing.test.ts`); otherwise say why not.

## Item 6 — the line picker repeats the date field's sentence

`src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`: the hint (`hint`, ~257–261) returns `problem ?? NEEDS_YEAR_SENTENCE` after **Use this date** is pressed, while `StoryDateField` (`src/lib/client/components/inputs/StoryDateField.svelte`) says its own `problem` once it shows (`showing = touched || submitted || draft.year !== null`, ~140–154: a field that sits in a `<form>` shows its sentence when the form is submitted). walk4-fix item 10 fixed the same thing in the Go panel: the panel stopped repeating the sentence and the field shows it once its form is submitted.

**Rule:** the field says it once; the dialog's hint never repeats the field's sentence. Make **Use this date** reach the field the same way (a `<form>` around the field whose submit is Use this date, with `preventDefault`), if the dialog's markup allows it — check it is not nested inside another `<form>` (the dialog may be portalled; check where it mounts) and that Cancel / Follow the line's present / other buttons inside are `type="button"`. Then the hint keeps only its own sentence (`Stands at …`). If a form cannot be used, report why and the alternative you chose. Find the Go panel fix (`grep -rn "submit" src/lib/client/lorebooks/time/*.svelte`) and follow it.

**Test:** extend `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts`: press Use this date with an empty year → "A date needs a year." appears exactly once in the dialog (count occurrences in `textContent`); with a valid date the hint shows "Stands at …".

## Files owned
- `src/lib/shared/characters/characterRows.ts`, `src/lib/server/cast/characterRows.ts`, `src/lib/client/components/listItems/CharacterRowItem.svelte`
- `src/lib/client/lorebooks/bookData.svelte.ts`, `src/lib/client/lorebooks/LorebooksWorkspace.svelte` (only the `setBookData` getter), `src/lib/client/lorebooks/CastWorkspace.svelte`, any `BookData` fixture that must supply the new getter (name it)
- `src/lib/client/lorebooks/navigator/LineDrawing.svelte`, `LineNode.svelte` (only if sharing the stop table), `lineDrawing.ts`, `LinePickerDialog.svelte`
- tests: `src/lib/server/cast/characterRows.int.test.ts` (or the provided-card int test), `src/lib/client/components/listItems/characterRowItem.dom.test.ts`, the member page dom test, `lineDrawing.test.ts`, `linePicker.dom.test.svelte.ts`

Anything else must change → stop that part and report. Do not touch `PanelSplit.svelte`, anything in `src/lib/client/components/sessionForms/`, `src/lib/server/sessions/`, `src/lib/shared/sockets/types.ts`, NOMENCLATURE.md, STYLE-GUIDE.md or docs (the supervisor does those).

## Rules quoted for you
- Exact-string edits only (the Edit tool) — for test files too. **Never `sed -i`, never a heredoc append (`cat >>`), never a Python or scripted rewrite of a file** (both happened in recent lanes; each is a rule break even when tests pass), never `prettier --write`, never pipe prettier output into a file.
- Never `git checkout` / `restore` / `stash`. Never `kill -9`. Stay out of `src/lib/server/db/`. No migration.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- No new user-visible name, setting or copy (the sentences come from the existing sources named above).
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now").
- STYLE-GUIDE: absent, never disabled (a verb a person may not use is not drawn). Read-only shows text and its reason.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`.
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. Views never toast.
- An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- ⚠ A failing `assert` on a happy-dom element has OOM-killed VS Code: assert on booleans/strings/counts, never an element in a diff.
- Tests only under the shared lock, from the app root, always with at least one path, never piped into `head`:
  `cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-fix2-w3-<n>.log 2>&1"` then read the log.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`

## Done means
`tsc` 0 in your files. Green under the lock: `src/lib/client/lorebooks`, `src/lib/shared/characters`, `src/lib/client/components/listItems`, `src/lib/client/components/sidebars`, `src/lib/server/cast`, `src/lib/server/sockets/characters.providedCard.int.test.ts`, and every test you touched. Report per item: cause, change, test (and that new tests failed before, where you can show it without git stash/checkout), the menu entries and their doors (item 3), the minimap ground (item 5), files changed, any rule you broke.
