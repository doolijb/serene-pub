# BRIEF cpl-D1 — Phase 3.1: scene boundaries per story channel; the round tick on main only — 2026-11-20

One supervisor, at most 2 workers. SDK part first (contracts, catalogue), one `npm run sdk:build` from the app root, then the host. From a read-only pass: re-verify every line, find symbols by name. Return the full report in your final message.
Paths: app = `src/lib/server/`, `sdk:` = `../serene-pub-sdk/sdk/src/`, `cat:` = `../serene-pub-sdk/core-catalog/src/`, `con:` = `../serene-pub-sdk/contracts/src/`.

**Read first:** `.claude/guides/multi-agent.md`; `plans/briefs/BRIEF-r4-common.md`; `plans/PLAN-core-genre-couplings-refresh-2026-11-20.md` §1 (3.1), §3, §5; `plans/REPORT-cpl-C-2026-11-20.md` (whole, with its scope review and fix); `plans/REPORT-rg-1f-b-2026-11-20.md` (Scene keeping); the header of `scenes/boundaryWatcher.ts`; INTEGRATING §1l; NOMENCLATURE rows *scene*, *scene boundary*, *story channel · story lane*; CLAUDE.md P1, P2.

**Rulings (owner, quoted):** G3A (2026-11-18) "Several story channels, each with its own scenes and rounds". CP8 (2026-11-20) "The SDK shouldn't be opinionated on this. Allow as long as one member of the party has permission to only and manage it" — read as: a private or personal channel may be a story channel; core never puts such a channel's scenes, cues, rounds or Back state into anything shared with members who cannot read it. CP9 (2026-11-20) "Only main moves it automatically. Pipelines via routines, events etc can still move the clock too." Every shipped genre stays byte-for-byte as today, except item 6's privacy narrowing (stated there).

## Facts
- `scenes/boundaryWatcher.ts` fixes `main` at ~387 (`firedTriggers`), ~503 (`sceneBoundariesOf`; rounds from `replayStoryLane(db, sessionId)` ~508), ~800 (`watchesLane`: any lane of `main`, or a lane that already holds a scene), ~1028 (`noteTimeAction` marker), ~1358 (`judgedSceneCheckOf`). The rest already takes a channel (~283, ~314, ~1538).
- `cat:shared/sceneBoundaries.ts` ~79 passes the literal `channel: 'main'`. `SceneBoundary` (`con:queries.ts` ~1449) has no channel. Binding: `pipelines/runtime/sceneBoundaries.ts` ~43. The pattern for an item's channel reaching the outlet: `cat:genres/story/reckon.ts` ~589–592.
- `host.ts` ~4686: an absent `channel` reads as `main`. `host.ts` ~4756 is note-scene's run-lane default, not a story fix: leave it.
- Stored per channel already: `scenes.channel` (`db/schema.ts` ~4912), one open scene per session and channel (~5052), `scene_cues` (~5217). `sessionSceneContext` already reads the genre's shape (`sessions/sceneSettings.ts` ~150–200). Core round cadences count `main` only (`routines/evaluate.ts` ~509).
- Per-session changes are `registrations` rows keyed by scope and key, with `values` by node key and slot; seeding is by slug, semver and canonical hash: an edited spec is a new version row and the slug's pointer moves (`boot/specHashes.test.ts` ~12–31).
- **Shared with every member today, unfiltered by channel:** `scenes:list` (`sockets/scenes.ts` ~221–320; non-owners lose only text, ~308), `scenes:scenedMessageIds` (~1120–1146), `scenes:cues` (`pushSceneCues`, watcher ~1309); `channels/lanePush.ts` ~37–100 does not narrow them. So a hand-started scene on the Lair's owner-only channel is in a guest's list today (name and range). View helpers: `channels/lanes.ts` ~311, ~353, ~379.
- The round tick: `core:spec/round-tick` is an event registration on `round-ended` with no lane condition (`cat:genres/defaults.ts` ~131).

## The fixed reference first (before any edit)
New `scenes/sceneLaneReference.int.test.ts` + `scenes/fixtures/sceneLaneReference.json` (records only with `CPL_D_RECORD=1`; the `storyLaneReplay` pattern). Story · Living, about 8 turns with a place change, a time action and an *End scene here*. Per turn: the query's boundaries, `scene_cues` and `scenes` rows, the `scenes:cues` and `scenes:list` payloads for the owner and a guest, routine-run slugs, the story clock, statement counts. Chat for 3 turns; the Lair with a hand-started scene on its owner-only channel (owner and guest payloads: this one is EXPECTED to change for the guest in item 6 — record it separately and assert the change explicitly); two boots. Never re-record afterwards; `storyLaneReplay` stays green unchanged.

## Build
1. **SDK.** `SceneBoundary.channel` (★ *The story lane the line is on.*). The spec gains one part `lane` reading it; `place` passes `channel: $.lane.text`; every existing node key kept. Query and outlet docs, INTEGRATING. `sdk-tests/coreSceneBoundaries.test.ts`. The spec's pin moves: record the new hash under the existing `@1.0.0` pin with a dated note (the 0.6 version freeze: no `@2`).
2. `SessionSceneContext.storyLanes` = `storyChannelsOf(shape)`; shipped genres give `['main']` with no added statement.
3. `sceneBoundariesOf` walks each story lane with its own rounds (`replayStoryLane(…, lane)`), anchor, open scene and triggers; `main` first, then line order; the existing per-run cap applies overall; each boundary names its lane. Test: on the fixture genre `side`'s boundary comes from `side`'s rounds; `main`'s result unchanged.
4. `watchesLane` also accepts a story lane. Test: *End scene here* on `side` binds to `side`'s next line.
5. Cue default: an absent `channel` is the lane the line `at` is on (★ *absent or blank: the lane the line is on.*). Test: a cue with no channel at a `side` line lands on `side`; at a `main` line as before. A duplicated older copy of the spec that still passes `main`: the outlet answers with a note, never a halt.
6. **Shared state is narrowed per recipient (CP8, and a privacy fix for what ships):** `scenes:list`, `scenes:cues`, `scenes:scenedMessageIds`, in pushes and in replies, show a person only scenes and cues on channels and lanes that person may read (the existing lane view; the predicate cpl-C-fix used for the rewind state if it exists: one rule). This also hides scenes on the Lair's owner-only channel from guests: intended; say it in the report and in `docs/sessions.md`. Tests: owner-only and personal story channels absent for a guest, a public one present; Story and Chat payloads byte-equal with the reference; the Lair's guest payload changes exactly by the owner-only scenes.
7. **The round tick moves the clock on main's rounds only (CP9).** The `round-tick` registration (`cat:genres/defaults.ts` ~131) fires only when the `round-ended` event's lane is the main story lane (a condition on the registration, in the form the SDK already has for event conditions: find one; no new SDK name). A genre's own routine or event on another channel may still move the clock (nothing prevents it; say so in INTEGRATING). The golden digest for defaults moves: prove it moves only by this condition. Test: the fixture genre's `side` round end does not tick; `main`'s does; shipped genres tick exactly as in the reference.
8. NOMENCLATURE rows + §25; one sentence each in `docs/sessions.md`, `docs/pipelines.md`.

## Lead's decisions on the pass's open points
`shape.scenes.first` (an opening scene) stays on `main` only. One place key serves the session, so a place change fires on every story lane: keep, and report. The walk runs when `main`'s round ends: keep, and report. `noteTimeAction` and the judged scene check stay on `main`. Report (do not change) how a clock move made on another channel behaves under Back (cpl-C's finding).

## Test genre
Fixture only (as `sessions/rewind.storyChannels.int.test.ts`): `main`, a public `side` (`lore: 'story'`), owner-only and personal variants.

## Stored data
No row is rewritten (existing scenes and cues carry `channel = 'main'`). The spec edit publishes a new version row. Test in the pattern of `boot/sceneKeepingUpgrade.int.test.ts`: a session holding its own mode, `find.params.depth` and `place.params.ask` keeps all three; a second boot leaves `registrations`, `routine_groups`, `scene_cues` row-for-row identical.

## Files owned
`cat:shared/sceneBoundaries.ts`, `cat:genres/defaults.ts` (the round-tick registration only), `con:queries.ts` (the `SceneBoundary` block), `con:outlets.ts` (one doc line), `scenes/boundaryWatcher.ts`, `sessions/sceneSettings.ts` (one field), `pipelines/runtime/sceneBoundaries.ts`, `host.ts` ~4686 only, `channels/lanePush.ts`, `sockets/scenes.ts` (list, cues and scened builders only), their tests, pins, docs, NOMENCLATURE. Anything else: stop and report.

## Not in this lane
Summaries, earlier scenes, close out, settle (cpl-D2). Cadences. Clock-move anchoring. No migration.

## Rules
As `BRIEF-r4-common.md`. `sdk:build` under the shared lock, only when the lead says no other lane is in the SDK and no `vite`/`node build/index.js` has cwd in the app repo; `sdk:test`: exactly three standing failures. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Typecheck `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`. Edit tool only for existing files; no git command that changes index or tree; inside `db.transaction` only `tx`; comments state the rule, never history; never set a `*_RECORD` variable after the reference is recorded.

## Done
Both fixtures green and unchanged (except the Lair guest case, asserted); `tsc` 0; `sdk:test` three standing; if any statement count moves, stop and report. Report under 800 words: built per item (file:line); every moved pin and why; every ★; tests with log paths; noticed, not done.

## Added 2026-11-20 (from the visibility inventory, `plans/PLAN-visibility-one-owner-2026-11-20.md`)
Item 6 covers FOUR exits, not three: also `scenes:openScenes` (`sockets/scenes.ts` ~3366–3432: every open scene's name, channel, cast names and evidence words go to any member, a guest included) and every caller of `buildSceneCuesReply(sessionId)` (~2734, ~2997, ~3207, ~3268: it takes no viewer). Each is narrowed to what the recipient may read, in replies and pushes; the reference fixture records the owner's and a guest's payloads for all four before any edit. Scene verbs by id (`scenes.ts` ~339–3268: create, update, delete, open, close, move, merge, decideCue): establish for each whether a caller can act on, or learn of, a scene on a channel they cannot read; fix a confirmed case with the same predicate; report the rest.
