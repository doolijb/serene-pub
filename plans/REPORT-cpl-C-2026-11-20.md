# REPORT cpl-C — Phase 3.1: turns and rounds per story channel, the by-name round read, Back per channel (2026-11-20)

Supervisor's report, saved by the lead. Built. On every shipped genre the replay fixture matches byte for byte, statement counts included. `tsc` 0. `sdk:test` 5015 of 5019, the three standing failures.

## Built (paths under `src/lib/server/` unless marked)
1. New `channels/storyChannels.ts`: `storyChannelsOf:22`, `isStoryLane:32`, `storyLanesOfGenre:37` (reads the SDK registry: no statement), `storyLanesOfSession:42`, `MAIN_STORY_LANE`. Test: shipped genres return `['main']`; the fixture shape `['main','side']`.
2. `routines/moments.ts`: `sessionCoreOf:139` (turn order, tally, genre id in one select); `seatedOf:162` (`main` and non-story lanes as before; another story lane seats only the entries naming it); `noteLineLanded:327` (a stored lane with no `round` that is a story lane starts a fresh round, :357); `replayStoryLane(…, lane = main):189`.
3. `routines/turnTally.ts`: `STORY_LANE` removed; `publishedTurns` output unchanged; new `publishedRounds:204`.
4. `routines/evaluate.ts:509`: `MAIN_STORY_LANE`; core cadences count `main` only.
5. `entities/publishedValues.ts:120,187`: `session.rounds`, read in the same statement as before.
6. SDK: `sdk/src/conditions.ts:577,698` `s.rounds(channel)` (path `session.rounds.<canonical slug>`); `genres.ts:1100` `genreWarnings` warns when a genre's default registration reads a channel that is not a story channel; tests `sdk-tests/conditions.test.ts`, new `genreRoundsWarning.test.ts`; `INTEGRATING.md`, `guides/genres-presets-and-routines.md`.
7. `sessions/turnPlan.ts:395`: a pass writes to the passed entry's lane when it is a story lane.
8. Back: `sessions/rewind.ts` (`turnUnitReads` with a shared `genre`, `storyLanes:374`, per-lane `replay`; `buildTurnUnit` takes the requested lane :399; Regenerate always `main`; `rewindTurn` takes `channel?` :746 and re-tallies only the unit's lane :822; `retallyStoryLane(…, lane):968`); `sockets/sessions.turns.ts` passes `channel` to Back only; `shared/sockets/types.ts` `RewindTurn.Params.channel?`; `shared/sessions/rewind.ts` `RewindChannelState:71`, `rewindStateWith(…, channel?):157`; client `requests/rewindTurn.ts` sends `channel` only when it is not `main`; the page passes the composer's channel.
9. `rewind.channels` is sent only when the genre has more than one story channel.
10. `messages/sessionChanges.ts`: the four callerless helpers removed.
- NOMENCLATURE: session moments row (`turnLineWhere` back; rounds per story lane); new §9 row **story channel · story lane**; rewound turn row (CP4); §23 the four helpers (`TurnSeatChangeRead` stays: it had a code site); §25 a cpl-C line and the owed `meta.setAside` line. Docs: one sentence each in `docs/pipelines.md`, `docs/sessions.md`.

## Replay fixture (recorded before any edit)
`routines/storyLaneReplay.int.test.ts` + `routines/fixtures/storyLaneReplay.json`: Story · Living, 4 turns (model calls asked, turn-ended and round-ended payloads, routine-run spec slugs, `turn_tally`, statement counts per turn); Story Back and Forward (state, unit ids, tally after each); one line on a non-story lane; Chat, 3 turns with Back and Forward; two boots leave `turn_tally` byte-equal. Passed unchanged after each worker and in the final run. Statements per turn, before = after: Story 2145 / 2708 / 2501 / 2645; Chat 1126 / 1138 / 1138; the non-story line 13.

## Found, report only
- **Round tick:** `core:spec/round-tick` is an event registration on `round-ended` with no lane condition (`cat:genres/defaults.ts:131`): in a genre with two story channels it would move the clock on every story lane's round end.
- **A clock move taken back when it is not the newest:** `revertClockMovesAnchoredTo` steps the clock back by each move's own step; a newer move on another lane stays in force and is never refused (unless the calendar cannot place the step).
- **Anchoring:** `recordClockMove` anchors to the session's newest message, whatever channel: a tick landing after another lane's newer line anchors there, and Back on its own lane will not take it.

## ★ (built as proposed, 🚧)
- `session.rounds` and `s.rounds(channel)`.
- Refusal: *s.rounds(channel): name a channel by its slug — 'main', or one the genre declares with lore: 'story'*.
- Warning: *genre '‹id›': registration '‹key›' reads the round of '‹name›', which is not one of this genre's story channels (‹list›) — it reads as absent, so the condition is false. Name a story channel, or declare '‹name›' with lore: 'story'.*
- App-only: the socket's `channel`, `rewind.channels`, `RewindChannelState`, `TurnUnit.lane`.
- Forward stays one stack per session; a new line on any channel discards it (unchanged; for the owner).
- `meta.setAside`.

## Hashes
None moved.

## Tests (logs in the session scratchpad)
`cpl-C-sdkbuild3.log` exit 0; `cpl-C-sdktest.log`; `cpl-C-final-1.log` 32 files, 252 tests green; `cpl-C-final-2.log` 68 files, 538 tests, only the standing `paramsSlotWiring.test.ts` fails; `cpl-C-tsc.log` 0.

## Rules broken
The supervisor removed the helper block in `sessionChanges.ts` with a one-off python rewrite.

## Noticed, not done
- A story lane other than `main` with no entries naming it closes its round on every line (the existing rule).
- `rewind.ts` has a local `laneOf` beside the one in `moments.ts`.
- The replay fixture's ids are deterministic only when the file runs alone.
- Non-story lanes compute seats they never use (kept to hold statement counts identical).

## Scope review (2026-11-20): no blocking objection → `BRIEF-cpl-C-fix.md` (after full run 32)
1. **(Medium, latent) `rewind.channels` would reveal a private story channel to members.** `rewindStateOf` builds one state for every viewer (`sockets/sessions.shared.ts:794`; shared per push, `sessions.pipelines.ts:1370`); `sessions/rewind.ts:233-239` puts each extra story lane's slug, speaker names, count and `throughId` into it; `storyChannelsOf` (`channels/storyChannels.ts:22`) does not leave out owner-only, participants-only or personal channels, and the SDK accepts `lore:'story'` on them (`sdk:descriptors.ts:1669-1673`). No shipped genre or showcase plugin reaches it. Back itself is safe: only the owner presses it (`doorRefusal`, `rewind.ts:727`), the channel is checked against this session's genre's story lanes (~404–409), `x:2` or a non-story name falls back to `main`; `session.rounds` is server-side only. With the owner as CP8; interim fix: restricted channels are left out of the shared state.
2. **(Low)** SDK files outside Files owned (`sdk/src/genres.ts:1086-1122` `roundsReadWarnings`, `sdk-tests/genreRoundsWarning.test.ts`, one guide sentence): Build 6 asked for the warning; accepted by the lead. The warning checks only a genre's own `defaults` registrations.
3. **(Low)** Two `laneOf` rules (`sessions/rewind.ts:103` canonicalises `side:1` → `side`; `routines/moments.ts:54` only trims).
Checked, no objection: the fixture holds concrete ids, payloads, tallies and statement counts and the test compares against the file (re-records only with `CPL_C_RECORD=1`); single-story-channel genres reduce to the old behaviour; the Sanctum maps to `main`; `publishedTurns` unchanged; no boot pass; SDK additions only; `sessionChanges.ts` lost only the four helpers.

## cpl-C-fix (2026-11-20): done
1. New `sharedStoryChannelsOf(shape)` (`channels/storyChannels.ts`): a story lane is shared if it is `main`, or is not `isOwnerOnlyChannel`, not in `participantAudienceSlugsOf`, not `isPersonalChannel` (the three existing predicates combined; no single one existed). `sessions/rewind.ts` reads it (`reads.sharedStoryLanes` ~369) for `rewind.channels` (~227); the requested channel is still checked against all story lanes (~405), so Back on a restricted channel works for the owner. Tests on fixture shapes; for every shipped genre the shared list equals the full list. No int test through `rewindStateOf`.
2. One `laneOf` exported from `storyChannels.ts` (`formatChannel(parseChannel(c))`, `main:1` → `main`); `moments.ts`, `rewind.ts`, `turnPlan.ts` use it. The replay fixture is green, not re-recorded.
- 44 files, 352 tests green (`cpl-C-fix-1.log`); `tsc` clean.
