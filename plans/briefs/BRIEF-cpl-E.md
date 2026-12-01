# BRIEF cpl-E — Phase 3.2: one definition of a round (and of a turn) for rulesets — 2026-11-20

> **HELD again (2026-11-21) on CE2. Cold review of the RULED block (evidence in the review; lead's summary):**
> 1. The tally counts a PERSON's line as a turn (`routines/moments.ts` 65–69, 356–358) and a narrator line too (`turnTally.ts` 44–45, 90–91). So "turns as the turn order counts them" makes a 3-Turn piece in one-to-one end after P, A, P: the defect audit A6 (2026-10-17, `rulesets/rounds.ts` 2–8: "a condition lasting 3 turns ended after about one and a half exchanges") fixed. The lead told the owner one-to-one would not change: wrong. Asked as CE2 (every speaker's turn, or the story side's turns only). The tally holds no story-side-only count (`turnsBy` resets every round, `turnTally.ts` 141; `readTurnTally` drops unknown keys 73–84): that answer adds a `LaneTally` field, outside Files owned.
> 2. Build 3: read `readTurnTally(row).lanes[lane]?.turn` once in the build step and pass it to `sessionTurnFacts` (which today reads inside `run()`, `resolve.ts` 655–664, after `EngineInput` is built 582–600); drop `rounds` / `publishedRounds`; skip the channel read when `storyLanesOfGenre(genre)` is only `main`.
> 3. Rename `EngineInput.turn` so every old use breaks at compile time; carry the old reply count as a separate optional ⏳ input filled only when a held `units: 'turn'` piece lacks the new key; restate Build 5's marker with the ★ key name.
> 4. Files owned gains `messages/rewindMirror.int.test.ts` (137–139 imports `roundOf`); `rulesets/handlerWave3.test.ts` 17, 414–420 and `resolve.int.test.ts` 386–398 encode A6 and are rewritten, not deleted.
> 5. Build the reference by driving lines through landing with the queue drained (`sessionEvents.ts` 353–385), not by inserting rows.
> When CE2 is ruled: rewrite this brief whole (worked example, Builds 2–5, Stored data) before launch.

> **RULED (owner, 2026-11-21, CE1). This block overrides anything below that disagrees.**
> - "Three turns as the turn order counts them: it ends after three speakers have had a turn"; note: "Should offer both options, turn and round".
> - So a piece timed in **Turns** counts the tally's TURNS on its story lane (`turnTally.ts`: one per speaker who had a turn), not full rounds and not reply rows. Narrator lines, goal notices and routine-written lines that are not turns no longer use up its time. Build 1–5 below were drafted for full rounds: `stamped` records the lane's turn count (propose the stored field's name under ★; the old `startedAt.turn` reply count must stay distinguishable, so do NOT reuse the bare key `turn` with a new meaning), and expiry compares turns. Rewrite the worked example and the Build 5 "stated change" table in your design note before a worker types: one-to-one and two-people-one-character unchanged; a three-character group: a 3-Turn piece added at A1 ends after three speakers have had a turn.
> - Lead's reading of the note: both units stay offered to an author, *Turns* and *Rounds*; the `round` unit and `elapsed` stay untouched (Not in this lane). If the tally exposes no per-lane turn count today, say what it exposes and what the smallest addition is before building; a new published SDK field is ★.
> - Everything else stands: the fixed reference first, no migration, old-form pieces keep the reply count through the ⏳ reader, files owned.

One supervisor, at most 2 workers. SDK part first (Build 1 adds published fields), one `npm run sdk:build`, then the app. After cpl-C. From a read-only pass: re-verify every line; find symbols by name. Paths under `src/lib/server/` unless marked; `sdk:` = `../serene-pub-sdk/sdk/src/`, `cat:` = `../serene-pub-sdk/core-catalog/src/`.

**Read first:** `plans/briefs/BRIEF-r4-common.md`; `plans/PLAN-core-genre-couplings-refresh-2026-11-20.md` §1 (3.2), §3, §5; `plans/REPORT-cpl-C-2026-11-20.md`; `rulesets/rounds.ts`; `rulesets/engine.ts` (`TimedStart` through `expireTimed`); `pipelines/routines/turnTally.ts`; `channels/storyChannels.ts`.

**Rulings (owner, quoted):** G3B (2026-11-18) "One round, stated by the genre's turn-order pipeline". G3A "Several story channels, each with its own scenes and rounds". CP1 (2026-11-20) "The session's round stays the main channel's; a pipeline can ask for any channel's round by name". CP8 as read by the lead.
**HELD:** the planning pass found the counter being replaced is read only for pieces timed in **Turns** (`units: 'turn'`), not in rounds. What "3 Turns" should mean after the change is with the owner as CE1 (the tally's turns, or full rounds). Build 2–5 below are written for "full rounds" (the pass's draft); if CE1 = the tally's turns, `stamped` records the lane's `turn` and expiry compares turns: the lead rewrites those items before launch.

## Facts
1. `rounds.ts:24-38` `roundOf` counts live assistant rows on the default channel in `schema.messages`: greetings, narrator lines, goal notices and routine-written lines all count.
2. Its one production read: `resolve.ts:591` `turn: writes ? await roundOf(…) : 0` into `EngineInput.turn` (`types.ts:228-229`); `tryOut.ts:349` fixes `turn: 1`.
3. `engine.ts:2375-2381` `stamped` writes `startedAt: { turn, clock? }` on every timed piece as it is added (call sites :1557, :2068), whatever its units.
4. The only read: `engine.ts:2422-2424`: `units === 'turn'` expires when `roundsSince(startedAt.turn, input.turn) >= value`. `units: 'round'` (:2425-2430) counts `input.elapsed` plus `spent` (the genre's stated count: untouched). Clock units use `startedAt.clock`.
5. Stored: `startedAt` sits in the piece JSON inside repertoire slot values (`attribute_values`), on `duration` or the piece, or on a reference's `overrides` (`patchPiece` :2346). No effect table. SDK type `sdk:repertoires.ts:182`; field schema :338-345; kept from models by `sdk:jsonSchema.ts:137`.
6. The tally's round is per story lane and closes when every seated speaker plus every person who spoke has had a turn (`turnTally.ts:113-147`; seats `moments.ts` `seatedOf`). Rulesets already read `publishedTurns` (`resolve.ts:655-669` `sessionTurnFacts`).
7. No shipped compendium row declares `units: 'turn'`; the only timed row is `cat:rulesets/templates/d20Style.ts:48`, in rounds. Pieces a model or a person adds in play can.
8. A resolution names no channel; it carries only `turnMessageId` (`resolve.ts:173-179`). No cooldown or per-round reset reads the counter.

**Worked example** (after each line: old reply count / tally round in progress). One person and character A: P1 0/1 · A1 1/2 · P2 1/2 · A2 2/3 (both move once per exchange). One person and A, B, C: P1 0/1 · A1 1/1 · B1 2/1 · C1 3/2 · A2 4/2 · B2 5/2 · C2 6/3: "3 Turns" added at A1 ended at A2 before (3 replies) and, counted in full rounds, ends once round 4 opens (9 replies). Two people and one character: unchanged. One person, a narrator line, then A: old +2, new +1 when no entry seats the narrator.

## The fixed reference first
Before any edit: `rulesets/roundReference.int.test.ts` + a checked-in fixture recorded by today's code: the line at which a `turn`-unit piece of value 3 ends, for one-to-one stamped inside a reply run; one-to-one stamped between turns (by hand or a routine `apply`); one-to-one with a greeting; a three-character group; two people and one character; Dungeon Crawler with two players; a session with narrator lines. After the build the one-to-one and two-people rows are identical; the others change exactly as the table in Build 5 states.

## Build
1. **SDK ★.** `PieceDuration.startedAt` gains `round?: number` and `lane?: string` (fields in `PIECE_FIELDS`); schema and `checkPiece` accept both forms.
2. **Stamp.** `stamped` writes `{ round, lane?, clock? }` (`lane` omitted for `main`), never `turn`.
3. **Read.** `resolve.ts` reads the tally row once and shares it with `sessionTurnFacts`; `EngineInput` gains `round` and `rounds` from `publishedRounds`. Statements per resolution drop or hold: report.
4. **Lane.** The lane of the `turnMessageId` row when it is a story lane, else `main`; a piece expires on its stored lane; a lane the genre no longer declares reads `main`. Test with cpl-C's two-story-channel fixture.
5. **Old form.** A piece with `startedAt.turn` and no `round` is old: it keeps the reply count through ⏳ `legacyReplyCount` (`roundOf` moved beside its one reader, read only when a held piece needs it); never rewritten. `rounds.ts`, `countsAsRound` and their tests go. Test: an old-form fixture row expires on the same line as the reference in every shape. Stated change: one-to-one and two-people-one-character: 3 replies → the same; N AI voices: 3 replies → 3 full rounds; narrator, goal or routine lines: counted → not counted.
6. **Docs.** `docs/rulesets.md`, INTEGRATING ~1226, NOMENCLATURE (session moments row, §25, `rounds.ts` in §23), the `turnTally.ts:34-36` warning removed.

## Stored data
No migration, no boot pass, no rewrite. The marker is the presence of `startedAt.round`.

## Files owned
`rulesets/{rounds,resolve,engine,types,tryOut}.ts` + tests; `sdk:repertoires.ts` + tests; the docs above. Anything else: stop and report.

## Not in this lane
The `round` unit and `elapsed`; the round tick; Dungeon Crawler's own round count for newcomers (`cat:genres/dungeon-crawler/story.ts:274`).

## ★ list
`startedAt.round`, `startedAt.lane`; the labels *Turns* (`sdk:repertoires.ts:317`) and *Started → Turn* (:342); the refusals "Say minutes, or a turn." (:201), "Say 'scene', 'turn' or 'until-removed'." (:203); `docs/rulesets.md:166`; the outcome lines *‹owner›: ‹piece› ends* / *‹piece› ran its course* (`engine.ts:2446-2448`); the docs sentence stating the group change.

## Risks
Off-by-one in one-to-one (the old count includes a run's open placeholder row; the tally moves at landing): the reference decides; if it differs, read "rounds closed, plus one while this run's line is open on the lane" and report. Dungeon Crawler and the Lair depend on their turn orders' candidates: the reference records it. Back re-tallies: a new-form piece follows the tally, an old-form one follows the rows.

## Done
Reference green as stated; old-form test green; `tsc` 0; `src/lib/server/rulesets` green; `sdk:test` three standing. Report under 700 words.
