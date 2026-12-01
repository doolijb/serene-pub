# BRIEF rg-1e-w2 — Keep running while nobody is playing, at runtime — 2026-11-20

Worker of lane rg-1e (supervisor checks your diff). App repo `/home/jody/github/serene-pub` only. No SDK change, no migration (`sessions.idle_run_minutes` exists, null = off), no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

## Goal
Every routine firing whose chain **began at a system tick** is governed by the session's **Keep running while nobody is playing** (`sessions.idle_run_minutes`): null = off → the firing does not run and the group pauses with its own sentence; n ≥ 1 → the idle timeout gains a session layer of n minutes. A chain that began at a send is not governed. Run now is exempt.

## Files owned (edit only these)
- `src/lib/server/pipelines/routines/queue.ts` — only `RoutineFiringEntry` (one optional field)
- `src/lib/server/pipelines/routines/runs.ts` — only `RoutineRunFact` (one optional field)
- `src/lib/server/pipelines/routines/evaluate.ts`, `run.ts`, `interaction.ts`
- tests under `src/lib/server/pipelines/routines/`: `routineGroups.int.test.ts`, `routineGroups.parallel.int.test.ts`, `routines.int.test.ts`, `runtime.test.ts`, `evaluate.test.ts` (only as this change needs), new `keepRunning.int.test.ts`

Readable: `routines/tick.ts`, `routines/state.ts`, `registrations/resolve.ts`, `registrations/groupRows.ts`, `db/schema.ts` (`sessions.idleRunMinutes` ~2648).

## Rules you must follow (quoted)
- Owner RN2 (2026-11-18): Keep running starts OFF. Plan cold-review 1: "`sessions.idle_run_minutes`: null = off (every existing session after the upgrade, and every new one); n ≥ 1 = on, for at most n minutes. There is no 0. … `capsOf` keeps clamping. Off has its own routine-log sentence (never 'no one has played for 0 minutes'). Test: an existing session's system-clock group is paused after the upgrade, with that sentence."
- After the rg-1c cold review: "Off is its own check before `capsOf` (`lower()` reads null as no limit); a child run that outlives its routine run reads as send-started (`routineRunOf`)".
- Brief item 4: "the origin mark on `RoutineFiringEntry` / `fromRoutine` / `RoutineRunFact` (a chain that began at a system tick is governed at every depth; one that began at a send is not)".
- Brief correction 5: "The origin mark gates only Keep running (Off, or its minutes). The run count and run limit stay with system-clock firings that are not Run now (`run.ts` ~415), as RGN4 rules; a woken event or moment firing never counts against the run limit. Run now is exempt from Keep running as it is from the run limit. Depth stops at 1 (`evaluate.ts` ~320, ~491)."
- Owner RN4: Run now runs that routine alone. RGN4: "Count only routines on the system clock, as today, but per group".
- Stop condition: "A session with no declared group and no system-clock routine gains a statement per turn". Read `idle_run_minutes` in the **existing** `sessionCapsFacts` select (`interaction.ts` ~174): no added statement.
- Changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). New files with Write. No git command that changes the index or working tree. Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (the conformance ratchet rejects "no longer", "used to", "previously", "now" as history). No other product's name. It is a session, never a chat.

## What to build
1. **The mark.** `RoutineFiringEntry.startedByTick?: true` — "The chain it belongs to began at a system tick: Keep running while nobody is playing governs it." `RoutineRunFact.startedByTick?: true` (same sense). Never named `origin` (that word is a registration's layer).
2. **Setting it** (`evaluateMoments`, the entry at ~411–431): `startedByTick: true` when `cadenceClock(unit.cadence) === "system"` or `ctx.fromRoutine?.startedByTick`. `runOneRoutine` copies `f.startedByTick` onto its `RoutineRunFact` (~557). `runRoutineNow` never sets it. A child that outlives its routine run is found by no `routineRunOf`, so it reads as send-started: leave that as it is and state it in a code comment beside the mark.
3. **The session layer.** `sessionCapsFacts` also returns `idleRunMinutes: number | null` from `schema.sessions.idleRunMinutes` in its existing first select. `capsOf` gains a fourth parameter `session?: { idleTimeoutMinutes?: number | null } | null`, folded into `idleTimeoutMinutes` with `lower(...)` (update its doc line: min(system, the owner's user setting, the session's Keep running, the routine group's caps)).
4. **The Off sentence**: export `KEEP_RUNNING_OFF = "Paused until someone plays: Keep running while nobody is playing is off"` from `interaction.ts` (no full stop, as the other pause reasons; ★ for the owner — the supervisor lists it).
5. **In `runRoutineFiring`**, after `facts` and the owner check (~411–413), before the existing system-clock block:
   - `f.startedByTick && !f.runNow && facts.idleRunMinutes == null` → `pause(f.sessionId, unit.key, KEEP_RUNNING_OFF)`; when it was fresh, one `routineLine(db, { firing: f, reason: KEEP_RUNNING_OFF, kind: "paused", userId: owner, forPeople: true, ...(unit.name ? { name: unit.name } : {}) })`; return.
   - the existing system-clock block passes `{ idleTimeoutMinutes: facts.idleRunMinutes }` as `capsOf`'s fourth argument; count and run limit unchanged.
   - else, `f.startedByTick && !f.runNow` (a child of a tick chain on another cadence): the idle check only — `capsPause(now, { lastInteractionAt, runsSinceInteraction: 0 }, { idleTimeoutMinutes: capsOf(facts.system, facts.user, unit.caps, { idleTimeoutMinutes: facts.idleRunMinutes }).idleTimeoutMinutes, maxRunsInRow: null })`; a pause as above with that reason; never `countSystemClockRun`.
   - Update the module note of `interaction.ts` (## The caps) in one or two sentences: the session's Keep running layer, Off as its own pause.

## Tests
- **Existing tests whose system-clock routines must run** (`routineGroups.int.test.ts` `playing()` ~287, `routineGroups.parallel.int.test.ts`, `routines.int.test.ts`'s system-clock cases, anything else that ticks a system-clock routine and expects a run): switch Keep running on for that session in the helper (`db.update(schema.sessions).set({ idleRunMinutes: 4320 })`), with a one-line comment stating the rule (Keep running starts off). Change nothing else in them; list every test you touched.
- New `keepRunning.int.test.ts` (copy the setup of `routineGroups.int.test.ts`: test db mock, adapter fake, `sync()`, `bootstrapPipelines`, `setRoutinesEnabled(true)`, `tickAt`, a Story Living session with a session-scope system-clock routine or a declared system-clock group at the preset):
  1. **Off by default, as after the upgrade**: `idle_run_minutes` null; tick → no run; one `paused` routine-log line with `KEEP_RUNNING_OFF`; the next due tick writes no second line; `sessions:routines`' read (`sessionRoutines` or the equivalent) shows that pause.
  2. **On, n minutes**: within n of the last interaction → runs; past n (and under the user and system caps) → paused "Paused: no one has played for n minutes".
  3. **Tick-started chain at depth 1**: `evaluateMoments` with `ctx.fromRoutine = { sessionId, registrationKey, depth: 0, startedByTick: true }` on an event/turn-cadence routine queues an entry with `startedByTick`; with `ctx.fromRoutine` unmarked (send-started) the entry has none. `runRoutineFiring` on such a marked entry with Keep running off → paused with `KEEP_RUNNING_OFF`, no run; the same entry unmarked → runs.
  4. **Run now** on a system-clock routine with Keep running off → runs.
  5. A marked child firing (not on the system clock) does not change `sessions.routine_group_runs`.
  6. Re-run rg-1c's statement pin (`routineGroups.int.test.ts` "a session with no declared routine group pays nothing for groups") green, unchanged.

Run (paths first, never `-u`, never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/routines --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1e-w2-<n>.log 2>&1"`
Standing failures you may see and leave: none in `routines/`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — errors in `sessions/settingsForm.ts` / `shared/sockets/types.ts` (another worker's, in flight) are not yours: report them, do not touch them.

## Stop and ask (in your report, stop that part) when
A name not given here is needed; a file outside Files owned must change; a test that is not about the system clock changes result; anything would add a statement per turn.

## Report (return as your final message)
Changed files; every existing test touched and why; tests run with counts and log paths; tsc output; any rule you broke; Noticed, not done.
