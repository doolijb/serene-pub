# BRIEF tc-1d-w2 — the old-shape mapping, and the ask's choice made right — 2026-11-18

Worker for lane `tc-1d` (supervisor: tc-1d). App repo `/home/jody/github/serene-pub` only. Report: return it as your final message (changed files, tests run with counts, anything you could not do).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this task.)

## Rules you work under (quoted)
- **Edit by exact-string replacement only** (the Edit tool). No scripted rewrites (sed -i, awk, python/node rewrites), no `prettier --write`, never `git checkout` / `restore`. Other lanes have uncommitted work in these files: build on it, never revert a line you did not write.
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." It is a session, never a chat.
- **P1 Deterministic, never hidden:** "Code decides what code can … every automatic action shows its cause." Anomalies get a receipt; a declared gate declining a cause is normal and writes nothing.
- "`socket.off(event)` with no handler removes every listener" (not expected here). "Inside `db.transaction(async (tx) => …)` use only `tx`."
- Every vitest run goes through the shared lock, one heavy command at a time:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1d-w2-<n>.log 2>&1"` (always at least one path; never pipe vitest into `head`). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors at the end of your task.
- Another worker is editing `db/schema.ts`, `registrations/rows.ts`, `registrations/presetRows.ts` at the same time: do not touch them.

## Background (what the lane is doing)
Turn order options are registrations on `coreEvents.turnOrderAsked` (`core:event/turn-order-asked@1`, flagged `runsOne`). Exactly one runs per ask: `sessions.turn_order_option` (a registration key) if set, else the one marked `default`. Until a later stored-data pass (lane tc-1c) moves old data, a session's **old** turn-order choice must be read through ONE pure mapping function so no session changes behaviour. Old shapes:
- a session-scope `pipeline_node_rebinds` row on its genre's old turn-order spec, node `strategy` or `decide.rules.strategy`, `definition_id` one of `core:task/turn-round-robin@1`, `turn-user-split@1`, `turn-random@1`, `turn-narrator@1`, `turn-scripted@1`, `turn-manual@1`, `turn-none@1` (old name of manual), or a plugin's id;
- the genre field `turnMode` (effective value) `=== "model"` (the model path won over any rebind).

## Goal
1. **New `src/lib/server/sessions/turnControlsMapping.ts`** — pure, no DB, no imports beyond types:
   ```ts
   /** One turn order option as the mapping sees it: its registration key and the strategy definition its pipeline runs. */
   export interface TurnOrderOptionStrategy { key: string; strategy: string }
   /** A session's turn-order choice in the stored shapes before turn order options. */
   export interface OldTurnOrderShape { rebind?: string | null; turnMode?: unknown }
   /** What an old shape means now: the option to run (null = the default), and whether the session is on Manual. */
   export interface MappedTurnOrder { option: string | null; manual: boolean }
   export function turnOrderOfOldShape(old: OldTurnOrderShape, options: readonly TurnOrderOptionStrategy[]): MappedTurnOrder
   ```
   Rules, in this order (compare definition ids with every trailing `@<n>` stripped):
   (a) `turnMode === "model"` and an option whose strategy is `core:oracle/turn-advise` → that key, manual false;
   (b) rebind `core:task/turn-manual` or `core:task/turn-none` → `{ option: null, manual: true }`;
   (c) rebind `core:task/turn-round-robin` or `core:task/turn-scripted` → `{ option: null, manual: false }` (Scripted with no script is round robin; an administrator's script is the stored-data pass's, ruling TN3);
   (d) any other rebind with an option of that strategy → that key; with none → null;
   (e) nothing → null. Never throws. Header comment: what it is for (the one reading of the old shapes; the reader in `registrations/resolve.ts`, the importers and the create path use it until the stored-data pass moves the data), and that Manual's other half (Auto-advance off) belongs to the Auto-advance lane.
   **Test** `src/lib/server/sessions/turnControlsMapping.test.ts`: every rule above, one `it` each for By user, Random, Narrator, the model (with and without a rebind beside it — model wins), Manual, `turn-none`, Scripted, round robin, a plugin id with and without an option, nothing at all, a `@2` version.
2. **`src/lib/server/pipelines/registrations/resolve.ts` — the choice is made before `when` (review addition 2) and an empty choice is said (addition 1).** In `registrationsOn`, for a `runsOne` event: take the candidates from `onEvent(resolved.effective, event)` (all of them, not only those whose `when` held), choose with `oneToRun(candidates, stored)`, THEN evaluate `when` on the chosen one only (`whenHolds(db, sessionId, [chosen], opts.values)`). If it does not hold: `run: []` and **no skipped entry and no receipt** (a declared gate declining a cause is normal). Return a new field on the result describing a choice that ran nothing for a real anomaly — `choice: { stored, missing?, none?: "no-default" | "gone-no-default" }` — where `none` is set only when there are candidates but `oneToRun` chose nothing: `"no-default"` (nothing stored, none marked), `"gone-no-default"` (the stored key is gone and none is marked). For a runs-one event keep `skipped: []` so `dispatchSessionEvent`'s `skippedReceipt` branch never fires for it. Every other event: unchanged. Update the docblocks of `oneToRun` and `registrationsOn`. Leave a clearly separated, small seam where the stored value is read (today one select of `turnOrderOption`) — the supervisor's next worker adds the old-shape read there; do not add it now.
3. **`src/lib/server/pipelines/runtime/sessionEvents.ts` — only the turn-order-ask parts:**
   - `resolveSessionEventVerdict` (~769–790): carry `on.choice` through when nothing runs (today it is dropped on the "nothing registered" path); `SessionEventResolution.choice` gains `none?`.
   - `dispatchSessionEvent` (~915–930): when the list is empty and `resolved.choice?.none` is set, write one receipt in the style of `skippedReceipt` (copy its shape into a sibling function, e.g. `noOptionReceipt`, specId = the first candidate's spec — carry `candidates: Array<{spec,key}>` on the choice so you have one, `registrationKey` = that candidate's key, `outcome: "halt"`), reason: `nothing ran on <event>: no option is marked default (<keys>)` or `nothing ran on <event>: the stored option '<key>' is gone and none is marked default (<keys>)`. Errors swallowed like `skippedReceipt`'s.
   - The ask's payload (~677–684, review addition 5): copy the parent payload's `lineage` (`(payload as { lineage?: unknown }).lineage`) into the ask's payload when present, so `routineRunOf(cause?.runId, payload.lineage?.rootRunId)` (~213) still links anything the ask wakes to the routine behind it. Check `TurnOrderAskedPayload` (`../serene-pub-sdk/sdk/src/events.ts` ~1675) — it has no `lineage`; satisfy the type with a local intersection (`TurnOrderAskedPayload & { lineage?: … }`), do not edit the SDK.
   - **Comment ratchet (addition 6):** reword tc-1b's comments at ~727 and ~992 that `src/lib/shared/conformance/commentHistory.test.ts` flags (history words), as the rule in force.
4. **Tests** in `src/lib/server/sessions/turnOrderAsked.int.test.ts` (extend; keep its five tests green): (i) a genre whose two options mark none default, nothing stored → no run, and one receipt row whose halt reason says "no option is marked default" (read `pipeline_runs` / the receipts table the way other tests in the repo do — find one with `grep -rn "haltReason" src/lib/server --include=*.int.test.ts`); (ii) stored key gone and none marked → the "is gone" receipt; (iii) the chosen option carries a `when` that does not hold (e.g. `when: { on: "session.fields.nope", equals: "x" }` — use a condition that `whenHolds` evaluates false) while the other option's holds → nothing runs, no receipt, the other option does NOT run in its place; (iv) the ask raised after an event whose payload carries `lineage: { rootRunId: "r1" }` carries the same `lineage` (capture the input in the mocked `runSpec`: `req.input.payload.lineage`).
   Run: `src/lib/server/sessions/turnControlsMapping.test.ts`, `src/lib/server/sessions/turnOrderAsked.int.test.ts`, `src/lib/server/sessions/turnOrderOption.int.test.ts`, `src/lib/server/pipelines/registrations/resolve.int.test.ts`, `src/lib/server/pipelines/registrations/resolve.test.ts`, `src/lib/server/pipelines/runtime/sessionEvents.emit.int.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts` (it may still fail on `db/schema.ts` until the other worker lands; report what it says).

## Files owned
New `src/lib/server/sessions/turnControlsMapping.ts` and `.test.ts`; `src/lib/server/pipelines/registrations/resolve.ts` (`oneToRun`, `registrationsOn` and their docblocks only); `src/lib/server/pipelines/runtime/sessionEvents.ts` (the ask, `resolveSessionEventVerdict`'s choice, the empty-list branch of `dispatchSessionEvent`, the new receipt function, the two comments); `src/lib/server/sessions/turnOrderAsked.int.test.ts`.

## Out of scope
Everything SDK; schema; rows/presetRows; the old-shape read in resolve (next worker); importers; host files.

## Stop and ask when
A test outside the list breaks; the receipt needs a column or shape that does not exist; you need a file not owned.

## Done means
`tsc` 0; the listed tests green; `git diff --stat` touches only the owned files — paste it in your report.
