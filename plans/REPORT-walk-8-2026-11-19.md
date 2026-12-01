# REPORT walk 8 — 2026-11-19

Saved by the lead from the walker's hand-back. Fresh isolated instance, port 5248, build of 08:02 (before `cp2-fix`). No model. Stopped with SIGTERM, data deleted, own tab only.

**Lead's error in the checklist:** items A1–A3 were aimed at the wrong screens. Walk 7's fixes are: the Undated group in the *line picker's list* (narrow), *Admin › Prompts › Add prompt* Save and add another, and the sentence in *Edit session* while the line loads. None of the three was re-checked here.

| Item | Result | Evidence |
|---|---|---|
| A4 one "Stands at" | PASS | once in New session, once in the line dialog |
| B Date field | PASS | Day after month; Minute after Hour; Memory fields date-only |
| C Toasts | PASS placement | desk x558–942 y64–143 over a panel tab label / lorebook title, header actions clear; phone x64–336 y64–163 below the top bar, over the panel title; **a failed Edit session save would cover the left half of the panel's Save** (x302–374, y133). Success ~3 s, error >8 s |
| D "Session not saved" | NOT CHECKED | no way found to make a session save fail through the UI |
| E Escape / Focus | PASS | Escape did nothing on a view opened by its address; Focus returned after narrowing three times; once, narrowed ~1 s after pressing Focus, it came back as Dock |
| F Memory fold | PASS with issues | see below |
| G Line delete | PASS | warns "1 character whose Memory is on it will remember as of main"; Line box showed a raw "1" until reload |
| H No present date | PASS | no crash, no 1-1-1 |
| I Sessions | PASS | Chat and Story open; turn settings in words; run-log receipt needs a model |
| J Panels | PASS | |
| K Two users | PASS | "Shared by … · read only", macro line shown, Memory greyed with no Save, no model plumbing |

## Memory fold issues
1. A refused later *Nothing before* shows the sentence inline **and** an error toast titled "Amendments Update failed"; the server logs it as `Error handling event amendments:update` with a stack (4 times).
2. "The server did not answer in time." appeared twice after saves that had applied; once a Clear on a field holding an invalid draft did not persist.
3. After a line delete the Line box shows a raw "1" until reload.
4. **Empty Memory fields show the present date, and saving the other field then stores the shown date too.**
5. "From the beginning" is the version label above the fold, not an option inside it.

## Noticed, not chased
- Dock on a Focused Sessions view opened by its address closes the view and lands on Home.
- Story session's left Cast panel (freeform rules) is blank with no sentence.
- The Lore panel lists an unnamed history entry as "Entry #30".
- The starter lorebook's Moment bar says both "Nothing is dated yet…" and "now · Wellday, 14 Mistfall, Year 412".
- The member form says "The card is a starter. Switch Use from card off…" for a user's own card, and to a read-only reader.
- Admin › Sessions "By kind" counts the Chat session as "One character".
- The admin account's Created date shows the day before.
- Admin overview shows raw ids ("core:oracle/turn-advise").
- Admin › Users › Add user: Save and add another keeps Username and Display name filled.
- First open of the session's Lore panel: blank for ~0.9 s with no sentence.
- Console: no errors.

Screenshots: `scratchpad/walk8/walk8-toast-desk-session3-crop.png`, `walk8-toast-phone.png`.
