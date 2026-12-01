# BRIEF cpl-C — Phase 3.1, turns and rounds: story channels as a list — 2026-11-20

One supervisor, at most 2 workers. SDK part first, only for the by-name read (Build 6): one `npm run sdk:build` from the app root, then the app. Runs AFTER cpl-B (the `turnSeatChanges` flag, its cadence and `seatChangesOfTurn` are gone: every `moments.ts` / `evaluate.ts` line below has shifted). From a read-only pass: re-verify every line; find symbols by name. Return the full report in your final message.

**Read first:** `.claude/guides/multi-agent.md`; `plans/briefs/BRIEF-r4-common.md`; `plans/PLAN-core-genre-couplings-refresh-2026-11-20.md` §1 (3.1), §2, §3, §5; `src/lib/server/pipelines/routines/turnTally.ts` (whole); `moments.ts` (the lane fold, the turn rule, `seatedOf`, `noteLineLanded`, the round close); `src/lib/server/sessions/rewind.ts` (header, the floor and unit, the retally); cpl-B's report; NOMENCLATURE **session moments**, **channel lane**, **rewound turn**, §1, §24.

**Rulings (owner, quoted):**
- G3A (2026-11-18): "Several story channels, each with its own scenes and rounds" — "The turn order dictates the order of when cast/envoys respond to user messages. The genre/pipelines handle where they pull messages from. Events and routines can bypass turn order by design and even pull in benched users if designed to, I.e. a city living on in the background."
- G3B (2026-11-18): "One round, stated by the genre's turn-order pipeline" (the rulesets' own counter is cpl-E, not here).
- CP1 (2026-11-20): "The session's round stays the main channel's; a pipeline can ask for any channel's round by name".
- CP4 (2026-11-20): "Back takes the newest turn on the channel you are in".
No shipped genre declares more than one story channel: every shipped genre behaves byte-for-byte as today (prompts, tallies, cadences, Back, statement counts).

## Facts (paths under `src/lib/server/` unless marked; `sdk:` = `../serene-pub-sdk/sdk/src/`)
1. Story is declared by `ChannelDecl.lore` (`sdk:descriptors.ts` ~1425–1431), read with `channelLoreRole` (~1561–1568: `main` defaults to `story`, others to `never`); only `main` being non-story is refused (~1680). The app's one reader: `pipelines/runtime/loreSources.ts` ~109.
2. `STORY_LANE = "main"` (`turnTally.ts` ~42). `moments.ts`: `main:1` folds into `main`; `seatedOf` takes every candidate and every entry of the one turn order whatever `entry.channel` says (`sdk:turnOrder.ts` ~45; candidates carry no channel); only `main` gets seats.
3. `round-ended` already carries `lane` (`moments.ts` round close; `sdk:events.ts` ~1490; `sdk:cadences.ts` ~157, ~226; `evaluate.ts` ~211): no payload field is needed.
4. Core cadences count `main` only (`evaluate.ts` ~510); another lane's turn reaches a routine through `on-event`.
5. `session.round` comes from `publishedTurns` (`turnTally.ts` ~184–196), read at `entities/publishedValues.ts` ~176–182, `evaluate.ts` ~445–457, `rulesets/resolve.ts` ~655–664; named at `sdk:conditions.ts` ~569–573, ~691–692. No catalogue widget reads it.
6. Back's request carries no channel: `Sockets.Sessions.RewindTurn.Params { sessionId }` (`src/lib/shared/sockets/types.ts` ~7753); one emit for the header and the widget request (`src/lib/client/components/sessionPage/requests/rewindTurn.ts` ~32–54); `'rewind-turn'` takes no params (`sdk:widgets.ts` ~1801). The page knows the composer's target (`sessionPageData.svelte.ts` ~269, ~1350). The server fixes `main` in `sessions/rewind.ts` (~90, 154, 180, 337, 363, 913–929). `rewindStateOf` is one state for every viewer (~140).
7. Stored: `sessions.turn_tally` (migration 0155): `{ v: 1, lanes: { main: {…, round}, <other>: {… no round} } }`; a lane without rounds keeps lifetime `turnsBy` and `spoke`.
8. Other `main` writers/readers: `sessions/turnPlan.ts` ~390–393 (a pass), `sessions/branch.ts` ~639, `scenes/boundaryWatcher.ts` ~508, `scenes/sceneSummaryDue.ts` ~116.
9. Turn controls already key by channel (`ChannelDecl.turnControls`); turn order options are per session.

## Build
1. New `channels/storyChannels.ts`: `storyChannelsOf(shape): string[]` (lane 1 of each `story` channel, `main` first), `isStoryLane`, `MAIN_STORY_LANE`, `storyLanesOfSession`. Test: all five shipped genres return `['main']`; the fixture returns two.
2. `seatedOf(db, sessionId, lane)`: `main` exactly as today; another story lane takes the turn-order entries whose `channel` is that lane (people who spoke are added by `tallyTurn`). Test: table of orders to seats.
3. `noteLineLanded` passes seats to any story lane. A stored lane entry with no `round` that is a story lane starts a fresh round (empty `turnsBy`, `spoke`, `persons`; `turn` kept). Test: a stored no-round lane does not close a round on its first line.
4. `round-ended` and `turn-ended` fire per story lane with `lane` set; core cadences keep reading `MAIN_STORY_LANE`. Test: the fixture gets two independent round counts; cadences move for `main` only.
5. `publishedTurns` unchanged in output (CP1). Test: byte-equal for every stored fixture.
6. ★ By-name read (CP1): published value `session.rounds` (lane → round, story lanes only) with an SDK condition builder beside `session.round`'s. `main` equals `session.round`; a name that is not a story lane reads as absent (a condition on it is false and validation warns), never 1. Do not reword existing SDK sentences.
7. `replayStoryLane(db, sessionId, lane = main)` and `retallyStoryLane(…, lane = main)`; `turnPlan.ts` writes the entry's lane when it is story.
8. Back (CP4): the socket params gain optional `channel`; the page sends the composer's channel. The server uses it only when it is a story lane of this session, else `main` (so the Lair's Sanctum composer takes `main`'s turn, as today). The unit, floor and retally are that lane's. Rows the unit's runs wrote on any channel go with it, as today. Later lines on other channels stay, with their state and tally. Forward stays one stack per session; a new line on any channel discards the rewound stack, as today (report this as ★ for the owner; change nothing). Test: Back on lane B leaves a newer lane A line, its values and A's tally untouched; Forward restores B.
9. `rewind.channels` (per story lane) is sent only when the shape has more than one story channel; the page picks the composer's. Test: a shipped genre's payload is byte-equal.
10. One genre read per landed line must not add a statement: reuse a read the path already makes; the perf pins (`npm run test:budgets` files that cover a turn) must not move — run the ones that count statements for a turn and report.

## Lead's decisions on the pass's open points
Seats on a second story lane: only entries naming it. Lane 2 and up of a story channel (`main:2`): no rounds, as today. The round tick (catalogue) moving the clock on every story lane's round, and how `state/clockMoves.ts` takes a move that is not the newest when Back runs on another lane: establish from the code and REPORT; change neither (no shipped genre reaches them). `turnPlan.ts`, `publishedValues.ts` and the socket files are in the lane.

## Stored data
No migration, no boot pass. Existing rows are read as they are; only a lane a genre declares as story gains `round`. Tests: (a) boot twice, `turn_tally` byte-equal; (b) replay: before any edit, record a single-channel session's tally, cadence firings, rewind state and Back unit ids as a checked-in fixture produced by the code as it stands; assert equality after.

## Test genre
Fixture only: mock `sessionGenres` with a per-test shape (as `channels/audience.int.test.ts` ~20–27), channels `main` and `side` (`lore: 'story'`). Nothing registered, nothing shipped.

## Files owned
New `channels/storyChannels.ts` + test; `pipelines/routines/{moments,turnTally,evaluate}.ts`; `sessions/rewind.ts`; `sessions/turnPlan.ts` (the pass); `pipelines/entities/publishedValues.ts`; `sockets/sessions.turns.ts` (RewindTurn); `src/lib/shared/sockets/types.ts` (RewindTurn); `src/lib/shared/sessions/rewind.ts`; client `requests/rewindTurn.ts` and the page's emit; `sdk:conditions.ts` (+ its tests, generated docs by script); `INTEGRATING.md`; NOMENCLATURE rows + §25; `docs/pipelines.md` / `docs/sessions.md` lines on rounds and Back. Anything else: stop and report.

## Not in this lane
Scenes, summaries, settle, close out (cpl-D1, cpl-D2; their `replayStoryLane` calls keep the default). The rulesets' round (cpl-E). Listeners (cpl-F). Regenerate (stays on `main`). `branch.ts` ~639.

## ★ list (built as proposed, 🚧 in §25, listed in the report)
`session.rounds` and its builder; the socket's `channel` and `rewind.channels` (app-only); any sentence a person or author newly reads.

## Rules
As `BRIEF-r4-common.md`. `sdk:build` under the shared lock, only when the lead says no other lane is in the SDK and no `vite`/`node build/index.js` has cwd in the app repo; `sdk:test`: exactly three standing failures. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Typecheck `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`. Edit tool only for existing files; no git command that changes index or tree; inside `db.transaction` only `tx`; comments state the rule, never history.

## Done
The fixture has two round counts and Back per channel; replay and second-boot tests green; `tsc` 0; green: `src/lib/server/pipelines/routines`, `src/lib/server/sessions` (rewind, turnPlan), `src/lib/server/channels`, `src/lib/server/sockets` turn tests, `src/lib/server/pipelines/boot`, `src/lib/shared/conformance`; shipped genres' prompt hashes and statement counts unchanged. Report under 700 words.

## Added 2026-11-20 (after cpl-B landed)
- Read `plans/REPORT-cpl-B-2026-11-20.md` first. `src/lib/server/messages/sessionChanges.ts`: `latestLandingId`, `latestChangeIdAtOrBefore`, `seatEventRowsBetween` / `SeatEventRow` lost their only caller in cpl-B: grep that nothing references each, then remove them with their tests (this file joins Files owned for that only).
- `routines/` also carries routine-group work finished today (`plans/REPORT-rg-1f-b-2026-11-20.md`: `sessions/heldOpen.ts`, `interaction.ts` `pauseOf`, `run.ts` the pause lift): read files as they stand, keep it.
- NOMENCLATURE §25: also add the line owed for `meta.setAside` (the routine-group fold's note carries the set-aside values under that key; 🚧, `plans/REPORT-rg-1f-b-2026-11-20.md` "rg-1f-b-fix" item 3).
- NOMENCLATURE: put `turnLineWhere` back in the session moments row (~197) as the turn rule (it is live, `routines/moments.ts` ~104); when you delete the four callerless helpers in `messages/sessionChanges.ts`, retire them in §23; remove `TurnSeatChangeRead` from the §23 row cpl-B added if no code ever had it (grep the index: `git grep TurnSeatChangeRead $(git write-tree)` is read-only; or plain `git grep --cached`).
