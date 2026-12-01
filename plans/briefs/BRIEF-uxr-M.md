# BRIEF uxr-M — the message and the turn line (UX5, UX6, UX11, UX12) — 2026-11-30

Lane supervisor (at most 2 `lane-worker` at once). Go: owner's answers of 2026-11-30 (`plans/RULINGS-ux-2026-11-30.md`). Rules: `plans/briefs/BRIEF-uxr-RULES.md` (part of this brief).

## Goal
Plan `plans/PLAN-ux-rulings-2026-11-30.md`, lane uxr-M items 1–4 **as amended by its Challenger round points 2 and 5**:
- **UX5.** Inspect run opened from a failed message draws that message's stored `error.connection` (name · model, detail), including when no run is recorded (the refusal sentence, then the stored detail); administrators only, as Inspect run already is (verify who may open it; a member must never see connection or model names). Only then does the line under the message go (SDK `core-catalog/components/shared/messages/SessionMessage.svelte:1155-1166`, CSS `src/lib/client/sessionLayout/messageLayouts.css` ~544). Stored rows are not rewritten. A failure class that cannot be shown in Inspect run: keep its line, report ★. Anchors: `src/lib/server/utils/generationStatus.ts:263-279`; `MessageControls.svelte:387-398` → `sessionPage/pageAsks.ts:632-656` → `sessionPage/requests/inspectRun.ts:16-25` → `pipelines/inspector/RunInspector.svelte`, `receiptView.ts:531-534`. You may not edit `pageAsks.ts` or `MessageControls.svelte` unless the flow cannot carry the detail otherwise; if you must, say so in the report.
- **UX6.** SDK `TurnLine.svelte:121-125`: the pill reads ★ "Last run failed"; the reason is its `title`. Try again stays.
- **UX11.** SDK `SessionMessage.svelte:829-838`: when the reply has one version, the forward arrow's title is ★ "Write another version; this one is kept"; the wait sentence (`swipeWhen[1]`) wins when present; with versions the present title stays. Keep an accessible name that says the same.
- **UX12.** One helper stamps "when this reply was finished" into the row's metadata JSON; called by the successful finish (`src/lib/server/pipelines/runtime/host.ts:4187-4201`, written even when `thought` is null) and the two stop paths (`pipelines/runtime/liveRow.ts:546-552`, `sockets/sessions.messages.ts:1940-1948`). The message shows it when present, else `createdAt` (`SessionMessage.svelte:344-381`). Never rewrite `createdAt`. Pick the key's name by NOMENCLATURE §1/§24 and report it ★ (the lead records it). Check that the swipes/history code (`messages/reasoningMetadata.ts`, `projectLegacy`), branch copy and export carry the key harmlessly. Per-version time: not built, report ★. Docs: `docs/sessions.md:273` and wherever the pill, the arrow and the failed line are described; `docs/troubleshooting.md`.

## Files owned
SDK: `core-catalog/components/shared/messages/**`, `core-catalog/src/shared/ui/conversation/**`, the `sdk-tests` files that test those components. App: `src/lib/server/utils/generationStatus.ts`, `src/lib/server/pipelines/runtime/host.ts` and `liveRow.ts`, `src/lib/server/sockets/sessions.messages.ts`, `src/lib/client/components/pipelines/inspector/**`, `src/lib/client/components/sessionPage/requests/inspectRun.ts`, `src/lib/client/sessionLayout/messageLayouts.css`, tests beside them, `docs/sessions.md`, `docs/troubleshooting.md`. If the metadata's type lives in `contracts` or another published SDK type and needs a new **published** field: stop and report (an untyped/optional read in the component is fine).

## Out of scope
The reply path's error classification. `src/routes/+page.svelte`, `src/lib/client/wizard/**` (lane uxr-H, running now). STYLE-GUIDE.md and NOMENCLATURE.md (queue lines for the lead: STYLE-GUIDE.md:2028 names the removed part).

## Done means
Targeted app tests and SDK component tests green, tsc clean in your files. Report as the rules say.
