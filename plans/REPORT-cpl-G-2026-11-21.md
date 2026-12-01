# REPORT cpl-G — the table slug out of core; lane membership from the register only (CG1) — 2026-11-21

Supervisor's report, saved by the lead. Filing pass (Builds 1, 2, 4) dropped as ruled: no boot pass, no migration, no stored data changed. Nothing needs cpl-F. Scope review: no objection. Not seen in a browser.

**Restored behaviour.** Since the lane register existed, the server asked only `laneMemberOf` (the annex map) and the client only `viewerLanesIn` (the same map), which the Dungeon Crawler stopped writing: a guest could not swipe the Planner in their own lane, against the 2026-10-15 ruling. Now they can, and only there.

## Built
1. **SDK** (`sdk/src/descriptors.ts`): `ChannelDecl.table?: true` (~1440, through `channelDecls` ~1559); `TABLE_CHANNEL`, `TABLE_CHANNEL_DECL` (~1486, ~1494; the declaration carries `table: true`); `tableChannelOf(shape)` (~1615; ⏳ an unmarked `table` folio with voice `none` also counts, for older bundles; undefined when none or two are marked or the marked one has a voice); two refusals in `assertChannelDecls` (~1743, ~1748). The catalogue's `shared/ui/conversation/tableChannel.ts` re-exports: nothing published removed. Test `sdk-tests/tableChannel.test.ts`.
2. **Core reads the declaration:** `sessions/tableLine.ts` 39; `sessions/tableLine.int.test.ts` (five cases).
3. **One rule:** `messages/permissions.ts`: visibility gate is `laneViewAllows` alone (159); the envoy rerun asks `laneOwner(…) === userId` (207); `laneMemberOf` deleted. Client: `viewerLanesIn` (`sessionPageProjections.ts` 349) reads `SessionV1.channels[].mine`; `canControlMessageAs` (255) drops `annex`; `sessionPageData.svelte.ts` 709. `sockets/sessionMessages.laneEnvoySwipe.int.test.ts` rewritten (register-era: own lane allowed, owner's lane and `main` refused, change refused; old-shape: the guest acts on nothing, the owner still does, `laneFor` quietly opens a fresh lane). New `sessionPageProjections.envoyLane.test.ts`.
4. **Docs:** NOMENCLATURE §24 *table channel*, §25; INTEGRATING §1h; `docs/genre-dungeon-crawler.md` ~126 (one upgrade sentence).

## Moved pins
Golden digest 413380777bd336cd → 36a8c7aff223c468. `core:spec/dungeon-crawler-create@1.0.0` b941687d8567e → 1f059f3d9c88e.

## Tests
App targeted sets pass (25 files/188; Dungeon Crawler int, FixTurn, sceneSummaryReference; 21 files/164 after the removal, `media/` included). `sdk:test` 5080/5084, the three standing. tsc 0.

## ★
`ChannelDecl.table`, `tableChannelOf`, `TABLE_CHANNEL` / `TABLE_CHANNEL_DECL` as `@serene-pub/sdk` exports; the sentences *‹genre› marks two table channels, '‹a›' and '‹b›'. A session keeps one table, where the host writes its table lines: mark one.* and *‹genre› channel '‹slug›' is marked the table channel without voice 'none'. The table is written in no voice and nobody speaks in it: declare voice 'none'.*; the docs upgrade sentence.

## Deviations
`sessions/tableLine.storyLanes.int.test.ts` 27 fixture changed to a marked folio. A comment edited after `sdk:build` (the `.d.ts` lags until the next build). `laneMemberOf` export deleted after a re-grep found no caller outside the lane (vis-2's `media/access.ts` had switched to `laneViewAllows`).

## Noticed, not done
`../serene-pub-sdk/guides/channels.md` does not describe `table: true`. The docs never say a guest may swipe the Planner in their own Planner channel. A marked `main` with `voice: 'none'` passes both refusals. archex index cache corrupt.
