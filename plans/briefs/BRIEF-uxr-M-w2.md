# BRIEF uxr-M-w2 — Inspect run shows a failed reply's stored failure (UX5, app side) + the reply's written time is stored (UX12, server) — 2026-11-30

Worker for lane uxr-M (supervisor reads your report). Owner's rulings of 2026-11-30, verbatim:
- UX5 "Move it off the message into Inspect run" — *the message carries only the plain sentence for everyone; an administrator opens Inspect run for the raw text.*
- UX12 "Store when the reply was written, and show that" — *the finishing write records the time on the message (no migration; older messages show their creation time). The docs sentence is corrected.*

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Files owned (edit only these; new test files beside them are fine)
- `src/lib/client/components/sessionPage/requests/inspectRun.ts` and `inspectRun.test.ts`
- `src/lib/client/components/pipelines/inspector/**` (you may add one new module here: `lineFailure.svelte.ts`, and its test)
- `src/lib/server/pipelines/runtime/liveRow.ts`, `src/lib/server/pipelines/runtime/host.ts`, `src/lib/server/sockets/sessions.messages.ts`, and new test files beside them
(all paths from `/home/jody/github/serene-pub/`)

Do NOT edit: `sessionPage/pageAsks.ts`, `sessionPage/requests/index.ts`, `src/routes/sessions/[id]/+page.svelte`, `src/lib/client/stores/runInspector.svelte.ts`, `src/lib/client/sessions/store/**`, `src/lib/server/db/schema.ts`, `src/lib/server/messages/**`, anything in `../serene-pub-sdk` (worker w1 is editing the SDK message components right now), `src/routes/+page.svelte`, `src/lib/client/wizard/**` (another lane), docs, STYLE-GUIDE.md, NOMENCLATURE.md. If an edit outside this list is needed, stop that part and put the exact text in your report.

## Part A — UX5: Inspect run draws the failed message's stored failure

### How it works today (verified by the supervisor)
- SDK `MessageControls.svelte:387-398` offers **Inspect run** to `isAdmin && isReply && !msg.isGenerating` and asks `conv.request("inspect-run", { messageId })`. The request's params type is published (`{ messageId?: number; runId?: string }`) and must not change.
- `requests/index.ts:426-432` (not yours) calls `answerInspectRun(p, { isAdmin, runOfMessage, openRun })`. `inspectRun.ts` refuses a non-admin first, then asks `runOfMessage(messageId)`; no run → throws `"no run is recorded as writing that message"`; a run → `openRun(runId)` → `runInspector.open(runId)` (module store, not yours) → `RunInspectorModal.svelte` (yours) mounts `RunInspector.svelte` for that run.
- A failed row stores `error: { message, code?, plainMessage?, connection?: { id?, name?, model?, type?, detail? } }` (`src/lib/server/utils/generationStatus.ts:263-310`). The server removes `error.connection` from every payload a non-administrator receives, so a client row carries it only for administrators.
- The open session's rows are in the client store `sessionStore` (`src/lib/client/sessions/store/sessionStore.svelte.ts`: `sessionStore.openSessionId`, `sessionStore.messagesOf(sessionId)`); the session page's own `findMessage` (`src/routes/sessions/[id]/+page.svelte:662`) reads exactly these rows. Read it; do not edit it.

### Build
1. **`src/lib/client/components/pipelines/inspector/lineFailure.svelte.ts`** (new): 
   - a pure `failureOfRow(row)` → the row's `error.connection` when it has a `name` or a `detail`, else `null`;
   - `storedFailureOf(messageId)` → `failureOfRow` of that message in the open session's rows in `sessionStore` (null when not found);
   - a small module state `lineFailure` (`current`, `show(f)`, `clear()`) where `f = { runId: string | null; connection }`. Comment its rule: it is what a failed line stored, shown in the run inspector beside its run or, with no run recorded, alone; administrators only (the rows a member receives carry no connection).
2. **`inspectRun.ts`**: keep the admin refusal first (nothing is looked up for a non-admin, and `lineFailure` is untouched). Then:
   - `runId` param → `lineFailure.clear()`, `openRun(runId)` (unchanged otherwise);
   - `messageId` → `failure = storedFailureOf(id)`, `run = await runOfMessage(id)`;
     - a run → `failure ? lineFailure.show({ runId: run, connection: failure }) : lineFailure.clear()`, then `openRun(run)`;
     - no run, a failure → `lineFailure.show({ runId: null, connection: failure })` and return (no throw);
     - no run, no failure → throw as today, same words.
   - Update the file's header comment to state the rule.
3. **`RunInspectorModal.svelte`**: 
   - Open when `runInspector.runId` is set **or** `lineFailure.current?.runId === null`.
   - The stored failure is drawn only when `lineFailure.current` exists and `lineFailure.current.runId === runInspector.runId` (both null in the no-run case), so a run opened from anywhere else never shows a stale one.
   - **With a run**: header unchanged; above `<RunInspector>`, a block headed ★ **Why this reply failed** holding `[name, model].filter(Boolean).join(" · ")` on its first line (when either is present) and `detail` under it, `white-space: pre-wrap`, scrollable when long (the old message rule was max 10rem tall, overflow auto, 0.75rem text, muted).
   - **With no run**: the header's title reads ★ **Why this reply failed**, its sub-line ★ **No run is recorded as writing this message.**, then the same name · model / detail block; `RunInspector` is not mounted.
   - Close (button and Escape) calls `runInspector.close()` and `lineFailure.clear()`.
   - Use the classes the modal already uses (`text-surface-600-400 text-xs`, Skeleton presets). No new colours.
4. **Tests**: extend `inspectRun.test.ts` (opens the run and shows the stored failure with it; no run but a stored failure shows it alone and does not throw; no run and nothing stored still refuses in the same words; a non-admin is refused before anything is read and `lineFailure` stays empty; the `runId` path clears it). Mock `storedFailureOf` or seed `sessionStore` (read its API) — your choice, say which. A unit test for `failureOfRow` (name only, detail only, neither, no error). If an existing DOM test pattern makes it cheap (see `src/lib/client/components/sessionForms/sessionRunsTab.dom.test.svelte.ts`), one DOM test for the modal's no-run case; otherwise skip and say so.

## Part B — UX12: the write that finishes a reply stores when it was written

The owner allowed "one new stored value on the message": a key inside the row's existing `metadata` JSON (`session_messages.metadata`, a `json` column). **No migration, no schema change, no boot pass; `createdAt` is never rewritten** (ordering reads it). Older rows have no key and the message shows their creation time (worker w1 builds the read in the SDK).

- Key name: **`replyWrittenAt`** (★ pending the lead), value an ISO-8601 string (`new Date().toISOString()`).
- Meaning: when the row was last finished being written — completed or stopped — whichever version is shown (one row-level time; a per-version time is NOT built).

### Build
1. **One helper**, exported from `src/lib/server/pipelines/runtime/liveRow.ts` (you decide its exact shape; one exported function is the target). It must serve both kinds of write:
   - a write that already holds the metadata object it is about to store → that object with `replyWrittenAt` set (other keys kept);
   - a write that does not hold the metadata → a SQL expression merging the key into the stored value, e.g. ``sql`(coalesce(${schema.sessionMessages.metadata}::jsonb, '{}'::jsonb) || jsonb_build_object('replyWrittenAt', ${iso}::text))::json` `` so no stale snapshot is written over keys a run changed meanwhile.
   - The schema's `$type` for `metadata` (`src/lib/server/db/schema.ts:3076-3136`) has no index signature and is not yours: type the JS form with a narrow cast inside the helper, and put the exact type line for the schema in your report (the lead adds it).
   - Comment it with its rule (what the key means; `createdAt` stays the row's place in order; the message shows this when present).
2. **Call it from every write that finishes a reply**:
   - the successful finish, `src/lib/server/pipelines/runtime/host.ts:4187-4201`: today `...(metadata !== null ? { metadata } : {})` writes metadata only when non-null; the key must be written **even when `metadata` is null** (use the SQL form then).
   - the run's own stop/settle, `src/lib/server/pipelines/runtime/liveRow.ts:546-552`: metadata is written today only when `partial.reasoning !== undefined` (`settledReasoning(row, partial)`); stamp in both cases (JS form on the settled object, SQL form otherwise).
   - the message's Stop button, `src/lib/server/sockets/sessions.messages.ts:1940-1948` (multi-row loop, no metadata held): SQL form.
   - Then grep `host.ts`, `liveRow.ts` and `sessions.messages.ts` for any other write that takes a reply out of `isGenerating: true` with its text (a continue/extend finish, a non-streaming finish). Stamp those that finish a reply's writing **inside your three files**; a failure write (`generationStatus.ts`) does not stamp. List every site you found, stamped or not, with file:line.
   - Inside any `db.transaction(async (tx) => …)` use only `tx` (the outer `db` deadlocks PGlite silently).
3. **Read-only check, report only** (do not edit these): that the key rides harmlessly through `src/lib/server/messages/reasoningMetadata.ts` (`buildReasoningMetadata` — does it keep unknown keys?), `projectLegacy` (grep it), the swipe handlers (switching the shown version, writing a new version), `mirrorRow` in `messages/store.ts`, a branch's copy of history (`branchSession`), and session export. For each: carries it / drops it / not applicable, with file:line.
4. **Tests**: a unit test of the helper (JS form keeps other keys and sets the key; SQL form merges into an existing value keeping its keys, and into `{}`); int tests that each of the three writes leaves `metadata.replyWrittenAt` set, `createdAt` unchanged, and the other metadata keys kept — follow the harness of `liveRow.reasoning.int.test.ts` / `liveRow.haltWording.int.test.ts` and any existing int test that drives the Stop handler (grep for it). An int test that opens a DB inside an `it` needs a 60 s timeout.

## Rules that bind (quoted)
- CLAUDE.md: "Members never see or touch model plumbing — connections, models, sampling, loadouts." "Sockets: one domain context per event family … is the only listener, and the only place that toasts; views … never call `toaster`." "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." "Inside `db.transaction(async (tx) => …)` use only `tx`." "Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`." It is a **session**, never a *chat*. No other product names in any file. Comments state the rule, never history.
- P2: "A module owns its data and every write to it … Two writers of one thing is a bug." (One helper writes the key; the message module's other writers are not touched.)
- Standing: "Old failed replies keep what they showed (no rewrite)": stored rows are never rewritten.
- No migration, table, setting, socket event, or new/renamed/removed published SDK name. Every sentence a person can read that you add or change is listed in your report, old → new.
- STYLE-GUIDE §10: "Sentence case everywhere." §9: "Esc closes what is open."
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (For this lane: **never** `sdk:build`, `npm run build` or vite at all.)
- Never `git checkout` / `git restore`. Never `prettier --write`. Never `kill -9`, never `pkill -f`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never touch a process you did not start.

## Tests — only this way
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/uxr-M-w2-N.log 2>&1"
```
(Another lane shares the lock; long waits are normal; never bypass; never pipe vitest into `head`.) Run only the files you touched or added, plus `receiptView.test.ts`, the existing `liveRow.*.int.test.ts` files and the existing Stop-handler test you find. Foreground `sleep` is blocked; to wait use `read -t N < <(tail -f /dev/null)`.
Typecheck once at the end, under the same lock and scope:
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=12G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/uxr-M-w2-tsc.log 2>&1"
```
(same lock path as above). Errors in `src/routes/+page.svelte` / `src/lib/client/wizard/**` are another lane's; say so.

## Done means
The touched/added test files green; tsc clean in your files; `npx prettier --check` clean on changed files.

## Report (your final message)
Changed files with line ranges; what each part became (file:line); every finishing-write site found; the read-only check table; the exact schema type line for the lead; tests run with exact results and log paths; every person-readable sentence added or changed, old → new; anything not done; Noticed, not done.
