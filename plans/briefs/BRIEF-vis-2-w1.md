# BRIEF vis-2-w1 — VS1 (the neutral busy line) and VS4 (a package's events follow their run's channel) — 2026-11-21

Worker of lane vis-2 (supervisor: the vis-2 lane supervisor). App: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/` unless they start with `src/`. Re-verify every line number by symbol before editing; the tree moves.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner rulings, 2026-11-21 (quoted):
- **VS1** "They see a neutral line (for example: Something is happening elsewhere) with no name and no channel".
- **VS4** "The event goes only to people who can read that channel".

Today (lane vis-1) a person who cannot read every channel a `sessions:runStatus` frame names gets NO frame at all (`channels/lanePush.ts` `laneScopedRecipients`, the `sessions:runStatus` branch ~181–189; `pipelines/runtime/runsInProgress.ts` `runsInProgressFor` ~206–211 skips such runs on the first page). Build the neutral frame instead, and narrow package events by their run's channel.

## Build

### 1. The neutral frame (VS1)
- In `src/lib/shared/sessions/runsInProgress.ts` add two constants beside `RUN_WORKING_WORDS` / `REPLY_RUN_NAME`, with one-line doc comments marked 🚧:
  - `HIDDEN_RUN_WORDS = "Something is happening elsewhere."` — what a person who cannot read a run's channel is shown of it (the sentence is the owner's to confirm; build it as given).
  - `SESSION_BUSY_SENTENCE = "The session is busy."` — and use it in place of the literal `"The session is busy."` in `pipelines/runtime/runsInProgress.ts` `quietRefusal`.
- In `channels/lanePush.ts` add an exported pure function `neutralRunFrame(frame)` (decide the exact signature) returning, for EVERY hidden run whatever its real kind, exactly:
  `{ sessionId, runId, kind: "action", status, name: HIDDEN_RUN_WORDS, since, mayStop: false }`
  where `status` is `{ i18n: { en: HIDDEN_RUN_WORDS } }` and `since` is the real frame's `since` (omit the key when the real frame has none). When the real frame's `status` is `null` (an end frame: the client drops a run on `status: null`, `client/sessions/store/sessionStore.svelte.ts` `mergeRunStatus` ~403), the neutral frame is exactly `{ sessionId, runId, kind: "action", status: null, mayStop: false }`. NOTHING else: no `reply`, `lineBound`, `routine`, `readsMessageId`, `parked`, channel, speaker, character, message id, node label or step text. It must satisfy `RunStatusFrame` (`pipelines/runtime/runStatus.ts` ~102).
  - One exception: a real frame with `status: null`, `kind: "routine"` and no `routine` key is the status relay's mid-run clear, which the client ignores for a routine (`mergeRunStatus` ~406); hidden recipients get NO frame for it (otherwise the neutral entry would vanish mid-run).
- Replace the per-recipient loop in the `sessions:runStatus` branch of `laneScopedRecipients` (today `laneViewFor` per recipient, ~185–187) with: `named = await runFrameChannels(db, payload)`; if empty → everyone (unchanged); else `laneReadersOf(db, sessionId, ch)` once per named channel (`channels/lanes.ts` ~390; null = everyone may read it); a recipient who is in every non-null reader set gets the real `payload` object (the very same reference); every other recipient gets the ONE neutral object built once per frame (not per recipient, no query per recipient). If every reader set is null, return `everyone`.
- `runsInProgressFor` (`pipelines/runtime/runsInProgress.ts` ~170–227): a run the viewer cannot read is listed as `neutralRunFrame` of the frame it would have had (`since` = `handle.startedAt`), instead of being skipped. Keep its single `laneViewFor` per viewer (one viewer, not per recipient).
- **The Sessions list (third exit).** `sockets/sessions.shared.ts` `buildSessionsListFor` ~407–434 puts `statusesBySession()` (`pipelines/runtime/runRegistry.ts` ~418–432) into every listed session's `runStatus` ("Jasmine is typing") with no lane check. Change `statusesBySession` to return, per session, the newest run's `{ status, runId, aboutChannel }` (its only caller is `buildSessionsListFor`; update its doc comment). In `buildSessionsListFor`: for a session whose newest run's `aboutChannel` is a channel other than `main` (parse with `parseChannel` from `@serene-pub/sdk`, `DEFAULT_CHANNEL`), ask `laneReadersOf(db, sessionId, aboutChannel)`; if the listing user is not in a non-null reader set, the row's `runStatus` is `{ i18n: { en: HIDDEN_RUN_WORDS } }`. Read lanes ONLY for such sessions (a plain setup pays nothing: no lookup when `aboutChannel` is `main` or absent — do NOT call `runFrameChannels` here).
- Client, `src/lib/client/components/sessionPage/sessionPageProjections.ts`:
  - `runsInProgressOf` (~744): leave `status` out of an item when it equals the item's `name` (the neutral frame carries the sentence in both; the strip renders `name · status`, `serene-pub-sdk/core-catalog/src/shared/ui/conversation/runsInProgress.ts` ~16–28 — do NOT edit the SDK).
  - `rerunWaitsForOf` (~771): when the holding run's `name` is `HIDDEN_RUN_WORDS`, the sentence is `SESSION_BUSY_SENTENCE` (the server's door says the same, `quietRefusal`), never `waitForRunSentence(HIDDEN_RUN_WORDS)`.
  - Extend `src/lib/client/components/sessionPage/runsInProgress.projection.test.ts` with one case for each of the two rules.
- Do not change the SDK, the frame type's fields, `generatingOf` (`client/sessions/store/derive.ts`) or the sidebar (`client/components/sidebars/SessionsSidebar.svelte`): the neutral frame's `kind: "action"` already sets the busy state, and the sidebar shows its `status`.

### 2. VS4 — a package's event goes to the readers of its run's channel
- `pipelines/runtime/sessionEvents.ts` `emitSessionEvent`, the (b2) push (~261–274): capture the channel WHEN THE EVENT IS RECORDED, so the push never depends on the run still being registered later: `cause?.runId ? (await runFrameChannels(db, { runId: cause.runId }))[0] : undefined` (`runFrameChannels` returns non-`main` channels only, reads the handle's `aboutChannel` first and caches a row lookup on the handle). Pass it into the push.
- `sessions/recordedEventPush.ts`: `RecordedEventPush` gains an optional `channel?: string` (doc: the channel of the run that recorded the event, non-`main`; absent = everyone in the session); `recordedEventPushOf` takes it as an optional last argument and sets the key only when given. Update the module doc comment (today: "An event is heard by everything in its scope") to state the rule: an event recorded by a run on a channel reaches only the people who may read that channel; an event with no channel (no run, a run about no channel or about `main`) reaches everyone in the session. The top-level `channel` is what `laneScopedRecipients`' existing general branch already narrows on (`lanePush.ts` ~202–205): do not add a branch for this event.
- `src/lib/shared/sockets/types.ts` `Sockets.Sessions.RecordedEvent.Push` (~7705): add `channel?: string` with the same doc. The client forwards only `event`, `payload`, `at` to widgets (`client/surfaces/panelManager.svelte.ts` ~572): leave it.
- Update `sessions/recordedEventPush.test.ts` if its expectations need the new optional argument (they should not).

## Tests (extend `channels/visibility.int.test.ts`; the fixture is there: `sanctum` owner-only, `phone` for guest A via participants, `parley` personal lanes, A on `parley:2`, B on `parley:3`)
Exercise the REAL emitters — no hand-built frames for the new assertions (vis-1's scope review faulted that):
- Extend the file's `broadcastToSessionUsers` mock to also capture `sessions:recordedEvent` (record the event name with each entry; keep the existing run-status tests passing; filter by event where they read `sent`).
- VS1 via `driveRun` (the real `createStatusRelay`, `setParked` + `announceRun`, `runsInProgressFor`, `relay.end`): for a reply on `sanctum`, guest A now receives frames at every stage and EVERY frame A receives deep-equals the neutral shape (keys exactly `sessionId, runId, kind, status, name, since, mayStop`, or the end frame's five); the last is `status: null`; a canary string in the real status (e.g. `"CANARY-castellan"`) and the channel slug `sanctum` never appear in `JSON.stringify` of anything A receives; the owner's frames are unchanged; the first page gives A the neutral entry at registration and later. Same for `parley:2` with B as the hidden one and A hearing the real frames. `main` unchanged. Turn the existing assertions that say "the guest hears no frame" into these.
- Add an administrator-guest (a user with `isAdmin: true` seated as a guest) and a stranger (not a member, not in the recipient list): the admin-guest receives exactly what a plain guest receives (neutral); the stranger receives nothing.
- The routine mid-run clear: a hidden routine run's relay `status: null` frame without `routine` sends the hidden guest nothing.
- The Sessions list: `buildSessionsListFor` (exported from `sockets/sessions.shared.ts`) for guest A with a reply in flight on `sanctum` gives that row `runStatus` = the neutral words; for the owner, the real status; on `main`, the real status for both.
- VS4 through the real `emitSessionEvent` with a declared package event (see `plugins/pluginEvents.shapes.test.ts` for how a package event is declared in a test) and `io: {}`: recorded by a run registered with `aboutChannel: "sanctum"` → only the owner receives `sessions:recordedEvent`, its payload carries a canary that never reaches A or the admin-guest; `parley:2` → owner and A; `main`, no run, and a run with no channel → everyone. And one where the run is finished right after the emit returns: the push already went to the right people.
- **Statement counts, plain session.** Add a `describe("a plain session pays nothing new")` with a session whose genre declares no channels (mock `getSessionGenre` already returns `SHAPE`; give it `{ channels: [] }` for this test — note `SHAPE` is module state set by `table()`: set it explicitly, and call `forgetLaneShapes()`). Count with `startStatementProfile` (`utils/statementProfile.ts`) and assert `toBeLessThanOrEqual` the measured value. Baseline measured by the supervisor BEFORE the change (owner + 2 guests, reply on `main` registered with `aboutChannel: "main"`): `laneScopedRecipients` runStatus on main **0**; runStatus of a run with no channel **0**; `sessions:recordedEvent` push with no channel **0**; `runsInProgressFor` for a guest **6**; `buildSessionsListFor` for a guest with a run in flight on main **10**. After your change each must be equal; report any difference with the reason. Also measure and report (no baseline) the restricted session: runStatus frame on `sanctum` and on `phone` with 3 recipients, and `buildSessionsListFor` for guest A with a run on `sanctum`.

## Files owned (the only files you may edit)
- `src/lib/server/channels/lanePush.ts`
- `src/lib/server/pipelines/runtime/runsInProgress.ts`
- `src/lib/server/pipelines/runtime/runRegistry.ts` (`statusesBySession` and its doc only)
- `src/lib/server/sockets/sessions.shared.ts` (`buildSessionsListFor`'s run-status block only)
- `src/lib/server/pipelines/runtime/sessionEvents.ts` (the (b2) block only)
- `src/lib/server/sessions/recordedEventPush.ts`, `src/lib/server/sessions/recordedEventPush.test.ts`
- `src/lib/shared/sessions/runsInProgress.ts`
- `src/lib/shared/sockets/types.ts` (`RecordedEvent.Push` only)
- `src/lib/client/components/sessionPage/sessionPageProjections.ts` (`runsInProgressOf`, `rerunWaitsForOf`), `src/lib/client/components/sessionPage/runsInProgress.projection.test.ts`
- `src/lib/server/channels/visibility.int.test.ts` — **shared with worker w2, who adds VS2/VS3 describe blocks at the END of the file.** You edit the mock at the top, the run-status/first-page describes, and add your new describes right after the `describe("the busy refusal"` block. Use the Edit tool only; if Edit says the file changed since you read it, re-read that region and retry. Never rewrite the file with Write.

## Files readable
Anything. Do NOT edit `channels/lanes.ts`, `messages/permissions.ts` (`laneMemberOf`, `canActOnMessage`), `sessions/tableLine.ts` (another lane, cpl-G, owns them), anything under `../serene-pub-sdk`, `sockets/sessions.ts`, `NOMENCLATURE.md`, docs (the supervisor writes the docs).

## Out of scope
No purview module, no treatment table, no SDK type widening, no new setting, no change to `scenes:*`, no change to the admin area, no other exit. Anything else you find goes under **Noticed, not done**.

## Rules (quoted from the project's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no `sdk:build`: this is an app lane.)
- Never `prettier --write`. Never `git checkout` / `restore` in either repo. Never `kill -9`. Edit files with the Edit tool only (no python/sed rewrites).
- Tests: only under the shared lock in a capped scope, never pipe vitest into `head`, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/vis-2-w1-<n>.log 2>&1"`
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (run it once at the end, also under the lock; report only errors in your files).
- Comments state the rule, never history (a ratchet test rejects "no longer", "used to", "previously", "now" in comments). No other product's name in any file. It is a session, never a chat. Views never toast. Members never see model plumbing. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `socket.off(event)` always with the handler. `$state(new Set())` is not reactive: `SvelteSet`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Do what this brief says at the size it says. Stop and report (do not decide) when: a name not given here is needed (beyond local helpers/variables), a file outside **Files owned** must change, an SDK change would be needed, or a migration.

## Done means
Targeted tests green: `src/lib/server/channels/visibility.int.test.ts`, `src/lib/server/sessions/recordedEventPush.test.ts`, `src/lib/client/components/sessionPage/runsInProgress.projection.test.ts`, `src/lib/server/channels/audience.int.test.ts`, `src/lib/server/pipelines/runtime/sessionEvents.childChannel.int.test.ts`, plus any existing test file that covers `statusesBySession`, `runsInProgressFor` or `quietRefusal` (grep for them and run those). `tsc` clean in your files.

## Report
Return it as your final message (do not write a report file): changed files with file:line per item; tests run with pass/fail counts and log paths; the statement counts (before from this brief, after measured); deviations from this brief; Noticed, not done.
