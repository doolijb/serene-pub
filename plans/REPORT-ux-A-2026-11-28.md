# REPORT ux-A — failures say what happened — 2026-11-28

## Summary

All five items are built and tested, except two pieces of item 2 that live in the SDK, which this lane may not edit:
- **Retry bar:** the bar above the composer ("Last run failed · …" plus **Try again**) is `TurnLine.svelte` in the SDK.
- **Admin link:** a link to Connections inside the failed message needs `SessionMessage.svelte` in the SDK.

Both are queued below with a proposal. Two workers did the typing. I checked both reports against their briefs and the diffs, and re-ran the client tests myself.

- tsc: **0 errors**.
- svelte-check: no error introduced by this lane.
- Tests: every targeted test passes. Counts and logs are under Tests.

Worker briefs: `/home/jody/github/serene-pub/plans/briefs/BRIEF-ux-A-w1.md` and `/home/jody/github/serene-pub/plans/briefs/BRIEF-ux-A-w2.md`.
Worker reports: `/home/jody/github/serene-pub/plans/REPORT-ux-A-w1-2026-11-28.md` and `/home/jody/github/serene-pub/plans/REPORT-ux-A-w2-2026-11-28.md`.

Relayed status question: none received.

---

## Item 1 — missing session: no toasts, and no title built from an event name

### The class fix
- New module `/home/jody/github/serene-pub/src/lib/client/shell/errorToastTitle.ts` holds `ERROR_TITLES` (moved verbatim from Layout, no entries added), `GENERIC_ERROR_TITLE` and `errorToastTitle(event)`.
- `errorToastTitle(event)` returns `ERROR_TITLES[event]`, else the generic title.
- `/home/jody/github/serene-pub/src/lib/client/components/Layout.svelte`: `humanizeErrorEvent` and the local `ERROR_TITLES` are deleted. `handleAnyEvent` (~436-443) now calls `notify.error({ title: errorToastTitle(event), … })`. The description, source and `fromPoll` are unchanged.
- I picked the smaller fix this way: no toast is suppressed. A present session's real refusals still toast, now as "That didn't work" over the server's own sentence.

### The missing session
Rule built: **the session's scene, state, cue and attachment-tray reads wait until the session has loaded** (`loadedSessionId`, set only by a `sessions:get` reply that returned the session). For a session that isn't there they are never sent, so there is nothing to refuse or toast. The four call sites:
- `/home/jody/github/serene-pub/src/routes/sessions/[id]/+page.svelte`:
  - ~454-460: a new effect calls `scenes.refreshScenes()` once `loadedSessionId` is set. It was removed from the session-open effect (~881-885).
  - ~498-502: `createSceneCuesFlow({ ...base, sessionId: () => loadedSessionId ?? NaN })`.
  - ~508: `openSessionState(loadedSessionId)`.
- `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/composerFlow.svelte.ts` 172-184: the tray's session getter and its load effect follow `loadedSessionId`. The reconnect reload therefore also asks nothing for a session that isn't there.

`sessions:get`, `presetStatus`, `view`, `panelLayout:get`, `genreOf` and `actions` still go out at open; none of them toasted in the review.

**Trade-off:** on every session open, those four groups of reads go out one round trip later, after `sessions:get` answers.

### The not-found state
- `+page.svelte` ~940-948: it keeps the icon, "Session not found" and the existing sentence, and adds a link styled as a button to `/sessions` (the Sessions view's own address).
- The 60% opacity moved off the wrapper onto the icon and the two texts, so the button is not faded.

### Tests
- `/home/jody/github/serene-pub/src/lib/client/shell/errorToastTitle.test.ts` (11): the eight review events and an invented one get the generic title, with no event words and no "failed". Every `ERROR_TITLES` entry keeps its title. A source check confirms Layout calls `errorToastTitle(event)` and no longer has `humanizeErrorEvent`.
- `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/composerFlow.trayWaitsForSession.dom.test.svelte.ts` (2): an unloaded session emits no `attachments:list` or `attachments:readers`; a loaded one emits both.
- `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/notFoundAsksNothing.test.ts` (5, a source check of the page wiring): this is the weakest proof here. The page is too heavy to mount, so the real proof is your browser walk on `/sessions/999` at both widths.

---

## Item 2 — failed reply

### What changed
In `/home/jody/github/serene-pub/src/lib/server/utils/generationStatus.ts`:
- **Classifier** (~47-103, `isUnreachableError(err)`). It walks the error and its `cause` chain, four levels at most:
  - A code of `ECONNREFUSED`, `ENOTFOUND`, `EHOSTUNREACH`, `ENETUNREACH`, `EAI_AGAIN` or `UND_ERR_CONNECT_TIMEOUT` is a yes.
  - Any other network code, such as `ECONNRESET`, is a no: the server answered, then dropped.
  - With no code anywhere, a message of exactly `fetch failed`, or one naming an unreachable code, is a yes.
- **`friendlyErrorFromUnknown`** returns `unreachable: true` for these.
- **`persistGenerationErrorRow`** (~265-311): an unreachable error that is not a `ComposedError` stores:
  - `message` = the member text,
  - `plainMessage` = the administrator text,
  - **no `connection` field and no `code`**, so "fetch failed" reaches nobody's message body, administrators included.
- **Who reads which text** is decided by the existing per-recipient swap (`withoutAdministratorSuggestion`, `messages/debugMeta.ts` ~176-197), on the broadcast and on every reload. `raiseReplyFailed` already picks `plainMessage` for an administrator presser.
- No role check was added anywhere. `connections/visibility.ts` needed no change.
- Every other failure keeps today's path. Old rows are not rewritten.

### Raw-error sweep (worker E, verified against the code)
- `persistGenerationErrorRow` is the only writer of a message row's error text. Its callers are `runReply.ts` 384, 713 and 791, and `liveRow.ts` 491-519.
- What everyone reads there is always one of: a sentence we wrote, a sentence marked for people, or the plain failure sentence.
- Raw service text from any other failure reaches only `connection.detail`, which only administrators receive. It still shows under the message for administrators. ★ open below.
- `derelictReplies.ts:54` writes a constant sentence.
- The attic copies 0.5.3 rows' `error` verbatim (old data, unchanged by ruling).
- `activityStore.ts` writes activity cards, not message rows.
- `runHandler.ts` ~100-115 is a socket refusal, not a message row.
- No site writes an error's text into `content`.

### The retry bar: what it is for
- **Where:** SDK `core-catalog/components/shared/messages/TurnLine.svelte` 7-31, 104-124, 406-418.
- **Pill:** shows whenever the newest reply carries an error, even after a later line was written, and quotes the row's whole `error.message`.
- **Try again:** shows only while that failed reply is the log's last line.
- **Overlap:** both always repeat a failed message that is in the log, because the pill reads that very row. The only case where the failed message is not on screen is when it has been scrolled out of view.
- **Not built:** the SDK is off limits, so nothing changed here. Proposal queued below.

### Docs
- `/home/jody/github/serene-pub/docs/troubleshooting.md`: new line after line 22, for the unreachable sentence.
- `/home/jody/github/serene-pub/docs/sessions.md` line 340: "It fails" now describes the plain sentence.

Both docs' other hunks belong to lane ux-B.

### Tests
- `/home/jody/github/serene-pub/src/lib/server/utils/generationStatus.unreachable.int.test.ts` (6). Each of these is checked on the broadcast and on the reload:
  - The administrator and the owner or guest read their own texts.
  - No payload and no stored row contains "fetch failed", "ECONNREFUSED", "11434" or a `connection` key.
  - A bare "fetch failed" is unreachable.
  - A `fetch failed` with cause `ECONNRESET` keeps today's sentence.
  - A `ComposedError` is unaffected.
  - The reply-failed notification gives each presser the text they may read.
  - Every classifier rule has a unit case.

---

## Item 3 — Admin › Overview

### (a) Models card
In `/home/jody/github/serene-pub/src/lib/client/admin/sections/overview/Page.svelte` 119-161:
- The card reads `ov.models.syncErrors`, keeping only connections that fill a loadout, the same filter as `server/admin/attention.ts` 71-90.
- Each one gets a red line, "<name> is not answering", linking to `/admin/connections/<id>#models`. The card already opens its first linked line.
- The gold "N loadouts need a model" line follows.
- The green "Every loadout this pub needs is filled" shows only when nothing is failing and nothing is missing.
- `attention.ts` and `adminOverview.ts` needed no change.

Test: `/home/jody/github/serene-pub/src/lib/client/admin/sections/overview/overviewModelsCard.dom.test.svelte.ts` (4).

### (b) Why `modelsSyncError` stayed empty
1. `connections.models_sync_error` is written only by `syncConnectionModels` (`src/lib/server/connections/modelSync.ts:310-314`).
2. `connections:update` (`src/lib/server/sockets/connections.ts:662-904`) wrote the new address and never synced or touched that pair.
3. The sidebar's sync after a save (`ConnectionsSidebar.svelte:878`) is forced only when `syncMayForce` allows it (`client/contexts/connections.svelte.ts:257-272`). That is false for Ollama, KoboldCPP-managed and audio.cpp-managed connections.
4. A sync that isn't forced lists nothing while `models_synced_at` is under 10 minutes old (`modelSync.ts:132` `MODEL_SYNC_STALE_MS`, 566-572).
5. The review's Ollama connection had been listed minutes earlier during onboarding, so its new dead address was never listed and no error was recorded.
6. An update sent straight over the socket, as the review did, syncs nothing at all.
7. The generation path never writes connections columns, by design (P2).

**Fix, inside the connections module:** `connections.ts:839-846`. A change of type or address clears `models_synced_at`, so the next sync of any kind lists the new address and records the error. The sidebar's save path now records it; Admin › Connections' own page already forced its sync (`IdPage.svelte:280`).

**Remaining gap:** an update sent straight over the socket, with no client following it, records the error at the next sync of any kind (a Connections or Models list opening, Refresh, Test), not at once. See ★ below.

Test: `/home/jody/github/serene-pub/src/lib/server/sockets/connections.addressResync.int.test.ts` (2):
- An address change clears the stamp, and an unforced sync then records an error for `http://127.0.0.1:9`.
- A rename leaves the stamp alone.

---

## Item 4 — phone reload

Rule built: **a reload restores the open tabs at every width, but the view that was showing comes back only at desktop width (the shell's `lg`). Below it no view is active, so the page in the address shows. A view's own address (`/admin`, `/sessions`, `/docs/…`) still opens that view through the existing address effect, because that is the page asked for.**

- Code: `/home/jody/github/serene-pub/src/lib/client/shell/shellRestore.ts` (`restoredShellState`, the old parsing logic plus the rule), called from `Layout.svelte` ~2129-2143 with `desktop: desktop.matches`.
- Saving is unchanged, so desktop keeps restoring its docked view.
- Test: `/home/jody/github/serene-pub/src/lib/client/shell/shellRestore.test.ts` (6).

---

## Item 5 — session page title

- `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/sessionPageTitle.ts`, used by `+page.svelte` ~934.
- "Session with Nell Haverly — Serene Pub"; not found: "Session not found — Serene Pub".
- Test: `/home/jody/github/serene-pub/src/lib/client/components/sessionPage/sessionPageTitle.test.ts` (4).

---

## Every sentence a person can read (★, the owner may reword)

- Toast title when an event has no title of its own: "That didn't work".
- Not-found button: "Go to Sessions". It says what happens; someone arriving from a bookmark was never "back" anywhere. The brief's alternative was "Back to Sessions".
- Titles: "Session not found — Serene Pub", "<name> — Serene Pub", "Untitled session — Serene Pub" (name blank), "Session — Serene Pub" (while loading).
- Failed reply, member: "Could not reach the model. It may not be running. Let whoever runs this pub know." The brief proposed "ask whoever runs this pub"; this follows the docs' "let them know".
- Failed reply, administrator (row and notification): "Could not reach the model. It may not be running. Check its connection in Admin › Connections."
- Models card: "<name> is not answering" (the same words as the existing Needs you row).
- `docs/troubleshooting.md`: "**A reply fails with *Could not reach the model. It may not be running.***: Serene Pub could not reach the program or service that runs the model. An administrator opens **Admin › Connections**: a connection that says **Not reachable** needs its program started or its address corrected (see [Connect a model](./connect-a-model.md#check-that-it-worked)). If someone else runs your pub, let them know."
- `docs/sessions.md`: "**It fails**: the message says in plain words what went wrong, with a **Retry** button. When the model can't be reached it says *Could not reach the model. It may not be running.*: an administrator is pointed to **Admin › Connections**, and anyone else is asked to let whoever runs the pub know."
- `STYLE-GUIDE.md` §6.21 (a rule moved, edited by me):
  - The `:error` catch-all's title is never an event name turned into words; the refusal's sentence goes under "That didn't work" unless `ERROR_TITLES` gives the event its own title.
  - A failing connection that fills a loadout is also red on the Overview's **Models** card.

---

## Open ★ (need your or the owner's call)

1. **Retry bar (SDK `TurnLine.svelte`).** My recommendation: drop the failed pill and its **Try again**, since the failed row's own **Retry** stays. Trade-off: a failure scrolled out of view is then not repeated above the composer. If that case should stay, keep a short pill ("Last run failed") with the reason in its tooltip, and drop **Try again**. Not built: SDK.
2. **Administrator link to Connections inside the failed message (SDK `SessionMessage.svelte` 1146-1157).** It renders `error.connection` as plain text. Proposal: when `error.connection` is present (only administrators receive it), draw a link to `/admin/connections/<id>`, or `/admin/connections` without an id. For unreachable rows the server would then store an empty identity bag (`connection: {}`) so the link appears. Until then the administrator text names Admin › Connections in words.
3. **Administrators' raw service text under the message, for failures other than unreachable.** It is still shown, and is existing ruled behaviour ("the administrator keeps the whole diagnostic"). DG3 says "never publish raw errors directly to the message body". Should that detail move off the body to Inspect run? This is a question for the owner.
4. **Recording the sync error at once after an update sent straight over the socket.** Option: `connections:update` runs a background forced sync after an address change. It stays inside the connections module, at the cost of a second listing on saves where the client also syncs. Not built.

---

## Tests run (all real, all in the capped scope under the lock)

| Log | What it covered | Result |
|---|---|---|
| `ux-A-w1-1.log` | the 3 new w1 files | 3 files, 12 tests, all passed |
| `ux-A-w1-2.log` | generationStatus errorRedaction and replyFailed, overviewCastLift, attention, connections updateAckShape / ollamaHost / presetValidation, modelSync | 8 files, 83 tests, all passed |
| `ux-A-w2-1.log` | worker 2's run | 16 files, 105 tests, all passed |
| `ux-A-1.log` | my re-run: all 5 new w2 files, all 12 existing w2 files, both overview dom tests, attention | 19 files, 131 tests, all passed |

All four logs are in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`.

In `ux-A-1.log`, `composerFlow.seatRef.test.svelte.ts` was passed as a path but vitest's include pattern does not collect it. That predates this lane (see Noticed).

**Typecheck:** `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` gave 0 errors (`ux-A-tsc.log`, same scratchpad folder).

**svelte-check** (`ux-A-check.log`): 5 errors, none caused by this lane.
- `+page.svelte:137`: "`data` used before its declaration", in the `notFound` derived. That line is in the staged copy (the index) from before this lane.
- The others are in `spCombobox.dom.test.ts`, `EditSessionForm.svelte` and `StartSessionForm.svelte`, outside this lane.

**Prettier `--check`:**
- `Layout.svelte`, `+page.svelte`, `generationStatus.ts`, `connections.ts` and both docs fail, and fail at HEAD too. I left them as they are.
- The new modules, the new w1 tests and `Page.svelte` are clean.
- The 5 new w2 test files fail `--check`. I did not reformat them (no `--write`).

---

## Changed files (lane-owned only)

**Edited:**
- `src/lib/client/components/Layout.svelte`
- `src/routes/sessions/[id]/+page.svelte`
- `src/lib/client/components/sessionPage/composerFlow.svelte.ts`
- `src/lib/server/utils/generationStatus.ts`
- `src/lib/server/sockets/connections.ts` (only the `connections:update` handler)
- `src/lib/client/admin/sections/overview/Page.svelte`
- `docs/troubleshooting.md` and `docs/sessions.md` (one line each)
- `STYLE-GUIDE.md` §6.21

**New:**
- `src/lib/client/shell/errorToastTitle.ts`
- `src/lib/client/shell/shellRestore.ts`
- `src/lib/client/components/sessionPage/sessionPageTitle.ts`
- 8 new test files, named under the items above.

`composerFlow.svelte.ts` was not named in the brief's owned list. It is the session page's own flow and item 1's "the page asks for nothing else" needs it. Nothing else outside the brief was touched.

Implementation choices I made: three small pure modules pulled out of Layout and the page so the rules can be tested; an internal `unreachable` flag on `friendlyErrorFromUnknown`'s return, not published. No migration, setting, table, socket event or published name.

---

## Queued for other lanes

- **Lead / SDK lane:** ★1 (`TurnLine.svelte`) and ★2 (`SessionMessage.svelte`) above.
- **Docs outside my files** (whoever owns them; ux-B has edits in `getting-around.md`):
  - `docs/getting-around.md` line 24, "After a reload the same views are open again…", needs the phone rule. Proposed: "After a reload the same views are open again, though not what was inside them; on a phone none of them is showing, so you land on the page you reloaded."
  - `docs/connections.md` line 283: add "…and the **Models** card names a connection that fills a loadout and has stopped answering, in red, with a link to it."

---

## Noticed, not done

- `src/lib/client/components/sessionPage/composerFlow.seatRef.test.svelte.ts` is never collected by vitest: it doesn't match the include pattern, so it doesn't run in `npm test` either.
- svelte-check error at `+page.svelte:137` (`data` read in a `$derived` before `const data` is declared). It is harmless at runtime because the derived is lazy, but it is a real check error from a staged change that predates this lane.
- `generationStatus.ts` ~39-43 still has a history comment ("It used to say…") that predates this lane, and the conformance rule forbids that wording.
- `composerFlow.host.test.svelte:4` has a `state_referenced_locally` warning that predates this lane.
- I did not audit other session-page reads keyed on the route id (scene pins, for example) for refusals on a missing session. Only the eight reads from the review are covered.
- Needs you's "is not answering" detail quotes the raw sync error ("…its last model sync failed: fetch failed"). It is an administrator page, but the same DG3 question as ★3 applies.
