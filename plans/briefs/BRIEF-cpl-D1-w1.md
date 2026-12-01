# BRIEF cpl-D1-w1 — the fixed scene-lane reference (record BEFORE any code change) — 2026-11-20

Supervisor: cpl-D1. You are a `lane-worker`. App root `/home/jody/github/serene-pub`; paths below are under `src/lib/server/` unless absolute.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this task.)

**Tool rules (broken by a worker in every lane today — do not):** create your two new files with the Write tool; never edit any existing file. No scripted rewrites (python/sed/awk/perl), no `cat >>`/heredoc into repo files, no `prettier --write`. No git command that changes the index or the tree (`add`, `checkout`, `restore`, `stash`, `commit`). Never `kill -9`. Never a migration.

## Goal
A fixed reference of how scenes behave today, recorded from the code as it stands, which later changes in this lane are compared against. Nothing else in the repo changes.

New files (the only files you may create; edit nothing else):
- `src/lib/server/scenes/sceneLaneReference.int.test.ts`
- `src/lib/server/scenes/fixtures/sceneLaneReference.json` — written ONLY by the test when `CPL_D_RECORD=1`.

## Model to copy
`src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` (read it whole): same mocks (db, embedding, vectorization queue, the `emitSessionEvent` spy, the `FakeAdapter` for model calls), same `session()` / `send()` / `statementsOf()` / `counts()` / `routineRunsAfter()` / `maxRunId()` helpers, same record/compare block (`recording = process.env.CPL_D_RECORD === "1"`; compare every fixture key with `toEqual` and the key sets). Header comment: what it records and why (rule-stating, 🚧, "Record with `CPL_D_RECORD=1`"; no history words: never "no longer", "used to", "previously", "now").
**Difference:** do NOT mock `$lib/server/sockets/utils/broadcastHelpers` — the real push path must run. Pushes are captured with a recording socket server (below). `vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 })`. Temp dir prefix `serene-pub-vitest-cpl-d1-ref-`.

## The recording socket server
Copy the pattern of `recordingIo` in `src/lib/server/sockets/sessions.lairWhisperRoom.int.test.ts` (~214–252) but with TWO sockets, one per user (owner and guest), each in its own room `user_<id>`, each socket's `interest` = `scenes:list#<sid>`, `scenes:cues#<sid>`, `scenes:scenedMessageIds#<sid>`, `scenes:openScenes#<sid>`. `io.to(room).emit(event, payload)` records `{ room, event, payload }`. Built per session after the session exists. Pushes recorded = the recorded emits whose event starts with `scenes:`, each as `{ to: "owner" | "guest", event, payload: norm(payload) }`, in emit order.

## Normalising (`norm`)
`JSON.parse(JSON.stringify(x))`, then every string value matching `/^\d{4}-\d{2}-\d{2}T/` becomes `"<time>"` (keys kept). Nothing else is removed. Keep concrete ids (the file always runs alone, so ids are deterministic).

## The four exits, as replies (`exits(sessionId, userId)`)
Call the REAL handlers in `sockets/scenes.ts` with `fakeSocket(userId)` and a no-op emit, and record `norm` of each return:
- `sceneListHandler.handler(sock, { sessionId })` → `list`
- `sceneCuesHandler.handler(sock, { sessionId })` → `cues`
- `scenedMessageIdsHandler.handler(sock, { sessionId })` → `scened`
- `sceneOpenScenesHandler.handler(sock, { sessionId })` → `openScenes`
A handler that throws or returns `{ error }`: record `{ error: <message> }` (never let it fail the test).

## Users
`createTestUser(db, "ref-owner")`, `createTestUser(db, "ref-guest")`. The guest joins each session by `db.insert(schema.sessionGuests).values({ sessionId, userId: guestId, isPlayer: false })` right after the session is created (before any line).

## Story · Living (preset seedKey `core-story-living`, one character, the book attached as in the model) — 8 sends
`fakeSocket(ownerId)` for sends carries the recording io (`{ user: { id, isAdmin: false }, io }`). Before line 1: `setWorld(location = "the mill")`. Before line 4: `setWorld(location = "the road")`. Before line 6: `noteTimeAction(db, { sessionId, cause: "person" })` (from `scenes/boundaryWatcher`). After line 6 (outside the statement count): **End scene here** — read the session's open scene (`scenes` row with `openedAtMessageId` not null and `closedAtMessageId` null on channel `main`); if there is none, throw an error saying so (the recording must show it). Call the real `sceneCloseHandler.handler(fakeSocket-with-io(owner), { sessionId, sceneId, atMessageId: <newest live main line id> }, emitRec)` where `emitRec` records `{ event, payload }` (await thunks: `typeof data === "function" ? await data() : data`). Record `storyEndScene = { reply: norm(return), emitted: [...], pushes: [...] }`.
`setWorld` as in `scenes/sceneBoundaries.int.test.ts` ~137–146 (`attributeValues` insert, `slotId: "core:slot/location@1"`, `value: { v }`, `ownerKind: "session"`, `updatedBy: "run:test"`).

Per send record (statement count measured around the send ONLY, exactly as the model does):
```
{ line, asked, routineRuns, statements: counts(sql),
  clock: { year, month, day, ... every storyClock* column of the session row },
  boundaries: (await sceneBoundariesOf(db, sid, { depth: 2, every: 2 })).boundaries.map(b => ({ at: b.at, trigger: b.trigger, reason: b.reason })),
  cues: scene_cues rows of the session ordered by id, each { id, channel, atMessageId, trigger, state, reason },
  scenes: scenes rows of the session ordered by id, each { id, channel, openedAtMessageId, closedAtMessageId, name, summaryStatus },
  owner: await exits(sid, ownerId), guest: await exits(sid, guestId),
  pushes: the scene pushes recorded during this send }
```
(Project boundaries to exactly those three keys: a later field is compared elsewhere.)

## Chat (preset `core-chat-basic`, no character, as in the model) — 3 sends, the same per-send record.

## The Lair (preset `core-lair-default`)
Create it through `sessionsCreateHandler` as the model does (look at `sockets/sessions.lairWhisperRoom.int.test.ts` for what a Lair session needs; one character if it needs one), attach the book, add the guest. Then with `insertLegacy` (`messages/store`): one owner line on `main` and two owner lines on `sanctum`. As the owner, call the real `sceneOpenHandler.handler(fakeSocket-with-io(owner), { sessionId, channel: "main", atMessageId: <main line> }, emitRec)` and the same for `channel: "sanctum"` at the FIRST sanctum line. Then insert one open scene cue directly: `scene_cues` `{ sessionId, channel: "sanctum", atMessageId: <second sanctum line>, trigger: "dayCrossed", state: "open" }` and one on main at a later main line you insert (`{ channel: "main", trigger: "dayCrossed", state: "open" }`). Then, with the recording io, call the real push functions: `pushSceneList(io, { sessionId, userId: ownerId })`, `pushSceneCues(io, sessionId)` (boundaryWatcher), `afterBoundaryPlaced(io, { sessionId, userId: ownerId, lorebookId: null, closedSceneIds: [] })`.
Record `lair = { sanctumLineIds: [the sanctum line ids, every row on a sanctum lane in the session, sorted], owner: exits(owner), ownerPushes: pushes to the owner }` and SEPARATELY `lairGuest = { guest: exits(guest), guestPushes: pushes to the guest }`.

## Two boots
After all sessions: read `registrations`, `routine_groups`, `scene_cues`, `scenes` (all rows, ordered by id, `norm`ed) and each session's `turn_tally`; `bootstrapPipelines(db)` twice; read again; `expect(after).toEqual(before)`. Not written to the fixture.

## The comparison (`it("matches the fixture")`)
Recording: write `{ storyTurns, storyEndScene, chatTurns, lair, lairGuest }` (2-space JSON + newline) and return.
Comparing: every key except `lairGuest` with `toEqual` against the fixture, plus the key-set check. For `lairGuest` assert the INTENDED change: the expected value is the recorded `lairGuest` with, in every payload (replies and pushes): `sceneList` rows whose `channel`'s slug is `sanctum` removed; `cues` rows whose channel's slug is `sanctum` removed; `scenes` (openScenes) rows whose channel's slug is `sanctum` removed; and `scenedMessageIds` entries that are in `lair.sanctumLineIds` removed (slug: `parseChannel(ch).slug` from `@serene-pub/sdk`). Then `expect(current lairGuest).toEqual(expected)`. Put this in its own `it("the Lair's guest no longer receives the Sanctum's scenes")` — wording without history words: `it("the Lair's guest receives nothing of the Sanctum's scenes")`. It is EXPECTED TO FAIL until a later worker builds the narrowing; that is the point.

## Running (only under the shared lock, paths first, never `-u`)
```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "CPL_D_RECORD=1 npx vitest run src/lib/server/scenes/sceneLaneReference.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-D1-w1-rec.log 2>&1"
```
Iterate on the TEST (never on any other file) until the recording run is green. If a step cannot be done as written (e.g. no open scene after line 6, a handler refuses), do not change the scenario silently: record what happens if it is data, or stop and say exactly what failed in your report. Then delete the fixture ONLY if you must re-record because the test itself changed; once the test is final, record one last time, then run TWICE without the variable (`cpl-D1-w1-cmp1.log`, `cpl-D1-w1-cmp2.log`): every test green except `the Lair's guest receives nothing of the Sanctum's scenes`, which must fail, and fail only on Sanctum items (quote the diff head in your report). Never set `CPL_D_RECORD` after that. Never pipe vitest into `head`.
Typecheck the file: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . 2>&1 | grep sceneLaneReference` (empty). Comments state the rule, never history. It is a session, never a chat.

## Report (your final message, under 400 words)
Files created; the scenario as recorded (which lines placed which scenes and cues; whether *End scene here* bound to line 7 and what opened there; Story statements per send; Chat's); the three log paths with totals; the failing Lair-guest assertion's diff head; anything you could not do as written.
