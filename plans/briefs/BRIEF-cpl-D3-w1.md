# BRIEF cpl-D3-w1 — one settle point per story lane: the stored shape, `settle.ts`, the failing per-lane test — 2026-11-21

Supervisor: cpl-D3. You are a `lane-worker`. App root `/home/jody/github/serene-pub`; paths below are under `src/lib/server/` unless absolute.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this task.)

**Tool rules (do not break):** edit existing files with the Edit tool only; create new files with the Write tool. No scripted rewrites (python/sed/awk/perl), no `cat >>`/heredoc into repo files, no `prettier --write`. No git command that changes the index or the tree (`add`, `checkout`, `restore`, `stash`, `commit`). Never `kill -9`; never signal any `node build/index.js` process (the owner's installed app on port 3000 is never touched). Comments state the rule, never history (the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" as history). It is a session, never a chat. Never `vitest -u`.

**Hard rules (each has cost data):**
- The migration is GENERATED: edit `db/schema.ts`, then run `npm run db:generate` from the app root. The highest existing migration is `0176_routine_groups`; the generated one must be `0177_*`. Never hand-write or edit a `.sql` file, a snapshot or `_journal.json`. If generate produces anything but one `ALTER TABLE "sessions" ADD COLUMN "settled_by_lane" jsonb;` (plus its snapshot and journal line), stop and report. Never seed a row at a fixed id.
- Inside `db.transaction(async (tx) => …)` use only `tx` (the outer `db` deadlocks PGlite silently). `settle.ts` imports nothing from `$lib/server/db`.
- Never add a top-level `await` to `src/lib/server/db/index.ts`.
- **A setup that has not enabled the feature pays nothing.** Every shipped genre has ONE story lane (`main`). For a genre with one story lane: no extra SQL statement anywhere in `settle.ts` (adding columns to an existing select is fine: the reference fixtures count statements, not columns), the map column is never written (stays NULL), and every result is what it is today. These fixtures must stay byte-identical, statement counts included, and are never re-recorded: `scenes/fixtures/sceneSummaryReference.json`, `scenes/fixtures/sceneLaneReference.json`, `pipelines/routines/fixtures/storyLaneReplay.json`, `pipelines/prompt/fixtures/fieldShapingReference.json`, and `sessions/provisoReference.int.test.ts`. If one moves, stop and report the numbers.

**Tests:** only under the shared lock, in a memory-capped scope, from the app root, always naming paths, never piped into `head`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-D3-w1-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your files; other lanes' unstaged work may have its own).

## The ruling
Owner, 2026-11-21, CP10: "One settle point per story channel: a summary settles only its own channel's lines". It supersedes CP5 (2026-11-20) "one line per session" for story channels.

## Files owned (only these)
- `db/schema.ts`: the `sessions` table's settle columns only (the `settledMessageId` doc comment and one new column beside it).
- Generated: `drizzle/0177_*.sql`, `drizzle/meta/0177_snapshot.json`, `drizzle/meta/_journal.json` (by `npm run db:generate` only).
- `sessions/settle.ts`.
- New: `sessions/settle.perLane.int.test.ts`, `db/settledByLane0177.int.test.ts`.
Read-only for you: everything else. `sessions/settle.storyLanes.int.test.ts` and `sessions/settle.int.test.ts` must pass UNEDITED after your change (a plain number keeps meaning "every lane", see below).

## 1. Stored shape
`sessions.settled_message_id` keeps its meaning: every story lane is settled through it, and it is how far compaction has folded (call it the **floor** in code comments; the user-facing word stays *settle line*). Add beside it ONE nullable column:
```ts
/** 🚧 ★ (cpl-D3, CP10 2026-11-21) Each story lane's settle point where it is ahead of `settledMessageId`, by story lane slug (`main`, `side`). NULL: no lane is ahead. Written only by `settleThrough`, only in a genre with more than one story lane; an entry at or below `settledMessageId` is dropped as it is written. */
settledByLane: jsonb("settled_by_lane").$type<Record<string, number>>(),
```
No default, no boot pass, no row change. Update the `settledMessageId` comment to say: every story lane is settled through it and compaction folds through it; a lane can be settled further, in `settledByLane`. Then `npm run db:generate`.

`db/settledByLane0177.int.test.ts`: copy `db/ownerSlug0175.int.test.ts` exactly in shape: migrate through `0176_routine_groups`, insert a `users` row and a `sessions` row with `settled_message_id = 7` (insert whatever NOT NULL columns `sessions` needs at 0176; read the 0176 snapshot), snapshot the row, migrate to the real folder, assert the column (`settled_by_lane`, nullable, no default), the new column NULL and every other value equal, then a second migrate changes neither the ledger nor the row.

## 2. `settle.ts` (read it whole first; 366 lines)
Helpers you use from `channels/storyChannels.ts`: `MAIN_STORY_LANE`, `laneOf(channel)` (canonical lane: `main:1` → `main`, `side` → `side`, `side:2` → `side:2`), `isStoryLane(lanes, lane)`, `storyLanesOfGenre(genreId)` (registry read, no statement), `sharedStoryChannelsOf(shape)`. Messages store lane 1 as the bare slug (`side`), lanes 2+ as `slug:n`; so a row's channel equals a story lane slug exactly when it is on that story lane. **A line on no story lane (any other channel, or lane 2+ of any channel, `main:2` included) belongs to `main`** (as `historyEntryAt` already does). Write one private helper `laneIn(lanes, channel)` = `isStoryLane(lanes, laneOf(channel)) ? laneOf(channel) : MAIN_STORY_LANE`.

### 2a. Types and readers (exported)
```ts
/** Where one settle goes. */
export type SettleTarget =
	/** Every story lane through this message: the session-wide line. */
	| number
	/** Each named lane through its own message (a name that is not a story lane is `main`). */
	| { lanes: Readonly<Record<string, number>>; cap?: number }
	/** Each lane through its newest source line on it (a source on no story lane is `main`'s); with `lane`, that lane alone, through its newest source line on that lane. */
	| { sources: readonly number[]; lane?: string; cap?: number }
// `cap`: no lane past this message.

export interface SettledLaneMove { lane: string; settledMessageId: number; previousSettledMessageId: number | null }
export interface SettleResult {
	moved: boolean
	/** The session-wide line (`settled_message_id`) after the write, and before it. */
	settledMessageId: number | null
	previousSettledMessageId: number | null
	/** Only in a genre with more than one story lane: each lane a target named whose point moved, story-lane order (`main` first). */
	lanes?: SettledLaneMove[]
}
export interface SettledLines {
	genreId: string | null
	/** The genre's story lanes, `main` first. */
	lanes: string[]
	/** `settled_message_id`. */
	floor: number | null
	/** Every story lane's point, `main` included. */
	byLane: Record<string, number | null>
	/** The point of the lane a line on `channel` belongs to (a channel on no story lane: `main`'s). */
	of(channel: string | null | undefined): number | null
}
```
- `settledLinesOf(db, sessionId): Promise<SettledLines>`: ONE select of the session row (`settled`, `settledByLane`, `genreId`), then the existing `done`-scenes select (same `where`; add `channel` to its columns). Lanes = `storyLanesOfGenre(genreId)`.
  - **One story lane:** exactly today's rule: line = max(floor, every done scene's `closed` and every selected id); `byLane = { main: line }`, `of()` always `line`. Two statements, as today. The map is not read.
  - **More than one:** a lane's point = max(floor, `settledByLane[lane]`, the done scenes ON that lane (`laneIn(lanes, scene.channel)`): their `closed`, and only those of their selected ids whose own line is on that lane). For the selected ids' channels, one extra select `id, channel from session_messages where id in (all selected ids of those scenes)`, run only when there is at least one selected id. (A scene summary settles only its own lane, even when its selection spans channels.)
- `settledLineOf(db, sessionId, lane: string = MAIN_STORY_LANE)` = `(await settledLinesOf(db, sessionId)).of(lane)`. Update its doc comment.
- `settledPointSql(lines: SettledLines, channel: SQL | AnyPgColumn): SQL`: `(CASE <channel> WHEN 'side' THEN <point>::int … ELSE <main's point>::int END)` over the further story lanes; a null point is `0`. Cast every bound value to `::int` (an untyped parameter makes the CASE text). With one story lane it is just `<point>::int`. Exported: the imprints filter (another worker) uses it.
- `mergeSettleResults(a: SettleResult | null, b: SettleResult | null): SettleResult | null`: null when both null; otherwise `moved = a.moved || b.moved`, `settledMessageId` = the greater, `previousSettledMessageId` = `a`'s when `a` is given, else `b`'s; `lanes`: union by lane (the greater `settledMessageId`, `a`'s `previousSettledMessageId` when `a` has that lane), story order as given (a's first then b's new ones); omitted when neither has `lanes`.
- `settledLinePayloadOf(db, sessionId): Promise<{ settledLine: number | null; settledLineBy?: Record<string, number | null> }>`: from `settledLinesOf` (no further statement): `settledLine` = `main`'s point; `settledLineBy` = each FURTHER story lane in `sharedStoryChannelsOf(getGenre(genreId)?.shape)` → its point, present only when that shared list has more than one lane (a story channel only some members read is never named: CP8, as `rewind.channels`). ★ name `settledLineBy` (payload field), default built.

### 2b. `assertRetractable(db, messageId)`
Select `sessionId` AND `channel` in the existing select; the point is `(await settledLinesOf(db, sessionId)).of(row.channel)`; the rest unchanged. Same statement count as today.

### 2c. `settleThrough(tx, sessionId, target: SettleTarget, cause): Promise<SettleResult>`
Keep the statement order of today's code for a one-lane genre: the advisory lock, the session-wide lowest-rewound select, then the session select (add `settledByLane` to it).
- **One story lane:** collapse the target to one number (number → it; `lanes` → the greatest value; `sources` → the greatest source, `lane` ignored), apply `cap` (min), then today's code exactly (rewound cap, compare, one update of `settledMessageId`, `compactThrough`). No `lanes` in the result. Never write `settledByLane`.
- **More than one story lane** (the map is read and written only here):
  1. Per-lane targets `T[lane]`: number n → every story lane n; `lanes` → `laneIn` of each key, greatest value per lane; `sources` → one select `id, channel from session_messages where id in (sources)`, each source to `laneIn(channel)`, greatest id per lane; with `lane` given, keep only `laneIn(lanes, lane)`. Then `cap`.
  2. Per-lane forward-stack cap: only when the session-wide lowest rewound row exists, one select `channel, min(id) … where rewind_ordinal is not null group by channel`; `T[L] = min(T[L], lowest rewound row whose own lane is L − 1)` (rows on no story lane count as `main`'s).
  3. `old[L] = max(floor ?? 0, map[L] ?? 0)`. A lane moves when `T[L] > old[L]`; `map'[L] = T[L]`.
  4. If nothing moved: return `{ moved: false, settledMessageId: floor, previousSettledMessageId: floor }` (no further statement).
  5. **The floor follows.** `P[L] = max(floor ?? 0, map'[L] ?? 0)` for every story lane; one select of the oldest unsettled live line above the floor: `min(id)` from `session_messages` where this session, `liveMessageWhere()` (from `$lib/server/messages/liveHistory`), `id > floor`, and `id > settledPointSql(<P as SettledLines>, channel)`. New floor X = (none found ? max(P) : min(max(P), found − 1)), then min(X, session-wide lowest rewound − 1). Floor rises only (X > floor).
  6. Drop map entries at or below the new floor; an empty map is stored as NULL. One `update sessions set settled_message_id, settled_by_lane`.
  7. If the floor rose, `compactThrough(tx, sessionId, newFloor, lanes)` (compaction stays session-wide: `state/resolve.ts` prefers a message-anchored row over a folded one, so folding one lane ahead would let an older value win).
  8. Result: `moved: true`, the floor before and after, `lanes` = each lane that moved in step 3: `{ lane, settledMessageId: max(newFloor, T[L]), previousSettledMessageId: old[L] || null }` in story order. A lane whose point rose only because the floor rose is not listed (it holds no line in that stretch, or the floor could not have risen past it).
  Points read here are the stored ones (floor and map); an applied scene's own contribution is added only by the readers. Say so in the function's comment.
- Comment in `compactThrough` beside the lore-imprint settle: **imprints above the floor stay `standing` on purpose** (a lane settled ahead of the floor keeps its imprints standing until the floor passes them: `sessions/sessionImprints.ts` decides a revert by a later `standing` row of the same subject, and this is the only move to `settled`); Back and every retraction still refuse them by the lane's point.

### 2d. `announceHistorySettled(db, opts)`
`opts` gains `lanes?: SettledLaneMove[]`. Without `lanes`: today's one event, unchanged. With `lanes` (a multi-lane genre): one `history-settled@1` per entry, in order, payload `{ sessionId, messageId: entry.settledMessageId, previousSettledMessageId: entry.previousSettledMessageId, ...(entry.lane !== MAIN_STORY_LANE ? { lane: entry.lane } : {}), cause }` (no `lane` means `main`); nothing emitted for the floor itself. The re-send of the session happens once, as today. Update the header comment of the file and this function's comment to state the rule (CP10).

### 2e. `settleOnWrite`
Settle `{ sources: [opts.messageId] }` (the line's own lane; one-lane: the same number as today).

## 3. The failing per-lane test — write it FIRST, before touching `settle.ts`, and run it to see it fail
`sessions/settle.perLane.int.test.ts`. Copy the fixture-genre setup of `sessions/closeOut.storyLanes.int.test.ts` (read it whole: mocks, the stand-in genre built over Story with its close-out registration, `newSession`, `line`, the recording socket server, `closeOut(sid)`), with channels `[{ slug: "main" }, { slug: "side", lore: "story" }, { slug: "table" }]`. Temp dir prefix `serene-pub-vitest-cpl-d3-perlane-`. Header comment: what it pins (CP10, 🚧). Cases:
- (a) **A summary on side settles side only.** Lines m1, s1, m2, s2 (ids interleave). A side scene over s1..s2 whose summary is applied through the REAL path a person uses (find the handler in `sockets/scenes.ts` that saves a scene summary with `applied`; see ~700–935 and `sockets/scenes.applyCommits.int.test.ts` for how a test drives it). Expect: `settledLineOf(db, sid, "side") === s2`; `settledLineOf(db, sid, "main")` is null (main's lines ≤ s2 stay unsettled); `closeOutStretchesOf` still lists main's stretch from m1 through m2.
- (b) **Close out then files main's lines** (after (a) in the same session, or a fresh one set up the same way): `closeOut(sid)` files a `main` scene opened at m1.
- (c) **Back on main still works; Back on side refuses.** After (a): Back on main (`rewindTurn` from `sessions/rewind.ts`, the way `sessions/rewind.storyChannels.int.test.ts` drives it, `channel` absent) succeeds; Back on `side` refuses with `REWIND_REFUSALS.settled`. Make the lines person lines where Back needs a person's line (see that test).
- (d) **Direct `settleThrough` on the multi-lane fixture:** `{ lanes: { side: s2 } }` leaves `settled_message_id` NULL and stores `{ side: s2 }`; then `{ lanes: { main: m2 } }` raises the floor to the greatest id with no unsettled live line at or below it and drops map entries at or below it (stored NULL when empty); a table line counts as `main`'s; a rewound row on side caps `side`'s point below it while main may still move; a plain number settles every lane (floor = it, map NULL).
- (e) **Second boot:** a seeded multi-lane session with `settled_message_id = N` (a real message id) and map NULL: run boot (`(await import("$lib/server/db/defaults")).sync()` and `bootstrapPipelines`, as `beforeAll` does) twice; the `sessions` row is byte-equal after boots 1 and 2 (compare the whole row as JSON, `updatedAt` included), `settled_by_lane` stays NULL, and `settledLineOf` for `main` and `side` both read N.
- (f) **One story lane pays nothing:** on a `core:genre/story` session, count `$client.query` calls (as case (d) of `closeOut.storyLanes.int.test.ts` does) for `settledLineOf`, `assertRetractable` and a `settleThrough` that moves, before your change (write the expected counts as constants from the run against today's code — record them in your report) and after; the map column stays NULL.
Cases (a)–(c) are expected to keep failing after your `settle.ts` change (the callers are the next worker's): that is fine. Report which cases pass at the end, and why each failing one fails.

## 4. Run
Before any edit, run the reference set once (baseline) — it is already green per the supervisor; you need not re-run it. After your change run: `sessions/settle.perLane.int.test.ts sessions/settle.int.test.ts sessions/settle.storyLanes.int.test.ts db/settledByLane0177.int.test.ts sessions/closeOut.storyLanes.int.test.ts scenes/sceneSummaryReference.int.test.ts scenes/sceneLaneReference.int.test.ts pipelines/routines/storyLaneReplay.int.test.ts pipelines/prompt/fieldShapingReference.int.test.ts sessions/provisoReference.int.test.ts lorebooks/autoApply.settle.int.test.ts` (prefix `src/lib/server/`), and tsc. 

## Stop and ask (in your report, and stop that part) when
a name not given here is needed; `db:generate` produces anything else; a reference fixture moves; a file outside **Files owned** must change.

## Report (your final message)
Changed files with line ranges; the generated migration's name and SQL; each test file with pass/fail counts; the statement counts of (f) before and after; deviations; Noticed, not done.
