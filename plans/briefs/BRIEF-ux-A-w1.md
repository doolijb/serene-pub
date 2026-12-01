# BRIEF ux-A-w1 — failed reply sentence, Overview Models card, address change resync — 2026-11-28

`lane-worker` under supervisor ux-A. Owner go 2026-11-28 ("Fix/improve all" on the UX review). Lane ux-B runs beside you on other files; another worker (ux-A-w2) edits `Layout.svelte` and the session page — not yours.

## Goal

### A. "Could not reach the model" (unreachable classification) — `src/lib/server/utils/generationStatus.ts`
Today a reply that fails because the model server is down stores the opaque sentence "Generation failed — the service reported an error." and puts the raw service text "fetch failed" under `error.connection.detail`, which an administrator's message body then shows. Change it so an unreachable server is said in plain words and no raw text reaches anyone's message body.

1. Add an exported classifier `isUnreachableError(err: unknown): boolean` in `generationStatus.ts`:
   - Walk `err` and its `cause` chain (at most 4 levels).
   - If any level has a string `code` in `UNREACHABLE_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN", "UND_ERR_CONNECT_TIMEOUT"])` → true.
   - If any level has some other network-looking `code` (e.g. `ECONNRESET`, `UND_ERR_SOCKET`) and none in the set → false (the server was reached, then dropped).
   - Otherwise, a message that is exactly `fetch failed` (case-insensitive, trimmed) at any level → true; a message matching `/\b(ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|EAI_AGAIN)\b/` → true.
   - Else false. Never throws.
2. `friendlyErrorFromUnknown` adds `unreachable?: true` to its return when `isUnreachableError(err)` (leave the failed-query and quoted-query branches first, unchanged).
3. In `persistGenerationErrorRow`: when the error is **not** a `ComposedError` and `raw.unreachable` is true, store:
   - `message`: `"Could not reach the model. It may not be running. Let whoever runs this pub know."` (what everyone who is not an administrator reads) ★
   - `plainMessage`: `"Could not reach the model. It may not be running. Check its connection in Admin › Connections."` (what an administrator reads) ★
   - **no `connection` field at all** (no raw `detail`) and no `code`.
   Put the three sentences in module constants (`UNREACHABLE_SENTENCE = "Could not reach the model. It may not be running."` plus the two full texts), exported so the test can import them. The per-recipient swap already exists and needs no change: `withoutAdministratorSuggestion` (`src/lib/server/messages/debugMeta.ts` ~176-197) sends an administrator `plainMessage` in place of `message` whenever they differ, on the broadcast (`broadcastHelpers.ts` ~380) and on every reload (`withEmbeddingStateFor`). `raiseReplyFailed` already picks `plainMessage` for an administrator presser. Do not add a role check anywhere else.
   - A `ComposedError` (marked for people or not) keeps today's path exactly. Every other error keeps today's path exactly (opaque sentence, raw text in `connection.detail` for administrators).
4. Update the doc comments you touch so they state the rule (see Rules: never history words).

### B. Admin › Overview Models card — `src/lib/client/admin/sections/overview/Page.svelte` (~121-141)
The card reads `ov.models.missing` only, so it shows green "Every loadout this pub needs is filled" while the only model connection is down. The payload already carries `ov.models.syncErrors: Array<{ connectionId, name, error, capabilities: string[] }>` (type in `src/lib/shared/sockets/types.ts` ~3107; filled in `src/lib/server/sockets/adminOverview.ts` 80-95). Filter it exactly as `src/lib/server/admin/attention.ts` 71-90 does for the Needs you row: only entries with `capabilities.length > 0`. Lines, in order:
   - one per failing connection: `{ tone: "error", text: \`${c.name} is not answering\`, href: \`/admin/connections/${c.connectionId}#models\` }` ★ (same words and link as the Needs you row);
   - the existing gold `missing` line when `missing.length`;
   - the green success line only when there is no failing connection and nothing missing.
   Read it as `m.syncErrors ?? []` (an existing test fixture omits it). The card is one link and already opens the first line's `href` (`card.lines.find((l) => l.href)?.href ?? card.href`, line ~374): no template change needed. Update the card's comment to say the rule.

### C. A changed address makes the last model listing stale — `src/lib/server/sockets/connections.ts` `connections:update` (662-904)
Cause found by the supervisor: `connections.models_sync_error` is written only by `syncConnectionModels` (`connections/modelSync.ts` 293-320). `connections:update` writes a new `baseUrl` and never touches the model-sync pair, and `syncConnectionModelsById` (`modelSync.ts` 555-579) skips a sync that is not forced while `models_synced_at` is under 10 minutes old (`MODEL_SYNC_STALE_MS`). The Connections sidebar's post-save sync is not forced for Ollama, KoboldCPP-managed and audio.cpp-managed connections (`client/contexts/connections.svelte.ts` 257-272 `syncMayForce`), so an Ollama address changed within 10 minutes of the last listing is never listed again and no sync error is recorded.
   Fix inside the update handler: when the update changes `type` or `baseUrl` (the handler already has `stored` and a `changed(key)` helper at ~865-868 that compares payload to stored; compute the same answer BEFORE the write), add `modelsSyncedAt: null` to `updateData` so the next sync of any kind lists the new address. Nothing else changes; the column stays server-owned (the payload's own copy is still stripped). Comment states the rule.

### D. Docs (user-facing wording) ★
- `docs/troubleshooting.md`: after the line starting `- **A reply fails with *No model is set for Reply***` (line 22), add:
  `- **A reply fails with *Could not reach the model. It may not be running.***: Serene Pub could not reach the program or service that runs the model. An administrator opens **Admin › Connections**: a connection that says **Not reachable** needs its program started or its address corrected (see [Connect a model](./connect-a-model.md#check-that-it-worked)). If someone else runs your pub, let them know.`
- `docs/sessions.md` line 340, replace `- **It fails**: the message says what went wrong, in its own words, with a **Retry** button.` with:
  `- **It fails**: the message says in plain words what went wrong, with a **Retry** button. When the model can't be reached it says *Could not reach the model. It may not be running.*: an administrator is pointed to **Admin › Connections**, and anyone else is asked to let whoever runs the pub know.`

### E. Sweep (report only, fix nothing beyond A)
List every server code path where an error's own text (an `Error.message`, a service response, a caught `e.message`) can be written into a session message row's `error` or `content`, or otherwise reach a message body a person reads. Start from: `src/lib/server/utils/runReply.ts` (384, 713, 791), `src/lib/server/pipelines/runtime/liveRow.ts` (~509-530, `failedWith`), `src/lib/server/sessions/derelictReplies.ts`, `src/lib/server/utils/activityStore.ts` (~40-70), `src/lib/server/sockets/runHandler.ts` (~100-115), and a grep for writes to `sessionMessages` with `error:`. For each: file:line, what text lands, who can read it (everyone / administrators only via `connection`), and whether it is raw. Report it; change nothing.

## Files owned (edit only these)
- `src/lib/server/utils/generationStatus.ts`
- `src/lib/client/admin/sections/overview/Page.svelte`
- `src/lib/server/sockets/connections.ts` (only the `connections:update` handler, item C)
- New test files: `src/lib/server/utils/generationStatus.unreachable.int.test.ts`, `src/lib/client/admin/sections/overview/overviewModelsCard.dom.test.svelte.ts`, `src/lib/server/sockets/connections.addressResync.int.test.ts`
- `docs/troubleshooting.md` and `docs/sessions.md` (only the two lines in D)

## Files readable
Anything. Patterns to copy: `src/lib/server/utils/generationStatus.errorRedaction.int.test.ts` (test DB, `makeIoSpy([adminIds])`, `withEmbeddingStateFor` reload check — the admin path needs `makeIoSpy([admin.id])`); `src/lib/client/admin/sections/overview/overviewCastLift.dom.test.svelte.ts` (Overview mount with a mocked `adminHealth`); `src/lib/server/sockets/connections.updateAckShape.int.test.ts` and `src/lib/server/connections/modelSync.int.test.ts` (calling `connectionsUpdate.handler`, sync with a dead address).

## Out of scope (never build)
- Anything in `../serene-pub-sdk` (the failed message and the bar above the composer are SDK components; the supervisor queues those).
- Rewriting old failed rows; any change to what a pipeline run records; the generation path writing any `connections` column (P2: two writers); a periodic sync; new settings, tables, migrations, socket events, published names.
- `attention.ts` and `adminOverview.ts` need no change; leave them.

## Stop and ask when
CLAUDE.md §Decisions applies (anything a user sees beyond the ★ sentences above, any new name/setting/flag/event/table/migration, files outside the list), or a test you did not write fails for a reason you can't explain. A reference fixture (anything under `fixtures/`) failing: STOP and report.

## Done means — tests (run only these, in this exact form)
1. `generationStatus.unreachable.int.test.ts`: (a) `new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:11434"), { code: "ECONNREFUSED" }) })` on a session with a non-admin owner, a non-admin guest and an admin guest (`makeIoSpy([admin.id])`): the admin's broadcast `error.message` is the administrator text, the owner's and guest's is the member text; no payload and not the stored row (JSON) contains `fetch failed`, `ECONNREFUSED`, `11434` or a `connection` key; the stored row served again through `withEmbeddingStateFor(served, { isAdmin: true|false })` gives the same two texts. (b) a bare `new TypeError("fetch failed")` classifies unreachable. (c) `fetch failed` with cause code `ECONNRESET` keeps today's opaque path (message is the opaque sentence + "An administrator can see the details.", admin `connection.detail` contains `fetch failed`). (d) a `ComposedError` is unaffected. (e) `isUnreachableError` unit cases for each rule in A.1. (f) the `reply-failed` notification raised for an admin presser carries the administrator text and for a member presser the member text, if `generationStatus.replyFailed.int.test.ts` shows a cheap way to read it; otherwise say so.
2. `overviewModelsCard.dom.test.svelte.ts`: a failing connection that fills a loadout → the Models card shows "Ollama is not answering", not "Every loadout this pub needs is filled", and the card link's href is `/admin/connections/7#models`; a failing connection with `capabilities: []` → the green line stays and no "is not answering"; missing + failing → both lines.
3. `connections.addressResync.int.test.ts`: a connection with `modelsSyncedAt` set to now: `connections:update` with a different `baseUrl` → `modelsSyncedAt` is null after; an update that changes only `name` → `modelsSyncedAt` unchanged; after the address change to a dead address (`http://127.0.0.1:9`), a NOT-forced `syncConnectionModelsById` records a non-null `modelsSyncError`. Use a 60 s timeout on any test that opens a DB inside it.
4. Every existing test file beside code you changed: `src/lib/server/utils/generationStatus.errorRedaction.int.test.ts`, `src/lib/server/utils/generationStatus.replyFailed.int.test.ts`, `src/lib/client/admin/sections/overview/overviewCastLift.dom.test.svelte.ts`, `src/lib/server/admin/attention.test.ts`, `src/lib/server/sockets/connections.updateAckShape.int.test.ts`, `src/lib/server/sockets/connections.ollamaHost.int.test.ts`, `src/lib/server/sockets/connections.presetValidation.int.test.ts`, `src/lib/server/connections/modelSync.int.test.ts`.

Test command (only this form; never `-u`; never piped into `head`; another lane shares the lock, long waits are normal, never bypass it):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-A-w1-N.log 2>&1"` (N = 1, 2, 3… per run). Then read the log with the Read tool.
Also `npx prettier --check <each changed file>` (never `--write`). No tsc run needed (the supervisor runs it).

## Rules (binding, quoted from the canon)
- Owner 2026-11-17 (DG3): "For the future, never publish raw errors directly to the message body". "Old failed replies keep what they showed (no rewrite)." "A plain failure sentence with 'An administrator can see the details.' and per-recipient stripping already exist (`utils/generationStatus.ts`, `connections/visibility.ts`): extend that, never add a second mechanism."
- Standing ruling: "Members never see or touch model plumbing — connections, models, sampling, loadouts." The member sentence names no connection, model server, address or Admin page.
- P2: "A module owns its data and every write to it; peers use its contract … Two writers of one thing is a bug." The connections module alone writes `connections.*`.
- STYLE-GUIDE §6.11: "Status is a dot plus words, never colour alone: `error` for broken, `primary` for needed-and-missing … `success` for healthy". A broken connection that fills a default loadout is red ("the same reading as the Overview's _Needs you_").
- STYLE-GUIDE §10 Writing: "Sentence case everywhere"; "errors say what went wrong and what to do"; one name per thing (it is a session, never a chat; one installation is a **pub**, never an instance or a server).
- Comments state the rule, never history (a conformance test fails on "no longer", "used to").
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write`. Never `npm run build`, `npm run sdk:build`, vite dev or preview. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited.
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)

## Report
Write it to `plans/REPORT-ux-A-w1-2026-11-28.md` and also return it as your final message: changed files with file:line, every sentence a person can read marked ★, tests run with real pass/fail counts and log paths, prettier results, assumptions, the sweep (E), Noticed-not-done.
