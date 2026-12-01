# BRIEF cpl-D2-w1 — the fixed scene-summary reference (record BEFORE any code change) — 2026-11-20

Supervisor: cpl-D2. You are a `lane-worker`. App root `/home/jody/github/serene-pub`; paths below are under `src/lib/server/` unless absolute.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this task.)

**Tool rules (broken by a worker in every lane — do not):** create your two new files with the Write tool; never edit any existing file. No scripted rewrites (python/sed/awk/perl), no `cat >>`/heredoc into repo files, no `prettier --write`. No git command that changes the index or the tree (`add`, `checkout`, `restore`, `stash`, `commit`). Never `kill -9`; never signal any `node build/index.js` process (a browser walk runs on port 5220). Never a migration. Comments state the rule, never history (no "no longer", "used to", "previously", "now" as history). It is a session, never a chat.

## Goal
A fixed reference of how scene summaries, earlier scenes, close out, settle and the table line behave today, recorded from the code as it stands. Later changes in this lane are compared against it and must leave every shipped genre byte-for-byte equal. Nothing else in the repo changes.

New files (the only files you may create; edit nothing else):
- `src/lib/server/scenes/sceneSummaryReference.int.test.ts`
- `src/lib/server/scenes/fixtures/sceneSummaryReference.json` — written ONLY by the test when `CPL_D_RECORD=1`.

## Model to copy
`src/lib/server/scenes/sceneLaneReference.int.test.ts` (read it whole; it is the previous lane's reference and it works): the same mocks (db, embedding, vectorization queue, the `emitSessionEvent` spy, the `FakeAdapter`), the real broadcast path with the two-socket `recordingIo` (owner and guest), `norm`, `fakeSocket`, the session creation helpers, the `setWorld` helper, `counts()`/statement measuring, the record/compare block (`recording = process.env.CPL_D_RECORD === "1"`; compare every fixture key with `toEqual` plus the key-set check). Header comment: what it records and why, 🚧, "Record with `CPL_D_RECORD=1`". `vi.setConfig({ testTimeout: 300_000, hookTimeout: 180_000 })`. Temp dir prefix `serene-pub-vitest-cpl-d2-ref-`. The date pinned as that file pins it.
FakeAdapter: keep its three kinds; any other prompt (the summarize steps: batch, synthesis, naming, cast) answers deterministically (e.g. the reply's "They walk on." is acceptable for a summary; a naming step may need a short name: look at what the summarize spec's nodes parse and give each a valid fixed answer, keyed by a phrase of its prompt). Record which kinds were asked per step, as the model does.

## Quiescence (background summaries)
Scene summaries start in the background (`runSceneSummaries`, not awaited: the scene summaries routine, *Summarize all*, Close out). Every measured window (a send, a press) ENDS only after the background work has finished: poll (25–50 ms) until no `scenes` row of the session is `summaryStatus = 'running'` and the activity store (`$lib/server/utils/activityStore`) holds no unfinished scene-summarize activity for the owner, stable over 3 consecutive polls, max 60 s (on timeout throw, naming what is still running). Statement counts span the send/press AND that wait, so a background run's statements count deterministically. If counts still differ between your two compare runs, say exactly which entries vary in your report and drop only those counts from the fixture.

## Story · Living (preset seedKey `core-story-living`, one character, the book attached as in the model) — 10 sends
Users `createTestUser(db, "ref2-owner")`, `createTestUser(db, "ref2-guest")`; the guest joins each session (`sessionGuests`, `isPlayer: false`) right after it is created.
Scenario (so that several scenes close and become due): `setWorld(location = "the mill")` before line 1; `"the road"` before line 4; `noteTimeAction(db, { sessionId, cause: "person" })` before line 6; `"the inn"` before line 8. After line 6 (outside the count) *End scene here* exactly as the model does it, via the real `sceneCloseHandler`.
Per send record:
```
{ line, asked, routineRuns, statements,
  due: (await sceneSummaryDueOf(db, sid, { depth: 2 })),          // whole answer
  scenes: rows ordered by id: { id, channel, openedAtMessageId, closedAtMessageId, name, summary, summaryStatus, summaryOrigin, processedBySpecId, historyEntryId },
  earlier: await earlierScenesOf(db, sid),                          // whole array, normed
  earlierBlock: the reply prompt's earlier-scenes block text, or null,
  settled: { line: await settledLineOf(db, sid), column: sessions.settledMessageId },
  pushes: the recorded pushes during the send whose event starts with "scenes:" or "sessions:summar", as { to, event, payload } }
```
`earlierBlock`: the block laid out for `core:var/earlier-scenes@1` (`pipelines/prompt/assemble.ts` ~589, ~837 `layout("earlierScenes", …)`) as it appears in the prompt the reply call received (`FakeAdapter.injected`): find its exact text by the layout's wrapper/heading and cut it out; null when absent. With the default budget nothing may lose a line, so the block may never render: then, in the same test setup before the Story session's first send, shrink the context the run reads (the connection's or preset's context size, whatever `budget.total` is computed from — find it) so that by send 10 the oldest scenes' lines are cut and the block renders. Say in your report what you set and from which send the block appears. If you cannot make it render, record null and say so.

## After the sends (Story), each its own fixture key, statements measured (with quiescence)
1. `summarizeAll`: the real `sceneProcessAllHandler.handler(fakeSocket-with-io(owner), { sessionId }, emitRec)` → `{ reply, emitted (event names + normed payloads), scenesAfter (as above), statements }`.
2. `settle`: take the OLDEST closed scene whose summary is not `done` by a person (any closed scene if none is left); save a summary as a person through the real `saveSceneSummary({ by: "person", userId: owner, params: { scene: { id, summary: "The mill is behind them." , …whatever the params type needs } }, io })` (read `Sockets.Scenes.Update.Params`). Record `{ before: { line, column }, after: { line, column }, sceneId, filedUnder: the history entry id each attribute value / config row of the session at or before the new line carries after the fold (rows ordered by id: { id, slotId, historyEntryId, anchorMessageId-or-equivalent column }), earlierAfter: earlierScenesOf, statements }`. Read `sessions/settle.ts` `compactThrough` / `historyEntryAt` to see what "filed under" writes and record that.
3. One more send (send 11) recorded like the per-send record (`afterSettleSend`).
4. `closeOut`: `stretchBefore: await closeOutStretchOf(db, sid)`; then the real `sessionsCloseOutHandler.handler(fakeSocket-with-io(owner), { sessionId }, emitRec)` → `{ stretchBefore, reply, filed: the filed scenes' rows (id, channel, opened, closed, name, summaryStatus), emitted, pushes (owner and guest), scenesAfter, settledAfter, statements }`. Then press Close out again → record its refusal sentence (`closeOutAgain`).
5. `summarizeWorld`: the real `sessionsSummarizeHandler.handler(fakeSocket-with-io(owner), { sessionId, messageIds: "all", loreType: "world" }, emitRec)` → `{ reply (normed; drop nothing), emittedEvents: event names in order, requestMessageIds: the message ids the summarize run read — take them from the source rows the batch prompt received if you can identify them, else from the handler's reply; say which }`, statements.

## Chat (preset `core-chat-basic`, no character, as in the model) — 3 sends (per-send record), then `chatCloseOut` as item 4.

## Table line (preset `core-dungeon-crawler-default`; look at a test that creates such a session, e.g. grep the seed key under `src/lib/server`)
Two owner lines on `main` with `insertLegacy` (`messages/store`), then one line on another channel the genre declares if any (none needed otherwise). `sayOnTable(db, null, sid, "A potion changes hands.")` (`sessions/tableLine.ts`). Record `{ mainLineIds, row: the written row's { channel, role, content, metadata } }`. And for the Story session: `sayOnTable(db, null, storySid, "x")` → its return (null: Story keeps no table).

## Two boots
After everything: read `scenes` (all rows ordered by id, normed), each session's `sessions.settledMessageId`, `registrations` (all rows ordered by id, normed); `bootstrapPipelines(db)` twice; read again; `expect(after).toEqual(before)`. Not written to the fixture.

## The comparison
One `it` per top-level key is fine, or one `it("matches the fixture")`. Recording: write the whole object (2-space JSON + newline) and return. Comparing: every key with `toEqual` against the fixture plus the key-set check.

## Running (only under the shared lock, paths first, never `-u`, never pipe into `head`)
```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "CPL_D_RECORD=1 npx vitest run src/lib/server/scenes/sceneSummaryReference.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-D2-w1-rec.log 2>&1"
```
Iterate on the TEST only until the recording run is green. If a step cannot be done as written (a handler refuses, no scene becomes due, the routine never summarizes), do not change the scenario silently: record what happens if it is data, or say exactly what failed. Once the test is final, record one last time, then run TWICE without the variable (`cpl-D2-w1-cmp1.log`, `cpl-D2-w1-cmp2.log`): all green both times. Never set `CPL_D_RECORD` after that. Delete your own temp dirs by exact name.
Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . 2>&1 | grep sceneSummaryReference` (empty).

## Report (your final message, under 450 words)
Files created; the scenario as recorded (which scenes closed at which lines; which became due when and whether the routine summarized them, in which mode — review or full; what *Summarize all* queued; which scene the settle used, the line before/after and the entry filed under; Close out's filed scenes and ranges; whether the earlier-scenes block rendered and from which send; the table line's anchor); Story statements per send; Chat's; the three log paths with totals; anything you could not do as written; any count you dropped as unstable.
