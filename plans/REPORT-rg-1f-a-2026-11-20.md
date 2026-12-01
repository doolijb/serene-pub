# REPORT rg-1f-a — the routine log's note kind (`remarked`) and its readers (2026-11-20)

Supervisor's report, saved by the lead. Brief: `plans/briefs/BRIEF-rg-1f.md` (its cold review corrections split the lane; rg-1f-b, the catalogue's first group, is held on RGN6). Ruling: RGN3 (owner 2026-11-20) "Add a third kind to the published shape, named as proposed".

## Readers changed
- SDK `sdk/src/widgets.ts` ~2757: `RoutineLogEntryV1.kind` gains `'remarked'` (the union is spelled only there): a note is not a run and not a refusal; its words are in `reason`; a widget that does not know a kind shows `reason`.
- `core-catalog/components/shared/routine-log/routineLog.ts` ~32, ~78–86: a note's outcome is its sentence alone; with no sentence it reads **Note** (★); an unknown kind shows its reason; no "wrote" line, no Run now chip; keeps the admin-only Inspect button. **As built, notes follow the Show skipped setting — the brief meant a note shows whatever that setting is (lead's ambiguous wording); sent to rg-1f-a-fix.**
- `src/lib/server/pipelines/routines/log.ts` ~34, ~107–117: type derived from `RoutineLogEntryV1["kind"]`; `meta.remarked` is checked before the outcome, so a halted note is never "failed".
- `src/lib/shared/sockets/types.ts` ~6196: derived kind.
- `client/components/pipelines/inspector/receiptView.ts` ~437, ~450: `routineLineOf` reads `remarked`; the summary is the note's sentence. `RunInspector.svelte` ~312: chip **Note** (★; its neighbours read "routine skipped", "routine paused").
- `scenes/boundaryWatcher.ts` 1407–1412 unchanged; a test proves a note is never taken as the routine's previous run.
- `INTEGRATING.md` §1i: one limit under `writeAfter`, in RGN5's words.

## Tests
SDK build once, exit 0 (no server from the repo was up). SDK tests 4996 passed, the three standing failures. App: routines + boot + conformance + client pipelines 843 passed, the standing `paramsSlotWiring` pair failed; scenes 212/212; `tsc` 0. New: the fold's line reads `remarked` with the ruled sentence; a note reads the same for an administrator and a member; the judged scene check unchanged by a note; the inspector reads a note.

## Rule broken
A worker appended a `describe` block with `cat >>`; additions only, checked.

## Noticed, not done
- The inspector's badge still reads "halt" in warning tone for a note (as for skipped lines).
- `client/styles/widgets.css` ~8910 comment and STYLE-GUIDE §6.16 kind lists lack `remarked`.
- Other readers of halted routine receipts (the Runs widget) may still show a note as a halt.
- For rg-1f-b: NOMENCLATURE *routine log* row and §25 (kind, chip label); `docs/pipelines.md`; the Story Minimal test.

## Scope review (2026-11-20)

In scope: only the note-kind files and INTEGRATING §1i; no group declared; the union spelled once and derived in the app; a member sees nothing new; no test loosened.

Findings:
1. (High, confirmed) `routineLog.ts:100` drops a note when Show skipped is off, and the new test pins that. → rg-1f-a-fix.
2. (Medium) Readers not covered, all administrator-only: the admin Pipelines page counts a note as a failure (`admin/sections/pipelines/Page.svelte:98` `failuresOf`, and the failed-only filter ~159) — after a fold, one failure per affected session on the first routine; the Runs widget (`core-catalog/src/shared/ui/session-runs/index.ts:33`) shows a note as "Stopped", "Started by a routine"; the inspector badge reads "halt". Skipped lines behave the same today. A real fix needs the routine's kind on the runs row. **Must be settled before rg-1f-b ships a group** (added to that lane's brief).
3. (Low) NOMENCLATURE §25 lacks the published kind and the chip; `NOMENCLATURE.md:4505` still says `remarked` awaits the owner. → fix.
4. (Low) INTEGRATING §1i gained a bold lead-in beyond the one sentence. → fix.
5. (Low, ★) the chip **Note** beside "routine skipped" / "routine paused": → "routine note" (lead, to match its neighbours; ★ for the owner).
Not the lane's: `routines/run.ts:268` still spells part of the union.

## rg-1f-a-fix (2026-11-20)

All four done. `sdk:build` exit 0 (no server from the repo was up); `sdk:test` 4996 pass, the three standing failures; `client/components/pipelines` + `conformance` 293 of 294 — the one failure is the comment-history ratchet on `src/lib/server/lorebooks/copyNamedRows.ts:3` ("no longer"), lane ap-5's file while that lane is live.
1. `routineLog.ts` ~97–100: a note is kept with Show skipped off; the SDK test expects it.
2. INTEGRATING §1i: the lead-in removed.
3. `RunInspector.svelte` ~315: chip `routine note` (★).
4. NOMENCLATURE ~4505 states the ruling; the routine log's row (~212) gains the kind and the chip; one §25 line.
