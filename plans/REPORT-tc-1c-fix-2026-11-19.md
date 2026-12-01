# REPORT tc-1c-fix — 2026-11-19

Saved by the lead from the worker's hand-back. Brief `plans/briefs/BRIEF-tc-1c-fix.md`. **Tests unverified at hand-back** (see below).

1. `registrySync.ts`: `projectedPresetSettings` is gone; `settingsWithoutHonorMode` is back under its old name and body; a plugin preset's Auto-advance is projected as declared. §25 corrected.
2. `turnControlsPass.ts`: session writes are `sessionWriteOf`, `runSessionWrite`, `countSessionWrite`; each converted preset's transaction also runs the writes of its sessions when that preset's proposal was accepted; other sessions keep their own transactions.
3. The two lost cases are back as tests 24 and 25.
4. A session whose own string cannot be converted is added to `left.sessions` (test 26). Per-boot cost of a left session unchanged: one `effectiveRegistrations` call, about 5 selects, plus the pass's shared reads. Not made fixed.
5. `TURN_CONTROLS_NOTE_EVENT`'s comment says the value is the version the data came from; `OLD_TURN_MODE_FIELD` added to §25.

New tests: 27 (a plugin preset with unlocked `round` projected through `syncPluginPresets`, a session with its own `autoAdvanceRuns: 'next'` reads `round` before and after two sync+pass rounds); 28 (a trigger makes the session update fail: the pass must reject and leave the preset unchanged; with the trigger dropped a rerun converts both).

Assumptions the worker flagged: test 28 assumes the compensating session write sets the column to `ROUND`; test 27 assumes `syncPluginPresets` projects a bare manifest preset.

## Test state
- The lead's stray whole-suite run (2026-11-19, stopped) showed **test 28 failing** while this lane was mid-edit.
- The worker's own queued run of `turnControlsPass.int.test.ts` failed in setup, all 32 skipped: lane cm-3 was mid-change (the app read `speakerMemory` on the two relationship queries before the SDK was rebuilt; `bindingCompat.ts:134`). Not this lane's.
- **Lead's run after cm-3 rebuilt the SDK:** `src/lib/server/pipelines/boot`, `sessions/turnControlsMapping.test.ts`, `src/lib/server/attic`, `src/lib/shared/conformance`, `testDbTemplate.int.test.ts`: 69 files, 577 passed; the only failures are the two standing ones in `paramsSlotWiring.test.ts`. Test 28 passes.
- **Full run 24 (2026-11-19):** `tsc` 0; 2726 files, 28660 passed; the five standing failing files plus one new: `sockets/sessions.actions.int.test.ts` "runSpec is built with the socket's io". Cause: the test counted status relays of every session, and an earlier test's deferred event work (now one run longer per event, the turn-order ask) was still running. Every relay of the session under test carried the socket. The lead made the test judge only its own session's relays; 43 of 43 pass.

Leftover: `turnControlsPass.fmt.ts`, `turnControlsMapping.fmt.ts` in the scratchpad (not in the repo).
