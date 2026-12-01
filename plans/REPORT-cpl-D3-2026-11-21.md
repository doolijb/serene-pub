# REPORT cpl-D3 — one settle point per story channel (CP10) — 2026-11-21

Supervisor's report, condensed by the lead. Built; scope review: one comment finding, fixed. For every shipped genre (`main` only): no statement added, the new column stays NULL, event payloads unchanged, all five reference fixtures byte-identical, none re-recorded. Not seen in a browser.

## Built (paths under `src/lib/server/` unless marked)
1. **Reference first:** baseline 13 files / 107 tests before edits. New `sessions/settle.perLane.int.test.ts` (cases a–j on a `main` + `side` + `table` genre): a summary on side settles side only; Close out then files main's lines; Back on main works, on side refuses; lane points beside the session-wide line; a table line counts as main's; per-lane forward-stack cap; second boot byte-equal; a one-lane genre costs no extra statement; Close out's target with a line on no story channel; a scene close settles its own lane; sources spanning lanes; the imprint filter per row.
2. **Schema:** `db/schema.ts` 2913–2925 `settledByLane: jsonb("settled_by_lane")`; generated `drizzle/0177_regular_lilith.sql` (`ALTER TABLE "sessions" ADD COLUMN "settled_by_lane" jsonb;`), snapshot, journal. No boot pass. `db/settledByLane0177.int.test.ts`.
3. **`sessions/settle.ts`:** the integer stays "every lane is settled through here" and the fold line (the floor). `SettleTarget` (76): a number (every lane), `{ lanes, cap? }`, `{ sources, lane?, cap? }`; `settledLinesOf` (136), `settledLineOf(db, sid, lane = main)` (202), `settledPointSql` (215), `mergeSettleResults` (224), `settledLinePayloadOf` (250), `assertRetractable` by the row's own lane (277), `settleThrough` (314: one lane → today's code, map never read or written; several → per-lane points and caps, the floor rises to just below the oldest unsettled live line, entries at or below the floor dropped, empty map stored NULL), imprints above the floor stay `standing` (576), `announceHistorySettled` one event per moved lane (615), `settleOnWrite` (677).
4. **Callers:** `sockets/scenes.ts` 923 (the scene's own lane); `sockets/entries.ts` 1232, `pipelines/runtime/host.ts` 7302, 7591, 7779 (`{ sources }`); `lorebooks/ownBook.ts` Apply 2689, automatic apply 3210–3340 (the closed scene's lane; Close out stays the plain number), 3346.
5. `sessions/closeOut.ts`: each lane's stretch starts after its own point (same 4 statements with one lane). 6. `sessions/rewind.ts` 374, 606: Back refused when any row of the turn is at or below its own lane's point. `lorebooks/imprints.ts` 642 per row.
7. **Payload/client:** `sockets/sessions.shared.ts` 819 (`settledLine` = main's; `settledLineBy` for shared story channels only); `shared/sockets/types.ts`; `shared/sessions/rewind.ts` + `rewind.perLane.test.ts`; `sessionPageProjections.ts`.
8. **SDK (additive):** `sdk/src/sessionDossier.ts` `settledThroughBy`; `sdk/src/events.ts` `history-settled@1` description (uses the payload's existing `lane`); `core-catalog/components/shared/messages/SessionContainer.svelte` `settledLineOn(channel)`; `sdk-tests/coreConversationScenes.test.ts`.
9. **Docs:** `docs/sessions.md` ~291, `docs/summarization.md` ~84, ~88, SDK guide `writing-lore-from-a-pipeline.md` ~49, NOMENCLATURE rows *settle line*, *settled*, *story channel · story lane*, §25 (CP10 2026-11-21 supersedes CP5 2026-11-20 for story channels).

## Statement counts (`main`-only; before = after)
Story reply send 1: 2401; send 10: 3480; Summarize all 720; Settle 60; Close out 659; Chat Close out 51. `settledLineOf` 2 → 2; `assertRetractable` 3 → 3; a moving `settleThrough` 15 → 15.

## Tests
`server/sessions` + `shared/sessions` + conformance + 0177: 137 files / 1168 pass; `lorebooks` + `scenes` 86 / 876; `sessionPage` 154 / 1118; `server/sockets` 496 / 497 (`sessions.lairUnknownEntries.int.test.ts`, see Open); `pipelines/runtime` 201 / 202 (standing `guideGrounding`). `sdk:test` 5091, the three standing. tsc 0.

## ★
1. Column `settled_by_lane` / `settledByLane`. 2. Lines on a channel that is not a story channel settle with `main`. 3. Sources spanning lanes: each lane through its own newest source; a scene summary only its own lane. 4. A scene close settles that scene's lane. 5. Close out settles every lane through one point (main's stays the session's newest message; a further lane's lines inside a closed scene not yet applied are settled too, as today). 6. Apply per lane; the held-back cap session-wide. 7. `SessionDossierV1.settledThroughBy`; the event's new description: *A story lane's settle line moved: Back no longer reaches the message the payload names, or any earlier line on that lane. The payload's lane names the story lane (absent: main, which also carries every line on no story channel); a write that moves several lanes raises one event per lane.* Nothing is emitted when only the session-wide line rises. 8. Payload `settledLineBy`; app names `settledLinesOf`, `SettleTarget`, `SettleResult`, `SettledLaneMove`, `settledPointSql`, `mergeSettleResults`, `settledLinePayloadOf`.
Inherent: one rarely summarized story lane holds the session-wide line, and so compaction, back until Close out.

## Deviations
A plain-number target still means "every lane" (existing tests unedited). A floor guard: the session-wide line rises only when one of THIS session's live lines lies at or below the new value (message ids are global), no added statement. A docs worker appended §25 with a shell append (checked intact).

## Noticed, not done
Generated docs (`src/lib/generated/docs/`) stale for the event description; SDK comments in `sdk/src/genres.ts`, `contracts/src/outlets.ts` still say one line; a private story channel left out of `settledThroughBy` (CP8) draws main's mark in the messages component; prettier warnings; archex index.

## Open
`sockets/sessions.lairUnknownEntries.int.test.ts` fails its after-turn statement ceiling (200 against 82; totals +2; about 116 statements moved from during the turn to after it). The supervisor believes it is from an unstaged lane, not this one; unproven. For full run 35.
