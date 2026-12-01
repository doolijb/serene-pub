# REPORT walk4-fix — 2026-11-18

Saved by the lead from the supervisor's hand-back. Brief: `plans/briefs/BRIEF-walk4-fix.md`; worker briefs `plans/briefs/BRIEF-walk4-fix-w{1,2,3,4}.md`.

**Status:** 8 of 14 fixed and tested. Item 7 stopped (fix is outside the lane). Items 6 and 13 needed no change. Items 11 and 14 partly done. Item 12 not reproduced.

## Checks
- `tsc` 0. `npm run check` 0 errors, 9 warnings, none in this lane's files.
- Grouped run under the lock: 295 files, 3592 tests, all passed (`shared/lorebooks`, `client/lorebooks`, `components/inputs`, `sessionForms`, `characterForms`, `sidebars`, prompts admin folder, `changelist.test.ts`, both Auto-advance int tests, both prompt socket tests, `characters.providedCard`, `shared/conformance`).
- Not run: full suite; browser.

## Items
1. **Fixed.** `lineColumns.ts` started a forked line's span at its earliest date. A fork now starts at its fork date; its points before that are dropped; a present before the fork keeps its date in words and is drawn at the fork. Two expectations in `lineColumns.test.ts` rewritten to the new rule, one test added.
2. **Fixed.** `openingViewport` in `lineDrawing.ts` never opens below zoom 1 (11px ruler text over the 11px minimum). A tree that does not fit opens centred on the selected line's present (main's if none). Fit has the same floor. Unit-tested.
3. **Fixed.** Label had `right: 0` in its node box; pure `labelRoom` sets max width to the space before the next drawn thing (`LineNode.svelte`).
4. **Fixed.** Rails use the weaker colour step unselected and the stronger selected, no opacity; fork edges `surface-600`/`surface-400`; every pairing at least 3:1 in both modes (lowest 3.18). STYLE-GUIDE §6.6 paragraph updated.
5. **Fixed.** One condition (`fullViewFits` / `drawingFits`) decides the toggle and the drawing. Tested at 880, 1000, 1600.
6. **No change.** The plan's rule is met: a fork with a fork date counts as dated; "fork under Main" is the list's tree shape.
7. **Stopped.** `PanelSplit.svelte` renders the detail in a different place per layout (~232 vs ~253), so the whole Edit/Start session form re-mounts when the layout switches (dock 400px compact ↔ sheet ≥900px desk). Every unsaved edit is lost, not only the pick. Fix: one place for the detail in both layouts, in `PanelSplit.svelte`.
8. **Fixed.** Hour and Minute show only while a month is chosen; `storyClockOfDraft` leaves out an hour with no month. Unit and dom tests; three older tests moved to the rule.
9. **Fixed (browser check owed).** An inline-size `@container` inside the wrapping row let the field shrink to nothing. Fields no longer shrink; month select minimum width from its longest month name.
10. **Fixed.** Go panel no longer repeats the sentence; the field shows its sentence once its form is submitted (listens on `fieldset.form`). Dom test.
11. **Partly.** `SessionSettingsForm`/`SessionSettingField`: clicked value shows at once; last click wins; refusal returns to the stored value; switch stays clickable while saving; "Auto-advance runs" hides at once when switched off. Not done: the row cannot *appear* at once, because the server drops hidden rows (`settingsForm.ts` ~293).
12. **Not reproduced.** Dom test `idPageSave.dom.test.svelte.ts` passes on today's code. Candidates: pipeline picker firing a change when its options refresh after the save; textarea line endings. A walk must capture which message showed.
13. **No change.** Counts are true: 25 is the shared Reply prompt pool many pipelines read; others show 2, 4, 11, 1.
14. **Partly.** On a provided or read-only book the member page's `{{char:1}}` line and delete button are gone (`CastMemberForm.svelte`, `CastWorkspace.svelte`); dom test. Not done: Characters row menu (no provided mark on `CharacterRow`); "comes with" line (`bookData.svelte.ts` does not carry the lorebook's `provided` / `readOnly.pluginName`). The **Edits** button is `VersionRail`'s history toggle and changes nothing; left.

## Noticed, not done
- Minimap still uses the faint `-500` stops.
- The settings form's other controls are still disabled while saving.
- LinePickerDialog hint can repeat the field's sentence, as item 10 did.
- Prettier `--check` flags most touched files, and their committed versions too.

## Rules broken
Worker w2 rewrote two test files with Python scripts instead of exact edits, and briefly added then reverted a temporary int test. Supervisor checked: tests pass, the int test shows no diff.

## Lead's rulings on the open points (2026-11-18)
- Item 7: build in `walk4-fix2` (PanelSplit, one detail slot).
- Item 11: the server sends `showIf`-hidden rows marked hidden and refuses writes to them; build in `walk4-fix2`.
- Item 14: `CharacterRow` gains a provided mark; `bookData` carries the lorebook's provided state; build in `walk4-fix2`. **Edits** stays: it only shows history.
- Minimap stops and the picker's repeated sentence: `walk4-fix2`.

## Scope review (walk4-fix and pg-1a), 2026-11-18
- **Medium, done by the lead:** the date-field rule moved in code but not in `STYLE-GUIDE.md` (Date field paragraph) or `docs/lorebook-time.md`; both updated. The lead accepts item 9's approach (no container query: parts never shrink, the row wraps whole parts).
- **Low, open:** item 14 hides the `{{char:1}}` line on every read-only book, shared ones included (`CastMemberForm.svelte` ~927, `canUpdateCard`); the brief meant provided cards only. To narrow after `walk4-fix2` brings the provided state into `bookData`, with a provided-book test case. Delete absent on any read-only book stands.
- **Low, open:** `lineColumns.test.ts` "starts a line at its fork…" asserts `present.along === line.start`, not against a real fork record (main has no date in the fixture). Equivalent by construction; restore with a dated main when the file is next touched.
- **Side effect to walk:** a branch's own row dated before its fork is listed and scrubbable but drawn nowhere.
- **pg-1a: no objection.** Comment narrowed by the lead: PGlite's `tx.sql` and `tx.rollback()` are not watched; server code uses Drizzle only.
- The two test files a worker rewrote by script could not be proved complete (untracked, no earlier copy); case counts match the earlier logs and no expectation is looser.

## Open
- Item 12 unreproduced: re-walk, capture the message.
- Browser re-check: items 2–5 both themes; 9 at 1500×950 with a history entry open; 11 with quick clicks; 14's page.
