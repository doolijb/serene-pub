# REPORT nav-1g-a — a new fork on a dated lorebook always has a fork date (2026-11-20)

Supervisor's report, saved by the lead. Built; targeted tests green (165 files, 1821 passed, 2 skipped); `tsc` 0. No migration, boot pass, SDK change, setting or event; no existing row touched; undated lorebooks take the same paths as before. Not seen in a browser.

## Built
1. **One date rule.** `forkDateFor` / `ForkDate` (`state/storyTime.ts` :1132, :1101), reading candidates through a private `datedRowCandidatesOf` (:1033) shared with `storyStartOf` (unchanged). `forkAtNowOf` (:1162) loads the book's rows once and judges each line by the same rule; `sessionForkDateFor` (:1203) for a session's first write; `NEW_LINE_NEEDS_DATE_SENTENCE` (:1219).
2. **Chip fork socket** (`sockets/amendments.ts:2335-2342`), under `lockBookCalendar`: undated book as before; dated with a date → `assertDateLands`, stored; dated with none → refused, nothing inserted.
3. **First write.** `ensureSessionLine(tx, id, saidTo?)` (`lorebooks/sessionLine.ts:215`): on "asks" throws `forPeople(new StateRefusal(s), s)` (:242), forks nothing. Read-only pre-check `sessionLineRefusal` (:116); wording `sessionLineSentence` (:53). `historyDayInNotes` (`host.loreWrites.ts:590`) predicts with `sessionForkDateFor`; on "asks" the write is refused.
4. **Chip.** One wire field `BookStoryTime.forkAtNow?` (`shared/sockets/types.ts:8739`), filled by `sockets/lorebookStoryTime.ts:109`, stored in `bookTime.svelte.ts`. `BranchChip.svelte` (:110, :437, :480): on a dated book **Fork ‹line› at ‹date›**, or **Fork ‹line› at a date…** with `StoryDateField`; **Fork it** needs a name and a date; the bare button and the dateless paragraph are absent there. Opening the form at now sends one `lorebooks:storyTime` read.
5. *from ‹parent›, still following it* stays for any line with no fork date.
6. Docs: `docs/lorebook-time.md`, `docs/sessions.md` (~26, ~489); NOMENCLATURE *lorebook branch*, *line* rows, §25.

## The date rule as built
Timeline off: no date. A moment being read: that day. Otherwise the later of the line's present and the latest dated row the line reads (entry amendments not held in session notes, cast versions, cast amendments, Beginnings, presence arrivals, history entries). Nothing dated: "asks" (the chip asks the person; a session's write is refused). Today's real date is never used. A session's moment is `reading.moment` (the session's own clock, else the line's stored clock): it keeps what the session reads. (Accepted by the lead as built; `storyTime.ts:1214`.)

## Every caller of `ensureSessionLine`, and how its refusal reaches the person
- Host lore writes: pre-check before any work at `host.ts:6884, 7392, 7670, 7809` (book route only), `forPeople(HostScopeError)` → the run's halt sentence; `forkedLoreLine` (`host.loreWrites.ts:627`) is the fallback.
- `sockets/entries.ts:1102` (passes `userId`) → `entries:create:error`. `ownBook.ts:2204` Apply (passes `input.userId`) → `sessions:applyOverlay:error`. `ownBook.ts:470`: only `characters/versions.ts:2067` forks through it, with its `tx` after its checks → the run receipt's people sentence.
- `sockets/scenes.ts:1291` compile: a session that cannot be dated is skipped and logged, its scenes stay waiting; if nothing else is left to compile, the refusal is its sentence (:1591, :1749).
- `state/write.ts:455, :460` → the binding's `refused` list or `host.ts:6324`. `state/durable.ts:318` → `report.refused`. `rulesets/ties.ts:474` → the run receipt (`notedPlain`).

## Where the Story clock is reachable
Edit session → Line/Story clock, only with advanced controls on (off: *Turn on advanced controls to change them.*); the Chronicle widget where a layout has it. The owner's sentence follows `user_settings.show_advanced_controls`.

## ★ for the owner (🚧)
- Names: `forkDateFor`, `ForkDate`, `sessionForkDateFor`, `forkAtNowOf`, `BookStoryTime.forkAtNow`, `sessionLineRefusal`, `sessionLineSentence`, `NEW_LINE_NEEDS_DATE_SENTENCE`.
- Fork refusal: *This lorebook keeps a timeline, so a new line needs the date it starts. Choose a date and fork again.*
- To the owner: *“‹session›” can't start its own line: this lorebook keeps a timeline and the story has no date yet. Set the Story clock in the session's settings, then try again.* With advanced controls off: *…Turn on Show advanced controls, set the Story clock in the session's settings, then try again.*
- To anyone else, or when the reader is unknown: *…the story has no date yet. Ask ‹owner› to set its Story clock.* A session with no name reads *This session*.
- Chip: **Fork ‹line› at a date…**; legend *Fork date*; *It leaves ‹line› at ‹date›, where ‹line› stands now. Everything ‹line› holds up to that date stays shared.*; *This lorebook keeps a timeline, so the new line needs the date it leaves ‹line›. Everything ‹line› holds up to that date stays shared.*
- Compile: naming a skipped session when other scenes still compile needs a new field on the compile reply and a line in the modal: not built.

## Tests (logs in the session scratchpad)
`nav-1g-a-final.log`: 165 files, 1821 passed, 2 skipped. `nav-1g-a-w4-4.log`, `-5.log`: 37 files green. `nav-1g-a-tsc.log`. Test edits add a date to the setup or make a dateless-fork case's book undated; `host.historyWrites:441`, `host.notesMeet:418` reworded and re-dated; `host.notesMeet:566` expects `/shares everything up to/`.

## Rules broken
A worker made its `host.ts` edits with a Python script; the supervisor re-read the diff (25 lines).

## Noticed, not done
- No `saidTo` at `durable.ts:318`, `write.ts:455/460`, `ties.ts:474`, `forkedLoreLine`: an owner reaching the fallback there reads the "Ask ‹owner›" wording.
- `host.ts:5059` drops the people mark; `host.loreWrites.ts:971` re-wraps the error without it; `writeCastMember` (~7611) has no pre-check.
- `sessions.overlay.ts:274`: an automatic apply that is refused only logs `console.warn`. `scenes.ts` `recordClose` ignores the refusal.
- If `forkAtNow` arrives while the person is typing a date, the date field disappears.

## Scope review (2026-11-20): inside its files; findings → `BRIEF-nav-1g-a-fix.md`
Holds: nothing that exists changes (`storyStartOf` same answers; undated lorebooks as before); `‹owner›` is `displayName || username` as elsewhere; a guest reads only the "Ask ‹owner›" wording; `reading.moment` loses nothing the session reads; a race between the read and the fork stores the date the person saw; `forkAtNow` reaches the same readers as `presents`; the scripted `host.ts` edit is only the import and the four pre-checks.
1. **(Medium)** `writeCastMember` (`host.ts` ~7617) has no pre-check and six callers pass no reader (`write.ts:455`, `:460`, `durable.ts:318`, `ties.ts:474`, `host.loreWrites.ts:627`, via `versions.ts:2067` → `ownBook.ts:470`): the owner reads "Ask ‹their own name›…".
2. **(Medium)** `amendments.deleteBranch.int.test.ts` moved six setups (:368, :423, :713, :754, :936, :958) to undated books: existing dateless forks on a dated lorebook are no longer tested.
3. **(Low–medium)** A compile that skips a session and compiles others reports plain success (`scenes.ts:1339` `console.info` only).
4. **(Low)** `forkAtNowOf` runs on every story-time reply (`lorebookStoryTime.ts:109`) and reloads the book's rows; `storyStartOf` loads them again.
5. **(Low)** The chip can discard a typed date when `forkAtNow` arrives (`BranchChip.svelte:184`, `:437`).
Notes (older swallows with a new cause): an automatic apply refused only logs (`sessions.overlay.ts:274`; held changes stay held, retried at the next trigger); `scenes.ts:2886` `recordClose` ignores the refusal; stale comment `amendments.ts:2320`.

## nav-1g-a-fix (2026-11-20): done
1. The reader is passed at `state/write.ts:455`, `:460`, `state/durable.ts:318` (new optional `RecordOptions.userId`; `sockets/scenes.ts` scenes:create and `sockets/sessions.ts` delete pass it), through the cast-member route (`host.ts` → `castMember.ts` → `writeCastVersion` `session.saidTo` → `versions.ts` → `loreWriteTargetFor` `opts.saidTo` → `ownBook.ts:470`) and `forkedLoreLine` (`host.loreWrites.ts`). New pre-check before `writeCastMember` (book route only). `host.ts` ~5059 and `host.loreWrites.ts` ~971 keep the people mark. Left without a reader (no user exists there): `rulesets/ties.ts:474` (run paths), `scenes.ts` `recordClose` (a system close). Tests in `lorebooks/sessionLine.int.test.ts`.
2. `amendments.deleteBranch.int.test.ts`: every setup back on a dated book, dateless forks inserted directly (also the two at ~467, ~575); assertions unchanged, all pass: existing dateless forks on a dated lorebook behave as before.
3. Compile's skipped session: a skip made before the day's entry exists is forked in the entry pass once that entry dates the book, so a skip never reaches the reply. The field built for it (`Compile.Response.leftOut`) has no path that fills it: removed again by the lead's follow-up (`BRIEF-nav-1g-a-fix2.md`).
4. `storyStartOf` and `forkAtNowOf` share one load. Statements for one story-time reply (reasoned from the code, not measured): undated 0 → 0; dated with a present 5 → 5; dated with no present 10 → 5.
5. `BranchChip.svelte`: the form follows the known date only while nothing is typed. Dom test. Noticed: a month typed with no year is still "nothing typed".
6. The comment at `amendments.ts` states the rule.
- Tests: `nav-1g-a-fix-1.log` 181 files, 2045 passed, 2 failed (one the worker's own, fixed; `castMemory.dom` "another member with a Memory…", in the live cast-view lane's files), `nav-1g-a-fix-2.log` 32 passed; `tsc` 0. One `sed -i` on an import line in `host.loreWrites.ts` (rule broken; change is that line only).

## nav-1g-a-fix2 (2026-11-20): done
`Compile.Response.leftOut`, its builder in `sockets/scenes.ts`, the modal's line and its dom test are removed; the skip-then-fork behaviour and its test stay. 7 files, 65 tests green (`nav-1g-a-fix2.log`); `tsc` clean.
