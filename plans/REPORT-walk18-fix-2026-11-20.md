# REPORT walk18-fix — defects from browser walk 18 (2026-11-20)

Supervisor's report, saved by the lead. Items 1, 2, 4, 5, 6, 7 fixed. Item 3 is a behaviour choice: nothing changed. Item 8 reproduces; its cause is in the dialog library, outside the lane. `tsc` 0. Final run green: 187 files, 2,255 tests (`walk18-fix-s-2.log`, session scratchpad). Not seen in a browser.

## Per item
1. **Fork missing from the list.** `navigator/LineList.svelte:103` hands the open lines to the Tree View as `defaultExpandedValue` (read only at mount); `LinePickerDialog.svelte` ~676 rebuilt the list only when the filter text changed, and hosts keep the dialog mounted. Fix: the list's `{#key}` also covers the set of line ids. Rule kept: the line in use and the lines above it start open; while filtering, every line is open. Test failed before the fix.
2. **Possessive.** One sentence, `LinePickerDialog.svelte:426`.
3. **"Still following" (not changed).** `time/BranchChip.svelte:100` says "still following it" when the fork has no date (the line reads its parent's rows with no cut). A line's present (`server/state/storyTime.ts:288-327`) is its own stored clock, else the newest dated history row on its chain; a clock is never inherited from the parent. The parent's later present was its own clock, set by Extend; the child has none. The row shows the correct value per the code. Reading (a): the words mislead, fix is copy. Reading (b): a fork with no date follows its parent's clock (a server change in `storyNowOf`). With the owner as NV6.
4. **Shortcut warning.** `navigator/LineDrawing.svelte:234-237` passed `null` for four flow keys; now `[]`. Tested.
5. **Month list unreachable in a dialog.** `components/inputs/Select.svelte:351` mounted the list on `body`, which an open modal marks `aria-hidden`. Fix: inside an `[aria-modal="true"]` element the list mounts in the modal's content; each option has `aria-label`; a hint is announced through `aria-describedby`. Selects outside a modal mount on `body` as before.
6. **Dialog closes across the breakpoint.** `LorebooksWorkspace.svelte` ~3370–3425 renders desk and compact separately, so the hosts remount. Fix: a bindable `linesOpen` on `BranchChip`, `MomentBar`, `BookSettings`; the workspace holds two booleans above the switch, so the dialog reopens in place. Four tests failed before the fix.
7. **"main" → "Main".** `CompareLines.svelte`, `bookReadout.ts`, `bookTime.svelte.ts` `lineName(null)` (every caller uses it as shown text only: entries, cast, versions, amendments, Move down the tree, presences, links, bulk edit).
8. **`derived_inert` (not changed).** Reproduces when the dialog is opened, closed with Escape, reopened, and its host unmounts. Cause: the dialog library's return-focus step reads the dialog's props after the component is destroyed (`dialog.machine.mjs:164-166`). Smallest workaround: `restoreFocus={false}` and return focus ourselves; not done (changes focus return on every close path).

## Words a person reads (★, provisional)
- *‹line›'s present is now ‹date›.* → *The present of ‹line› is now ‹date›.*
- *‹line› beside main* → *‹line› beside Main*; *‹line› and main are telling…* → *‹line› and Main are telling…*; Compare's column *main* → *Main*; *main only* / *main, ‹line›…* → *Main only* / *Main, ‹line›…*; every `lineName` sentence on the main line (*On Main*, *Move to Main*, …).

## Changed files
Product: `components/inputs/Select.svelte`; `lorebooks/navigator/{LinePickerDialog,LineDrawing}.svelte`, `lorebooks/time/{CompareLines,BranchChip,MomentBar}.svelte`, `lorebooks/time/bookTime.svelte.ts`, `lorebooks/bookReadout.ts`, `lorebooks/BookSettings.svelte`, `lorebooks/LorebooksWorkspace.svelte`. Tests: new `inputs/selectInDialog.dom.test.svelte.ts`, `inputs/SelectInDialogHarness.test.svelte`, `navigator/LineHostsSwitchHarness.test.svelte`; updated `navigator/{linePicker,lineNavigator,lineHosts}.dom.test.svelte.ts`, `bookReadout.test.ts`, `entryWorkspace.versions.dom.test.svelte.ts`, `cast/memberPageRail.dom.test.ts`, `cast/presencesPanel.dom.test.ts`, `time/moveDownTheTreeDialog.dom.test.svelte.ts`. NOMENCLATURE §25 one line.

## Tests
`walk18-fix-s-2.log`: `client/lorebooks` + `shared/conformance`, 187 files, 2,255 passed. `walk18-fix-s-1.log`: `components/inputs` + 36 Select dom tests, 39 files, 399 passed. `walk18-fix-w2-2..4.log`: all 190 dom tests that mount Select. `walk18-fix-tsc.log`: 0 errors.

## Rule broken
A worker used `sed -i` once for a temporary debug line, removed with Edit.

## Queued for the lead / noticed, not done (→ `BRIEF-walk18-fix2.md`)
- NOMENCLATURE §8 *line picker* row quotes the old sentence; STYLE-GUIDE §6.6 needs the open-state rule; `docs/lorebook-time.md:242` and `time/StoryClockEditor.svelte:35,86` say "main".
- "Main's" possessives: `CastWorkspace.svelte:1102`, `EntryWorkspace.svelte:3120`, `time/VersionRail.svelte:625`, `time/entryVersions.ts:427`.
- Lowercase "main": `cast/PresencesPanel.svelte:81`, `time/RosterPopover.svelte:40`, `time/TimelineCard.svelte:263`, `server/utils/relationshipGuards.ts:131`, `shared/lorebooks/moveDownTheTree.ts:303`, `server/lorebooks/moveDownTheTree.ts:106`.
- Not taken: a Select list inside `connections/comfy/WorkflowEditorDialog.svelte:110` may be clipped (`overflow-y-auto`); if the book changes while Book settings' lines dialog is open, the next book's settings opens with it open; `state_proxy_equality_mismatch` warnings in the `lineHosts` tests (older).

## Scope review (2026-11-20): inside the brief; two findings → `BRIEF-walk18-fix3.md`
1. **(Medium, P1) The lines dialog can open with no press.** `LorebooksWorkspace.svelte:324,326` hold `chipLinesOpen` / `settingsLinesOpen` for the whole workspace; only the dialog's own close resets them (`BookSettings.svelte:667`, `BranchChip.svelte:437`). If Book settings changes book or is left while the dialog is open, or the moment bar unmounts, the next host mounts with the dialog open. Only the desk/compact switch should carry it.
2. **(Low) The `{#key}` over the line ids** (`navigator/LinePickerDialog.svelte:676-678`) remounts the list on any line add/delete (a peer's fork included): keyboard focus on a row drops to `body`, the person's expands and collapses reset.
Checked, no objection: Select outside a modal unchanged, inside a modal not clipped; the visible label is the accessible name, hint in `aria-describedby`; every `lineName` caller uses shown text; one owner per boolean, no store, no listener, no toast.

## walk18-fix2 (2026-11-20): done
- "Main" (shown text): `cast/PresencesPanel.svelte:81,465`, `time/RosterPopover.svelte:40`, `time/TimelineCard.svelte:263`, `time/StoryClockEditor.svelte:35`, `server/utils/relationshipGuards.ts:131`, `server/lorebooks/moveDownTheTree.ts:106`, `shared/lorebooks/moveDownTheTree.ts:299,303`, `docs/lorebook-time.md:242`; tests updated.
- Possessives recast (★): `CastWorkspace.svelte:1102` *This version belongs to ‹line›; open it on ‹line›…*; `EntryWorkspace.svelte:3120` *This is the version of ‹line›: open it there…*; `VersionRail.svelte:625` *The version of ‹line› from ‹date›*; `entryVersions.ts:427` *The version of ‹date› on ‹line› sets it too…*.
- NOMENCLATURE §8 line picker row quotes the new sentence; STYLE-GUIDE §6.6 states the open-state rule.
- Tests: 4131 passed, 1 failed (a pinned old sentence, fixed and re-run alone: 23 of 23); `tsc` clean.
- Left for the lead: lowercase "main" in `docs/lorebook-time.md` prose (141, 142, 157, 251, 258, 272, 278, 290, 296, 306) and `editor/teachMarks.ts:50`.

## walk18-fix3 (2026-11-20): done
1. The lines dialog opens only on a press: two `$effect`s in `LorebooksWorkspace.svelte` ~327–337 write only the two booleans (`settingsLinesOpen` false when Book settings is left; both false on a book change or no book). The breakpoint switch still keeps the dialog open.
2. The list does not remount when lines change: the Tree View is controlled in `LineList.svelte` (~60–95); ancestors of each new line open, gone ids drop, nothing else changes. `LinePickerDialog.svelte` ~676 keeps `{#key query.trim()}` (the filter rule reads its starting set at mount).
- Tests: new `lorebooksWorkspace.linesDialog.dom.test.svelte.ts` (3), three new in `linePicker.dom.test.svelte.ts`; five fail with the fixes removed. 14 files, 242 tests green (`wf3-2.log`); `tsc` clean.
- Lead: the line's name reads **Main** in `docs/lorebook-time.md` (ten lines) and `editor/teachMarks.ts:50` ("on Main"; test updated).
