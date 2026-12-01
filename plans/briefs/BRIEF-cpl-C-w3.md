# BRIEF cpl-C-w3 — story channels as a list: seats, turns and rounds per story lane — 2026-11-20

Supervisor: cpl-C. App repo `/home/jody/github/serene-pub`. Edit tool for existing files; Write only for new files.

## Goal
Owner rulings (quoted):
- G3A (2026-11-18): "Several story channels, each with its own scenes and rounds" — "The turn order dictates the order of when cast/envoys respond to user messages. The genre/pipelines handle where they pull messages from."
- CP1 (2026-11-20): "The session's round stays the main channel's; a pipeline can ask for any channel's round by name".

A genre may declare several story channels (`ChannelDecl.lore: 'story'`; `main` is always story; read with `channelDecls(shape)` and `channelLoreRole(shape, slug)` from `@serene-pub/sdk`). Each story channel's lane 1 (the bare slug) keeps its own turns and rounds in the turn tally. Lane 2 and up of a story channel (`main:2`) have no rounds, as today. **No shipped genre declares more than one story channel: every shipped genre must behave byte-for-byte as today — tallies, moments, cadences, prompts, AND the number of SQL statements per turn.** The proof is `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` with its checked-in fixture (recorded from today's code, including statement counts per turn): it must pass unchanged. Never edit that test or its fixture.

## Files owned
- NEW `src/lib/server/channels/storyChannels.ts` + NEW `src/lib/server/channels/storyChannels.test.ts`
- `src/lib/server/pipelines/routines/moments.ts`, `turnTally.ts`, `evaluate.ts` (+ `turnTally.test.ts`)
- `src/lib/server/pipelines/entities/publishedValues.ts`
- `src/lib/server/sessions/turnPlan.ts` (the pass in `skipWaitingTurn` only)
- `src/lib/server/sessions/rewind.ts`: ONLY the import in `retallyStoryLane` (`STORY_LANE` → `MAIN_STORY_LANE`); nothing else there (another worker changes Back later)
- NEW test `src/lib/server/pipelines/routines/storyLanes.int.test.ts`

## Build
1. **`channels/storyChannels.ts`** (module JSDoc: what a story lane is, who owns what):
   - `export const MAIN_STORY_LANE = "main"` — the session's main story lane, where `session.round` is read and core's cadences count.
   - `storyChannelsOf(shape: unknown): string[]` — pure: the slug (`parseChannel(d.slug).slug`) of each `channelDecls(shape)` entry whose `channelLoreRole(shape, slug) === "story"`, each once, `main` first (always present).
   - `isStoryLane(lanes: readonly string[], lane: string): boolean` — `lane === MAIN_STORY_LANE || lanes.includes(lane)`.
   - `storyLanesOfGenre(genreId: string | null | undefined): string[]` — `storyChannelsOf(getGenre(genreId ?? STANDARD_GENRE_ID)?.shape)`; the SDK registry (`getGenre` from `@serene-pub/sdk`, as `sessions/rewind.ts` and `sessions/settle.ts` already read it), so it sends **no SQL statement**. `STANDARD_GENRE_ID` from `$lib/shared/sessions/standardGenre`.
   - `storyLanesOfSession(db, sessionId): Promise<string[]>` — `storyLanesOfGenre(await sessionGenreOf(db, sessionId))` (`$lib/server/sessions/annexFields`, dynamic import if a cycle shows).
   - Test (`storyChannels.test.ts`, plain vitest, no DB): every shipped genre (the five core genres: Story, Chat, Guide, the Lair, the Dungeon Crawler — get their declarations from `@serene-pub/core-catalog`'s exported genre declarations or `genres()` after importing the catalogue; find how other tests do it) returns `["main"]`; a fixture shape `{ channels: [{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "notes" }, { slug: "den", lore: "aside" }] }` returns `["main", "side"]`; `isStoryLane`.
2. **`turnTally.ts`**: remove `STORY_LANE` (replace every use in owned files with `MAIN_STORY_LANE`; `rewind.ts`'s one import too). Update the module note and `LaneTally.round` / `tallyTurn` docs: rounds are kept on each story lane (`storyChannels.ts`); `main` is where `session.round` reads. `publishedTurns` stays byte-identical in output. Add `publishedRounds(core: unknown, storyLanes: readonly string[]): Record<string, number>` — for each lane in `storyLanes`: the stored lane's `round ?? 1`; nothing for a lane not listed. Tests in `turnTally.test.ts`.
3. **`moments.ts`**:
   - Split `seatedOf` into the one session read (`turnOrder`, `turnTally` **and `genreId`** in the SAME select — one statement as today) and the seat computation. Seats for `main`, and for any lane that is not a story lane, are computed **exactly as today** (every candidate and every entry, whatever `entry.channel`) — a non-story lane never uses them but computing them keeps the statement count identical (say so in a comment). Seats for a story lane other than `main`: only the turn-order entries whose lane (`laneOf(entry.channel)`; an entry with no channel is `main`) is that lane, through the same `asTallied` / `speakerKey`; candidates do not seat there (people who spoke are added by `tallyTurn`).
   - `noteLineLanded`: `story = isStoryLane(storyLanesOfGenre(genreId), lane)`; a stored lane entry with no `round` that is a story lane other than `main` starts a fresh round before the tally (`{ ...prev, turnsBy: {}, spoke: [], persons: [], round: 1 }`, `turn` / `lastMessageId` / `lastSpeaker` kept); `tallyTurn(prev, line, story ? seats : null)`. `turn-ended` / `round-ended` then carry `round` and `lane` for every story lane (the payload code is already generic). No extra SQL statement anywhere on this path (no `getSessionGenre`, no `sessionGenreOf`: the genre id comes from the select above).
   - `replayStoryLane(db, sessionId, lane = MAIN_STORY_LANE)`: rows on that lane (`main` → `inArray(m.channel, STORY_LANES)` as today; another lane → `eq(m.channel, lane)`), seats as above for that lane. For `main` the SQL sent is identical in number.
   - Update the module note (turns, rounds: each story lane's).
4. **`evaluate.ts`**: the literal `"main"` in `storyLane` becomes `MAIN_STORY_LANE`; core cadences keep counting `main` only. Update the nearby comment only if it names `main` as "the story's lane" (say: the main story lane).
5. **`publishedValues.ts`**: `turnsOf` selects `genreId` beside `turnTally` (same one statement) and returns `{ ...publishedTurns(row), rounds: publishedRounds(row, storyLanesOfGenre(row?.genreId)) }`. `PublishedValues.session` gains `rounds: Record<string, number>` with JSDoc: `🚧 The round in progress on each of the genre's story channels, by channel (CP1): `main`'s equals `round`; a channel that is not a story channel is absent.` Add `rounds` to the module note's document sketch and its turn paragraph (one sentence).
6. **`turnPlan.ts`** (the pass block in `skipWaitingTurn`, ~386–394): select `genreId` with `turnOrder`, `turnTally` (same statement); the lane is the passed entry's (`stored.order.find((e) => e.ref === ref && e.via === "plan")`, `laneOf(entry.channel)`) when that is a story lane of the genre, else `main`; then the same write on that lane.

## Tests
- `storyChannels.test.ts`, `turnTally.test.ts` additions (above).
- NEW `src/lib/server/pipelines/routines/storyLanes.int.test.ts` — the test genre is a fixture only: mock `@serene-pub/sdk` `getGenre` (pattern: `src/lib/server/sessions/rewind.int.test.ts` ~70–90, `vi.mock("@serene-pub/sdk", async (importOriginal) => ({ ...real, getGenre: (id) => id === FIXTURE ? { id, shape } : real.getGenre(id) }))`) and, if any path you hit reads it, `$lib/server/pipelines/entities/sessionGenres` `getSessionGenre` (pattern `src/lib/server/channels/audience.int.test.ts` 20–33). Shape: channels `main` and `side` (`lore: "story"`). Nothing registered, nothing shipped. Build the session with direct inserts (a user from `createTestUser`, a `sessions` row with `genreId` = the fixture id), write the turn order (`writeTurnOrder` from `sessions/turnOrder.ts`, entries with `channel: "main"` / `"side"`), insert lines straight into `session_messages` and call `noteLineLanded` directly (as the replay test's `asideLine` does), capturing moments by wrapping `emitSessionEvent` (as the replay test does). Assert:
  (a) lines on `main` and `side` keep two independent round counts (`turn_tally.lanes.main.round` and `.side.round` move separately; `round-ended` carries `lane: "side"` for side's);
  (b) a table: turn orders → the seats that close a round on `side` (only entries naming `side`; a candidate alone does not hold side's round open);
  (c) a stored `side` entry with no `round` (write it with `writeLaneTally` first, lifetime `turnsBy`) does not close a round on its first line and starts at round 1 with empty `turnsBy` / `spoke` / `persons` before the line;
  (d) `publishedValues(db, sessionId).session.rounds` is `{ main, side }`, and `round` equals `rounds.main`; a shipped-genre session (Story, the standard genre) publishes `rounds` = `{ main: <round> }`;
  (e) `replayStoryLane(db, sessionId, "side")` returns side's lines and a tally equal to the stored side lane;
  (f) the turn plan pass on a `side` entry marks `side`'s `turnsBy`, not `main`'s (if `skipWaitingTurn` needs a plan row you cannot build cheaply, say so in your report and skip (f));
  (g) `turn-ended` for a `side` line carries `lane: "side"` and a `round`; the core cadence filter in `evaluate.ts` still counts only `main` (cover it in `evaluate.test.ts` only if that file already tests the `storyLane` filter; otherwise say so).
- Re-run, unchanged and green: `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts` (this is the byte-for-byte proof, statement counts included).
- Also run: `src/lib/server/pipelines/routines/turnTally.test.ts src/lib/server/pipelines/routines/evaluate.test.ts src/lib/server/sessions/turnPlan.playerSeats.int.test.ts src/lib/server/channels` and any `publishedValues` test (`find src -name "publishedValues*.test.ts"`).
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — errors in files you did not touch are not yours: list them.

Test command (the ONLY way you run vitest; one at a time; paths first; never `-u`; never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-C-w3-<n>.log 2>&1"`
An int test that opens a DB inside an `it` needs `vi.setConfig({ testTimeout: 60_000+ })`. Data dir: `fs.mkdtemp(path.join(os.tmpdir(), "serene-pub-vitest-cpl-c-lanes-"))`, removed in afterAll.

## Rules (quoted)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build`.)
- Edit tool only for existing files (no sed/python/shell rewrites of a file). No `git checkout/restore/stash/add`. Never `kill -9`. No `prettier --write`. No migration.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite.
- Comments state the rule, never history ("no longer", "used to", "previously", "now" are banned in comments; a ratchet test enforces it). It is a session, never a chat. No other product's name.
- Do not touch: `src/lib/server/state/storyTime.ts`, `lorebooks/sessionLine.ts`, `sockets/scenes.ts`, `pipelines/runtime/host.ts`, `host.loreWrites.ts`, `src/lib/client/lorebooks/**`, scenes/summaries/settle/close-out files, `rulesets/**`, `sessions/branch.ts`.

## Stop and ask when
A file outside Files owned must change; the replay test fails and the cause is not a bug of yours (report the diff); a name not given here is needed.

## Report (final message)
Each change as file:line; tests with log paths and pass/fail counts; the replay test's result; tsc result (and others' errors by file); anything skipped and why.
