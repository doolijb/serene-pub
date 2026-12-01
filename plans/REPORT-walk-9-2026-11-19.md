# REPORT walk 9 — 2026-11-19

Saved by the lead from the walker's hand-back. Fresh isolated instance, port 5249, build after `cp2-fix` and `walk8-fix`. No model. Stopped with SIGTERM, data deleted, own tab only.

All PASS: (1) empty Memory fields are empty, on *From the beginning* and a later version; (2) setting one field leaves the other empty across reloads; (3) six saves/clears settled in 42–86 ms, no timeout sentence; (4) Clear on an invalid draft in a stored field empties it and holds; (5) a later *Nothing before* is refused with one sentence, no toast, nothing saved, no server error line; (6) after deleting a line holding a Memory the Line box reads "main" without a reload; (7) no fold without a timeline; (8) the line picker's list at 400px shows an **Undated** heading; (9) Add prompt › Save and add another keeps the choices, empties Name, no "Unsaved changes", leave prompt only after typing; (10) Edit session never showed the wrong sentence while loading (three slowed reloads; Edit session is not in the address, so it was reopened each time). Console and server log: no errors.

## Noticed, not done
- After "Save as a new version…" dated before the present, the Memory fold says "This version is not the one in force at the story's present; its Memory applies when it is." until a reload.
- An empty field holding a bad draft (a month with no year) has no Clear, and Save stays disabled for both fields until the draft is undone by hand.
- In "Save as a new version" the Month list did not open from its button under automation (typing and Enter worked); may be a tool quirk.
