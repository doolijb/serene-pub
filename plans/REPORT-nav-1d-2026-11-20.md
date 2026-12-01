# REPORT nav-1d — the line navigator in the lorebook workspace, and Extend (2026-11-20)

Supervisor's report, saved by the lead. Brief: `plans/briefs/BRIEF-nav-1d.md` (its cold review corrections rule). No Stop item hit.

**Changed** (`src/lib/client/lorebooks/`): `navigator/LinePickerDialog.svelte`; new `navigator/extendLine.ts`, `extendLine.test.ts`, `lineHosts.dom.test.svelte.ts`; `time/BranchChip.svelte`; `BookSettings.svelte`. Also `docs/lorebook-time.md` (new subsection "Seeing every line, and extending one", the Rename/Delete and timeline-off sentences), STYLE-GUIDE §6.6 (one paragraph on the line picker entry), NOMENCLATURE (line picker row, one §25 line). `LineNavigator.svelte` untouched: Extend reaches the full view through the `panel` snippet.

## What each host does
- **Line chip:** the flat list is replaced by **Open lines**, which opens the dialog; choosing a line calls `onSwitch` as the list did. Fork and Compare unchanged. For the line being read, when it is a branch, the chip shows the fork sentence and **Rename ‹line›** / **Delete ‹line›** with the old inputs, confirmation and events; neither on main nor for a read-only reader. The dialog is mounted from the first Open lines on (a closed dialog still draws its filter input, which broke `providedBookReader.dom.test.ts` on the first run).
- **Book settings:** a **Lines** card ("Reading ‹line›") with **Open lines**; switches through `loreRoute.navigate({type:"setBranch"})`; the dialog mounts only while open; nothing stored.
- **Dialog:** new prop `opensFrom: "session" | "workspace"` (default `"session"`; not `role`, which means authorization in NOMENCLATURE). Session dom tests unedited and green.

## Events Extend calls
- Forwards: `lorebooks:setClock {lorebookId, branchId: chosen line, clock}`.
- Backwards, main only: `entries:create` through `awaitReply` (history, `branchId: null`, empty content, no `sessionId`); the refusal shows inline in `InlineError`.

**Ownership:** the lorebook context (`getBookData()` in try/catch, workspace only). Extend needs `!readOnly && timelineEnabled` and the `timeline` prop; a live provided lorebook is `readOnly`.

## Tests
`src/lib/client/lorebooks`, `src/lib/shared/lorebooks`, `src/lib/shared/conformance`: 209 files, 2663/2663 (`nav-1d-final-2.log`); `lineHosts` 12, `extendLine` 10. `tsc` 0; `npm run check` 0 errors.

## ★ for the owner
1. **Open lines** (chip and Book settings); the card "Lines · Reading ‹line›" with *Open lines to see every line of this story, by fork and date, and choose the one to read.*
2. The dialog's workspace title **Lines of this story** and description *The line is which version of the lorebook you are reading; Main is the original.*
3. **Read this line**; *Not read here yet. Press Read this line to read ‹line› in the workspace.*; *The line's present is ‹date›.*
4. The Extend legend *Extend ‹line›*; *Moves the line's present to ‹date›; nothing is written.* / *Starts an empty day at ‹date›.*
5. Why a date extends nothing: *‹date› is already this line's present.* · *Nothing on this line is dated yet, so it has no end to extend.* · *A fork extends only forwards: pick a date after ‹present›.* · *‹date› is already inside this line, between ‹first› and ‹present›.* · *Pick a date after ‹present›.*
6. The fallback refusal *The day could not be started.*
7. (lead) Rename and Delete as full-width rows on the chip, Delete in the error tone.
8. The prop name `opensFrom`.

## Assumptions
- Extend compares by day and writes a day: hour and minute are null.
- Main has no backward Extend when it has no dated history day, or when the rows have not loaded.
- The Extend button is disabled only while a backward write is waiting.

## Noticed, not done
- A closed `LinePickerDialog` still draws its contents (hosts mount it lazily; `lazyMount` on its Dialog would be cleaner; the session form mounts it always).
- Book settings passes no `finalFocus`.
- After Extend the date field clears, with no confirmation sentence.
- The line navigator NOMENCLATURE row still says "extending a line (nav-1d)".
- A worker left `scratchpad/fmt.ts`.
- **Not checked in a browser.**

## What nav-1e needs
Route its overlay through the dialog's `readingFor` choice by `opensFrom`; keep the `cursor` prop.

## Scope review (2026-11-20)

No objection on scope: only listed files; session forms unchanged at the default `opensFrom`; Rename/Delete keep inputs, confirmation, events and payloads, owner only, absent on main; **Read this line** not gated by `readOnly`; Extend's condition, both payloads, inline refusal and the `extendLine` rules match the brief; a double write at one date is not reachable (button waits; `rawRows` updates; the server's duplicate refusal is a sentence shown inline).

Findings (all low), sent to nav-1d-fix:
1. The dialog's dates are not asked again after a successful Extend: a new day is missing from the list and drawing until reopened; no confirmation sentence.
2. The Extend button is disabled while a backward write waits; STYLE-GUIDE §6.6 does not say so.
3. NOMENCLATURE: the *line picker* row lacks the Book settings card's words and the fallback refusal; its Purpose still says "pick the line a session reads"; the *line navigator* row still says "extending a line (nav-1d)".
4. Closing the dialog from Book settings drops focus to the page (no `finalFocus`).

★9 (lead, from the fix): after Extend, one sentence under the form: *‹line›'s present is now ‹date›.* / *Started an empty day at ‹date›.*

## nav-1d-fix (2026-11-20)

All four done; `client/lorebooks` + `sessionForms` + `conformance` green (243 files, 2857 tests, `nav-1d-fix.log`); `tsc` 0.
1. `askSpans(id)` is the one request (open, and after either Extend); a `role="status"` sentence under the form: *‹line›'s present is now ‹date›.* / *Started an empty day at ‹date›.*; it clears on a typed date, another line, or reopen. The existing forwards test now ignores the `lorebooks:lineSpans` read when asserting that `setClock` is the only write.
2. STYLE-GUIDE §6.6: the disabled-while-in-flight clause, and a clause for the status sentence.
3. NOMENCLATURE: line picker row (Purpose, UI words, "asked on open and again after each successful **Extend**"), line navigator row, §25 line.
4. `BookSettings.svelte` passes `finalFocus` to its **Open lines** button; tested.
