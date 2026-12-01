# BRIEF ux-D-w1 — lorebook entry marks, filter chips, moment bar line, list card counts — 2026-11-28

`lane-worker` under supervisor ux-D. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

All wording below is fixed by the supervisor (marked ★ in the supervisor's report): use it exactly.

## Goal

### 1. The priority chip on an entry row says what it is
`src/lib/client/lorebooks/sections/EntryMarks.svelte` lines ~92-108: an entry's priority (1 Normal, 2 High, 3 Very High, from `Priorities` in `$lib/shared/constants/Priorities`) is drawn at `size === "sm"` as 1–3 `Icons.Plus` glyphs with only `title="{label} Priority"`. Change:
- Build the label in sentence case: `Normal`, `High`, `Very high` (first letter as stored, the rest lower case: `"Very High"` → `"Very high"`). A small local helper in the component is fine.
- `title` (both sizes): `‹Label› priority: ranked ahead of lower priorities when entries compete for room in the prompt. Change it under Priority in the editor, with advanced controls on.` (e.g. `High priority: ranked ahead of …`).
- `size === "sm"`: the plus glyphs get `aria-hidden="true"`, followed by `<span class="sr-only">‹Label› priority</span>` so the chip has an accessible name in words.
- `size === "lg"`: the visible text becomes `‹Label› priority` (sentence case; today it is `Very High Priority`).
- Add `data-priority-mark` on the chip span so tests can find it.
- Change nothing else in the file (Pinned, Regex, Off etc. stay as they are). The doc comment at the top may gain one sentence stating the rule (the chip names the priority in words in its title and to assistive tech); never history words.

### 2. Filter chips: a chip that would match nothing is hidden unless it is pressed; the library chip says it adds
`src/lib/client/lorebooks/EntryPool.svelte`, snippets `chip` (~397-415) and `filterChips` (~417-471):
- A chip renders only when `count > 0 || active`. Remove the `class:opacity-60={count === 0 && !active}` (a drawn chip now always has something).
- A group wrapper (`role="group"` with `aria-label` "States", "Rules library", "Chores") renders only when at least one chip in it renders. Compute this with `$derived` values in the script (e.g. `statesShown`, `libraryShown`, `choresShown`), not by repeating conditions inline three times. Keep `data-library-chip` on the library group's wrapper.
- Replace the comment above the `chip` snippet (it states the opposite rule) with one stating the rule: a chip that would match nothing is not drawn, except the one that is pressed, which stays so it can be released. No history words ("no longer", "used to", "was").
- The library chip's visible label becomes `Include the ‹libraryName›` (e.g. `Include the Vis Itineris library`), its figure unchanged (`facets.library`). Give the `chip` snippet an optional `title` parameter (rendered as the button's `title` when given) and pass, for the library chip only: `Adds its ‹n› ready-made entries to this list, beside the book's own. They stay the library's until you edit a copy.` where ‹n› is `facets.library`. The `aria-pressed` stays.
- Do not change what any chip filters (`poolFilter.ts`, `scopes.ts` stay untouched), the compact Filter popover structure, the empty-state library offer (`data-library-offer`), or anything else in the file.

### 3a. The moment bar's empty line
- `src/lib/client/lorebooks/time/moment.ts:38-39`: `MOMENT_EMPTY_LINE` becomes `No entry is dated yet. Date one to step between dated moments here.` Its doc comment may say: what the bar says while no entry, change or cast version is dated (the right end still names the story's present when a clock is set).
- `src/lib/client/lorebooks/DayOne.svelte` ~186-189: the hard-coded `Moment: Nothing is dated yet, date an entry and the story time fills in here` becomes `Moment: {MOMENT_EMPTY_LINE}` (import the constant from `./time/moment`), so the two never drift.
- Update `src/lib/client/lorebooks/time/momentBar.ssr.test.ts:99` (it pins the old words) to the new sentence, and add one SSR case in that file: with `present` set from the clock (`{ date: …, from: "clock" }`) and no dated rows, the HTML holds `No entry is dated yet` and the `now · ‹date›` label, and does NOT hold `Nothing is dated yet`. Follow the file's existing render helper.

### 3b. The Lorebooks list card: fit line left-aligned, counts named in words
`src/lib/client/components/listItems/LorebookListItem.svelte`:
- The `RulesFitLine` sits inside the row's `<button>` (which centres text). Pass `class="text-left"` to it (`RulesFitLine` accepts `class`). Do not edit `RulesFitLine.svelte`.
- The counts in `extraContent` (cast via `bindingsCount`, then `kindChips`): each count's `title` and accessible name become a phrase in words with the count, singular or plural:
  - cast: `1 cast member` / `‹n› cast members`
  - world lore: `1 world lore entry` / `‹n› world lore entries`
  - character lore: `1 character lore entry` / `‹n› character lore entries`
  - history: `1 history entry` / `‹n› history entries`
  - places: `1 place` / `‹n› places`
  - items: `1 item` / `‹n› items`
  Render each as: the icon (`aria-hidden`, as now), the number in a `<span aria-hidden="true">`, then `<span class="sr-only">‹phrase›</span>`; the wrapper `div` gets `title={phrase}`. Replace the `title` field of `kindChips` with `one`/`many` words (or a small `phrase(n)` function) — keep it simple, one table. Add `data-lorebook-count={typeId or "cast"}` on each wrapper for tests.

### 4. Docs (`docs/lorebooks.md` only, these lines only)
- Line ~143, after the chips sentence that ends `… scenes and cast members never need keywords).`: add the sentence `A chip that would match nothing is hidden while it isn't pressed.`
- Line ~96 (**Keywords** bullet), after `… and **Priority** breaks ties.`: add `An entry's row shows its priority as **+** marks (one for Normal, two for High, three for Very high); point at them to read it in words.`
- Line ~196 (**Show it when you want it.**): `the chips over the list include one named after it, **Vis Itineris library**, with how many it has for that list.` becomes `the chips over the list include one named after it, **Include the Vis Itineris library**, with how many it has for that list.` Nothing else on the line.

## Tests (new and updated; dom tests follow the `*.dom.test.svelte.ts` / `*.dom.test.ts` pattern already in each folder; never hand a DOM node to `expect` — compare strings and booleans, as `src/lib/client/components/listItems/lorebookRowFitLine.dom.test.ts` does)
- `src/lib/client/lorebooks/sections/entryMarks.dom.test.svelte.ts` (new): mount `EntryMarks` (it calls `getBookKnowledge()`; check what that needs — `entryEarmark.dom.test.ts` / `EntryEarmarkContentFixture.svelte` show how marks are mounted) with `{ priority: 3 }`, `vectorizationEnabled: false`: `[data-priority-mark]`'s `title` starts with `Very high priority: ranked ahead`, its `.sr-only` text is `Very high priority`, and every `svg` in it has `aria-hidden="true"`. `size: "lg"` with priority 2: text content is `High priority`. A pinned entry (`constant: true`) has no `[data-priority-mark]`.
- `src/lib/client/lorebooks/entryPool.chips.dom.test.svelte.ts` (new): mount `EntryPool` the way `entryPool.lock.dom.test.svelte.ts` or `entryPool.couldExistBulk.dom.test.svelte.ts` does, with `mode: "desk"`. Cases: (a) facets with `pinned: 2` and the rest 0 → the `States` group holds only `Pinned`; no `Off`, `Archived`, `Machine-written`, `Read in last turn` button; no `Chores` group when `needsKeywords: 0`; (b) `filters.archived = true` with `facets.archived = 0` → the `Archived` chip is drawn, `aria-pressed="true"`; (c) `libraryName: "Vis Itineris library"`, `facets.library: 51` → the `[data-library-chip] button` text (whitespace-collapsed) is `Include the Vis Itineris library 51` and its `title` is `Adds its 51 ready-made entries to this list, beside the book's own. They stay the library's until you edit a copy.`; (d) `facets.library: 0`, library off → no `[data-library-chip]`.
- `src/lib/client/components/listItems/lorebookRowCounts.dom.test.ts` (new, same harness as `lorebookRowFitLine.dom.test.ts`): `bindingsCount: 7`, `entryCounts` with world lore 11, places 1 → `[data-lorebook-count="cast"]` title `7 cast members` and `.sr-only` text `7 cast members`; world lore `11 world lore entries`; places `1 place`; a kind at 0 draws no count. And the fit line: `[data-rules-fit]` (or `[data-rules-fit="freeform"]`) has class `text-left`.
- Update existing tests that pinned the old behaviour (expected: `lenses/libraryLayer.dom.test.svelte.ts` reads `chip.textContent` containing `Vis Itineris library` — still true; any test clicking a chip whose count is 0, or asserting the old moment sentence). Say in your report which tests you changed and why.

Run, in one vitest call: `src/lib/client/lorebooks` and `src/lib/client/components/listItems` (the whole two folders: every existing test beside the code you changed). Then `npx prettier --check` on every file you touched (a file that was already unformatted before you started: say so, and format only your own lines by hand).

## Files owned (edit only these)
- `src/lib/client/lorebooks/sections/EntryMarks.svelte`
- `src/lib/client/lorebooks/EntryPool.svelte` (the chip snippets, their comment, the derived values they need)
- `src/lib/client/lorebooks/time/moment.ts` (`MOMENT_EMPTY_LINE` and its comment only)
- `src/lib/client/lorebooks/DayOne.svelte` (the moment line and its import only)
- `src/lib/client/components/listItems/LorebookListItem.svelte`
- `docs/lorebooks.md` (the three lines above only)
- Tests: `src/lib/client/lorebooks/time/momentBar.ssr.test.ts`, new `src/lib/client/lorebooks/sections/entryMarks.dom.test.svelte.ts`, new `src/lib/client/lorebooks/entryPool.chips.dom.test.svelte.ts`, new `src/lib/client/components/listItems/lorebookRowCounts.dom.test.ts`, and any existing test under `src/lib/client/lorebooks/` or `src/lib/client/components/listItems/` that pinned wording or behaviour changed here.

## Files readable
Anything in the repo. Especially `src/lib/client/lorebooks/poolFilter.ts`, `src/lib/client/lorebooks/scopes.ts` (`FacetCounts`, `facetCounts`), `src/lib/client/lorebooks/time/MomentBar.svelte`, `src/lib/client/lorebooks/RulesFitLine.svelte`, `src/lib/client/components/SidebarListItem.svelte`.

## Out of scope
What a filter matches; how facets are counted; how fit is computed; lorebook data; the timeline; `MomentBar.svelte`; `LensTrack.svelte`; `STYLE-GUIDE.md` and `NOMENCLATURE.md` (the supervisor handles those); anything under `src/lib/server/`; `src/routes/+page.svelte`; the session page and its components; `Layout.svelte`; `HelpSidebar.svelte`, `CreationModePicker.svelte`, `generationStatus.ts`, `debugMeta.ts`, `src/routes/admin/*` (other tasks are editing those right now).

## Stop and ask (in your report, without building it) when
A ★ wording above does not fit (it reads wrong in place, or is too long for the chip), a new name, setting, socket event, table or migration seems needed, or a change outside the files owned seems needed.

## Rules (binding, quoted from the project rules)
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name; icon-only buttons carry `aria-label`." "Nothing is hover-only."
- STYLE-GUIDE §10: "Sentence case everywhere." "Help is one sentence. A second sentence is a docs link's words, a field's `title`, or gone."
- STYLE-GUIDE §6 (rules library): the library chip is "named by it — _Vis Itineris library_, never bare _Library_".
- NOMENCLATURE R3: "Qualify, never abbreviate to the bare noun." Use the existing words only: *cast member*, *world lore*, *character lore*, *history entry*, *place*, *item*, *priority*, *entry*. No new names.
- "Comments state the rule, never history (a conformance test fails on "no longer", "used to")."
- "It is a **session**, never a *chat*."
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`."
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler."
- Views never call `toaster`. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. No other-product names in any repo file.
- No migration, no new setting, no new table, no new socket event, no new published name.
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write` (use `npx prettier --check <file>`). Never `npm run build`, `npm run sdk:build`, vite dev or preview. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build.)
- A reference fixture (anything under `fixtures/`) is never re-recorded or edited: if one fails, STOP and report.
- Tests only in this form, never `-u`, never piped into `head` (another lane shares the lock; long waits are normal; never bypass it):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-D-w1-N.log 2>&1"`

## Report (your final message)
Changed files with line numbers; tests run with real pass/fail counts and log paths; prettier results; tests you changed and why; anything you could not do and why; **Noticed, not done**.
