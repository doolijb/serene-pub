# REPORT nav-1f — the memory drawing in the line navigator (the brief's "cast view") (2026-11-20)

Supervisor's report, saved by the lead. Built. `tsc` 0. Lane tests: 215 files, 2,776 passed. svelte-check: 2 errors, both in `time/BranchChip.svelte:116` (`formKnown` used before declaration; from nav-1g-a-fix), none in this lane's files. Not seen in a browser.

## Built
- `src/lib/shared/lorebooks/castMemoryBands.ts`: `castMemoryBands` (:96), pure, by day, no geometry. The band runs along the line of *Remembers as of* and its ancestors, main first; each line from its own fork date (main and a dateless fork: from the start of the drawing) to the cut its child reads it up to. With no *Remembers as of*: along the line read, up to its present. *Nothing before* starts the band later. The body is at the present of the line read (NV3); "travelled" when the line or the day differs. A date past the line's present is kept. A Memory on a deleted line reads on main with its date kept. `dateAtAlong` (:148) inverts the date cursor's rule (the value is rounded before `dateFromValue`: an infinite loop near a year boundary was found and avoided here).
- `navigator/CastMemoryOverlay.svelte`: `memoryBandGeometry` (:30) places bands with `cursorAt`, clamped to the line's drawn span. Drawing part: band, bar, ring, dashed arrow, name label. Handles: keys (:333), pointer (:401), `nodrag nopan`. List part (:620).
- `LineDrawing.svelte:333`: the overlay shares Played order's one `ViewportPortal target="front"`.
- `LineNavigator.svelte`: `saveMemory` (:137) checks `castMemoryRefusal`, calls the fold's save, keeps the refusal inline; toggles and the chosen member are off at every mount; the list is at the top of the side column; narrow shows the list alone.
- `LinePickerDialog.svelte`: prop `memoryDrawing`; the drawing opens through `showDrawing()` on open; `canExtend` false in this view; `memoryReading` is the committed `branchId` and its present.
- `time/CastMemory.svelte:207`: **Show on the lines** (prop `onShowOnLines`). `CastWorkspace.svelte`: one save function `saveShownMemory` for the fold and the drawing; the dialog mounted outside `{#key}`; `finalFocus` to the fold's button; **Read this line** uses `loreRoute.navigate({type:"setBranch"})`.
- Docs: `docs/lorebook-cast.md` (Memory), STYLE-GUIDE §6.6, NOMENCLATURE (new §8 row, the line navigator row's charter, §25).

## Data (no new read)
Opened member: the fold's own `memoryShown`, saved to `castSelected.versionId` through `updateCastAmendment`. Other members: `castVersions` + `castVersionAt` (moment null) over `castAmendmentsFor`; the base version's Memory from `castRows[].baseMemory`; only members with a Memory are listed. Lines, presents, calendar: `openBookTime` + the dialog's `lorebooks:lineSpans`. Privacy: the view opens only from the fold, which only the workspace shows; a reader of a shared or provided lorebook sees what the fold already shows and gets no handles (`onSave` undefined).

## ★ open (provisional)
1. Names: *cast view* is a retired word (§25, 2026-09-29, **cast-wide read**), so the view is the **memory drawing**; **memory band**, **body ring**.
2. **Show on the lines** (tonal, `GitBranch` icon) in the fold, shown to readers too.
3. List label **Memory**; *Here is the present of ‹line›: ‹date›. A band is what a character remembers; the ring is where they are.* / *‹line› has nothing dated, so no ring is drawn.*
4. A row: *‹name› · remembers ‹line› as of ‹date›* (else *· remembers up to here*, else *· remembers as the lorebook reads*), then *· nothing before ‹date› · here on ‹date›*.
5. **Draw** toggle, accessible name *Draw ‹name› on the lines*.
6. **Extend** is absent in this view.
7. The bar handle exists only when *Nothing before* is set; a new one is set in the fold.
8. Keys step from dated point to dated point; across-axis keys move to the next line; dragging snaps to a dated point within 8 screen px.
9. No on/off toggle for the view itself: on whenever opened from the fold.

## Tests (logs in the session scratchpad)
`nav-1f-s-1.log`: 215 files, 2,776 passed. New: `castMemoryBands.test.ts` (18), `castMemoryOverlay.dom.test.svelte.ts` (13), 5 in `time/castMemory.dom.test.svelte.ts`. `nav-1f-tsc.log`: 0. `nav-1f-check-2.log`: svelte-check as above.

## Assumptions
The cast workspace has no session, so "now" is the present of the line it reads (NV3); the rail's moment is not used. Other members use the version in force at that present.

## Rules broken
A worker appended tests with `cat >>` (the supervisor read the block). Tests went into `time/castMemory.dom.test.svelte.ts` (the fold's existing test, outside the brief's list).

## Noticed, not done
- No pointer-drag test; the "Extend absent" test would pass if Extend never showed in that fixture; the reader-handle test does not confirm the drawing mounted.
- The memory drawing's dialog closes when the workspace switches between desk and compact (no bindable `linesOpen`).
- `memoryBandGeometry` repeats `playedMarks`' rail formula (a shared helper would go in `lineDrawing.ts`).
- `dateFromValue` (`shared/lorebooks/storyDate.ts`) can loop forever on a value just below a year's end, for other callers.
- `BranchChip.svelte:116` svelte-check error (nav-1g-a-fix's).

## Scope review (2026-11-20): four findings → `BRIEF-nav-1f-fix.md`
1. **(High) A slip of the pointer can save a different Memory date.** `navigator/CastMemoryOverlay.svelte:384-432`: `down()` sets no movement threshold; the first `pointermove` builds a draft and `up()` saves it. When *Remembers as of* is past the line's present the handle is held at the end of the drawing (:45-53), so a 1px jitter snaps to the last dated point (:409-412) and saves: a future date is cut back with no word. A date between two dated points within 8px of one gets the same.
2. **(Medium) Escape on a moved handle closes the dialog** instead of putting the band back: the dialog library listens for Escape on the document in the capture phase; `LinePickerDialog.svelte:531-536` passes no `onEscapeKeyDown`; the test mounts `LineNavigator` alone.
3. **(Low) An unsaved move outlives focus** (:188): the drawing shows the moved date, the list the saved one, nothing says unsaved, a later Enter or release commits it (P1).
4. **(Low)** Tests added to `time/castMemory.dom.test.svelte.ts` (outside the brief's list; accepted by the lead: it is the fold's own test). The dialog closes on the desk/compact switch (no bindable `linesOpen` here).
No objection: one save door (`saveShownMemory`, `CastWorkspace.svelte:1083`; `castMemoryRefusal`; inline refusal, no toast); readers get no handles, guests never reach the cast workspace; nothing new shown; NV3 holds (`LinePickerDialog.svelte:377`); the rename is right and recorded; Played order and the memory drawing can never be on together; the ★ extras were proposed, not slipped in.

## nav-1f-fix (2026-11-20): done
1. A drag begins only after the pointer travels more than `SNAP_PX`; a handle held at the line's end (stored date past it) starts only on an inward move; `up()` saves only after an active drag; an unchanged date saves nothing (`CastMemoryOverlay.svelte` ~384–460). Four dom tests with real pointer events.
2. `LinePickerDialog.svelte` ~529 `onEscapeKeyDown` prevents the close while a handle carries `data-memory-draft`; tested through `CastWorkspace` + `LinePickerDialog`.
3. `blur()` on both handles drops the draft unless a drag is active. Tested.
4. The dialog survives the desk/compact switch: `LorebooksWorkspace.svelte` holds `memoryLinesOpen` (reset on a change of book, `castId`, scope, lens or settings), carried through `LensBench` (`lenses/types.ts`, `PoolMount.svelte`) into `CastWorkspace.svelte` as a `$bindable` prop. Tests: never open without a press; stays open across the switch; closed after another member, another book, or leaving the cast route.
5. `BranchChip.svelte`: `dateReady` after the `formKnown` effect; `npm run check` 0 errors.
6. `dateFromValue` (`storyDate.ts` ~159): just below a year's end the month estimate was huge and the old loops stepped it down one at a time; the loops are bounded to two steps, `rest` is carried into the next year, a width of 0 gives no day. Property-style test around every year boundary.
7. The reader test asserts bands exist first; the Extend test shows Extend present in the same dialog without the drawing.
- Found and fixed: closing the dialog while the drawing was up threw in `CastMemoryOverlay`'s `members` (the data left a moment before the drawing): guards added.
- `nav-1f-fix-4.log`: 215 files, 2788 passed; `tsc` 0; `npm run check` 0 errors.
