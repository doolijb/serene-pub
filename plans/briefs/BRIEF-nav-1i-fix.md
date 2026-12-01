# BRIEF nav-1i-fix — scope review findings on nav-1i — 2026-11-23

One `lane-worker`. Launch only AFTER pg-4b has landed (pg-4b runs alone). Read `plans/briefs/BRIEF-nav-1i.md`, `plans/REPORT-nav-1i-2026-11-23.md`, `plans/briefs/BRIEF-r4-common.md` first. Edit-tool edits only; tests under the lock; `tsc`. Return the report in your final message.

Files: `src/lib/server/lorebooks/forkDatesPass.ts` and its two int tests; `src/lib/server/state/storyTime.ts` (ONLY to export `placeableDate`, ~1145–1154, no other change); `src/lib/shared/sockets/types.ts` (ONLY the `forksDated` doc comment ~9131–9134); `docs/lorebook-time.md`; `NOMENCLATURE.md` (the *fork dates pass* row and the nav-1i §25 line). NOT `TimelineCard.svelte` or its test: the card's sentence is with the owner.

1. **E uses rule (a)'s normalisation.** `storableDay` (`forkDatesPass.ts` ~76–85) drops a month or day below 1 and a day with no month; rule (a)'s `placeableDate` keeps them normalised (month 0 → no month; a day with no month → month 1). Build E from `placeableDate` (export it) so the fork's date is strictly earlier than EVERY own row under `compareDates` (today a fork holding (5,3,0) and (5,3,10) gets (5,3,9), after its own (5,3,0) row). Flip the test at `forkDatesPass.int.test.ts` ~602–614 (an own row `{year:5, month:0}` now dates the fork at year 4) and add the (5,3,0)+(5,3,10) case.
2. **No false sentence.** A fork left because its own dated rows could not be used (off the calendar, out of range) is counted with `blocked`, whose log sentence is true for it; "left (nothing on them is dated yet)" must only count forks that truly hold nothing dated on themselves or the line they left. Update the test at ~630–644 accordingly. Update the `forksDated` doc comment in `types.ts` so it is true for rule (b) too.
3. **Docs** (`docs/lorebook-time.md` ~262): "…at the next start after something dated is written on it or on the line it left, unless such a date cannot be stored."; do not call month-0 rows unstorable.
4. **NOMENCLATURE:** the row and the nav-1i §25 line name the return shape `{ dated, left, blocked, own? }`.
5. Test title at `forkDatesPass.boot.int.test.ts` ~242 states the rule ("…and the pass throws; the next start retries"). Fix the indentation at `forkDatesPass.ts` ~288–292 by hand (no `prettier --write`). `forkDatesPass.ts` ~106: year −2147483648 is storable; do not leave it.

Report: per item file:line; test counts; anything not done and why.
