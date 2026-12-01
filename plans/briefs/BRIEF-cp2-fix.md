# BRIEF cp2-fix — scope-review findings on cm-3 and tc-1c-fix — 2026-11-19

Two workers, one part each, no shared files. Read `plans/briefs/BRIEF-r4-common.md` first, then your part. Return the full report in your final message (you cannot save report files).

The Edit tool ONLY for changes (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No builds, no `sdk:build`, no SDK edits, no migration, no new setting, param, flag, event or user-visible word. Comments state the rule, never the history. A browser walk runs against the built app beside you: do not start or stop any server.

Tests only under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log> 2>&1"`

## Part A — Cast Memory reads (cm-3). Context: `plans/briefs/BRIEF-cm-3.md`, `plans/REPORT-cm-3-2026-11-19.md`

Owned: `src/lib/server/pipelines/runtime/bindings.outlets.ts`, `host.ts` (only the `speaker_memory` case and the host-write enter/leave), `host.read.lorebookEntries.ts`, `loreMatch.ts`, `runReads.ts`, `speakerMemory.reads.int.test.ts`, `src/lib/server/characters/guardScan.ts`, `versionsWriter.guard.test.ts`.

1. **`entries-named` with `knownToSpeaker: false`.** Today the free lore read is skipped (`bindings.outlets.ts` ~398), the node asks `speaker_memory` (~423) with no session reading (`host.ts` ~2738), so `speakerMemoryOfRun` pays `runReads.sessionReadingAndChain` and `castMemoryHeldFor`, and `entriesNamedIn` reads `sessionReadingOf` again (`loreMatch.ts` ~343). Rule to reach: a run with the timeline off pays nothing for Memory in this order; with the timeline on and no Memory anywhere it pays at most the one existence check, and the session reading is read once per run, never twice. Hand the reading `entriesNamedIn` already reads to the Memory lookup, or ask for the Memory after it, whichever is the smaller change. Add tests beside the existing one (~725–747): `knownToSpeaker: false` with the timeline on, and off, pinning statement counts with `utils/statementProfile.ts`.
2. **Memo and host writes.** The `speaker-memory:` and `memory-held:` entries in `lorebookReads` must be dropped when a host write starts and ends, exactly as `runReads.ts:85–90` and `host.ts:878–885` do for the reading and the cast, so a `host.commit` mid-run (a scene closed, the present date moved) never leaves a stale reading or lived days. Test: a run that reads with a Memory, commits a write that moves the session's reading, reads again and sees the new one.
3. **Guard claim.** `guardScan.ts` (~419–420) is said to catch methods and accessors inside `.set({...})`. Add one positive control for each in `versionsWriter.guard.test.ts`.
4. Leave the receipt condition as built (logged whenever a graph read was read at *Remembers as of*); do not change it.

Done: `tsc` 0 (command in the common brief); green under the lock: `src/lib/server/pipelines/runtime/speakerMemory.reads.int.test.ts`, `src/lib/server/characters`, `src/lib/server/pipelines/runtime/loreMatch*.test.ts` if present, `src/lib/server/pipelines/runtime/host.read*.test.ts`. The four statement baselines must not move (Chat 462+309; Story 991+3 / 680+307; Lair 1320+171 / 1405+82; lean 317+10): run the test files that pin them (find them with `grep -rln "462" src/lib/server/pipelines --include=*.test.ts | head`) and report the numbers.

## Part B — stored-data pass (tc-1c-fix). Context: `plans/briefs/BRIEF-tc-1c-fix.md`, `plans/REPORT-tc-1c-fix-2026-11-19.md`

Owned: `src/lib/server/pipelines/boot/turnControlsPass.ts`, `turnControlsPass.int.test.ts`, the tc-1c line of `NOMENCLATURE.md` §25.

1. **What "left" means for a session.** A session added to `left.sessions` because only its own Auto-advance string cannot be converted (~751) still has its column written, its known rebinds removed and its value rows moved (`sessionWriteOf` ~862); only the string stays. The behaviour is right and stays. Make the words true: the `left.sessions` doc (~80), the header (~17–18), test 26's title (~1101) and the §25 tc-1c line say that such a session keeps its Auto-advance string and is listed, while a session whose reading cannot be kept is left exactly as it was. No code path changes.
2. **The real case, tested.** Add a pass fixture: a Chat (or Guide) session with its own old `autoAdvance: 'round'` under a genre that pins `next` (where `autoAdvanceInNewShape` returns null), plus one known rebind. Assert: it is listed in `left.sessions`; exactly what was written (column, rebind rows, value rows) and that the string is unchanged; its reading before equals its reading after; a second pass writes nothing.
3. **Cost of a left session, measured.** With `utils/statementProfile.ts`, as test 19 does for the clean case: pin the exact statements one left session costs per boot (that fixture alone), and put the number in the pass's header where the cost is stated.

Done: `tsc` 0; green under the lock: `src/lib/server/pipelines/boot/turnControlsPass.int.test.ts`, `src/lib/server/sessions/turnControlsMapping.test.ts`, `src/lib/shared/conformance`.

## Report (each part, under 250 words)
What changed, files, test totals with the log path, the measured numbers, assumptions, anything noticed and not done.
