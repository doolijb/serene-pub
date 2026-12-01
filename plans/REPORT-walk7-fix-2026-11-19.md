# REPORT walk7-fix — 2026-11-19

Saved by the lead from the worker's hand-back. Brief: `plans/briefs/BRIEF-walk7-fix.md`.

**Status:** all four fixed. `tsc` 0 outside cm-1's in-progress files (`pipelines/runtime/bindings.retrieval.ts`, `speakerMemory`). Listed suites under the lock: 88 of 90 files, 1225 of 1227 tests; one failure was the worker's own new test (fixed; `admin/sections/prompts` re-run alone: 10 of 10; the other four suites not re-run after that test-only change); the other is `commentHistory.test.ts` on `src/lib/server/state/reading.ts:354` ("no longer"), a file of lane cm-1.

1. **Undated group in the list.** `LinePickerDialog` computes undated ids from the existing `lineColumns(...).undated` through a new pure `undatedLines()` in `lineTree.ts` (names each parent); `LineList` takes an optional `undated` prop and draws the "Undated" heading and rows. Each row shows "In use" and "Forked from {parent}" (the dialog's existing wording, now also in the list). Undated lines stay in the tree too. The group shows in the list only when the drawing is not shown (the drawing has its own). Files: `LineList.svelte`, `LinePickerDialog.svelte`, `LineNavigator.svelte`, `lineTree.ts`. Tests: `lineTree.test.ts`, two in `linePicker.dom.test.svelte.ts`; the narrow hand-over test in `lineNavigator.dom.test.svelte.ts` now expects the list's group.
2. **Save and add another.** `NewPage.svelte` holds `baseStartFrom` / `basePipeline`, set from the `?from=` preselect and after a successful save; kept choices are not unsaved changes. Test extended.
3, 4. **Loading sentence; one "Stands at".** One pure chooser, new `lineStands.ts`, for `LinePickerDialog` and `SessionLorebookReading`: the follow sentence only while following and only once `time.presents` has loaded; with a clock or a moved or typed date only the date sentence. Tests: `lineStands.test.ts`, two dom tests. Gate is on the presents (what the sentence reads), not the spans.

**Noticed, not done:** `state/reading.ts:354` breaks the comment-history ratchet (cm-1's); `docs/` not updated for the list's Undated group.

**Open:** docs sentence for the Undated group in the list; browser re-check of the four items with the next walk.
