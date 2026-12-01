# BRIEF vis-2-w2 — VS2 (a file follows its message) and VS3 (an administrator who is a guest) — 2026-11-21

Worker of lane vis-2 (supervisor: the vis-2 lane supervisor). App: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/` unless they start with `src/`. Re-verify every line number by symbol before editing; the tree moves.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner rulings, 2026-11-21 (quoted):
- **VS2** "A file follows its message: you can fetch it only if you can read that message".
- **VS3** "No extra reach: an administrator who is a guest reads what a guest reads, with prompts only for the messages they can already read"; owner's note: "Still able to reach via admin page".

## Build

### 1. VS2 — `media/access.ts` `canViewMedia`
Today the session branch (~71–75) grants any member of `file.sessionId` before any message check, and the part-reference branch (~341–350) grants any member of a session one of whose messages carries the file. Neither reads a channel.

**The link** is many-to-many: `message_parts.data->>'assetId'` (indexed; `attachments/references.ts` ~31–55) joined to `messages.channel` (`messages.channel` mirrors `session_messages.channel`). Do NOT use `files.messageId` as the link (it is written only at first send for a fresh upload, `attachments/send.ts` ~153–163, and files are de-duplicated per person and content, `media/index.ts` ~327–338). `files.messageId IS NULL` may be used only as a cheap pre-filter for the tray check below.

**The rule to build**, one local helper in `access.ts` used by BOTH branches (decide its name and signature; keep it private to the file):
1. An **unsent tray attachment** (a `tray_items` row names the file, `schema.trayItems.fileId`; tray rows are deleted on send, `attachments/send.ts` ~165–171) that no message of the session carries is its uploader's alone (the uploader already returns true earlier, `file.userId === userId`, ~61): refuse everyone else, the session's owner included. Only probe the tray when `file.messageId` is null; skip the probe on the part-reference branch, where a message is known to carry the file.
2. The session's **owner** reads every file of the session.
3. Otherwise, `laneViewFor(db, sessionId, userId)` (`channels/lanes.ts` ~311). When the view reads everything (`!view || view.all`) → readable, and **no join** (a plain session must not pay it).
4. Else read the distinct channels of the session's messages that carry the file (add one exported helper to `attachments/references.ts` beside `isFileReferencedInSession`, same index, same `ATTACHMENT_PART_TYPES` filter, scoped to one session; decide its name). No message carries it → readable (today's rule for a session file in no message: generated media before it lands, a backdrop, a seat portrait). Some message carries it → readable if ANY of those channels is readable by the same rule `canActOnMessage` uses (`messages/permissions.ts` ~208–216): `laneViewAllows(view, channel)` OR `laneMemberOf(db, sessionId, channel, userId)` (the genre's own lane map). **Call** those two functions; never copy their logic. Ask `laneMemberOf` only for channels the view refuses. (Another lane will later remove `laneMemberOf`; calling it is correct today — do not edit `messages/permissions.ts`.)
- Session branch: `checkSessionAccess` as today, then the helper; a refusal there FALLS THROUGH to the remaining branches exactly as today (do not return false early) — the card, book, cast-member, seat, account-avatar and conversation branches stay as they are.
- Part-reference branch: for each other session the viewer has access to, the helper decides (it must pass the same db handle `canViewMedia` was given).
- The refusal stays the existing not-found shape (the routes return `NOT_FOUND()` on false): never reveal that a file exists.
- Update the module's doc comment and the two branch comments to state the rule (comments state the rule, never history).
- Callers to keep in mind (no edits expected there): `src/routes/media/[id]/+server.ts` (~227 by integer id, ~252 by uuid and every `?v=` variant / `download=1`), `src/routes/media/[id]/info/+server.ts` (~24), `src/routes/session-assets/[id]/+server.ts` (redirect only), `conversations/gate.ts` ~114 (sharing a file into a conversation). If any of them needs a change, stop and report.

### 2. VS3 — `sockets/pipelines.ts` `pipelines:runs` (`pipelinesRuns`, ~3236–3398)
The handler is administrators-only (`receiptsAdminOnly` ~684) and lists runs for every session. The session page asks it WITH `sessionId` (`src/lib/client/components/sessionPage/pageAsks.ts` `readSessionRuns` ~699–730). Leave the admin reach alone (the owner's note). Build only this: when the asker is NOT the owner of `params.sessionId` and `params.sessionId` is given, drop from the page every run that wrote a message (`pipeline_run_artifacts` kind `"message"`, `entityId` = message id; the handler already loads them through `artifactsByRun` ~2907) on a channel the asker's lane view (`laneViewFor` + `laneViewAllows`) cannot read. Read the channels of those messages in ONE query (`session_messages.id` → `channel`), and only when the view does not read everything (`view.all` → no extra query). A run that names no message is kept (its channel is not known for a finished run — the supervisor lists this default for the owner). The owner-check is one read of `sessions.userId`. No change when `sessionId` is absent, and no change to `pipelines:run`, `pipelines:runExplain`, `pipelines:messageExplain`, `receiptsAdminOnly` or any admin page. Add a short comment that this is the session page's presentation, not a boundary: the same administrator reaches the same runs through the admin area by the owner's ruling.

## Tests (append describe blocks at the END of `channels/visibility.int.test.ts`; fixture there: `table()` → owner, guest A (`phone` via participants, `parley:2`), guest B (`parley:3`); `sanctum` owner-only)
Every case for: the session's owner, the lane's member, another guest, an administrator who is a guest (a user with `isAdmin: true` added to `session_guests`), and a stranger (no membership; also try a stranger with `isAdmin: true`). Use the REAL `canViewMedia` and the REAL `pipelinesRuns.handler` (`{ user: { id, isAdmin } }` as the socket, an `emitToUser` that records). Insert real `messages` + `message_parts` rows (`type: "core:image"`, `data: { assetId: String(fileId) }`; see `attachments/references.ts`) — the vis-1 test inserted only `session_messages`, which the rule does not read.
- VS2: a file carried by a message on `sanctum` → owner only (A, B, admin-guest, stranger refused); on `parley:2` → owner and A; on `main` → every member, stranger refused; the same file carried on `sanctum` AND on `main` → every member (ANY); a file of the session in no message → every member (today's rule); a file in guest A's tray (`tray_items`) in no message → A (uploader) only, the owner refused; the uploader of a file on `sanctum` (guest A uploaded it) keeps it; a file whose `sessionId` is ANOTHER session but which a message of this session carries on `sanctum` (the part-reference branch) → owner only. Turn the vis-1 test `describe("files of a row on a hidden channel (reported, not ruled)"` (today it asserts any member passes) into the ruled behaviour — keep it in place, rename its title, change its expectations.
- Also `/media/[id]`: one test through the route's `GET` handler if it can be driven cheaply with a stubbed `authenticateRequest`; otherwise say why not and rely on `canViewMedia` (the route calls nothing else for access).
- VS3: runs on the session — one wrote a message on `sanctum`, one on `main`, one names no message (insert `pipeline_runs` and `pipeline_run_artifacts` rows directly; read their required columns in `db/schema.ts`). The owner (with `isAdmin: true`) asking with `sessionId` gets all three; the admin-guest gets `main` and the no-message run; the admin stranger asking with `sessionId` the same as the admin-guest; any admin asking WITHOUT `sessionId` gets all three (admin area unchanged); a plain guest gets `runs: []` (today). A canary in the hidden run's `haltReason` never reaches the admin-guest.
- Statement counts: measure with `startStatementProfile` (`utils/statementProfile.ts`) in a session whose genre declares no channels (set the file's `SHAPE` to `{ channels: [] }` and call `forgetLaneShapes()` before; `SHAPE` is module state `table()` overwrites) — `canViewMedia` for a guest on (a) a session file in no message with `messageId` null and (b) a file carried by a message on `main` with `messageId` set. Supervisor's baseline BEFORE the change for (a): **2** statements. Report the after value of each and assert `toBeLessThanOrEqual` the measured after value. Also report the restricted-session counts for the same two and for `sanctum`.

## Files owned (the only files you may edit)
- `src/lib/server/media/access.ts`
- `src/lib/server/attachments/references.ts` (one new exported helper)
- `src/lib/server/sockets/pipelines.ts` (`pipelinesRuns` only)
- `src/lib/server/channels/visibility.int.test.ts` — **shared with worker w1**, who edits the mock at the top, the run-status/first-page describes and adds blocks after `describe("the busy refusal"`. You append at the END of the file and edit only the existing `describe("files of a row on a hidden channel …"` block. Use the Edit tool only; if Edit says the file changed since you read it, re-read that region and retry. Never rewrite the file with Write. If you need an extra import at the top, add it with a minimal Edit on the import lines.

## Files readable
Anything. Do NOT edit `channels/lanes.ts`, `messages/permissions.ts`, `sessions/tableLine.ts` (lane cpl-G owns them), anything under `../serene-pub-sdk`, `sockets/sessions.ts`, `NOMENCLATURE.md`, docs (the supervisor writes the docs), or the admin area.

## Out of scope
No purview module, no migration (if a file row lacks a link you need, stop and report), no new setting, no change to `files.messageId` writes, no backdrop/portrait grant, no change to model-input file checks (`pipelines/runtime/dispatch.ts`, `host.helpers.ts`, `sessions/backdrop.ts`). Anything else you find goes under **Noticed, not done**.

## Rules (quoted from the project's rules)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no `sdk:build`: this is an app lane.)
- Never `prettier --write`. Never `git checkout` / `restore` in either repo. Never `kill -9`. Edit files with the Edit tool only (no python/sed rewrites).
- Tests: only under the shared lock in a capped scope, never pipe vitest into `head`, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/vis-2-w2-<n>.log 2>&1"`
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (once at the end, under the lock; report only errors in your files).
- Comments state the rule, never history (a ratchet test rejects "no longer", "used to", "previously", "now" in comments). No other product's name in any file. It is a session, never a chat. No raw id or error to a person.
- Inside `db.transaction(async (tx) => …)` use only `tx`; never the outer `db`.
- Do what this brief says at the size it says. Stop and report (do not decide) when: a name not given here is needed (beyond local helpers/variables and the one references helper), a file outside **Files owned** must change, an SDK change would be needed, or a migration.

## Done means
Targeted tests green: `src/lib/server/channels/visibility.int.test.ts`, every existing test of `canViewMedia` / `media/access.ts` / `attachments/references.ts` (grep `canViewMedia`, `sessionsReferencingFile`, `isFileReferencedInSession` in `*.test.ts` and run those files), the existing `pipelines:runs` tests (grep `pipelinesRuns` / `"pipelines:runs"` in tests), `src/lib/server/conversations/gate*.test.ts` if present. `tsc` clean in your files.

## Report
Return it as your final message (do not write a report file): changed files with file:line per item; the per-kind table as built (kind → who may fetch it before → after); tests run with pass/fail counts and log paths; statement counts; deviations; Noticed, not done.
