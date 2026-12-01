# INVENTORY pr-10 — turn, round and timed effects — 2026-11-30

Read-only; saved by the lead from the agent's final message (condensed). Brief: `plans/briefs/BRIEF-pr10-inventory-COMMON.md`. No tests run; everything is from reading code. App paths under `/home/jody/github/serene-pub`, SDK paths under `/home/jody/github/serene-pub-sdk`.

## What exists today

### Five meanings of "turn" and "round"

| Meaning | Where | Read by |
|---|---|---|
| **Core turn**: a speaker's line on a lane (greetings, system rows, goal announcements and routine-written lines excluded); numbered from rows, so a regenerate keeps its number | `src/lib/server/pipelines/routines/moments.ts:63-69, 104-131` | `turn-ended`; `everyNTurns` / `afterEachTurn` (`sdk/src/cadences.ts:1259, 1273`); `session.turn` |
| **Core round**: on a story lane, ends with the turn after which every seated speaker and every person who spoke has had one; stored in `sessions.turn_tally` (`TurnTallyV1`), one tally per lane | `routines/turnTally.ts:113-147`; `db/schema.ts:2763` | `round-ended` (`sdk/src/events.ts:934`); `afterEachRound` / `everyNRounds`; the round tick; `session.round` / `rounds` (`pipelines/entities/publishedValues.ts:187`); ruleset scripts (`rulesets/resolve.ts:655-668`); Back/Forward, branch, seat moves |
| **Rules "turn"**: a count of live assistant rows on the default channel (its header calls it a "round"; `turnTally.ts:34-36` flags the collision) | `src/lib/server/rulesets/rounds.ts:20-38` | only `resolve.ts:591` (`EngineInput.turn`) → `engine.ts:2380, 2423` |
| **Rules time unit**: `time.unit` (round, minute, hour, day, scene) + `roundSeconds`; `time.turns.perTurn` / `reaction` are a prompt line only; `time.rests[].minutes` | `sdk/src/rulesets.ts:225-230`; `sdk/src/rulesetSections.ts:464-483` | `elapsedInUnits` (`resolve.ts:425`); `elapsedMinutesOf` (`engine.ts:2247`); `pieceDurationProblem` |
| **The Dungeon Crawler's round**: every named live seat has a line since the Narrator's newest reply; a turn-order script, no stored count | `core-catalog/src/genres/dungeon-crawler/round.ts:1-30`, `roundScript.ts` | its turn order only |

Also the round worth: a genre field for minutes per core round (`core-catalog/src/shared/roundTick.ts:33-52`).

### Timed effects

- **Declared** as `PieceDuration { units, value?, expiry?, startedAt?, spent? }` (`sdk/src/repertoires.ts:153-184`). Units: round, minute, hour, day, turn, scene, until-removed. Expiries: turn-start, turn-end, rest, scene-end, elapsed, never. Vis Itineris adds `instant` and `until-dispelled` (`core-catalog/src/rulesets/vis-itineris/repertoires.ts:242`).
- **Stored** inside the piece in the holder's list-slot value (on `duration`, on the piece, or on a reference's `overrides`: `engine.ts:2324-2356`), with the host's marks `startedAt { turn, clock? }` and `spent`. No table or column of its own.
- **Writers:** the engine stamps the start on an add (`stamped`, `engine.ts:2375`, called at 1557 and 2068) and writes `spent` or drops the piece (`expireTimed`, 2392-2466). Hand edits and the reckoning's "words" path (`setState`) do not stamp (no `startedAt` in `state/write.ts` or `handEdits.ts`); inferred, not verified: an effect added by hand with `units: turn` never ends.
- **What ends it** (`plans/REPORT-fx-1-2026-11-26.md` still matches): `turn` when the reply count has risen by `value` (2422-2424); `round` only from `elapsed` passed in (2425-2430); minute/hour/day on the calendar, or from `elapsed` without a clock (2431-2443); `scene`, `scene-end`, `rest`, `never`, `until-*` are skipped (2320-2322, 2416); a rest only refills pools (2016-2036).
- **Three limits fx-1 did not state:** the countdown runs only inside a writing rules moment (`applySteps`, `engine.ts:2600`), nothing schedules it; it is skipped at Words only (`engine.ts:2393`), Story's default (`core-catalog/src/registry/genres.ts:561`); it covers only the owners that moment names (2404).
- No shipped step hands events to the rules except the Crawler's after-rest (`dungeon-crawler/rest.ts:278, 342`), so `core:function/lasting-condition@1` (`core-catalog/src/functions/pieces.ts:29-60`) never sees `turn-ended` or `scene-closed`.

### Where rules run per genre (`core-catalog/src/genres/defaults.ts`)

| Genre | What wakes the rules |
|---|---|
| Story | Reckoning `afterEachRound()` (280); sweep every 5 turns (282); round tick; after-rest (289) |
| Lair | Keeper `afterEachRound()` at Review (375); round tick |
| Dungeon Crawler | No reckoning; its reply applies changes and runs `advance` with the turn's minutes every story turn (`dungeon-crawler/story.ts:1451-1466`); after-rest (448) |
| Chat | Nothing for rules; memory every 5 turns, off (313) |
| Guide | Nothing (324-334) |

- The reckoning (`core-catalog/src/shared/reckoning.ts`) makes one JSON call; duties: Keep the sheets, Track conditions, Move the clock, Describe new places, End what runs out (`contracts/src/tasks.ts:5234-5258`). It calls the rules step only when the model named a rules change (`reckoning.ts:758-765`) and never passes `elapsed`: in Story and the Lair round-unit effects never count down, and turn-unit ones end only on a round where the model reported a change for that owner. *End what runs out* is only a switch the engine reads (`resolve.ts:391-400, 571-580`).
- Narrative versus calculated: the dial `Rigour` is `prose` (Words only), `mechanics` (Rules), `scripts` (The rules decide) (`sdk/src/rulesets.ts:121-138`). In the reckoning, "words" changes go to `resolveStateChanges` → `setState`; "ruled" changes go to `rulesetResolve` in `apply` or `propose` mode (`reckoning.ts:729-800`).
- What already walks unprocessed messages: the reckoning's script reads back to the newest person's line (`reckoning.ts:365-376`, a heuristic, no stored mark); `LaneTally.lastMessageId` (`turnTally.ts:50, 119`); `settledMessageId` / `settledByLane` for summaries (`schema.ts:2923-2925`); cadence state on the registration or routine-group row (`pipelines/routines/state.ts`). No per-routine "processed through message N".

## What the direction changes

1. **One core definition.** The tally's turn and round become the only ones. `rounds.ts` and `EngineInput.turn` retire. The ruleset's `time.unit: 'round'` and `roundSeconds` stop defining a round (story time per round is already the genre's round worth). The Crawler's readiness script can stay as turn-order logic, but its story turn should close a core round (not verified whether it does today).
2. **A shipped node:** "run the rules over the lines since my mark, per turn or per round". A stored mark per session registration; two switches (narrative changes, calculated changes) in place of reading the dial alone; it always calls the rules with the turns and rounds passed and all holders, so the countdown no longer depends on the model reporting a change. Story and the Lair place it in the reckoning; the Crawler in its reply or as a routine. *End what runs out* becomes this node's setting.
3. **Effects per round with an early end.** Default unit: the core round, counted from the node's passed rounds (`spent` rises; no start stamp). `expiry` becomes a named ending condition the node evaluates: rest taken, scene closed, the holder's turn ended, a piece or action consumed (the potion). Scene-long and rest-long effects get an ending; the `UNTIMED_*` skip and the unbound `lasting-condition` path retire.

## Stored data and published names

- A 0.6 pub holds: pieces with `duration.startedAt.turn` (a reply count) and `spent`; `sessions.turn_tally`; cadence state.
- Forward pass: each held timed piece's `startedAt.turn` becomes rounds or turns already spent, by today's reply count: a boot pass over session slot values and overrides (lists hold inline pieces and references). Pieces on cards or lorebook entries carry no marks (`engine.ts:2356-2362`). New: the node's mark, initialised to the newest message.
- SDK names that move (owner's call): `PieceDuration` and `pieceDurationProblem` (units and expiry lists); `RULESET_TIME_UNITS`, `RulesetTime.roundSeconds`, `RulesetTimeSection.turns`; the `elapsed` and `mode: 'advance'` ports of `core:task/ruleset-resolve@1`; the `timedExpiry` and `conditions` duties of `core:task/reckoning-duties@1`; `lastingConditionFunction`; shipped data in Vis Itineris (`conventions.ts:92`) and the d20 template (`templates/d20Style.ts:43`).
- Unchanged: `turn-ended`, `round-ended`, the four turn and round cadences, `session.turn`, `session.round`.

## Options

- **A (the agent's pick): keep `turn` and `round` as author units, both read from core's tally.** `turn` = the holder's turns, falling back to rounds when the holder has no seat. Matches CE1's note "Should offer both options, turn and round". Cost: per-holder counting needs `turnsBy` history, which the tally resets each round, so the node counts from rows.
- **B: rounds only; `turn` is read as a round.** Smallest; matches "measured per round" literally. Cost: a three-turn effect in a five-seat round lasts longer than written.
- The mark: "processed through message id" on the routine's state row; Back must wind it back, as it does for the tally (`src/lib/server/sessions/rewind.ts:917-920`).

## Questions for the owner (the agent's picks)

1. Is `turn` still a duration unit? A (holder's turns) or B (rounds only). Pick: A.
2. Do minute, hour and day durations stay alongside rounds, ending on the story clock? Pick: yes.
3. Should effects end at Words only? Today nothing ends there. Pick: the node's "calculated" switch decides, independent of the dial.
4. Does the three-level dial survive, or do the node's two switches replace it? Pick: keep the stored value and map it.
5. Scene-end and rest endings in pr-10: end automatically on `scene-closed` and `rest-taken`? Pick: yes.
6. Existing sessions: convert held effects at boot, or let old ones run under the old rule? Pick: convert.
7. Does a Crawler round become a core round? Pick: yes.

## Size and doubts

App: 8–12 files, 600–900 lines (`rulesets/engine.ts` timed section, `resolve.ts`, `rounds.ts` removed, the node's host handler and mark, `rewind.ts`, one data upgrade). SDK: 10–14 files, 500–800 lines. Tests: rewrite `rulesets/timedEffects.test.ts` (19 tests), about 4 new integration files; recorded statement totals in the reply-end reference files will move.

Least sure: whether the Crawler's story turn closes a core round each time; which table holds slot values (boot-pass cost is a guess); whether Story's reply `apply` at `core-catalog/src/genres/story/respond.ts:1434` is a second regular wake at The rules decide; "named owners only" is from the loop, not a test.
