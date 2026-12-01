# BRIEF rg-1d-w2 — routine group side by side: the int test — 2026-11-20

Supervisor: rg-1d. App repo `/home/jody/github/serene-pub` only. Return your report as your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane does no `sdk:build` at all.)

## Goal
One new test file, `src/lib/server/pipelines/routines/routineGroups.parallel.int.test.ts`, that proves the side-by-side branch worker w1 built. Read first, in this order:
- `src/lib/server/pipelines/routines/run.ts`: `runRoutineFiring` (the member loop, `sideBySide`, `started.slice()` handed as `writeAfter`) and `runOneRoutine` (it resolves on `Promise.race([run, parkedAt])`: "ended or parked"; `parkedAt` also fires when a run the member started parks).
- `../serene-pub-sdk/sdk/src/executor.ts` ~720–735: `RunOptions.writeAfter`: "every write-class outlet of the run (`effects: 'write'`) waits, before it starts, until every promise given has settled — resolved or rejected. Reads, prompts and model calls do not wait. … A Stop (`cancelSignal`) is read when the gate opens: a run stopped while waiting ends `cancelled` once released, and writes nothing."
- `src/lib/server/pipelines/routines/routineGroups.int.test.ts` (whole file): copy its setup (db mock, embedding mocks, broadcast mock, `FakeAdapter` via `getConnectionAdapter` mock, `living`, `playing`, `declareGroup`, `member`, `tickAt`, `routineRowsOf`, `setMemberMode`, `statementsOf`). Its first test already pins the per-turn statement counts for a session with no declared group (0 `routine_groups` statements, 1 `sessions` write, 0 `registrations` writes); do **not** duplicate that 240 s test here: the supervisor re-runs it.
- `src/lib/server/connections/llmLaneWidths.int.test.ts` ~93–98 and `src/lib/server/connections/llmLanes.ts` ~110–140 (`setLlmLaneWidthOverrides`; a local server's default width is 1).
- `src/lib/server/pipelines/runtime/runRegistry.ts` (`sessionRunsOf`, `cancel` / `cancelAs`, `active`) and `routines/log.ts` (`routineLog`).

Behaviour as built (the rules the tests check; owner RG3 2026-11-18 and the lane's cold review, quoted):
- "Side by side: all members start at once, the drain awaits all."
- Writes land in declared order (`order`, then key) through the SDK's write gate, for **write-class outlets only**. State a step applies itself (`core:task/set-state@1`) is not ordered: do not test or build around it.
- "Stop stays per run": a person's Stop on a member stops that member, as in a sequential group (the others go on); a member stopped while waiting at the gate ends cancelled with no write once released. There is no firing-wide Stop.
- One member failing does not stop the others; each member's line in the routine log is its own.
- A member (or a run it started) parked at review releases the members after it.
- A sequential group, a group of one and an ungrouped routine are handed no `writeAfter`.

## Files owned
Only the new file `src/lib/server/pipelines/routines/routineGroups.parallel.int.test.ts` (create it with Write). Edit nothing else. If a test can only pass by changing source, stop and report what and why.

## Set-up guidance (your judgment inside it)
- Header comment: what the file proves, stated as rules (no history words).
- Connection base URL `http://text/v1` as in the existing file; its LLM lane key is `http://text`. In `beforeAll`, after the connection exists: `setLlmLaneWidthOverrides(new Map([["http://text", 2]]))`; in `afterAll` reset with `setLlmLaneWidthOverrides(new Map())`. The width-1 case sets `new Map()` for itself and restores width 2 in a `finally`.
- **Two members that both write the same lorebook entry.** Two different published pipelines, so the fake model can tell them apart and the group can hold both (a member's key derives from cadence + pipeline). Lead to try first: Story's sweep (`STORY_SWEEP_SPEC_ID`, prompt contains "You keep the books of a story"; files world lore through `fileLore` → `core:outlet/create-lore-entry@1`, a write-class outlet, `../serene-pub-sdk/core-catalog/src/genres/story/reckon.ts` ~400–430) at `order: 0`, and the assistant's memory routine (`ASSISTANT_MEMORY_SPEC_ID`, `../serene-pub-sdk/core-catalog/src/genres/chat/memory.ts`; also `fileLore` with `matchByName: true`; find a string unique to its prompt) at `order: 10`. Both answer one item with the same entry name and different content. Pre-create that entry in the session's lorebook (`bookId`, entry type world lore) so both are updates of one row, and assert its final content is the later member's. Read the outlet's host half to confirm how a name match is found at write time. Fallback if that pairing cannot work: compile and `saveDocument(db, doc, { publish: true })` (precedent `src/lib/server/sockets/sessions.actions.int.test.ts` ~240–255) two clones of one shipped routine document under new spec ids with a marker string swapped into a literal so the fake model can tell them apart. Say in your report which route you took and why.
- **Control the model's timing** with deferreds in a `vi.hoisted` object the `FakeAdapter` reads: per member, record call start and end times (`performance.now()` or a counter), and let a test hold a member's answer until it releases it (always with a timeout fallback so a broken test fails instead of hanging; give each `it` a 180 s timeout as the existing file does).
- Run limit: each system-clock firing counts one run in a row (12 by default). Call `noteInteraction` (as `playing` does) or use a fresh session per case so no case pauses on the limit. Prefer reusing one or two sessions with a distinct group key per case: each `living()` session is expensive.
- After a parked or held run, leave nothing running: cancel what you parked (`runRegistry.cancelAs` / `cancel`) and `settle()` before the next case.

## Tests (each a separate `it`)
1. **Model calls overlap** (width 2): two members of a parallel group; the later member's model call starts before the earlier member's ends (hold the first member's answer until the second's call has started).
2. **Writes land in declared order**: both write the same entry; the first member is the slow one (its model answers after the second's); the entry ends with the second member's content, and the second member's write node started after the first member's run ended or its write node ended (read node times from the receipts in `pipeline_runs`, or record outlet order another reliable way).
3. **Width 1**: with no override, the two model calls do not overlap (one ends before the other starts) and the writes still land in declared order.
4. **The next firing waits for both**: while the first firing's slow member is held, the next due firing of the same group is queued; no model call of the second firing starts before both members of the first have ended.
5. **A member that fails**: the first member's model call throws; the second completes and writes; the routine log (`routineLog`) or `pipeline_runs` has exactly one line for each member of that firing, the first not `ok`, the second `ok`.
6. **A member parked at review**: the first member on Review (`mode: "review"` on its session row; a pipeline that reads its mode holds its write at the review gate and parks); the second member's write lands while the first is still parked; the firing ends (the queue settles) without the owner deciding. Then cancel the parked run.
7. **Stop on one member**: the first member held, the second reaches the gate; find the second member's run id (`runRegistry.sessionRunsOf(sessionId, new Set(["routine"]))`, match by `specId`) and stop it as a person would (`cancelAs` or `cancel`); release the first. The first completes and writes; the second's receipt is `cancelled` and it wrote nothing (the entry has the first member's content).
8. **No `writeAfter` off the side-by-side path**: spy on the request `runOneRoutine` hands `runSpec`, e.g. `vi.mock("$lib/server/pipelines/runtime/runTurn", async (importOriginal) => { const actual = await importOriginal<…>(); return { ...actual, runSpec: (req: any) => { seen.push({ specId: req.specId, writeAfter: req.writeAfter }); return actual.runSpec(req) } } })` with `seen` in `vi.hoisted`. A sequential group of the same two members (`run` unset) and an ungrouped routine (`lone` helper in the existing file): every routine request has `writeAfter` undefined. In the parallel cases, the first member's request has none and the second's has exactly one promise.

## Rules
- New file with Write. No edit to any existing file. No git command that changes the index or working tree. No migration, no SDK change, no `sdk:build`, no app build, no npm install. Never `kill -9`.
- Comments state the rule, never history: the conformance ratchet rejects "no longer", "used to", "previously", "now" in comments. No other product's name. It is a session, never a chat.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Never weaken an assertion to make it pass. If a case cannot be built as described, write what you can, mark nothing as `.skip` silently: report the case, what blocked it, and what you tried.
- Anything else you notice goes under **Noticed, not done**.

## Done means
1. `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` exits 0.
2. Under the shared lock, paths first, never `-u`, never piped into `head`:
   `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/routines/routineGroups.parallel.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1d-w2-<n>.log 2>&1"`
   (number each run), then read the summary (grep `Test Files`, `Tests`, `FAIL`, `✓`, `×`). All eight green.
3. Run the file twice in a row green (timing tests must not be flaky).
4. Report: the route taken for the two writers, how timing is controlled, each test and what it asserts, counts and log paths, anything blocked or noticed.
