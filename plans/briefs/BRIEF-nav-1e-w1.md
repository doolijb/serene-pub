# BRIEF nav-1e-w1 — the played-dates read and its pure collapse (2026-11-20)

Worker brief from the nav-1e supervisor. App repo `/home/jody/github/serene-pub` only. Line numbers are stale: find symbols by name.

## Goal
A session's **played dates**: the order the session actually played its story dates in, read once per open of the line picker. Two parts:
1. a pure function `playedOrder` (shared) that turns message-ordered dated items into numbered **played dates**;
2. one socket read `sessions:playedDates` `{ sessionId }` that reads the session's messages through the session detail's own gate and answers the `playedOrder` result.

Nothing is written anywhere. Same messages, same answer (owner principle P1: deterministic).

## Files owned (edit only these)
- NEW `src/lib/shared/lorebooks/playedOrder.ts`, NEW `src/lib/shared/lorebooks/playedOrder.test.ts`
- `src/lib/server/sockets/sessions.messages.ts` — add the handler at the end of the file; touch nothing else in it.
- `src/lib/server/sockets/sessions.ts` — only: add the handler to the existing `export { … } from "./sessions.messages"` list and to the existing import list from `./sessions.messages`, and one `register(socket, sessionsPlayedDatesHandler, emitToUser)` line right after `register(socket, sessionsMessagesPageHandler, emitToUser)`. Nothing else.
- `src/lib/shared/sockets/types.ts` — one new `namespace PlayedDates` right after `namespace MessagesPage` inside `Sockets.Sessions`. Another lane may be editing a different part of this file: use the Edit tool with a small unique anchor, never rewrite the file.
- `src/lib/shared/sockets/interest.ts` — one `SCOPED_EVENTS` entry and one `GATED_EVENTS` entry (see below).
- `src/lib/client/sockets/typedSocket.ts` — one entry right after `"sessions:messagesPage"`.
- NEW `src/lib/server/sockets/sessions.playedDates.int.test.ts`
- If `src/lib/shared/sockets/gatedEvents.test.ts` or `scopedReplies.test.ts` demand a listing for a new gated/scoped event (a consumer table or similar), you may add that one listing in the file the test reads; say which in your report.

## Files readable
`src/lib/server/sockets/sessions.ts` (`sessionsGetHandler` path, ~950–1030: the WHERE we copy), `sessions.messages.ts` (`sessionsMessagesPageHandler`: shape, refusals, `emitToUser`), `src/lib/server/sockets/scenes.ts` (`placesInPlay`, the place-in-play rule), `src/lib/shared/lorebooks/sceneOrder.ts` (header: place in play), `src/lib/server/pipelines/runtime/loreSources.ts` (~95–112: how a session's genre shape is read, and `channelLoreRole`), `src/lib/server/lorebooks/timeline.ts` (`sessionTimelineOf`), `src/lib/server/channels/lanes.ts` (`laneViewFor`, `laneViewWhere`), `src/lib/shared/lorebooks/storyDate.ts` (`compareDates`, `dayOnly`, `StoryDate`), `src/lib/server/db/schema.ts` (`sessionMessages` story_clock_* and `metadata`; `scenes` `name`, `channel`, `sessionId`, `openedAtMessageId`, `closedAtMessageId`), `src/lib/server/sockets/sessions.messagesPage.int.test.ts` (the int-test harness to copy).

## 1. `playedOrder.ts` (pure: no DB, no Svelte, no I/O)
Export exactly:
```ts
/** One message as the played-order read sees it. */
export interface PlayedItem {
	id: number
	/** Its place in play: the id of the message it copies (`metadata.copyOf`) for a branched session's copy, else its own id. */
	place: number
	/** Its stamped story clock (any of year/month/day/hour/minute); null when unstamped. */
	date: StoryDate | null
	/** The name of the scene it falls in, when any. */
	sceneName?: string | null
}
/** 🚧 One played date: a run of consecutive messages on one day. */
export interface PlayedDate {
	/** 1-based, in played order, counted before any cap. */
	n: number
	/** The day only (`dayOnly`). */
	date: { year: number; month: number | null; day: number | null }
	/** The dated messages in the run. */
	count: number
	firstMessageId: number
	sceneName?: string
}
export interface PlayedOrder {
	/** In played order; the newest `cap` when there are more. */
	dates: PlayedDate[]
	/** Played dates before the cap. */
	total: number
	/** Messages with no date, left out. */
	undated: number
}
export const PLAYED_DATES_CAP = 200
export function playedOrder(items: readonly PlayedItem[], cap?: number): PlayedOrder
```
Rules (put them in the file header as rules, never history):
- Items are ordered by `place`, then `id` (a total key: any input order gives a deep-equal result).
- An item with `date` null, or a date with no year, is skipped and counted in `undated`; it never splits a run.
- Each date is reduced with `dayOnly`. Consecutive dated items whose days compare equal (`compareDates(...) === 0`) are one played date; any other day starts a new one, so a return to an earlier date is a new played date.
- `sceneName`: the first item in the run with a non-empty `sceneName`; absent when none.
- `n` runs 1..total in played order. When `total > cap`, keep the LAST `cap` played dates (the newest play), each keeping its true `n`.
Tests (`playedOrder.test.ts`): runs collapse; a return to an earlier date is a new played date; undated skipped, counted, and not splitting a run; hour/minute ignored (same day, different hours = one run); place-in-play order (a copy with a larger id but a smaller `place` sorts first); shuffled input gives the same result; sceneName rule; cap (e.g. 205 alternating days with cap 200 → 200 kept, first kept `n` is 6, `total` 205); empty input.

## 2. The read `sessions:playedDates`
Handler `sessionsPlayedDatesHandler: Handler<Sockets.Sessions.PlayedDates.Params, Sockets.Sessions.PlayedDates.Response>` in `sessions.messages.ts`, written like `sessionsMessagesPageHandler`:
- Types (`types.ts`, beside `MessagesPage`): `Params { sessionId: number }`; `Response { sessionId: number; dates: PlayedDate[]; total: number; undated: number; error?: string }` with `PlayedDate` imported as a type from `$lib/shared/lorebooks/playedOrder`. Doc comments say the rules in words.
- Refusals carry `sessionId`, empty `dates`, `total: 0`, `undated: 0` and `error`: a non-integer id → `"sessionId must be a session's id."`; no access → `"This session is not yours to read."` (exactly the messagesPage words). Every reply goes through `emitToUser("sessions:playedDates", res)` and is returned.
- **Gate = the session detail's own** (cold review, quoted): "Its WHERE is the session detail's own: `checkSessionAccess` → `liveMessageWhere(m.rewindOrdinal)` → `laneViewWhere(m.channel, laneViewFor(...))` (without the lane filter another member's personal lane leaks its dates and counts)." Use exactly those three. Check whether `laneViewFor` also covers channels with `audience: 'owner'` / `{ participants }`; `sessions:get`'s message query uses only these, so do the same, and say in your report what you found.
- **Timeline off:** `sessionTimelineOf(db, sessionId)` false → answer `{ sessionId, dates: [], total: 0, undated: 0 }` (no error) and read nothing else.
- **Story channels only** (cold review: "Only story channels' messages count (not dice or planner rows): say which channels."): keep a row only when `channelLoreRole(shape, row.channel ?? "main") === "story"` (`@serene-pub/sdk`), the shape read as `loreSources.ts` reads it (`getSessionGenre(db, session.genreId ?? STANDARD_GENRE_ID)`). By default that is `main` and its lanes only; a genre declares others with `lore: 'story'`.
- **Order = place in play** (cold review: "Order by `id`, with the place-in-play rule for a branched session's copies (`metadata.copyOf`)"): select `id`, `channel`, `storyClockYear/Month/Day`, and `metadata ->> 'copyOf'` (as an int, or read `metadata` and take `copyOf` when it is a number, as `placesInPlay` does); `place = copyOf ?? id`. Select only those columns — never `content`.
- **Scene names:** one query of the session's scenes (`scenes.sessionId = sessionId`: `id`, `name`, `channel`, `openedAtMessageId`, `closedAtMessageId`). A message's scene is the scene on the same channel slug (the part before `:`; a scene's channel defaults to `main`) whose `openedAtMessageId <= message.id` and whose `closedAtMessageId` is null or `>= message.id`, the one with the greatest `openedAtMessageId` when several (then the greatest id). Only a non-empty `name` counts.
- Then `playedOrder(items)` and answer `{ sessionId, ...result }`.
- Registered: `sessions.ts` (see Files owned); `interest.ts` `SCOPED_EVENTS`: `["sessions:playedDates", (payload) => payload?.sessionId]` beside the other `sessions:` entries, with a one-line comment of its payload; `GATED_EVENTS`: `"sessions:playedDates"` beside `"sessions:messagesPage"`, with the consumer named (`lorebooks/navigator/LinePickerDialog.svelte`); `typedSocket.ts`: `"sessions:playedDates": { params: Sockets.Sessions.PlayedDates.Params; response: Sockets.Sessions.PlayedDates.Response }`.
- Standing ruling (quoted): "An event in `SCOPED_EVENTS` must carry its scope key (`sessionId`, `lorebookId`…) in the payload, or `emitToUser` silently sends nothing." Every reply, refusals included, carries `sessionId`.

## 3. Int test `sessions.playedDates.int.test.ts`
Copy the harness of `sessions.messagesPage.int.test.ts` (mocked `$lib/server/db` with `createTestDb`, `fakeSocket`, 60 s timeouts). Cases: owner reads: shape, played order, runs collapse, a return to an earlier date, `undated`, the reply's `sessionId`; a guest of the session reads the same; a stranger is refused with the sentence and `sessionId`; a non-story channel's rows (e.g. `dice`) do not count; a rewound row (`rewindOrdinal` set) does not count; a copy (`metadata: { copyOf: <smaller id> }`, larger id) sorts by its place; a scene name lands on its played date; a session whose lorebook has `timelineEnabled: false` answers empty. Another member's personal lane: try a setup (see `sessions.channelLanes*.int.test.ts` and `channels/lanes.int.test.ts` for how a personal lane is declared); if it needs more than ~40 lines of setup, leave it out and say so. The cap is tested in the pure test only.

## Stop and ask (in your report; stop that part)
A name not given here; a file outside Files owned; a migration; if the gate cannot be the session detail's own; if the scenes table cannot be read as above.

## Rules (quoted from the guide and CLAUDE.md)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` and no build at all in this task.)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree (`git add/commit/checkout/restore/stash`). No migration, no SDK change, no npm install. Never `kill -9`.
- Inside `db.transaction(async (tx) => …)` use only `tx` (you need no transaction here).
- Comments state the rule, never the history (the conformance ratchet `src/lib/shared/conformance/commentHistory.test.ts` rejects "no longer", "used to", "previously", "now"). No other product's name. It is a **session**, never a *chat*.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1e-w1-<n>.log 2>&1"`
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you do not own are not yours: name them, do not fix them).

## Done means
Green: `src/lib/shared/lorebooks/playedOrder.test.ts src/lib/server/sockets/sessions.playedDates.int.test.ts src/lib/shared/sockets src/lib/server/sockets/sessions.interestGate.test.ts src/lib/shared/conformance`; `tsc` with no error in your files.

## Report (your final message, under 400 words)
Changed files with the symbol names added; what `laneViewFor` covers (audience channels); tests run with log paths and counts; tsc result; assumptions; anything you noticed and did not do; any rule you broke.
