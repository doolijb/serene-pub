# REPORT walk 7 — 2026-11-19

The checks walk 6 did not reach, on the production build, port 5245, scratch data, no model. Saved by the lead from the walker's hand-back. All 10 reached. The walker worked only in its own tab.

**Setup note.** `build/` held 174 migrations while the repo's `drizzle/` had 175 (lane cm-1 generated `0174_character_versions_memory` meanwhile); a build started from the repo root raises StaleBuildError on every request because it reads `./drizzle` relative to its start directory. The walker started the same `build/index.js` from a scratch copy of `drizzle/` without 0174. No repo file changed. **For future walks: start the instance from a directory holding the `drizzle/` the build was made with, or rebuild first.**

## Failures
- **Undated group: drawing only.** The wide drawing shows "Undated — Nothing on these lines is dated, so the drawing has no place for them. Main, Mirror"; the list shows Main with Mirror under it and no Undated group. (Known: plan line 51 says "listed"; not built in the list.)
- **Notes-only session: no Lorebook card at all** on the session detail. Edit › Settings says "This session's lorebook is its own notes…". Lead: not treated as a defect (session notes are never listed as a lorebook); left.

## Passes
- **Auto-advance quick pick:** 5 tries, 29–68 ms between switching on and picking Whole round: kept every time, no message, persisted after reload.
- **Line picker:** Enter in an empty Year stays open with the sentence once; Enter with a valid year uses it; Cancel then reopen shows the stored year; no "Stands at…" hint with no clock; drawing returns after 1600 → 880 → 1600; at 1000 wide nothing under the minimap, opened and after Fit.
- **History editor:** shared date field with month names; existing date opens; emptied Year blocks Save with the sentence; changed date persists. No end date in the editor.
- **Month alignment:** 44px = 44px, label tops equal, in Go to date, the story clock editor and the history editor.
- **Add prompt › Save and continue editing:** lands on the new prompt's page, saved name, no dialog, no "Unsaved changes".
- **Admin save rows:** fully in the viewport at top, middle, bottom on four pages at two heights; gap under the row 15px (39px at the bottom; Session preset 25 / 49px).
- **Write as:** lists both personas and a cardless seat the user holds (made through Edit session › Participants › Name a new seat). Walk 6's miss was its setup.
- Console: 0 errors, 8 warnings (the drawing library's shortcut warning when the line picker opens). Server: no errors; one line "scripts evaluation worker failed — falling back to in-process evaluation".

## Other
- **Save and add another** with a Pipeline chosen leaves the Add page with "Unsaved changes" shown (Name empty, Pipeline and Start from kept); leaving raises the browser's leave-page prompt.
- Edit session showed "Nothing on this line is dated yet, and no clock is set on it." for about a second while loading, then the right sentence.
- After the clock was set, the picker showed two "Stands at" sentences at once: the line's present (1205) and the clock (1204).
- Start session on an undated timeline lorebook says "The story begins today, Thursday, 19 November, 2026" above a line block saying "Follows the line's present / Nothing on this line is dated yet". Both true; reads oddly. Left.
- "scripts evaluation worker failed — falling back to in-process evaluation": not looked into.

Shutdown: SIGTERM, clean; port free; scratch deleted.

## Open
Small lane `walk7-fix`: Undated group in the list; Save and add another baseline; the loading flash; one "Stands at" sentence. To look at: the scripts evaluation worker line.
