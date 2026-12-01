# REPORT uxr-M — the message and the turn line (UX5, UX6, UX11, UX12) — 2026-11-30

Saved by the lead from the supervisor's final message (condensed; nothing of substance dropped). Brief: `plans/briefs/BRIEF-uxr-M.md`; worker briefs `BRIEF-uxr-M-w1.md` (SDK, docs), `BRIEF-uxr-M-w2.md` (app).

**Built:** UX5, UX6, UX11, UX12. Lane tests pass, tsc clean. The supervisor's own scope review found nothing out of scope (one unasked type alias, removed). `pageAsks.ts`, `MessageControls.svelte`, `requests/index.ts` not edited.

## Changed files
SDK: `core-catalog/components/shared/messages/SessionMessage.svelte` (`LONE_SWIPE_TITLE` ~340, `realAt` ~342-365, forward arrow ~840-850, failed detail block ~1155-1182), `TurnLine.svelte` (~7-9, `status`/`statusReason` ~121-131, pill `title` ~262, ~317), `sdk-tests/turnLineBackground.test.ts`, `sdk-tests/coreConversationComponent.test.ts` (3 new tests).

App: `src/lib/client/components/pipelines/inspector/lineFailure.svelte.ts` (new) + test, `RunInspectorModal.svelte`, `RunInspectorModal.noRun.dom.test.svelte.ts` (new), `sessionPage/requests/inspectRun.ts` + test, `src/lib/server/pipelines/runtime/liveRow.ts` (`stampReplyWritten` ~77-98; stop/settle ~560-570), `host.ts` (~195, ~4201), `src/lib/server/sockets/sessions.messages.ts` (~59, ~1949), new int tests `liveRow.replyWritten`, `host.replyWritten`, `sessions.messages.replyWritten`, `docs/sessions.md` (~147, 171, 268, 273, 317, 339, 790), `docs/troubleshooting.md`.

## What each item became
**UX5.** Inspect run is offered only to `isAdmin && isReply && !msg.isGenerating` (`MessageControls.svelte:387`); `inspectRun.ts` refuses a non-admin before reading anything; the server strips `error.connection` from every payload a non-admin receives. `inspectRun.ts` reads the message's stored `error.connection` from the open session's rows in `sessionStore` (`storedFailureOf`, state `lineFailure`: `current`, `show`, `clear`). With a run: the run, with a "Why this reply failed" block above it (name · model, then detail, wrapped, scrollable). No run but a stored failure: title "Why this reply failed", sub-line "No run is recorded as writing this message.", the block. Neither: the old refusal. The block shows only beside the run it was stored for; Close and Escape clear it. On the message the detail line is gone from every character reply and Narrator reply (`SessionMessage.svelte` ~1171). Stored rows are not rewritten. The CSS rule (`messageLayouts.css` ~544) stays: the part is still drawn on one kind of line (open ★3).

**UX6.** The pill reads "Last run failed"; the reason is its `title`. Try again unchanged.

**UX11.** One version: the forward arrow's `title` and `aria-label` are "Write another version; this one is kept"; a wait sentence still wins the title; two or more versions unchanged.

**UX12.** `stampReplyWritten(metadata?)` in `liveRow.ts`: given the metadata about to be stored it returns it with `replyWrittenAt` (ISO-8601) set; otherwise a SQL merge into the stored JSON. Called by the successful finish (`host.ts` ~4201, now written even when metadata is null), the run's stop/settle (`liveRow.ts` ~565), the Stop button (`sessions.messages.ts` ~1949). Continue, extend and non-streaming finishes go through the `host.ts` finish. Failure writes do not stamp. `createdAt` untouched. The message shows `metadata.replyWrittenAt` when it parses, else the old logic. The key survives `buildReasoningMetadata`, the swipe commit (`host.ts` ~6156), the extend write (~6098), branch copy (a branch keeps the original's time), the native write-back; export: no module found, unverified.

## Tests
SDK 77/77 (`uxr-M-w1-1.log`); app final run 7 files, 103/103 (`uxr-M-6.log`); existing `liveRow.*.int` passed (`uxr-M-w2-1.log`); tsc clean (`uxr-M-tsc.log`).

## ★ sentences, old → new
- Pill: "Last run failed · ‹reason›" → "Last run failed" (title: the reason alone).
- Lone forward arrow: aria-label "Next swipe" → "Write another version; this one is kept"; title none → the same.
- Run inspector, new: "Why this reply failed"; "No run is recorded as writing this message."
- `docs/sessions.md` ~171, ~273 ("The time shown is when the message was written; for a reply, when it last finished being written (a retry, a regenerate or a new version moves it; an edit does not). Older replies show when they were first written."), ~147, ~317, ~268, ~339, ~790; `docs/troubleshooting.md` new bullet ("**A reply fails with another sentence**: an administrator opens **Inspect run** in the failed reply's **⋮** menu. It names the connection and the model and shows what the service said.").

## Open ★
1. Key name `replyWrittenAt` (`writtenAt` already means a value's stamp, `finishedAt` is a plugin-hook column).
2. Per-version time not built.
3. A failed line with no character that is not the Narrator keeps the detail under the message (Inspect run is not offered there); no code path found that fails such a row.
4. An old failed reply reached only through a widget's own paging is not in `sessionStore`: Inspect run shows the run or the refusal without the stored detail.

## Queued for the lead
`src/lib/server/db/schema.ts` metadata `$type` (`replyWrittenAt?: string`); NOMENCLATURE.md:621 and :2864, §25; STYLE-GUIDE.md:2028; `docs/pipelines.md` "Inspecting a run" one sentence; optional comment at `MessageControls.svelte:234`; optional `requests/index.ts:426-432` passing `findMessage`.

## Noticed, not done
No session-export module found. Prettier not clean repo-wide. The archex cache is corrupt.
