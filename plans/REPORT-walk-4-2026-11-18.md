# REPORT walk 4 — 2026-11-18

Browser walk by a subagent; saved by the lead from its hand-back. Current build on port 5241, released pr-8 on port 5242, each on its own scratch data. No model attached. Real scrollbars take 15px in this browser. Screenshots: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-shots/` (51 files; scratch, not durable).

## A. Sideways shake (pr-8 report)

**Not reproduced on pr-8. The diagnosis behind shake-1/2 is unconfirmed.**

- Setup on both: Story session, 2 characters with avatars; left column Cast/Scenario stats, Scene Portraits, Last character, Stats ("Faces"), Album, all Fit.
- Tried on pr-8: three priority setups; full sweeps at 1920, 1536, 1366 wide; 1920 down to 700 high; 1180–1300 wide at 650 high; narrow layout with Left zone shown; 1920 with the 400px Sessions dock open; sampled inner scrollers, widget boxes and `.layout-center`.
- pr-8: no widget box alternated at any size. Only one-off settles after a resize (1279 wide when sides tuck away; 1536×860 after the jump from 1920).
- Why it did not trigger here: squeezed portrait widgets shrink to fit, so no content overflows and no scrollbar appears; Scene Portraits scrolls in its own inner list; Album stays empty without a model.
- Current build: stable at 604 sizes. Squeezed boxes always show their scrollbar, full-height boxes hide it.
- Not tested: Windows 10, 17px scrollbars, fractional display scaling, a maximized (not fullscreen) native window, widgets with overflowing content (a filled Album, long stats).

Phone 400×800, current build: passed (page does not scroll; messages, session settings, notes list and sessions list scroll).

## B. Line picker and drawing

Passed: fork placement among parent's dated points; "Not in use yet…"; Follow the line's present; Use this date; Cancel keeps the form and returns focus; date field (month select with "No month", Day after month, Minute after hour); slider snaps to dated points; keyboard (Tab, arrows, ArrowRight expands, Enter picks, Escape closes); lorebook with no timeline shows Pick a line and no drawing; fork edges leave the parent at the fork date; no overlaps; ruler with month names; zoom, pan, Fit; list and drawing selection in step.

Note: the button needs "Show advanced controls".

Failures:
1. Narrowing 1200 → 1000 wide switches to the sheet layout, closes the picker, discards the unsaved choice.
2. Drawing opens at about 0.49 zoom at 1600×1000: ruler and labels about 6px.
3. Harvest label clipped to "Har…" beside its "In use" chip, with empty space next to it.
4. Flood and Harvest draw their present dot (a date shared with the parent) above their fork rows: the line is drawn from before it leaves its parent.
5. Light mode very faint: pale blue fork lines on near-white.
6. At 880 wide **Show the drawing** is offered; pressing it flips the label and still shows the list.
7. No "Undated" group anywhere: a timeline book with nothing dated plus a fork lists the fork under Main.
8. Minor: Hour stays visible with "No month".

Drawing gives way to the list between 1025 and 1000 wide; at 400 wide no toggle, list fine.

## C. Date field and leap rows

Passed: story clock editor; Go to date error; leap rows (rule sentence, Remove on last row only, Add an exception with 1–2 rows, Add a leap day when none, "This must be a multiple of 4."); calendar editor open and cancel leaves Save disabled.

Failures:
1. Go to date at 1500×950 with a history entry open: fields stack, month select 43px wide with no text, Day input under the Go and Cancel buttons. Correct from Book settings.
2. "A date needs a year." shown twice (inline and under the Go row).
3. No Add an exception at three rows (assumed by design, N2C limit).

## D. Other

- Auto-advance: on/off control; Auto-advance runs shows only while on. Label and row update 0.2–2.7 s after the click; quick clicks leave them out of step until they catch up.
- Turn order: no control in Edit session (expected: tc-1g not built).
- Write as list: not reached.
- Admin › Prompts: Pipeline picker present. **Save and continue editing** saves, then shows "You have unsaved changes". Every "By pipeline" filter count reads 25.
- Starter character as a card page: not reached (no starter characters listed). A provided cast member's page is read-only with **Copy to my characters**, but shows `{{char:1}}` under the name, an Edits button and a delete icon; only the lorebook banner carries the "comes with the pub" line.

## Console and shutdown

No browser errors; 27 warnings (svelte-put shortcut warnings, one `derived_inert`). Server log: only the expected "No model is set for Reply". Both instances stopped with SIGTERM and logged a clean shutdown; ports free; `walk4` scratch deleted.

## Open after this walk

- Shake: unconfirmed; needs the reporter's setup or a Windows check.
- B1–B8, C1–C2, D Auto-advance lag, Prompts save state and counts, provided card page: fix lane `walk4-fix`.
- Owed walks: Write as list; starter character card page; Turn order control (after tc-1g).
