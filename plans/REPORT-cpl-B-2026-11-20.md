# REPORT cpl-B — `turnSeatChanges` removed; `forms.modelAnswers` untouched (Phase 3.7, CP7) (2026-11-20)

Supervisor's report, saved by the lead. SDK and app parts done. `sdk:build` exit 0; `sdk:test` 5011 of 5015, the three standing failures; app 26 files, 198 tests green; `tsc` 0.

## The proof
Nothing declares `turnSeatChanges` with any value: both repos and the four showcase plugin repos (read-only) were grepped; the only hits were the flag's own sites, tests and docs. Dungeon Crawler's `seatChanges` and the host's `SeatChange` are different things, untouched.

## There is no seat-change cadence
The brief's "cadence" is the `turnSeatChanges` field on `RoutineCause` (`sdk:cadences.ts`) and on the `turn-ended` payload (`SessionChangePayload`). The core cadences are eleven ids (`cadences.ts` 593–752); no event id goes with the flag. So no stored routine or registration can sit on a removed cadence; no "never fires" sentence was needed.

## Removed
- SDK: `descriptors.ts` ~1059–1067 (`SessionShape.turnSeatChanges`); `genres.ts` ~1211–1213 (the non-boolean refusal); `events.ts` ~1500 (the payload field), ~1514–1534 (`TurnSeatChange`); `cadences.ts` 62, ~1496 (the `RoutineCause` field); `INTEGRATING.md` (~1443 paragraph; ~1621 bullet reads only "A bench or bring-back is a `cast-changed` event"; ~2016 trace cell); `guides/genres-presets-and-routines.md` ("A pass over the seats that changed").
- App: `routines/moments.ts` (`sessionReadsSeatChanges`, `seatChangesOfTurn`, the `noteLineLanded` branch); `evaluate.ts` ~216–218 and its test; `seatChangesOfTurn.int.test.ts` deleted; `docs/pipelines.md` ~61; NOMENCLATURE session moments row, a §23 row, a §25 line.

## A leftover key
`genre()` and the stored-row reader pass it through; nothing reads it. `genreWarnings` warns at install (`plugins/install.ts:845`), reload (`sockets/plugins.ts:673`) and in `validate`; never refuses. ★ Warning: ``genre '‹id›': `turnSeatChanges` has no effect and can be removed.`` A key with value `false` warns too.

## Stored data
A genre shape is stored in `pipeline_spec_versions.genre`; no migration, no rewrite. `routines/leftoverSeatChangesKey.int.test.ts`: the row loads with the key intact; `turn-ended` sends the same keys as for a genre without the flag; two boots give identical `{id, genre}` snapshots. `sdk-tests/genreSeatChanges.test.ts` rewritten: with `true`, `false`, `'yes'` or a raw declaration the genre builds and warns exactly once.

## Hashes
None moved (`specHashes.test.ts`, `registryHashes.test.ts` pass).

## Tests (logs in the session scratchpad)
`cpl-B-sdkbuild.log`, `cpl-B-sdktest.log`, `cpl-B-final.log` (26 files, 198 tests), `cpl-B-w2-2.log`, `cpl-B-w2-tsc.log`. Not run: `pipelines/runtime` and `pipelines/boot` whole (left to the grouped run).

## Noticed, not done
- `messages/sessionChanges.ts`: `latestLandingId`, `latestChangeIdAtOrBefore`, `seatEventRowsBetween` / `SeatEventRow` have no caller left (queued into cpl-C).
- `genreWarnings`' JSDoc does not mention its autoAdvance warnings. INTEGRATING's "Core's ten cadences" (~2016) counts eleven ids in code.

## Scope review (2026-11-20): no objection on scope
`forms.modelAnswers` untouched; the removed names have no other user (both repos, the four plugin repos, the SDK's other packages, the public-surface golden); the removals stay within the GO; `turn-ended`'s keys are unchanged for a genre without the flag; a leftover key passes, warns once, is never refused. Two bookkeeping notes, handed to cpl-C: NOMENCLATURE's session moments row (197) lost `turnLineWhere`, which is still live (`routines/moments.ts:104`), and §23 does not retire the four callerless helpers in `messages/sessionChanges.ts`; §23 retires `TurnSeatChangeRead`, which had no code site. The generated docs (gitignored) are refreshed by the next build.
