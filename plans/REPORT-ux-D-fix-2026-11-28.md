Status: all six items are done. The vitest run has one failure, in `lineNavigator.dom.test.svelte.ts`, and I did not find its cause (details under Checks). tsc is clean. No relayed status question came with this task. Nothing was committed, and I touched no file under `../serene-pub-sdk`.

## Fixes

**1. STYLE-GUIDE 24 × 24**
- `STYLE-GUIDE.md` §4.2 (:427): the row now reads "24 × 24 at every width (exceptions: §9)". It no longer carries its own exemption.
- §9 (~:2506) now names the exceptions. ★ "At any width no control is smaller than 24 × 24 (§4.2). The exceptions are a link inside a sentence; a drag edge that has a larger grip; a mark whose whole list row is the target; and a checkbox, whose label or row is the target."

**2. NOMENCLATURE and the stale comment**
- Row ~440 now reads: the chip **Include the ‹library›** (_Include the Vis Itineris library_; the badge on a row keeps the bare library name).
- The compendium row (~4205) lists the bare library name as a row's badge and _Include the Vis Itineris library_ as the pool chip.
- Two §25 lines are appended at the end, dated 2026-11-28, lane ux-D. They follow the format of the two existing 2026-11-28 lines. Line (a) covers the chip, its title, and the rule that a zero-match pool chip is not drawn unless pressed. Line (b) covers `MOMENT_EMPTY_LINE`, the priority mark's name and title, and the six count names.
- `EntryWorkspace.svelte:498`: the comment now says what is passed. ★ "The library's name ("Vis Itineris library"), passed to the pool chip, which words it "Include the ‹name›"; null where nothing is offered."

**3. Focus when a pressed zero-count chip is released** (`src/lib/client/lorebooks/EntryPool.svelte`)
- A new `focusAfterRelease` runs from the chip's click handler, only when the chip is pressed and its count is 0. Focus goes to the next drawn chip in the row, else the previous, else the Filter trigger, else the sort combobox.
- Supporting attributes: `data-pool-chip` on chips, `data-pool-filter-trigger` on the Filter trigger, and a `bind:this` root ref.
- In the compact Filter popover, the chips' row is portalled, so the sort-control fallback cannot be found from the pool root. The Filter trigger is the fallback there.
- Three new tests in `entryPool.chips.dom.test.svelte.ts`: focus to the next chip, focus to the previous chip when the released one is last, and focus to the sort combobox when it was the only chip. The compact popover case has no test.

**4. Wording**
- `EntryMarks.svelte:105`, new title ★: "‹Level› priority. Higher priorities are ranked first when entries compete for room in the prompt. Change it under Priority in the editor, with advanced controls on."
- `entryMarks.dom.test.svelte.ts` is updated for it. `docs/lorebooks.md` does not quote the title, so it is unchanged.
- `DayOne.svelte`: the old sentence, from `git diff --cached`, was "Moment: Nothing is dated yet, date an entry and the story time fills in here". It had the same flaw as the contradiction, because "here" pointed at a track Day one does not have, so I did not restore it. The new sentence points at the Time view, which Day one does offer. It is inline in the component, and the `MOMENT_EMPTY_LINE` import is removed. ★ "Moment: No entry is dated yet. Date one, and Time can step between dated moments."
- Time lens, read in context and left as is:
  - `TimeLens.svelte:437` is an error toast raised when a drop lands on a track that has no dates, with no clock beside it.
  - `TimeLens.svelte:683` is an empty state, in the read-only case. The header line beside it counts dated entries and scenes. It does not show a clock.
  - `lenses/registry.ts:108` is the Time lens's empty state, also with no clock beside it.

**5. Admin table heights** (`AdminChangelist.svelte`)
Every row's cell padding is restored to the staged original (`py-2.5`). The target is now the content plus block padding, cancelled by an equal negative block margin, so the cell's height is the content's alone.

| Case | Class | Arithmetic |
|---|---|---|
| Sortable header | button `py-1 -my-1`, `th` `py-2.5` (:637, :649) | 16 line + 8 padding = 24 target. Margin −8, so the box is 16 and the cell is 16 + 20 = 36, unchanged. |
| Non-sortable header | `th` `py-2.5`, no button | 16 + 20 = 36, the original. |
| Body row with a link | link `-my-0.5 py-0.5 inline-flex items-center` (:698), `td` `py-2.5` | 20 line + 4 = 24 target. Margin −4, so the box is 20 and the cell is 40, unchanged. |
| Body row with taller content | same link classes | A 2-line link is 40 + 4 − 4 = 40, unchanged. A `min-h-6` here would have shrunk the cell by 4. |
| Stacked row | title `-my-[1.5px] py-[1.5px] block truncate` (:725) | 21 line (15px × 1.4) + 3 = 24 target. Margin −3, so the box is 21, unchanged. `min-h-6` is dropped. |

- The `adminChangelistTargets.dom.test.svelte.ts` header comment is reworded, and the three tests now pin these classes and assert there is no `min-h-6` on those targets.
- `Select.svelte` ~346-352: the contradictory comment now agrees with `size-6` and `h-6 w-6`. ★ "Colour is left to the base's `btn-icon btn-icon-xs preset-tonal`; both buttons set their own 24px box (`size-6`, `h-6 w-6`)."

**6. `moment.ts` `goToDate`: not from this lane**
- The rewrite is earlier staged work. It imports `storyClockOfDraft` and `storyDateFieldProblem` from `$lib/shared/lorebooks/storyDateField`. That file is staged as new, with an mtime of 2026-11-20 21:00.
- `moment.ts`'s mtime (2026-11-28 14:00) is from this lane's `MOMENT_EMPTY_LINE` edit only.
- `git log` for the file shows 0a293a6a (Nov 15), 12c611b1 (Oct 13) and 5aae72d3 (Oct 4). Neither the `goToDate` rewrite nor `storyDateField.ts` is committed yet. I changed nothing in that function.

## Checks
- **Vitest** (`ux-D-fix-1.log`): 203 of 204 files and 2411 of 2412 tests pass.
- **The one failure** is `navigator/lineNavigator.dom.test.svelte.ts` ("a drawing node selects its line in the list and the reading side"). It fails with "loading…" because the `[data-testid="line-navigator"]` drawing never mounts after "Show the drawing" is pressed. It fails again alone with one worker (`ux-D-fix-2.log`: 12 of 13 pass).
- **Why I think it is not mine:** the failing test and the drawing it waits on are in `src/lib/client/lorebooks/navigator/`. None of my edits touch that directory, and its files date from 11-20. The earlier lane run passed this file.
- **What I did not do:** I did not trace the cause, so I cannot rule out an interaction with ux-C's concurrent edits. The lead should re-run it.
- No reference fixture failed.
- **tsc** (`ux-D-fix-tsc.log`): exit 0, no errors.
- All logs are in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`.

## Not done
- No browser measurement of the Admin heights; the arithmetic above comes from the class values only.
- The compact-popover path of the focus fix has no test.

## Noticed, not done
- `docs/lorebook-time.md` could say that with nothing dated the bar says so and its "now" end still names the clock (carried from the lane report).
- `StoryClockEditor.svelte:98` says "Nothing is dated on {lineName} yet, and no clock is set." No clock is shown there, so it is fine.
- The other `inline-flex min-h-6` controls in the changelist toolbar (Select all, Clear selection, Show all, Clear) sit outside table rows, so their height change does not affect any row.
- The staged diff still contains the lane's earlier items noted in the lane report, including the priority mark being hidden while vectorization is on.
