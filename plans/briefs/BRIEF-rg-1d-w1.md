# BRIEF rg-1d-w1 — routine group side by side: the runtime branch, the seam, the ruling, the docs — 2026-11-20

Supervisor: rg-1d. App repo `/home/jody/github/serene-pub` only. Return your report as your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane does no `sdk:build` at all.)

## Goal
A routine group whose effective `run` is `'parallel'` (owner RG3, 2026-11-18: a group runs its routines **One after another** or **Side by side**) starts every member that is on at once; the firing ends when every member has ended or parked. Each member's run is handed, as the SDK's `RunOptions.writeAfter`, the promises of the members started before it in declared order, so write-class outlets land in declared order. A sequential group, a group of one and an ungrouped routine take exactly today's path, with no `writeAfter`.

Owner's approved plan text (quote, do not reinterpret): "Side by side: all members start at once, the drain awaits all." Writes land in declared order through the SDK's write gate; "reads are not ordered (a routine that reads an earlier member's writes needs Sequential); a detached child run escapes the gate; a member parked at review releases the gate."

## Files owned (edit only these, with the Edit tool)
1. `src/lib/server/pipelines/routines/run.ts`
2. `src/lib/server/pipelines/runtime/runTurn.ts`
3. `src/lib/shared/conformance/wiring.test.ts` (the `RUN_OPTIONS.writeAfter` entry only)
4. `docs/pipelines.md` (the `## Routines` section only)

## Files readable
`../serene-pub-sdk/sdk/src/executor.ts` ~720–735 (`writeAfter`), ~2320–2345, ~2665; `../serene-pub-sdk/INTEGRATING.md` ~1458–1476; `src/lib/server/pipelines/registrations/resolve.ts` (`sessionRoutineGroups`; the effective group carries `run?: 'sequential' | 'parallel'`); `src/lib/server/utils/llmQueue.ts`.

## Exact changes

### 1. `runTurn.ts`
- In `export interface SpecRunRequest` (line ~278), next to `cancelSignal` (~452), add:
  ```ts
  /**
   * 🚧 Promises this run's write-class outlets wait for (`RunOptions.writeAfter`,
   * RG3). The routine runner hands each member of a routine group run side by
   * side the "ended or parked" promises of the members declared before it, so
   * their writes land in declared order. Only the run it is handed to waits; a
   * child run this run dispatches builds its own request and does not. Absent
   * or empty: no wait.
   */
  writeAfter?: readonly Promise<unknown>[]
  ```
- In `runSpecOnce`'s executor call (`const receipt = await run(doc, { ... })`, ~1142; `cancelSignal: request.cancelSignal,` is at ~1231), right after the `cancelSignal` line add:
  ```ts
  ...(request.writeAfter?.length ? { writeAfter: request.writeAfter } : {}),
  ```
  Use exactly this conditional-spread shape (the wiring test follows spreads of conditional object literals). Pass it nowhere else; touch no other caller.

### 2. `run.ts`
- Header comment (lines ~34–37): replace the sentence "A group's members run one after another." with: "A group's members run one after another, or, in a group that runs them side by side, all at once, their writes landing in declared order (`writeAfter`)." Keep the rest.
- In `runRoutineFiring`, the `unit` type (~354) gains `run?: "parallel"`. In the declared-group branch (~398) add `...(g.run === "parallel" ? { run: "parallel" as const } : {})` to `unit`. The ungrouped branch (`!f.group`) never sets it: a group of one is always one after another.
- Replace the member loop and its comment (~428–443) with this (same notRegistered/Off handling as today):
  ```ts
  	// Members run in declared order. One after another (the default): each to
  	// its end or its park at review before the next starts. Side by side (a
  	// group that declares `run: 'parallel'`): every member that is on starts at
  	// once and the firing ends when each has ended or parked; each member's
  	// write-class outlets wait until every member started before it has ended
  	// or parked (`writeAfter`), so writes land in declared order. A member that
  	// fails or is stopped does not stop the others, in either kind of group.
  	const sideBySide = unit.run === "parallel"
  	const started: Promise<void>[] = []
  	for (const m of members) {
  		if (!m.reg) {
  			await notRegistered({ sessionId: f.sessionId, registrationKey: m.registrationKey, pipeline: m.pipeline })
  			continue
  		}
  		if ((m.reg.mode ?? "full") === "off" && !f.runNow) continue
  		const one = runOneRoutine(
  			{ ...f, registrationKey: m.registrationKey, pipeline: m.pipeline },
  			m.reg,
  			unit.cadence,
  			owner,
  			resolved!.presetId,
  			sideBySide ? started.slice() : undefined
  		)
  		if (sideBySide) started.push(one)
  		else await one
  	}
  	if (sideBySide) {
  		// The drain waits for every member, whatever any one of them did.
  		const settled = await Promise.allSettled(started)
  		const thrown = settled.find((s): s is PromiseRejectedResult => s.status === "rejected")
  		if (thrown) throw thrown.reason
  	}
  ```
  (A throw from a member before its run starts propagates out of `runRoutineFiring` in a sequential group today; the side-by-side branch waits for all, then rethrows the first in declared order, so the queue sees the same.)
- `runOneRoutine` gains a sixth parameter `writeAfter?: readonly Promise<unknown>[]`; update its doc line to say: "`writeAfter`: the promises its write-class outlets wait for (a member of a group run side by side); absent, no wait." In its `runSpec({ ... })` call add, right after `cancelSignal: ...,`:
  ```ts
  ...(writeAfter?.length ? { writeAfter } : {}),
  ```
  The promise `runOneRoutine` returns is the "ended or parked" signal: it resolves on `Promise.race([run, parkedAt])` (~569), and `parkedAt` also fires when a run the member started parks. Do not change that.
- Touch nothing else in `run.ts` (no change to `runRegistry`, `runs.ts`, Stop handling, run limit, notRegistered, Run now).

### 3. `wiring.test.ts` (~1094)
Replace the `writeAfter:` string entry with:
```ts
	// The routine runner hands it to each member of a routine group run side by side (RG3).
	writeAfter: true,
```

### 4. `docs/pipelines.md`, `## Routines`
- In the bullet that begins `- **Routines in a group run together.**`, replace "run one after another in their listed order, and count as one" with "run one after another in their listed order (unless the group runs them side by side, below), and count as one". Nothing else in that bullet.
- Directly after that bullet, add this bullet verbatim:
  ```
  - **Side by side.** A group can run its routines **Side by side** instead: all of them start at once, and the group is done when every one has finished. Their model calls can overlap where the model server takes more than one call at a time; a local server takes one at a time unless an administrator sets more. What they write still lands in the listed order, whichever finishes first. Three things are not put in order: a routine that reads what an earlier one wrote belongs in a group that runs **One after another**; changes to stats and other state that a routine applies itself are not put in order either, so two routines that both change state belong in a group that runs one after another; and a run a routine starts on its own, such as a scene summary, is not waited for. A routine, or a run it started, that is waiting for review releases the routines after it. One routine failing or being stopped does not stop the others, as in a group that runs one after another.
  ```

## Rules
- Changes to existing files with the **Edit tool only**: no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree. No migration, no SDK change, no `sdk:build`, no app build, no npm install. Never `kill -9`.
- Comments state the rule, never history: the conformance ratchet (`src/lib/shared/conformance/commentHistory.test.ts`) rejects "no longer", "used to", "previously", "now". No other product's name. It is a session, never a chat.
- Inside `db.transaction(async (tx) => …)` use only `tx` (you should not need a transaction).
- Do what this brief says at its size. Anything else you notice goes under **Noticed, not done**. If a change outside the four files seems needed, stop and report it.

## Done means
1. `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` exits 0.
2. Under the shared lock, paths first, never `-u`, never piped into `head`:
   `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/shared/conformance src/lib/server/pipelines/routines/routineGroups.int.test.ts src/lib/server/pipelines/routines/run.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1d-w1.log 2>&1"`
   then read the log's summary lines (grep for `Test Files`, `Tests`, `FAIL`). All green.
3. Report: each file and what changed (line numbers), tsc result, test counts with the log path, anything noticed.
