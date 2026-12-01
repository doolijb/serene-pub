# REPORT cp2-fix — 2026-11-19

Saved by the lead from two workers' hand-backs. Brief `plans/briefs/BRIEF-cp2-fix.md`. Source: the scope reviews of cm-3 and tc-1c-fix.

## Part A — Cast Memory reads
Files: `pipelines/runtime/bindings.outlets.ts`, `host.ts`, `loreMatch.ts`, `speakerMemory.reads.int.test.ts`, `characters/versionsWriter.guard.test.ts`.

1. **`entries-named`, `knownToSpeaker: false`.** The Memory ask (`speaker_memory` with the internal query key `withSessionReading: true`) returns the session reading it read; `entriesNamedIn` takes it as `opts.sessionReading` and does not read it again. Handed over only when a speaker ref exists and the param is not false. Pinned: timeline on, no Memory 9 statements (param off 8, plus the one existence check); timeline off 5, same as param off. The `knownToSpeaker: true` case is now "on is off minus 1" (the same hand-off removes a second reading read).
2. **Memo and host writes.** `enterHostWrite` / `leaveHostWrite` drop the `speaker-memory:` and `memory-held:` keys of `lorebookReads` when the in-flight count goes 0→1 and back to 0. Test: read with a Memory, commit `advance-story-clock`, read again, new reading.
3. **Guard.** Positive controls for a getter and a method inside `.set({...})`.
4. Receipt condition unchanged (logged whenever a graph read was read at *Remembers as of*). Open with the owner.

Tests: `tsc` 0; 29 files, 333 passed (`scratchpad/cp2a-3.log`). Baselines held where pinned: Chat 462+309, lean 317+10, Story 680+307, Lair 1405+82. No pin found for Story 991+3 or Lair 1320+171: not re-measured in this lane.

## Part B — stored-data pass
Files: `pipelines/boot/turnControlsPass.ts`, its int test, NOMENCLATURE §25 (tc-1c line).

1. Words: a session whose reading cannot be kept is left exactly as it was; a session whose only unconvertible part is its own Auto-advance string is converted in all else, keeps the string, and is listed. No code path changed.
2. Test 29 (own fresh database): Chat session, `autoAdvance: 'round'`, one known rebind, one old-key value row. Listed; rebind deleted; value row moved (one delete, one insert); column stays null; `genre_fields` untouched; string stays; reading equal before and after; second pass writes nothing.
3. Cost of one left session: 14 statements on the converting boot (11 reads, 1 insert, 2 deletes); 11 reads on every later boot. Pinned in test 29, stated in the header.

Tests: `tsc` 0; 7 files, 105 passed (`scratchpad/cp2b-4.log`).

## Open
- Owner: receipt on relationship reads whenever read as Memory, or only when a tie was cut.
- A left session costs 11 reads per boot until TCP1 is ruled.
- `prettier --check` warns on the two pass files (not checked whether it predates this lane).
- Story 991+3 / Lair 1320+171 have no pinning test.
