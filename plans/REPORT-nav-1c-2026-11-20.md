# REPORT nav-1c — line navigator: Top to bottom / Left to right (2026-11-20)

Supervisor's report, saved by the lead. Brief: `plans/briefs/BRIEF-nav-1c.md` (its cold review corrections rule). One worker.

**Changed:** `src/lib/client/lorebooks/navigator/`: new `direction.ts`, `direction.test.ts`; edited `lineDrawing.ts`, `lineDrawing.test.ts`, `LineNavigator.svelte`, `LineDrawing.svelte`, `LineNode.svelte`, `lineNavigator.dom.test.svelte.ts`; `LinePickerDialog.svelte` one prop only (`cursor={readOnly ? followed : (draft ?? followed)}`). `STYLE-GUIDE.md` §6.6 (line navigator entry), `docs/sessions.md` (~578), `NOMENCLATURE.md` (line navigator row, one §25 line) — written by the supervisor.

- **Mapping:** `LineNavigator` passes the existing `orientation`. `ForkEdge.svelte` and `lineColumns.ts` untouched.
- **Remembered** per browser under `serene-pub:line-navigator-direction` (`vertical` / `horizontal`), try/catch, default Top to bottom, read before the drawing first mounts.
- **Names:** `LineDrawingContext.viewportX` (new); `stickyLabelLeft` keeps each name at the drawing's left edge inside its own box. Flow library setup unchanged.
- **Cursor:** `cursorAt(model.axis, date)` by the date's day (hour and minute dropped), `compareDates`; on a tick, or between two ticks in proportion; outside the ticks no cursor. Left to right only.

**Tests:** `src/lib/client/lorebooks`, `src/lib/shared/lorebooks`, `src/lib/shared/conformance`: 207 files, 2638 tests pass (`nav-1c-final-2.log`); the first run failed one existing test on a load timeout and passed on rerun. `tsc` 0; `npm run check` 0 errors.

**Worker rule slips:** tests added with `cat >>`; `prettier --write` once on `LineNavigator.svelte`. Diffs checked: intended changes only.

## ★ for the owner
1. The group name *Drawing direction*.
2. Icon-only buttons as on the pipeline map: **Top to bottom** / **Left to right** only in `aria-label` and `title`.
3. The switch sits at the right end of its own row above the drawing (44px).
4. The cursor is a 2px `primary-500` rule with its date in `text-primary-ink` under the rows.
5. The cursor's label spells the full clock, time included, though it is placed by day.
6. The `docs/sessions.md` sentence.
7. **date cursor** as a new term (🚧).
8. (lead) A date between two marked dates sits between them in proportion; a date outside the marked dates shows no cursor.

## Assumptions
Read-only shows the followed present; otherwise the draft date, else the followed present. The stored value is the orientation's own name.

## Noticed, not done
- `openFull`'s 1s wait for the drawing in the dom test is fragile under load.
- STYLE-GUIDE still says "Tab follows the drawing top to bottom"; the NOMENCLATURE row's Purpose still says "top to bottom".
- Prettier's check already failed on `STYLE-GUIDE.md`, `docs/sessions.md`, `linePicker.dom.test.svelte.ts`, `lineTree.test.ts` before this lane.
- **Not checked in a browser:** sticky names, the cursor, and whether the controls cover pinned names at bottom left.

## What nav-1d needs
Keep the `cursor` prop on the `<Navigator>` mount in `LinePickerDialog.svelte`; `LineNavigator`'s `cursor` is required, so a new mount must pass it; the direction is per browser and shared by every host.

## Scope review (2026-11-20)

Scope clean (only listed files; no prettier churn; storage safe; the switch absent where the drawing is; sticky names bounded and inert in vertical). Two findings, sent to nav-1c-fix:
1. (Medium) `cursorAt` (`lineDrawing.ts` ~494–497) drops the clock from the cursor's date but compares against tick dates that keep theirs; a date with no hour sorts before the same day with one, so when the first tick is a timed present (a fresh lorebook with only a present) a cursor on that day is absent, read-only included. Fix: compare day against day; a test with a timed first tick.
2. (Low) "top to bottom" is now wrong in `STYLE-GUIDE.md` ~1392 ("Tab follows the drawing top to bottom"), the NOMENCLATURE line navigator row's Purpose (~412), and the header of `lineDrawing.ts` (~7–8): say "in date order (top to bottom, or left to right)".

## nav-1c-fix (2026-11-20)

Both done; navigator + conformance green (11 files, 186 tests, `nav-1c-fix.log`); `tsc` 0.
1. `cursorAt` (`lineDrawing.ts` ~494–500) compares `dayOnly(date)` with `dayOnly(tick.date)` for the range and on-tick checks; three tests (`lineDrawing.test.ts` ~552–569): timed first tick, timed last tick, a cursor before a timed first tick gives none.
2. "in date order (top to bottom, or left to right)" in the `lineDrawing.ts` header, `STYLE-GUIDE.md` ~1392 and the NOMENCLATURE line navigator row's Purpose.
