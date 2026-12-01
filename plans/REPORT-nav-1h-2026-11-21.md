# REPORT nav-1h — NV10 and NV12 (NV11 held on NV13) — 2026-11-21

One worker; report saved by the lead. Not seen in a browser: a walk of a dateless main with dated forks (navigator, picker, Undated list) is owed.

## NV12 — a line with no dates of its own is placed from its forks
`src/lib/shared/lorebooks/lineColumns.ts` (header rules ~18–24; helper `depthOf`; the placement block before "The nearest placed line up each branch's parent chain"). Rule: a line with no dates of its own that has dated descendants is placed; it spans the earliest to the latest fork date among its nearest dated descendants, reached through dateless children (a dated descendant counts at its fork date, or at its start when it has none); it has no present, no points and no fork date; it leaves `undated`; a fork anchors to it as to any placed line. A line with no dates and no dated descendant stays in `undated`.
Tests `lineColumns.test.ts` 25/25 (three tests that asserted the old rule replaced): dateless main + one fork at year 2 → main 2..2, column 0; forks at 5, 2, 9 → main 2..9; dateless main, dateless fork 1, fork 2 at 7 → both 7..7, nothing undated; a dateless fork with no descendants stays undated; empty lorebook and a line with its own dates unchanged. Consumers' folders (`shared/lorebooks`, `client/lorebooks`) pass.

## NV10 — forks on a provided lorebook are dated like any other
No code change. New `src/lib/server/lorebooks/forkDatesPass.provided.int.test.ts` (2 tests): a dateless fork on a plugin-provided lorebook is dated by the boot pass; the provided rows are equal before and after; a re-sync of the same version changes nothing; a second boot dates nothing. A newer provided version whose calendar the fork's date does not fit: the calendar is left out, the lorebook stays free-form, the fork keeps its date (by design, no defect). `docs/lorebook-time.md` one sentence; NOMENCLATURE §25.

## Open
NV11 (dating a fork left undated) waits on NV13.
