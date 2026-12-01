# Lane ux-D report (2026-11-28): lorebook lists and Admin tap targets

**Status:** all four items are built and tested.
- Item 3's view buttons needed no code change: they already had a title and an accessible name. A new test pins them.
- Targeted tests pass, tsc is clean, and svelte-check shows nothing in this lane's files.
- The Admin tap targets were fixed from reading the code, not from measuring the page. No vite server is allowed in this lane, so the lead's browser walk is what confirms the 56 and 29 controls are gone.
- No relayed status question came with this task.

**Workers:** w1 did items 1–3 and w2 did item 4. Their briefs are `/home/jody/github/serene-pub/plans/briefs/BRIEF-ux-D-w1.md` and `/home/jody/github/serene-pub/plans/briefs/BRIEF-ux-D-w2.md`. I checked both diffs line by line against the briefs, and both stayed inside their files. I made three fixes myself:
- a test that handed a DOM array to `expect`;
- a svelte-check type error in w2's test;
- prettier on my own new test.

I also did the STYLE-GUIDE edits and wrote the view-button test.

## Per item

### 1. The priority chip ("+ + +") on entry cards
- **What it is:** the entry's **priority** (1 Normal, 2 High, 3 Very High). It is a score bonus when entries compete for room in the prompt. It already had a terse title (*Very High Priority*) but no accessible name.
- **Legend:** no separate legend exists. The one place that explains priority is the **Priority** control in the editor's advanced fold, so the title points there.
- **Changes in `/home/jody/github/serene-pub/src/lib/client/lorebooks/sections/EntryMarks.svelte`:**
  - `priorityName` (:43) is the stored label in sentence case.
  - The chip title is at :105, with `data-priority-mark` at :106.
  - At row size the plus glyphs are `aria-hidden`, followed by an sr-only name.
  - At editor size the visible text is the sentence-case words (:109).
- ★ Title: *‹Normal / High / Very high› priority: ranked ahead of lower priorities when entries compete for room in the prompt. Change it under Priority in the editor, with advanced controls on.*
- ★ Accessible name (row) and visible text (editor): *‹Very high› priority* (it was "Very High Priority").
- ★ `docs/lorebooks.md:96`: *An entry's row shows its priority as **+** marks (one for Normal, two for High, three for Very high); point at them to read it in words.*

### 2. Filter chips
- **Zero-count chips:** in `/home/jody/github/serene-pub/src/lib/client/lorebooks/EntryPool.svelte` a chip draws only when its count is above 0 or it is pressed.
  - The derived values `statesShown`, `libraryShown` and `choresShown` (:153-170) hide a group with nothing in it.
  - The dimming class is gone.
  - The comment at :414 now states the new rule.
  - Pool chips are always visible, and the compact Filter popover stays, so it is never empty.
- **Reversed rule:** the old code comment said the opposite: "a chip that vanishes teaches the reader the state does not exist". I found no dated owner ruling for it in STYLE-GUIDE, NOMENCLATURE, docs or plans; it lived only in that comment. The owner's 11-28 go ("Hide filter chips that would match nothing") decides it.
- **Why "Vis Itineris library 51" differs from "30 entries":** they count different things.
  - "30 entries" (`poolSummary`) counts the book's own rows. Library pieces are never counted there; `facetCounts` keeps them separate.
  - 51 is the library's entries for this list (all lists, in Everything). Pressing the chip adds them beside the book's rows, and the summary then reads "30 entries · 51 from the Vis Itineris library". So the number agreed with what the chip does; the chip just didn't say it adds.
- **Library chip wording** (:479, :483):
  - ★ Label: *Include the Vis Itineris library* (`Include the ‹library name›`), with its count after it.
  - ★ Title: *Adds its ‹n› ready-made entries to this list, beside the book's own. They stay the library's until you edit a copy.*
- **Docs:**
  - ★ `docs/lorebooks.md:143`: *A chip that would match nothing is hidden while it isn't pressed.*
  - ★ `docs/lorebooks.md:196`: the chip is now named ***Include the Vis Itineris library***.

### 3. View buttons, bottom bar, list cards
- **View buttons:** no change. `LensTrack.svelte:143-145` already gives each button `aria-label` (List, Cards, Tree, Time, Map) and a title with its shortcut (*List (Alt+Shift+1)*), inside a group named "Show as". The review saw icons only in a screenshot, where a title cannot show.
  - New test: `/home/jody/github/serene-pub/src/lib/client/lorebooks/lensTrackNames.dom.test.svelte.ts`.
- **Bottom bar:**
  - The left half is `MOMENT_EMPTY_LINE`, shown while nothing has a date: no history entry, dated change or cast version.
  - The right half (*now · ‹date›*) is the story's present from the line's stored clock (the clock icon; title "The story's present, set on the clock").
  - So "Nothing is dated" was wrong once a clock was set, and "the story time fills in here" promised something already shown.
  - ★ `/home/jody/github/serene-pub/src/lib/client/lorebooks/time/moment.ts:41-42`: *No entry is dated yet. Date one to step between dated moments here.* The wording matches the track's own hint, "drag to step between dated moments".
  - `/home/jody/github/serene-pub/src/lib/client/lorebooks/DayOne.svelte:10,188` now uses the same constant: ★ *Moment: No entry is dated yet. Date one to step between dated moments here.*
  - The right half is unchanged.
- **List card fit line:** it sat inside the row's `<button>`, which centres text. `/home/jody/github/serene-pub/src/lib/client/components/listItems/LorebookListItem.svelte:203` passes `class="text-left"` to `RulesFitLine`.
- **List card counts** (`KINDS` :84; counts :209-238): each count has a title and an sr-only name in words. The number itself is `aria-hidden`, and each count carries `data-lorebook-count`.
  - ★ *1 cast member / ‹n› cast members*
  - ★ *1 world lore entry / ‹n› world lore entries*
  - ★ *1 character lore entry / ‹n› character lore entries*
  - ★ *1 history entry / ‹n› history entries*
  - ★ *1 place / ‹n› places*
  - ★ *1 item / ‹n› items*

### 4. Admin tap targets (24px floor; no row height changes)
**Changed:**
- **Admin › Pipelines** is mostly the shared `/home/jody/github/serene-pub/src/lib/client/components/admin/AdminChangelist.svelte`, so every admin changelist gains these targets. That is deliberate: fix the class.
  - Each row's title link: `inline-flex min-h-6` (:698). There are about 50 per page, the bulk of the 56.
  - Sortable column headers: `min-h-6` (:649).
  - **Select all…** (:542), **Clear selection** (:551), **Show all / Show N a page** (:780) and the filter rail's **Clear** (:800): `inline-flex min-h-6`.
  - The stacked row's title link: `min-h-6` (:725).
  - To keep heights, the header `th` went from `py-2.5` to `py-1.5` (:637; still 36px), and body `td`s from `py-2.5` to `py-2` (:685, :691; rows still 40px).
- **Admin › Loadouts:**
  - The 29 were almost certainly every Select's chevron. Skeleton's `btn-icon-xs` makes it 23.6px. `/home/jody/github/serene-pub/src/lib/client/components/inputs/Select.svelte:365` adds `size-6`, and the comment at :342-348 now states the size.
    - ★ This is a shared input, outside "Loadouts page components" taken literally. It changes every Select in the app by 0.4px, with no visible change. Revert that one class if you rule it out of scope.
  - The quiet **Add a connection** link stands on its own after a sentence: `inline-flex min-h-6` at `/home/jody/github/serene-pub/src/lib/client/admin/sections/defaults/Page.svelte:1248`.

**Left as they are, and why:**
- Already 24px or more:
  - the Loadouts "?" details trigger (`size-6`, exactly 24);
  - DocPeek (28);
  - breadcrumbs, filter chips, Failed only and Clear all (`min-h-8`);
  - facet rows and recent-run links (`min-h-9`);
  - every `btn-sm` (32);
  - paginator items (Skeleton `btn-sm`);
  - the Select clear button (`h-6 w-6`).
- Bulk-select checkboxes: Skeleton `.checkbox`, about 16–20px. Neither page has bulk actions, so none render there. Enlarging them would change their look on other changelists. Not done.
- Health dots: not interactive.

**STYLE-GUIDE (rule moved):**
- ★ §4.2 new row (:427): *Smallest pointer target | 24 × 24 at every width; a link in a sentence is exempt*.
- ★ §9 (:2499-2500): *At any width no control is smaller than 24 × 24 (§4.2); a link inside a sentence is the one exception.*
- ★ §6.4 rules-library paragraph (:1060-1064): the chip is "named by it and saying what it does — _Include the Vis Itineris library_", with its title. Plus the rule: *A pool chip, this one or a state or chore chip, that would match nothing is not drawn unless it is pressed (2026-11-28); a group with no chip drawn is not drawn either.*
- I edited only those lines. The fix task's §5.3 was not touched.

## Tests (logs in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`)

**New tests:**
- `src/lib/client/lorebooks/sections/entryMarks.dom.test.svelte.ts`: the chip's title, sr-only name, hidden glyphs, editor text, and no chip when pinned.
- `src/lib/client/lorebooks/entryPool.chips.dom.test.svelte.ts`:
  - zero chips hidden;
  - a group with nothing drawn is not drawn;
  - a pressed chip at 0 is kept;
  - the library chip's words and title;
  - the library chip hidden at 0.
- `src/lib/client/lorebooks/lensTrackNames.dom.test.svelte.ts`: the five names and titles.
- `src/lib/client/components/listItems/lorebookRowCounts.dom.test.ts`: the counts' titles and names, and the fit line's `text-left`.
- `src/lib/client/components/admin/adminChangelistTargets.dom.test.svelte.ts`: `min-h-6` on sort buttons and links, and the padding swap.
- `selectGroups.dom.test.svelte.ts`: one added case for the trigger's `size-6`.

**Updated test:** `src/lib/client/lorebooks/time/momentBar.ssr.test.ts:99`. It pinned the old sentence, so it now pins the new one. One case was added: a clock present with nothing dated shows the new line and `now · ‹date›`, never "Nothing is dated yet". No other existing test needed a change.

**Runs:**
- `ux-D-w1-1.log`: all of `src/lib/client/lorebooks` and `src/lib/client/components/listItems`, 194 files and 2,315 tests passed.
- `ux-D-w1-2.log`: 7 files and 30 tests passed.
- `ux-D-w2-1.log`: `src/lib/client/components/admin`, `components/inputs` and `src/lib/client/admin`, 62 files and 451 tests passed.
- `ux-D-1.log`: after my fixes, the new and changed tests, `listItems`, `lensTrackAdvanced` and the comment-history conformance test, 14 files and 53 tests passed.
- `ux-D-2.log`: the changelist test after its type fix, 1 file and 2 tests passed.

**Checks:**
- **tsc:** 0 errors (`ux-D-tsc.log`).
- **svelte-check** (`ux-D-check.log`): 5 errors and 10 warnings, none in this lane's files.
  - The errors are the ones ux-B already reported: `sessions/[id]/+page.svelte:137` ×2, `StartSessionForm.svelte:1366`, `EditSessionForm.svelte:419` and `spCombobox.dom.test.ts:82`.
- **prettier:** every new test file passes, as do `EntryMarks.svelte`, `LorebookListItem.svelte`, `Select.svelte`, `defaults/Page.svelte` and `momentBar.ssr.test.ts`.
  - Some files were unformatted before this lane and are left as they were: `EntryPool.svelte`, `moment.ts`, `DayOne.svelte`, `AdminChangelist.svelte` and `docs/lorebooks.md`. Only our own lines in them are formatted.
  - `selectGroups.dom.test.svelte.ts` is untracked and already wrapped at 100 columns; the added block follows that.

## Changed files
- **w1:** `EntryMarks.svelte`, `EntryPool.svelte`, `time/moment.ts`, `DayOne.svelte`, `LorebookListItem.svelte`, `docs/lorebooks.md` (lines 96, 143 and 196), `momentBar.ssr.test.ts`, plus the three new tests listed above.
- **w2:** `AdminChangelist.svelte`, `inputs/Select.svelte`, `admin/sections/defaults/Page.svelte`, `selectGroups.dom.test.svelte.ts`, plus `adminChangelistTargets.dom.test.svelte.ts`.
- **Mine:** `STYLE-GUIDE.md` (§4.2, §6.4 library paragraph, §9) and the new `lensTrackNames.dom.test.svelte.ts`, plus fix-ups to `entryMarks.dom.test.svelte.ts` and `adminChangelistTargets.dom.test.svelte.ts`.

## Queued for the lead (NOMENCLATURE §25; proposed ledger lines)
- ★ *the rules library chip, `Include the ‹library›` — 2026-11-28 (owner GO "Fix/improve all", PLAN-ux-pass item 17; lane ux-D). The lorebook pool's library chip reads **Include the Vis Itineris library** (was **Vis Itineris library**), title "Adds its ‹n› ready-made entries to this list, beside the book's own. They stay the library's until you edit a copy." The chip says it widens the list; the library badge on a row keeps the bare library name. A pool chip that would match nothing is not drawn unless pressed.*
- ★ *the moment bar's empty line — 2026-11-28 (same go, item 18; lane ux-D). "Nothing is dated yet, date an entry and the story time fills in here" → "No entry is dated yet. Date one to step between dated moments here." (`MOMENT_EMPTY_LINE`, also Day one's Moment line). The bar's now end still names the story's present from the clock.*
- **Optional,** if the lead wants a doc line: `docs/lorebook-time.md` (~line 117, not this lane's file) could add "With nothing dated, the bar says so, and its now end still names the story's present when a clock is set."

## Noticed, not done
- In `EntryMarks.svelte` the priority chip is hidden while vectorization is on (`!vectorizationEnabled`). Yet `EntryAdvancedFields.svelte:28-33` says the ranker adds the priority bonus either way, and the Priority control stays visible. The row mark and the editor disagree about when priority matters.
- The library chip's title says "Adds" even while it is pressed. Its `aria-pressed` carries the state.
- The preset star still has a label that changes with its state (ux-B noted this too). It is not this lane's.
- There are about 20 pre-existing unformatted files under `src/lib/client/lorebooks/sections/`.
