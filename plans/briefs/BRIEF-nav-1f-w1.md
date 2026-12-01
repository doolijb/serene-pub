# BRIEF nav-1f-w1 — the Memory drawing in the line navigator (drawing side) — 2026-11-20

Worker for lane nav-1f (supervisor: nav-1f). App repo `/home/jody/github/serene-pub`. Absolute paths. Line numbers drift: find every symbol by name.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` at all in this task.)

## Goal
The line navigator's drawing shows cast members' **Memory** (owner ruling 2026-11-18, mockup C, quoted): "It answers two questions for each character: which stretch of the story they remember, and where their body is now." "A thick band along a line is what a character remembers. A ring on the Now rule is where their body is." "The dashed arrow joins the two" (when they differ). "The short bar at the top of her band is **Nothing before**." "Dragging the end of a band sets **Remembers as of**; dragging the bar sets **Nothing before**." "The side list shows each character as one line of words, for example *Maren · remembers The road north as of Highsun 8 · here on Sowing 11*, so nothing depends on reading the drawing." Owner NV3 (2026-11-20): the ring is at "The present of the line the workspace is reading".

The pure rules are written: `src/lib/shared/lorebooks/castMemoryBands.ts` (read it whole; do NOT edit it — if it is wrong, report). It exports `castMemoryBands(lines, reading, memory)`, `dateAtAlong(axis, along)`, and the types `MemoryReading`, `MemoryStretch`, `MemoryBands`, `MemoryMember`, `MemoryDrawingIn`, `MemoryDrawing`.

Build it the way Played order was built (read `src/lib/client/lorebooks/navigator/PlayedOrderOverlay.svelte`, its host lines in `LineDrawing.svelte` and `LineNavigator.svelte`, and `playedOrder.dom.test.svelte.ts` first): one component with a `part="drawing"` and a `part="list"`, the drawing part hosted in LineDrawing's ViewportPortal `target="front"`, placed with `cursorAt` and the same pixel constants. Never a second mechanism for the same thing.

## Files owned (only these)
- new `src/lib/shared/lorebooks/castMemoryBands.test.ts`
- new `src/lib/client/lorebooks/navigator/CastMemoryOverlay.svelte`
- `src/lib/client/lorebooks/navigator/LineDrawing.svelte` (only to host the overlay)
- `src/lib/client/lorebooks/navigator/LineNavigator.svelte`
- new `src/lib/client/lorebooks/navigator/castMemoryOverlay.dom.test.svelte.ts`

A peer worker (w2) edits `LinePickerDialog.svelte`, `CastWorkspace.svelte`, `time/CastMemory.svelte` at the same time: never touch them. w2 passes `memoryDrawing` (type `MemoryDrawing`) to `LineNavigator` and renders `<CastMemoryOverlay part="list" …>` in the dialog's list view with the props below — keep the props exactly as specified.

## Files readable
`castMemoryBands.ts`, `castMemory.ts`, `lineColumns.ts`, `lineReading.ts`, `storyDate.ts` (shared/lorebooks); `navigator/lineDrawing.ts` (`cursorAt`, `ALONG_PX`, `DRAWING_COLUMN_PX`, `ROW_PX`, `RAIL_INSET`, `DRAWING_CONTEXT_KEY`, `LineDrawingContext`), `LineDateScrubber.svelte` (its slider pattern), `LineNode.svelte`, `PlayedOrderOverlay.svelte`, the navigator dom tests; `components/InlineError.svelte`, `components/panels/ListGroupLabel.svelte`; STYLE-GUIDE §6.6 (the line navigator paragraph); `AI-TEMP/skeleton-llms-svelte.txt` by section only if needed.

## 1. `castMemoryBands.test.ts`
Vitest, pure. Cases (each its own `test`): ordinary (no Memory: the band runs main → reading line through each fork date to the reading's present; body there; not travelled); a fork of a fork (three stretches, main first, each `to` the cut); *Remembers as of* on another line (band along that line's chain; travelled); same line, other day (travelled); same day with a time of day on the present (not travelled: days); a future date past the line's present (kept as is in `end` and `parts`); *Nothing before* later than a fork date (main's stretch left out, the fork's stretch starts at it); *Nothing before* inside main's stretch; an undated reading line with no Memory (no band, no body, `end` null); a fork with no fork date (its stretch `from` null, the parent's `to` the end date); a Memory on a deleted line (not in `lines`: reads on main, date kept); determinism (same input twice deep-equal; the output has no pixel or orientation field — "both directions read the same output"). `dateAtAlong`: on a tick, between two ticks (a day between them), before the first / after the last, empty axis, rounding never leaves the two ticks.

## 2. `CastMemoryOverlay.svelte` — props (exact)
```ts
type Props =
  | {
      part: "drawing"
      model: LineColumns
      orientation: DrawingOrientation
      branches: readonly LineBranch[]
      drawing: MemoryDrawing
      /** Cast ids drawn: the opened member always first, then each other member toggled on. */
      drawn: readonly number[]
      chosen: number | null
      onchoose: (castId: number) => void
      calendar: StoryCalendar | null
      lineName: (id: number | null) => string
      /** Saves the opened member's Memory from a handle; resolves true when saved, false when refused. Absent: no handles. */
      onsave?: (part: Partial<CastMemory>) => Promise<boolean>
    }
  | {
      part: "list"
      branches: readonly LineBranch[]
      drawing: MemoryDrawing
      calendar: StoryCalendar | null
      lineName: (id: number | null) => string
      /** The per-member toggles show only where the drawing is. */
      toggles?: boolean
      drawn?: readonly number[]
      ontoggle?: (castId: number) => void
      chosen?: number | null
      onchoose?: (castId: number) => void
      /** The last refusal of a handle save, shown under the rows. */
      refusal?: string | null
    }
```
Module script exports a pure geometry helper beside it, as `playedMarks` is: `memoryBandGeometry(model, bands, orientation, offset)` → `{ points: {x,y}[]; end: {x,y} | null; bar: {x,y} | null; body: {x,y} | null }`. Rules: a stretch whose line is not in `model.columns` is skipped; a date is placed on its line by `cursorAt(model.axis, date)`, clamped to the line's own drawn span (`line.start * ALONG_PX` … `line.end * ALONG_PX`; a date at or before `line.startDate` is the start, at or after `line.endDate` the end, so a *Remembers as of* past the line's present ends where the line's drawing ends); `from` null is the line's start. Across the axis: vertical `x = column * DRAWING_COLUMN_PX + RAIL_INSET + offset`, `y = along`; horizontal `x = along`, `y = column * ROW_PX + RAIL_INSET + offset` (the same formula `playedMarks` uses). Points: each stretch's two ends, in order, main first. `end` = the last point; `bar` = the first point when `bands.nothingBefore` is set; `body` = the body's line at its date (null when unplaced or no body). Each drawn member gets its own `offset` so bands never sit on one another: `-(8 + index * 10)` px (index in `drawn`).

**Drawing part.** For each drawn member: the band is `castMemoryBands(branches, drawing.reading, memory)`, where the opened member's memory has any handle draft applied. Draw (one `aria-hidden="true"` picture wrapper, `pointer-events-none`, an absolutely placed SVG with `overflow: visible`, as Played order does):
- the band: a polyline, round joins and caps, 6px wide (8px for the `chosen` member), the opened member in `var(--color-primary-500)`, every other member in `light-dark(var(--color-surface-700), var(--color-surface-300))`; theme tokens only, never opacity;
- the member's name as a small label at the band's end (`text-meta`, `bg-surface-50-950`, a 1px border in the band's colour; the chosen member's label `font-semibold`), so members are told apart by more than colour;
- the *Nothing before* bar: a short line across the band at `bar` (14px long, 3px, the band's colour);
- the ring at `body`: an 18px circle, 2px stroke in the band's colour, no fill;
- the dashed arrow from `end` to `body`, only when `travelled`: 1.5px, `stroke-dasharray: 4 3`, the band's colour, with an arrowhead at the ring.
data-testids: `memory-band` (one per drawn member, `data-cast-id`), `memory-bar`, `memory-ring`, `memory-arrow`, `memory-label`.

**Handles (opened member only, only when `onsave` is given; absent otherwise — never disabled).** Two focusable elements outside the `aria-hidden` wrapper, each `class="nodrag nopan pointer-events-auto …"`, at least 24px hit area, `role="slider"`, `tabindex="0"`, following `LineDateScrubber`'s slider attributes (`aria-valuetext` the spelled value):
- end handle `data-testid="memory-handle-end"`, `aria-label="Remembers as of"`, `aria-valuetext` = `‹date› on ‹line›` (no possessive);
- bar handle `data-testid="memory-handle-bar"`, `aria-label="Nothing before"`, present only when the opened member's *Nothing before* is set.
Pointer: `pointerdown` captures the pointer; `pointermove` turns the client delta into flow px by the drawing's zoom (`getContext<LineDrawingContext>(DRAWING_CONTEXT_KEY).zoom`); along the axis → a date with `dateAtAlong(model.axis, alongPx / ALONG_PX)`, snapping to the nearest tick when it is within 8 screen px; across the axis (end handle only) → the placed line whose drawing column is nearest. `pointerup` saves when the value changed. Keyboard: the along-axis arrows (vertical: ArrowUp earlier / ArrowDown later; horizontal: ArrowLeft / ArrowRight) move to the previous / next tick date strictly before / after the draft's day; the across-axis arrows (end handle only; vertical: ArrowLeft / ArrowRight; horizontal: ArrowUp / ArrowDown) move to the placed line in the next lower / higher drawing column, keeping the date; arrows `preventDefault`. **Enter** saves the draft; **Escape** with a draft drops it (the band returns) and calls `stopPropagation()` and `preventDefault()` so the dialog stays open; Escape with no draft does nothing special.
Save: end → `onsave({ remembersAsOf: { branchId, date } })`; bar → `onsave({ nothingBefore: date })`. Keep the draft drawn while the promise is pending; when it settles (true or false) drop the draft: on true the saved Memory arrives through `drawing.opened.memory`, on false the band returns.

**List part.** `<section aria-label="Memory" data-testid="memory-drawing-list">` with `ListGroupLabel label="Memory"`, then one muted 12px sentence: with a present — `Here is the present of ‹line›: ‹date›. A band is what a character remembers; the ring is where they are.`; without — `‹line› has nothing dated, so no ring is drawn.` Then one row per member, the opened member first, then `drawing.others` in their order. A row is a `min-h-11` button (`data-testid="memory-row"`, `data-cast-id`, `aria-current` when `chosen`, the selected treatment `sidebar-row-active font-semibold` when chosen) whose words are the member's sentence, built from `castMemoryBands(...).parts`:
`‹name›` + (` · remembers ‹line› as of ‹date›` when *Remembers as of* is set; else ` · remembers up to here` when there is a present; else ` · remembers as the lorebook reads`) + (` · nothing before ‹date›` when set) + (` · here on ‹date›` when there is a present). Dates spelled with `formatDate(date, calendar)`, lines with `lineName`. Never a possessive built from a name.
For each other member, when `toggles` is true, a separate 44px tonal toggle beside the row: `data-testid="memory-toggle"`, `aria-pressed` (true when in `drawn`), visible word **Draw**, `aria-label="Draw ‹name› on the lines"`, `preset-pressed` while on, else `preset-tonal-surface`. The opened member has no toggle (always drawn). Choosing a row calls `onchoose`. A `refusal` shows as one `InlineError` under the rows (`data-testid="memory-drawing-refusal"`). The view never toasts.

## 3. `LineDrawing.svelte` (host only)
One new optional prop `memory` (null by default) carrying the drawing part's props other than `part`, `model`, `orientation`. Render it in the SAME `ViewportPortal target="front"` as Played order (open that portal when either is present), after the played marks. Nothing else changes.

## 4. `LineNavigator.svelte`
- New optional prop `memoryDrawing?: MemoryDrawing | null` (doc comment: the cast workspace's Memory drawing; the line picker passes it only when opened from a Memory fold).
- State (off at every mount, never remembered, as Played order): `toggled` other members (a plain `$state<number[]>`), `chosenMember` (starts at the opened member's id), `memoryRefusal` (string | null). `drawn = [opened.castId, ...toggled]`.
- `lineName(id)` from `lines` as `playedLineName` does (`?? "Main"`).
- The save the handles call: `castMemoryRefusal({ ...opened.memory, ...part })` first (a sentence → `memoryRefusal`, resolve false); else `await memoryDrawing.onSave(part)`; a rejection's message (an `Error`'s `message`, else `String(err)`) → `memoryRefusal`, resolve false; success clears `memoryRefusal`, resolve true. Pass it as `onsave` only when `memoryDrawing.onSave` exists.
- Wide: pass `memory={…}` to `LineDrawing`; render the list part at the top of the side column (before `{@render list(!wide)}`) with `toggles={true}`. Not wide: the list part alone in the column (`toggles={false}`), no drawing.

## 5. `castMemoryOverlay.dom.test.svelte.ts`
Mount `LineNavigator` (as the existing navigator dom tests do: a box wide enough for the drawing; reuse their fixtures' shape). Tests: the opened member's sentence shows (exact words); a band, the ring and (for a travelled Memory) the arrow are drawn; Top to bottom and Left to right both draw the band (its points differ between the two); another member with a Memory is listed with a `memory-toggle` (`aria-pressed="false"`), pressing it draws a second `memory-band` and sets `aria-pressed="true"`; handles absent when `onSave` is absent; a keyboard move then Enter calls `onSave` exactly once with the expected `{ remembersAsOf: { branchId, date } }`; Escape after a move calls nothing and the band returns; a rejected `onSave` shows its sentence in `memory-drawing-refusal` and the mocked `toaster` is never called; a narrow box shows the list and no drawing (`line-drawing` absent). Mock `$lib/client/utils/toaster` as `time/castMemory.dom.test.svelte.ts` does.

## Rules (quoted from the lane's sources)
- New files with Write; changes to existing files with the Edit tool only (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no build, no npm install.
- "Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "now")." Do not write "now", "previously", "used to", "no longer" in comments.
- No other product's name in any file. Views never toast. Absent, never disabled. No raw id or raw error text to a person. No possessive built from a line or character name. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` is not reactive on mutation (use arrays or `SvelteSet`). `socket.off(event)` always with its handler.
- STYLE-GUIDE: 44px targets (`min-h-11`); theme tokens only (no hex); `ListGroupLabel` for a list's group name; the drawing's pictures are `aria-hidden`, its controls real buttons.
- Every word a person reads here is provisional (🚧 ★): use exactly the words in this brief; mark the copy with a `<!-- 🚧 Copy on this view is provisional. -->` comment.
- Tests under the shared lock, paths first, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1f-w1-<n>.log 2>&1"`
  Never pipe vitest into `head`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in `LinePickerDialog.svelte`, `CastWorkspace.svelte`, `CastMemory.svelte` belong to w2: name them, don't fix them).

## Stop and ask (in your report; stop that part)
A name not in this brief; a file outside Files owned; dragging that needs a change to `lineColumns.ts`, `lineDrawing.ts`, `castMemoryBands.ts` or the flow library; a rule here that contradicts the code.

## Done means
Green: `src/lib/shared/lorebooks/castMemoryBands.test.ts`, `src/lib/client/lorebooks/navigator/castMemoryOverlay.dom.test.svelte.ts`, `src/lib/client/lorebooks/navigator/lineNavigator.dom.test.svelte.ts`, `src/lib/client/lorebooks/navigator/playedOrder.dom.test.svelte.ts`; your files clean in `tsc`. Report (under 400 words) in your final message: changed files, each test file with its count and log path, `tsc` result, any rule you broke, anything you could not do.
