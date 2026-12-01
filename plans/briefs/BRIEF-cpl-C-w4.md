# BRIEF cpl-C-w4 — Back on the channel you are in (CP4) — 2026-11-20

Supervisor: cpl-C. App repo `/home/jody/github/serene-pub`. Edit tool for existing files; Write only for new files.

## Goal
Owner ruling CP4 (2026-11-20, quoted): "Back takes the newest turn on the channel you are in". G3A (2026-11-18): "Several story channels, each with its own scenes and rounds".

A genre may declare several story channels (built by a sibling worker; read `src/lib/server/channels/storyChannels.ts`: `MAIN_STORY_LANE`, `storyChannelsOf(shape)`, `isStoryLane`, `storyLanesOfGenre`, `storyLanesOfSession`; and `replayStoryLane(db, sessionId, lane = MAIN_STORY_LANE)` / `laneOf` in `src/lib/server/pipelines/routines/moments.ts`). Back takes the newest turn **of the story lane the composer is on**. **No shipped genre declares more than one story channel: every shipped genre's Back, Forward, Regenerate, their payloads and the number of SQL statements must stay exactly as today.** The proof is `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` + its fixture (recorded from today's code: Story and Chat rewind state, Back unit ids, tallies). It must pass unchanged; never edit it or its fixture.

## Files owned
- `src/lib/server/sessions/rewind.ts`
- `src/lib/server/sockets/sessions.turns.ts` (the Back/Forward press handler only)
- `src/lib/shared/sockets/types.ts` (`Sockets.Sessions.RewindTurn.Params` only)
- `src/lib/shared/sessions/rewind.ts` (+ its test if one exists: `find src -name "rewind*.test.ts" -path "*shared*"`)
- `src/lib/client/components/sessionPage/requests/rewindTurn.ts` (+ `rewindTurn.test.ts`)
- `src/routes/sessions/[id]/+page.svelte`: ONLY the `rewindPresses(socket, () => sessionId)` line (~312)
- `src/lib/client/sessions/store/derive.ts`: ONLY `rewindOf` (+ `derive.test.ts`)
- `src/lib/client/components/sessionPage/sessionPageData.svelte.ts`: ONLY the `rewind` derived line (~516)
- NEW test `src/lib/server/sessions/rewind.storyChannels.int.test.ts`

## Build
**Server (`sessions/rewind.ts`)**
1. `turnUnitReads`: add `genre: once(async () => getGenre(await sessionGenreOf(db, sessionId)))` and make `backStep` read it (so the genre id is read once per set, as today: `backStepOf` already does `sessionGenreOf`); add `storyLanes: once(async () => storyChannelsOf((await genre())?.shape))`; `replay` becomes keyed by lane (`byKey((lane: string) => replayStoryLane(db, sessionId, lane))`). No new statement for a shipped genre.
2. `buildTurnUnit(db, sessionId, opts, at, reads, requested = MAIN_STORY_LANE)`: the lane is `requested` when it is `main` or a story lane of the genre (`(await reads.storyLanes()).includes(requested)`), else `main` — resolve it without any read when `requested === MAIN_STORY_LANE`. Every "story" filter becomes that lane's rows: `main` → `inArray(m.channel, STORY_LANES)` exactly as today; another lane → `eq(m.channel, lane)`. The floor (first person line), the unit, `replay(lane)`. `TurnUnit` gains `lane: string` (the lane the unit is on; internal). Regenerate (`includePersonLines: false`) always uses `main`.
3. `turnUnitOf(db, sessionId, opts, lane?)` and `rewindUnitIds(db, sessionId, lane?)` pass the lane through (default main).
4. `rewindTurn` opts gain `channel?: string` (JSDoc: the composer's channel; Back takes that story lane's newest turn, else `main`'s — the Lair's Sanctum takes `main`'s). Requested lane = `laneOf(opts.channel)` for Back, `main` for Regenerate. After the unit: `retallyStoryLane(t, sessionId, unit.lane)`. Rows the unit's runs wrote on any channel go with it, as today; later lines on other channels stay, with their state and tally. Forward is unchanged (one stack per session; Back keeps the whole tally document as it found it and Forward writes it back). Do not change what a new line does to the stack.
5. `retallyStoryLane(db, sessionId, lane = MAIN_STORY_LANE)`: replays that lane only; the others stand.
6. `rewindStateOf`: everything as today for `main` (top-level fields). When `(await reads.storyLanes()).length > 1`, add `channels: { [lane]: { back, backTakes? } }` for each story lane OTHER than `main`, computed the same way as the top-level `back` / `backTakes` (factor the backTakes block into a helper that takes the lane; the replies filter is that lane's rows). Absent for every shipped genre (no extra read, no key).
7. Module note: say Back takes the newest turn of the story lane the composer is on (CP4), `main`'s when the composer is on a channel that is not a story lane; Regenerate stays on `main`; Forward is one stack per session and a new line on any channel replaces it.

**Socket (`sessions.turns.ts`, `types.ts`)**
8. `RewindTurn.Params` gains `channel?: string` with JSDoc: `🚧 The composer's channel (CP4): Back takes the newest turn of that story channel, else main's. Forward ignores it.` The handler passes `channel` to `rewindTurn` only (a string; anything else is ignored), never to `forwardTurn`.

**Shared (`shared/sessions/rewind.ts`)**
9. `RewindState` gains `channels?: Record<string, RewindChannelState>`; new `export interface RewindChannelState { back: string | null; backTakes?: RewindBackTakes }` (JSDoc: 🚧 Back's state on one further story channel (CP4); sent only when the genre declares more than one story channel). `rewindStateOf` (the reader) reads `channels` defensively (each entry's `back` string|null, `backTakes` through the same parse as the top level — factor it) and returns it only when present and non-empty.
10. `rewindStateWith(session, messages, channel?: string)`: lane = `channel` canonical (`main:1` → `main`; use `parseChannel`/`formatChannel` from `@serene-pub/sdk` or the shared channel helper the file can import in browser code). When `channel` names a lane in `state.channels`: start from that entry's `back` / `backTakes`, and read Back's newest-person / newest-story lines and the staleness walk over that lane's rows (`m.channel === lane`); Regenerate stays computed on `main`'s rows. Otherwise: exactly today's computation. The returned state never carries `channels` (it is the composer's view); `rewindStateOf` keeps it.

**Client**
11. `rewindPresses(socket, sessionId, channel?: () => string | null | undefined)`: Back's params add `channel` only when the composer's channel is not `main` (canonical), so a shipped genre's emit is byte-identical; Forward never sends it. Update the module note (they take one optional param).
12. `+page.svelte` ~312: `rewindPresses(socket, () => sessionId, () => data.composerChannel)`.
13. `derive.ts` `rewindOf(record, rows, channel?)` → `rewindStateWith(record, rows, channel)`; `sessionPageData.svelte.ts` ~516: `rewindOf(record, rows, composerChannel)`.

## Tests
- NEW `src/lib/server/sessions/rewind.storyChannels.int.test.ts`: the test genre is a fixture only — mock `@serene-pub/sdk` `getGenre` for one fixture genre id with shape channels `main` and `side` (`lore: "story"`), `history: undefined` (Back takes a whole turn) — pattern `src/lib/server/sessions/rewind.int.test.ts` ~70–90 and its "rows written straight (no model)" cases; also mock `getSessionGenre` (`$lib/server/pipelines/entities/sessionGenres`) if a path reads it (pattern `src/lib/server/channels/audience.int.test.ts` 20–33). Rows written straight. Cases:
  (a) a person line and a reply on `side`, then a NEWER person line and reply on `main`, plus a value anchored to the `main` line (an `attribute_values` row with `validFromMessageId` = that line; see how rewind tests write one) and the tally noted (`noteLineLanded` per line, or `retallyStoryLane` per lane): `rewindTurn({ channel: "side" })` takes exactly side's two rows; the `main` rows stay live, the value stays, `turn_tally.lanes.main` is byte-equal to before; side's tally is the replay of what is left;
  (b) `forwardTurn` brings side's rows back and the tally document equals the one before Back;
  (c) `rewindTurn({ channel: "notes" })` (a channel that is not a story lane) and `rewindTurn({})` take `main`'s newest turn;
  (d) `rewindStateOf` carries `channels.side` (with `back` null and `backTakes.throughId` = side's newest row) for the fixture genre, and no `channels` key for a Story session;
  (e) Regenerate's verdict (`turnUnitOf(..., { includePersonLines: false })`) stays on `main`.
- Shared: `rewindStateWith` with `channels` and a `channel` picks that lane's `back` and lane rows; without a channel or with `main` it is today's result (byte-equal to calling it without the third argument on the same inputs); `rewindStateOf` round-trips `channels`.
- Client: `rewindTurn.test.ts` — Back on `side` sends `{ sessionId, channel: "side" }`; on `main` (and `main:1`) sends `{ sessionId }` only; Forward never sends `channel`. `derive.test.ts` — `rewindOf` passes the channel.
- Re-run, unchanged and green: `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts`, `src/lib/server/sessions/rewind.int.test.ts src/lib/server/sessions/rewind.noFloor.int.test.ts src/lib/server/sessions/rewind.sharedReads.int.test.ts` (the shared-reads test pins how many reads a set makes: it must not move), the socket turn tests that touch Back (`grep -ln "rewindTurn" src/lib/server/sockets/*.test.ts`).
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (list errors in files you did not touch, do not fix them).

Test command (the ONLY way you run vitest; one at a time; paths first; never `-u`; never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-C-w4-<n>.log 2>&1"`
Int tests that open a DB inside an `it`: `vi.setConfig({ testTimeout: 60_000+ })`. Data dir `fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-c-back-"))`, removed in afterAll. DOM tests (`*.dom.test.*`), if you touch one, under the same capped scope.

## Rules (quoted)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build`.)
- Edit tool only for existing files (no sed/python/shell rewrites). No `git checkout/restore/stash/add`. Never `kill -9`. No `prettier --write`. No migration.
- Inside `db.transaction(async (tx) => …)` use only `tx` (rewind's transactions use `t`; keep every read inside on `t`).
- Browser code (shared + client): no `crypto.randomUUID`, no `navigator.clipboard`. Views never toast.
- Comments state the rule, never history ("no longer", "used to", "previously", "now" banned in comments). It is a session, never a chat. No other product's name.
- Do not touch: `pipelines/runtime/host.ts`, `host.loreWrites.ts`, `state/storyTime.ts`, `state/clockMoves.ts`, `lorebooks/sessionLine.ts`, `sockets/scenes.ts`, `src/lib/client/lorebooks/**`, `sessions/branch.ts`, `messages/store.ts`, scenes/summaries/settle/close-out files. If Back's work needs `host.ts` or `clockMoves.ts`, stop and report.

## Stop and ask when
A file outside Files owned must change; a shipped-genre test moves (replay fixture, shared-reads counts); a name not given here is needed.

## Report (final message)
Each change as file:line; tests with log paths and pass/fail counts; the replay test's result; tsc; what you found if a clock move or state anchored to the other lane blocked Back (report, do not fix); anything skipped.
