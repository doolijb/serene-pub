# REPORT walk17-fix — line navigator defects from browser walk 17 (2026-11-20)

Supervisor's report, saved by the lead. Brief: `plans/briefs/BRIEF-walk17-fix.md`. `tsc` 0; Done set green: 265 files, 3311 tests (`walk17-fix-final-1.log`).

**Changed** (`src/lib/client/lorebooks/`): `navigator/{LinePickerDialog.svelte, extendLine.ts, extendLine.test.ts, lineHosts.dom.test.svelte.ts, lineDrawing.ts, lineDrawing.test.ts, LineDrawing.svelte, LineNode.svelte, lineNavigator.dom.test.svelte.ts}`, `time/BranchChip.svelte`, `BookSettings.svelte`; STYLE-GUIDE §6.6; NOMENCLATURE (line picker and line navigator rows, one §25 line).

## Per item
1. **Presents stale until reload.** Cause: `LorebooksWorkspace.svelte:2035` asks `lorebooks:storyTime` once, when the book opens; the server (`sockets/lorebookStoryTime.ts`) sends it again only for storyTime, setCalendar or setClock, never after a new history entry or a fork; the dialog reads the stale `time.presents` (`LinePickerDialog.svelte:191-198`). Fix: the dialog asks `lorebooks:storyTime` on open, beside `askSpans`; the reply arrives through the host's existing listener. No new listener. The new dom test failed before the fix.
2. **Axis labels overlap.** Cause: `LineDrawing.svelte:189` spaced labels 22px apart. Rule: Left to right, a label's width is estimated (characters × 11px × 0.62); the tick under the date cursor is kept first, the rest oldest first, and a later label that would come within `LABEL_GAP` of a kept one is dropped, never shortened (`thinTicks`'s optional `labels`, `pin`). Pure tests.
3. **First day.** `extendLine.ts:60` treated the first day as "inside". New case: ★ *‹date› is already this line's first day.*
4. **Top to bottom names.** `LineNode.svelte:76` drew the name at a fixed top. The `stickyLabelLeft` rule runs down the box with a new `LineDrawingContext.viewportY`; the label's room is measured against later lines beside any part of its box, so some names truncate sooner. No date cursor added.
5. **Focus after Extend** goes to the date field's first input after `tick()`; dom tests both directions.
6. **`derived_inert`.** `BookSettings.svelte:642` unmounted the dialog mid-close; Book settings keeps the dialog mounted from the first **Open lines** on, as the chip does.
7. (a) Edges `ariaRole: "presentation"` + `aria-hidden`; handles `aria-hidden`, no `tabindex`. (b) The chip's menu gets `aria-label={label}` (★). (c) **Not fixed, outside the files:** `components/inputs/Select.svelte:351` portals its listbox to `body`, outside the dialog, which the dialog hides with `aria-hidden`.
8. **Not fixed, outside the files:** `LorebooksWorkspace.svelte` ~3380–3425 renders separate wide and compact layouts and `time/MomentBar.svelte:476` switches between them; crossing the breakpoint remounts BranchChip and BookSettings, and the dialog they own with them.
9. *main* → **Main** on the chip's label, *from ‹line›*, *Compare ‹line› with Main*, *Reading Main*; `data-lore-branch` keeps `"main"`.

## ★ words
*‹date› is already this line's first day.*; **Main** on the chip and in Book settings; the menu's accessible name.

## Assumptions
The tick under the cursor is always kept. The 0.62 width factor assumes a monospace font.

## Noticed, not done
- *main* still shows in `time/CompareLines.svelte:88,103,188`, `bookReadout.ts:149-151`, `bookTime.svelte.ts` `lineName`, `docs/lorebook-time.md:242`.
- Other readers of `openBookTime.presents` (moment bar, new history date) may be stale until a reload: the server never re-sends presents after a write.
- `LABEL_ROW_PX` exported, unused. The dom edge check may pass with no edges in happy-dom (the pure test covers them).
- Defects 9 and 11 of the walk, the routine findings: not in this lane.
- **Not checked in a browser.**

## Scope review (2026-11-20)

No scope objection: only listed files; names recorded; one `lorebooks:storyTime` request per open, answered through each host's existing scoped listener (workspace and session form); the axis label is `font-mono` 11px so the width estimate holds; Top to bottom thinning unchanged; no test loosened.

Findings (all low), sent to walk17-fix2:
1. Top to bottom: a name's room is measured against every later line beside its whole box, so Main's name is capped at about 144px once any fork exists, however far away. Fix: room per stretch of the box; `LineNode` picks the room at the label's place.
2. The kept ruler labels depend on the cursor, so they appear and disappear while the date is scrubbed. Fix: no pinned tick (the cursor's date has its own label).
3. The width estimate counts characters, undercounting wide glyphs (a custom calendar's month names). Fix: count by code point, wide ones double.
Also: the edges dom check asserts at least one edge, or says why it cannot.

## walk17-fix2 (2026-11-20)

All four done; `tsc` 0; `client/lorebooks` + `conformance` green (187 files, 2245 tests, `walk17-fix2.log`).
1. `lineDrawing.ts`: `labelRoomsOf` returns `labelRooms: LabelRoomStretch[]` (room per stretch of the box, replacing `labelRoom`); `labelRoomAt` gives the least room of the stretches a label touches; `LineNode.svelte` reads it at the label's place. Tested: Main's name has full room above the fork and the capped room beside it.
2. `thinTicks` has no pinned tick; the kept labels do not change while the cursor moves.
3. `labelColumns` counts by code point, wide glyphs double (ranges in one comment); pure tests.
4. The edges dom check asserts at least one edge.
Names recorded in the line navigator row and §25: `labelRoomAt`, `labelColumns`, `LabelRoomStretch`, `labelRooms`.
Still open from walk 17: the date field's Month list unreachable inside the dialog (`components/inputs/Select.svelte:351`), the dialog closing when the window crosses the phone breakpoint (hosts remount), the workspace going to Main after Delete, the lone **Cancel** beside "In use", *main* in `CompareLines.svelte`, `bookReadout.ts`, `bookTime.svelte.ts`, `docs/lorebook-time.md:242`; presents possibly stale for the moment bar until reload. **Fixes not yet seen in a browser.**
