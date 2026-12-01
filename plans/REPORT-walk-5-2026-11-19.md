# REPORT walk 5 — 2026-11-19

Browser walk by a subagent on the production build (packages step applied), port 5243, scratch data, no model. Saved by the lead from its hand-back. Screenshots, console log and server log copy: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk5-shots/` (58 files; scratch).

Setup: lorebook Riverlands, timeline on, dated history; forks Ford 1 Apr, Harvest 1 Aug, Drift at now, Flood from Ford 20 May; Story session reading it; advanced controls on; numeric calendar, later "Twelve months, 365 days".

## A. Line navigator
- **A8 FAIL.** "A date needs a year." shows once. But Enter in an empty Year closes the picker (focus back on the trigger, nothing changed); Enter with a valid year acts as Use this date. After Cancel, reopening shows Year empty although the stored clock is 1200.
- **A6 FAIL.** No "Undated" group anywhere. A timeline lorebook with nothing dated plus a fork at now lists the fork under Main; Drift is also under Main. An undated history entry cannot be made ("A history entry needs a year."). That book's picker says "Nothing on this line is dated yet, and no clock is set on it." beside "Stands at Thursday, 19 November, 2026."
- A1 PASS: opens at zoom 1.0 (ruler 11px, labels 14px); Fit returns 1.0. Zoom-out button still reaches 0.58.
- A2 PASS: every fork starts at its fork row. A branch history entry before its fork is refused with a sentence. A branch world-lore entry beginning before the fork is accepted and shows nowhere (only history points are drawn).
- A3 PASS: no label truncated.
- A4 PASS: all ≥ 3:1. Dark: rails 4.8–10.18, fork edges 4.8, minimap 5.26–14.73. Light: rails 3.19–4.76, fork edges 4.76, minimap 3.75–6.06.
- A5 PASS with notes: 880 no toggle; after a trip to 880 the view resets to the list at 1600; at 1000 the minimap covers the Drift label.
- A7 PASS: pending pick and Scenario text survive 1200→1000→1200 and 1200→880→1200; an open picker keeps its selection across 1600→1000→880.

## B. Split panel
Sessions edit, Characters, Lorebook entry, Settings › Data, Admin › Connections, Admin › Prompt page at 1500, 880, 400: detail opens, scrolls to its bottom, no horizontal overflow, content and unsaved edits survive the 900px switch.
- **FAIL: Focus becomes Dock.** After 1500→880→1500 the Focus view returns as the 400px Dock with an empty main area, in every section.
- **FAIL: Escape.** Nothing in Sessions edit; in Characters (also with its filter popover open) it closes the whole view and goes to `/` (Get started wizard).
- Sessions edit at 1500: last card flush with the pane bottom; the 16px end space does not show.

## C. Date field — PASS
Go to date at 1500×950 with a history entry open: month box 160px with its text, buttons on the same row. "No month" hides Day and Hour in Go to date, the story clock editor and a version's date. Error once.
- Notes: Month label sits 10px lower and its box is 34px tall against 44px. A history entry's own When fields are still three number boxes (month "6") under the declared calendar.

## D. Session settings — PASS
Runs row appears in 6 ms, hides in 5 ms. Five quick clicks settle and persist. Number and enum while a save is in flight: usable, last value persists.
- **Race reproduced:** a pick about 80 ms after switching on shows, then reverts to the stored value with "That is not a setting this session offers you here. Nothing was saved." under the field. At 353 ms it is kept.

## E. Admin › Prompts — FAIL
On the **Add prompt** page, Save and continue editing: toast "Added Walk Prompt One", then a dialog "You have unsaved changes / If you go on, they are lost. Stay keeps you here with them." (Stay, Discard); the save row shows "Unsaved changes"; URL stays `/admin/prompts/new`, Name emptied, Start from kept. Same with Pipeline untouched or set. Discard goes to `/admin/prompts/65`. The edit page shows no such message.

## F. Provided cast member — PASS
"Comes with the pub" once on the member page; no macro line; no delete; Copy to my characters present. Own lorebook member: macro line and delete present. Shared-not-owned: not testable with one user.

## G.
- **Write as list FAIL.** Lists the two characters and the seat with no card, but the popover's background is transparent: rows paint over the banner and the composer placeholder and cannot be read.
- Starter character card page: not reached; none exists as a listed card (a provided card is a hidden carrier).

## H. Console and server
Browser: 0 errors, 8 warnings (svelte-put shortcut kind), 6 password-field notices. Server: only provoked refusals and Node's `--localstorage-file` warning.

## Other
- Session detail's Lorebook card shows no lorebook name.
- Toasts cover the composer's character and Actions chips ("Session started", "Sessions Update failed").
- Admin › Prompt edit page at 1500×950: sticky save row hangs 9px below the viewport until scrolled to the end.

Shutdown: SIGTERM, clean; port free; scratch deleted.

## Open after this walk
Fix lane `walk5-fix`: A8, A6 (rule and the contradicting sentence), A5 notes, B (Focus→Dock, Escape, end space), C notes, D race, E, Write as popover, the three "Other" items. Dropped: the starter character card page check (no such page exists). Still owed: a shared-not-owned lorebook member page (needs two users).
