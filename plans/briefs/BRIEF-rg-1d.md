# BRIEF rg-1d — routine groups: a group that runs its routines side by side — 2026-11-20

One supervisor, at most 2 workers. App repo only. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, **all of** `plans/PLAN-routine-groups-2026-11-18.md` (§1c and every "corrections" / "After …" section, which rule over its text), `plans/REPORT-rg-1a-2026-11-20.md` (what `RunOptions.writeAfter` does), `plans/REPORT-rg-1c-2026-11-20.md` (the firing unit as built, and its review section), `../serene-pub-sdk/INTEGRATING.md` §1i (the `writeAfter` bullet and its limits), NOMENCLATURE rows *routine group*, *routine*. Return the full report in your final message.

## Rulings (owner; quote, do not reinterpret)
- RG3 (2026-11-18): a group runs its routines **One after another** or **Side by side** (stored `run: 'sequential' | 'parallel'`; the word *async* is retired, NOMENCLATURE §23).
- Plan §1c, approved with the go: "Side by side: all members start at once, the drain awaits all." Writes land in declared order through the SDK's write gate; "reads are not ordered (a routine that reads an earlier member's writes needs Sequential); a detached child run escapes the gate; a member parked at review releases the gate."
- Standing: core *runs* the SDK executor and never reimplements the scheduler; P1 (same inputs, same result; nothing automatic: only a group that declares `run: 'parallel'` takes this path); a setup that has not enabled a feature pays nothing; inside `db.transaction` only `tx`.

## This lane
Files: `src/lib/server/pipelines/routines/run.ts`, `src/lib/server/pipelines/runtime/runTurn.ts` (and the type that carries a spec run's request, wherever `SpecRunRequest` is declared), `src/lib/shared/conformance/wiring.test.ts` (the `RUN_OPTIONS.writeAfter` ruling: it is now passed; replace the reason), new `src/lib/server/pipelines/routines/routineGroups.parallel.int.test.ts`, `docs/pipelines.md` (routines section), `NOMENCLATURE.md` if a name is added. Anything else: stop and report.

1. **The parallel branch** in `runRoutineFiring`'s member loop (rg-1c runs every group one after another): for a group whose effective `run` is `'parallel'`, every member that is on starts at once; the firing ends when all have settled; the drain's one-firing-at-a-time rule and `sessionBusyForRoutines` are unchanged, so the next firing waits for all members.
2. **Write order:** each member's run is handed, as `writeAfter`, one promise per earlier member in declared order (`order`, then key) that settles when that member has **finished or parked** (a rejection opens the gate, as the SDK defines). `writeAfter` travels on the spec run request into `runSpecOnce` and from there into the executor's `RunOptions`; no other caller passes it, and a run with no `writeAfter` takes exactly today's path.
3. **Failure and Stop:** one member failing does not stop the others (state what a sequential group does today on a member failure and keep the two the same in outcome: each member's line in the routine log is its own). Stop cancels all members of the firing. A member parked at review releases the members after it.
4. **Skips and limits** are the firing's, as rg-1c built: an Off member does not start; the run count counts the firing once.
5. **Docs:** `docs/pipelines.md` says in plain words what Side by side gives (the model calls overlap), what it guarantees (writes land in the declared order) and what it does not (a routine that reads what an earlier one wrote needs One after another; a run a step starts on its own, such as scene summaries, is not waited for).

## Stop and report
1. If the write gate cannot be honoured without changing the SDK (a published shape, or `sdk:build`).
2. If a member's run takes a lane or a lock that makes "start at once" impossible in practice (per-host LLM lanes limit concurrency by design: that is fine and to be stated; a session-wide lock that serialises routine runs is a finding).
3. If starting members at once changes what a **sequential** group or a group of one does in any observable way.

## Tests (new file, with the fake model the routines int tests use)
- Two members of a parallel group: their model calls overlap (the second starts before the first ends).
- Both write the same lorebook entry: the writes land in declared order whichever model call returns first (make the first member the slow one).
- The next firing waits for both.
- A member that fails: the other completes and writes; the log has one line each.
- A member parked at review: the later member's write is released.
- Stop during the firing cancels both; no write lands after it.
- A sequential group and an ungrouped routine: no `writeAfter` is passed (spy on the request), statement counts per turn as rg-1c pinned (0 `routine_groups` statements, 1 `sessions` write, 0 `registrations` writes with no declared group).

## Rules
New files with Write; changes to existing files with the Edit tool only (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no `sdk:build`, no app build, no npm install. Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "now"). No other product's name. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Check each worker's diff for the exact-edit rule.

## Done
`tsc` 0; green: `src/lib/server/pipelines/routines`, `src/lib/server/pipelines/runtime` (one standing: `guideGrounding.int`), `src/lib/shared/conformance`. Report under 500 words: the branch as built; how the promises are made and what "parked" resolves on; failure and Stop behaviour for both kinds of group; what limits concurrency in practice; every sentence a person reads (★); tests with log paths; assumptions; noticed and not done; what rg-1e needs.

## Cold review corrections (2026-11-20) — these rule over the text above

1. **The order guarantee covers write-class outlets only.** The SDK gate orders outlets whose effect is `write` (`sdk/src/executor.ts` ~2333); state changes a step applies directly (a reckoning's Apply / Propose: `core:task/set-state@1` is a task that writes through `state/write.ts`) are **not** ordered, and two members that both change state side by side can land in either order and one can find the other's write stale. This lane does not change that (it would be an SDK change: Stop and report 1 does not apply, the limit is known). The docs name it as a third thing Side by side does not guarantee, in plain words ("changes to stats and other state that a routine applies itself are not put in order: two routines that both change state belong in a group that runs one after another"); the report lists it for INTEGRATING §1i. Whether state should be ordered is with the owner (rulings page RGN5).
2. **Model calls overlap only where the model server takes more than one call at a time.** The LLM lane is per host and its default width for a local server is 1 (`connections/llmLanes.ts` ~116). In the new test set `setLlmLaneWidthOverrides(new Map([["http://text", 2]]))` and reset it in `afterAll` (precedent: `connections/llmLaneWidths.int.test.ts` ~98). Add one case at width 1: the members run through the lane one at a time and the writes still land in declared order. Docs wording: model calls *can* overlap where the model server takes more than one call at a time; a local server takes one by default (the admin sets the width).
3. **Stop stays per run.** Item 3 reads: a person's Stop on a member stops that member, as in a sequential group (the others go on); a member stopped while waiting at the gate ends cancelled with no write once released. No firing-wide Stop, no change to `runRegistry.ts`, `routines/runs.ts` or `sockets/pipelines.ts`. The Stop test stops one member's run id and asserts that member writes nothing and the other completes.
4. **"Parked" is the existing signal:** the promise `runOneRoutine` already resolves on (`Promise.race([run, parkedAt])`, `run.ts` ~519–570), which also fires when a run the member started parks. Create the member promises in a loop without awaiting; member i's `writeAfter` is the promises of members 0..i−1. Docs: "a routine, or a run it started, that is waiting for review releases the routines after it".
