# BRIEF cpl-G — Phase 3.5 (the rest): the table slug out of core; lane membership from the register — 2026-11-20

> **CORRECTIONS after cold review (2026-11-21). With the RULED block below, this overrides the draft.**
> 1. Nothing here needs cpl-F or waits on cpl-D2 (landed): the header's "After cpl-F and cpl-D2" is stale.
> 2. **Build 3 restores ruled behaviour, it is not only a removal.** The Dungeon Crawler no longer writes the map (`cat:genres/dungeon-crawler/names.ts` 81–88), the server's envoy rerun branch asks only `laneMemberOf` (`messages/permissions.ts` ~259–265) and the client only `viewerLanesIn` (annex map; `sessionPageProjections.ts` ~316–324): so in every register-era session a guest cannot swipe the Planner in their own lane, against the 2026-10-15 ruling. Say so in the report. Turn `sockets/sessionMessages.laneEnvoySwipe.int.test.ts` (47–111 seeds the map and no register row): open the lane through `laneFor` with no map; a rerun is allowed on the guest's own lane, refused on the owner's lane and on `main`; `change` refused. Add a client test for `canControlMessageAs(..., "rerun")` reading `session.channels[].mine` (`mine` is only as fresh as the last `sessions:get`, `channelClaims.ts` ~119–125: the server's answer is what counts; note it). `laneOwner` (`channels/lanes.ts` ~265) is the read Build 3 needs.
> 3. **Files owned gains:** `client/components/sessionPage/sessionPageData.svelte.ts` (~709 passes `annexView` into `canControlMessageAs`), `sdk/src/index.ts` (export `tableChannelOf`), `pipelines/boot/specHashes.test.ts` and the SDK `coreCatalog` test (`TABLE_CHANNEL_DECL` gaining `table: true` is spread into the Dungeon Crawler shape, `cat:registry/genres.ts` ~1713: its create-spec hash and the golden digest MOVE: re-pin and report old → new), and the docs file the one upgrade sentence goes in (`docs/upgrading-from-0.5.md` is the wrong place: use the genre doc `docs/genre-dungeon-crawler.md` or `docs/group-sessions.md`, whichever already describes lanes).
> 4. **Strike `client/sessionLayout/channelClaims.ts` 80–94 from Fact 1:** `laneAskOf` reads a stored layout setting (`channelLaneFrom`), never the annex map. Do NOT remove it or `LaneContext.annex`: stored layouts are not this lane ("0.6 is in users' hands"). The only client reader of the map is `viewerLanesIn` (`sessionPageProjections.ts` ~350, used ~322, ~952).
> 5. Stale lines: the `table` slug at `tableLine.ts` 41 and 61; the Dungeon Crawler's table declaration at `cat:registry/genres.ts` ~1713. ★ list gains `TABLE_CHANNEL` and `TABLE_CHANNEL_DECL` as new `@serene-pub/sdk` exports (the catalogue keeps re-exporting both, `cat:shared/ui/conversation/index.ts` ~31: nothing published is removed), with `ChannelDecl.table` and `tableChannelOf`.
> 6. **vis-2 runs beside you** (app lane: `media/access.ts`, `channels/lanePush.ts`, `sessions/recordedEventPush.ts`, run status, `sockets/pipelines.ts` run reports). It was told not to edit `channels/lanes.ts`, `laneMemberOf` or `canActOnMessage`, and to reach the membership rule through a call. Do not edit its files while it runs. As your LAST step re-grep `laneMemberOf` across `src`: if a caller remains outside your files (most likely `media/access.ts`), do not delete the export from under it: report the caller, leave a thin export that answers from the register (`laneOwner`), and list it under Open for the lead.
> 7. Old-shape sessions: a quiet fresh lane, never an error (`laneFor` numbers past the highest lane any message was written on; the map's annex declaration `cat:shared/annexField.ts` 148–163 stays). Test it.

> **RULED (owner, 2026-11-21, CG1): "No migration: remove the old reading and the special rule".** Builds 1, 2 and 4 (the filing pass) are dropped; Build 3 stands, with the removal of the old map reading (`laneMemberOf` and its two calls in `canActOnMessage`, the client readers of the map shape) and of the special rule that lets a guest edit their own lines on an old-shape lane by id. In a session from the untagged builds of 14–20 October a guest gets a fresh lane on their next message and can no longer edit lines on the old one; the owner still reads everything: say so in the docs' upgrade notes if a sentence fits, nothing more. cpl-F is still held on the owner: the "After cpl-F" order in the header was only because SDK lanes run one at a time; verify nothing here needs cpl-F and if something does, stop and say what. cpl-D2 and cpl-H1/H2 have landed (read their reports for moved lines).

One supervisor, at most 2 workers. SDK part first (Build 5), one `npm run sdk:build`. After cpl-F and cpl-D2 (which owns `tableLine.ts:48`). From a read-only pass: re-verify every line. Paths under `src/lib/server/` unless marked; `cat:` = `../serene-pub-sdk/core-catalog/src/`.

**Read first:** `plans/briefs/BRIEF-r4-common.md`; the refresh plan §1 (3.5), §3, §5; `plans/REPORT-vis-1-2026-11-20.md` (vis-1-fix2 item 3); `plans/REPORT-nav-1g-b-2026-11-20.md` (the boot-pass pattern and its fix); `channels/lanes.ts`; `messages/permissions.ts`; INTEGRATING §1h.

**Rulings:** owner 2026-10-17, lanes by person on the server (§1h). CP8 as read by the lead. CLAUDE.md: 0.6 is in users' hands; never seed fixed ids; a published SDK name is the owner's call.
**HELD:** the planning pass found that no tagged pre-release ever wrote the old lane map (fact 5): whether to build the filing pass at all is with the owner as CG1. Builds 1, 2, 4 below are the pass; if CG1 = no pass, they are dropped and Build 3 stands alone.

## Facts
1. **Readers of the map shape:** `messages/permissions.ts:139-180` `laneMemberOf`, called twice in `canActOnMessage` (the visibility exception :206-214; the envoy rerun branch ~:262-268); client `sessionPage/sessionPageProjections.ts:350` `viewerLanesIn` (used :322, :952); client `sessionLayout/channelClaims.ts:80-94` (the ⏳ `channelLaneFrom` claim).
2. **Writers of `channel_lanes`:** `channels/lanes.ts:255` (`laneFor`, under `nextLane`'s advisory lock) and `sessions/branch.ts:368` (copy). Unique on (session, slug, lane) and (session, slug, user): `db/schema.ts:4152-4161`, migration 0106.
3. **The view reads the register alone** (`visibleChannelsFor`, `laneViewAllows`): a map-only guest cannot READ their lane today (the exception only lets them act by id), and their next send allocates a new lane.
4. **Stored shape:** `sessions.annex.core["dungeon-crawler-lanes"] = { "user:<id>": "parley:<n>" }`; declared at `cat:shared/annexField.ts:148-163` (`see: ['participant']`); retired at `cat:genres/dungeon-crawler/names.ts:81-88`.
5. **Releases:** by `git grep` on tags, pr-5 (13 Oct) has no map and no Dungeon Crawler; pr-6 (25 Oct) has the register with the map retired. Map-only sessions come from untagged builds of 14–20 Oct only.
6. **`table` in core:** one literal, `sessions/tableLine.ts:20` (used :40, :60): gates whether the line is written and names the channel. Callers `sockets/state.ts:1621, 1797`; `goalsReached.ts:76`. No prompt variable or posting rule hangs on it. Only the Dungeon Crawler declares it (`cat:registry/genres.ts:1690`). No `ChannelDecl` property tells it from the Journal (also `folio`, `voice: 'none'`).
7. The client already gets the viewer's lane as `SessionV1.channels[].mine`.

## The equality test first (if the pass is built)
`channels/laneRegisterPass.int.test.ts`, before the pass: every member × every row through `laneViewFor` / `laneViewAllows` and `canActOnMessage` (both verbs); the before side frozen as a checked-in fixture; the after side is the pass with the exception removed. Assert: acts identical for every filed lane; reads grow by exactly each person's own filed lane and nothing else; the owner unchanged; a second call files nothing. Fixtures: owner and two guests, map-only; a guest already holding a register row on another lane; a lane number another person's row holds; a person no longer a member; a value that is `main`, malformed, or names a shared channel; a session with no map.

## Build
1. **Plan and write** (pass): `plannedLaneFilings(db, sessionId)` (read only; the shape rule moves here from `laneMemberOf`), `fileOldLanes(tx, sessionId)` under `nextLane`'s lock, inserting as `laneFor` does, on-conflict-do-nothing, never touching the annex.
2. **Boot pass** (pass): `fileOldLanesAtBoot`, registered in `startup/index.ts` after `plugins`, `doneMarker: 'lane-register'`, no `failsHealth`; one select of sessions whose annex holds a declared map key, nothing else when none do; one transaction per session; a throwing session logged and skipped, then the pass rejects so the next boot retries; entries left for data reasons logged once and not failures. Tests: second boot byte-equal; an empty install pays one statement; a failing session retried.
3. **One rule.** Remove `laneMemberOf` and the exception in `canActOnMessage`. The envoy rerun asks `laneOwner(…) === userId`. `viewerLanesIn` reads `channels[].mine`. `sessionMessages.laneEnvoySwipe.int.test.ts` and the vis-1 pin are turned (with the pass: run it first, same answers; without it: the fixture gets a register row as real play writes it, and the map-only pin asserts the new, stated behaviour).
4. **Unfiled entries** (pass): left, logged, and the exception removed anyway (it only allowed acting by id on rows the person cannot read). The fixture lists exactly the acts that go.
5. **SDK ★.** `ChannelDecl.table?: true` and `tableChannelOf(shape)`; `TABLE_CHANNEL`, `TABLE_CHANNEL_DECL` move into the SDK, the catalogue re-exports them and the declaration carries the marker. ⏳ `tableChannelOf` also accepts an unmarked `table` channel with `folio` and `voice: 'none'` (plugin bundles built earlier). Refused: two table channels, or a voiced one. SDK tests.
6. **Core reads the declaration.** `sayOnTable` uses `tableChannelOf`. New `tableLine.int.test.ts`: declared, undeclared, a differently slugged table.

## Stored data
No migration. Rows are inserted only (pass); the annex is never rewritten. Report the Dungeon Crawler shape hash if it moves.

## Files owned
New `channels/laneRegisterPass.ts` + tests (pass); `messages/permissions.ts`; `sessions/tableLine.ts` (the slug only); `startup/index.ts` (one entry, pass); client `sessionPageProjections.ts`; `sdk:descriptors.ts` + tests; `cat:shared/ui/conversation/tableChannel.ts`; INTEGRATING §1h and `sdk:widgets.ts:1884`; NOMENCLATURE rows and §25.

## Not in this lane
`goalsReached.ts` (cpl-F); the `main` anchor; `channelLaneFrom` in stored layouts; dropping the annex declaration; `lanePush.ts`.

## ★ list
`ChannelDecl.table`, `tableChannelOf`; the two refusal sentences; the log lines `[lane-register] session #‹id›: ‹n› lane(s) filed, ‹m› left (‹reason›)`; task and marker `lane-register`.

## Risks
A lane the pass misses: the person keeps what they have today (no read) and gets a fresh lane on their next send. An uninstalled plugin's sessions are never filed once the marker is written. A plugin genre with its own map on a shared channel loses the guest's envoy rerun (the register cannot hold shared lanes). Branch copies carry the map and are filed like any session.

## Done
Equality, second-boot and retry tests green (pass); `tsc` 0; `channels`, `messages`, `sockets` lane tests green; `sdk:test` three standing. Report under 700 words.
