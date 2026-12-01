# REPORT walk 6 — 2026-11-19

Short browser re-check of `walk5-fix` on the production build, port 5244, scratch data, no model. Saved by the lead from the walker's hand-back. Stopped at about 40 minutes: 8 of 13 checks not reached (walk 7 takes them).

## Rule broken by the walker
Its first navigate went to an existing Playwright tab it had not opened: tab 1, "guest" context, showing `http://localhost:5291/`. That tab now points at `http://localhost:5244/` (stopped) and was resized to 1500×950. The permission system refused the walker's attempt to put it back. Not restored by the lead. Told to the owner.

## Failures
- **Write as does not list the cardless seat** ("Wanderer") in either theme; walk 5 saw a cardless seat listed. Setup differs (whose seat it was is not established): unconfirmed, re-check with a seat the user holds.
- Side note: the failed-save toast title "Sessions Update failed" again (WK5B).

## Passes
- Focus survives 1500 → 880 → 1500 in Sessions, Characters, Lorebooks, Settings, Admin. Close and reopen another view while narrow, then widen: the new view is Dock. Narrow, close, widen: no view. Back after a width trip: one step. Odd: at 880 the URL stayed `/characters` while the Lorebooks view was open.
- Escape: closes only the filter popover; second Escape on a view at its own address does nothing; cold `/characters` Escape does nothing; in Sessions with Edit session open Escape folds the dock (Dock) or steps Focus down then folds; with a dialog open closes only the dialog.
- Sessions edit end space: about 32px (approximate; the scroller's scrollHeight read oddly large, 22.6k).
- Write as popover opaque and readable in both themes; picking works.
- Lorebook card shows the lorebook's name.
- Console: no errors or warnings. Server: only provoked refusals.

## Not reached
Admin save rows; Auto-advance quick pick; line picker; month box; history When field; the card for a notes-only session; Add prompt save; Undated group.

## Other
- The dark mode switch does not respond to a click on its input (the control intercepts it); its label works. (Automation detail; a person clicks the control.)

Shutdown: SIGTERM, clean; port free; scratch deleted. Shots: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk6-shots/`.
