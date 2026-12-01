# BRIEF rg-1c-w3 — routine groups at runtime: evaluation, the run, the tick, the log — 2026-11-20

Worker of lane rg-1c. App repo `/home/jody/github/serene-pub` only. Return your report as your final message (you cannot write report files).

## Goal
Make a **group firing** the unit of the routine runtime, on the foundations worker w1 has already built (the API is listed below and is on disk: read it, do not change those files). After you: a declared routine group comes due on its own cadence with one cadence counter on its session row, fires as one queue entry, and runs its members one after another; it is counted and capped once per group key; Run now runs one routine alone. A routine with no declared group is a **group of one** and behaves exactly as today, except that its run count is its own (keyed by its registration key).

## Rulings (owner; quoted, do not reinterpret)
- RG2 (2026-11-18): "One counter and one run limit per group" — every kind of group, including a group of one (a routine with no declared group).
- RN3: the first routine's settings win (at runtime: `groupSettingsOf`, below).
- RN4: Run now runs that routine alone, group counter untouched. Run now still counts as an interaction (R39: `noteInteraction`, which resets every run count) — keep that call exactly as today.
- The run limit keeps today's reach: only firings whose cadence is on the **system clock** and that are not Run now are capped and counted (today `run.ts:355–362`). Only the unit changes: the group key.
- A routine group's `when` decides the whole firing. A member that is Off is skipped inside the firing (silently, as an Off routine is today); the group still fires for the others, and its counter keeps step. A group whose members are all Off (or unserved) is not evaluated at all (an Off routine keeps no time, R37).
- Routines are not recursive (R19): a moment a routine's own write caused never wakes that routine's group (if any member is `ctx.fromRoutine.registrationKey`, the whole group is skipped), and wakes others one level deep only (unchanged).
- Standing: a setup that has not enabled a feature pays nothing — **a session with no declared group must not send any `routine_groups` statement**: only call `sessionRoutineGroups` when some effective routine registration carries `group`. Inside `db.transaction` only `tx`. Views never toast (n/a).

## Files owned (edit only these)
- `src/lib/server/pipelines/routines/evaluate.ts`
- `src/lib/server/pipelines/routines/tick.ts`
- `src/lib/server/pipelines/routines/run.ts`
- `src/lib/server/pipelines/routines/log.ts`
- `src/lib/server/pipelines/routines/evaluate.test.ts`

## Files readable
Everything. Read in full first: your four source files and `evaluate.test.ts`; then w1's API (below) in `routines/queue.ts`, `routines/interaction.ts`, `routines/state.ts`, `registrations/groupRows.ts` (`saveGroupState`), `registrations/resolve.ts` (`sessionRoutineGroups`, `SessionRoutineGroups`, `groupSettingsOf`, `mergeGroupLayers`); `routines/run.frames.test.ts` and `routines/run.test.ts` (they must keep passing unchanged: `run.frames.test.ts` mocks `resolve` with only `effectiveRegistrations` and `interaction` with only `capsOf, capsPause, countSystemClockRun, pause, sessionCapsFacts` — so `runRoutineFiring` for an entry with no `group` whose registration has no `group` must not touch any other export of those two modules, and must tolerate `sessionCapsFacts` returning `{ ownerId: 7 }` only); `routines/routineGroups.int.test.ts` and `routines/routines.int.test.ts` (the integration tests your code must pass; another worker wrote them against this brief's rules).

## w1's API (on disk; use as is)
- `queue.ts`: `RoutineFiringEntry.group?: { key: string; members: ReadonlyArray<{ registrationKey: string; pipeline: string }> }` (absent: a group of one keyed by `registrationKey`; present: `registrationKey`/`pipeline` are the first member's); `groupKeyOf(f)`; `RoutineQueueView.running` / `waiting[]` carry `registrationKey, groupKey, members: string[], queuedAt` (+ `cause` on waiting).
- `interaction.ts`: `pauseOf(sessionId, groupKey)`, `pause(sessionId, groupKey, reason)`, `countSystemClockRun(db, sessionId, groupKey)`, `capsOf(system, user, groupCaps)`, `capsPause(now, { lastInteractionAt, runsSinceInteraction }, caps)` (unchanged), `sessionCapsFacts(db, sessionId)` → `{ ownerId, lastInteractionAt, groupRuns: Record<groupKey, number>, system, user }`.
- `state.ts`: `cadenceStateOf` / `saveCadenceState` (a group of one: unchanged), `groupCadenceStateOf(db, sessionId, groupKey, ref, rows?)`, `saveGroupCadenceState(db, sessionId, groupKey, state)`.
- `resolve.ts`: `sessionRoutineGroups(db, sessionId, known?: { genreId, presetId })` → `SessionRoutineGroups { genreId, presetId, groups, rows } | null` (cached; pass `known` from the resolution you hold: `{ genreId: resolved.genreId, presetId: resolved.presetId }`, so a hit costs nothing); `groupSettingsOf(group, members)` → `{ caps?, allowStacking, when? }`. An effective routine registration's `group?: string` names its declared group's key.

## What to build

### `evaluate.ts`
1. A **unit** type and its builder (exported; these names are yours to add):
   ```ts
   /** What fires together (RG2): a declared routine group, or a routine with none (a group of one). */
   export interface RoutineUnit {
   	/** The routine group's key; a group of one: the routine's registration key. */
   	key: string
   	/** A declared group keeps its cadence state on its session row; a group of one on the routine's own row. */
   	declared: boolean
   	cadence: CadenceRef
   	when?: ConditionDecl
   	allowStacking: boolean
   	caps?: RoutineCaps
   	label?: unknown
   	/** Every routine of the group, Off ones too, in `order` then key. */
   	members: RoutineRegistration[]
   }
   export function routineUnitsOf(effective: readonly EffectiveRegistration[], groups: SessionRoutineGroups["groups"] | null | undefined): RoutineUnit[]
   ```
   Walk the effective routine registrations in their order (the resolver sorts by `order` then key). A registration whose `group` names an effective group joins that group's unit (created at its first member's position, `cadence` = the group's cadence, `label` = the group's label, `when` / `allowStacking` / `caps` = `groupSettingsOf(group, members)` once all members are collected). Any other routine registration (no `group`, or a `group` no effective group answers) is a unit of one: `key` = its key, its own trigger cadence, `when`, `allowStacking === true`, `caps`, `label`.
2. `wakeableUnits(units, fromRoutine?)`: units with at least one member not Off, and none of whose members is `fromRoutine.registrationKey`. Replace `wakeableRoutines` (its only callers are `evaluate.ts` and `tick.ts`; remove it).
3. `wakesOf(units: ReadonlyArray<{ cadence: CadenceRef }>)` — the moment kinds over unit cadences (keep the name; `runtime.test.ts` imports it — check that its use there still type-checks; if it passes registrations, change your signature to accept both `{ cadence }` units and routine registrations, rather than editing `runtime.test.ts`, which is not yours).
4. `declaredGroupsOf(db, resolved)`: `null` unless some effective routine registration carries `group`; else `sessionRoutineGroups(db, resolved.sessionId, { genreId: resolved.genreId, presetId: resolved.presetId })`.
5. `evaluateMoments(db, sessionId, moments, ctx, resolved?, groups?: SessionRoutineGroups | null)`: `groups === undefined` → `declaredGroupsOf`. Build units, `wakeableUnits(…, ctx.fromRoutine)`; R56: drop members whose pipeline is unserved (as today, one `unservedPipelines` call over the wakeable units' members); a unit left with no non-Off member is not evaluated. Then for each moment, for each unit — the loop of today with the unit in place of the registration:
   - cadence = `unit.cadence`; the system-clock checks use `pauseOf(sessionId, unit.key)`;
   - state: `unit.declared ? groupCadenceStateOf(db, sessionId, unit.key, unit.cadence, groups?.rows) : cadenceStateOf(db, sessionId, unit.key, unit.cadence, regs.rows.session)`; save likewise with `saveGroupCadenceState` / `saveCadenceState`; script seed label `cadence:${sessionId}:${unit.key}`;
   - `when`: `unit.when` judged once (`whenHolds(db, sessionId, [{ ...first, when: unit.when }], values)`); when it does not hold, **one** skip line for the firing, the same sentences as today, under the first member, plus `name` (below) for a declared group with a label;
   - the jump-ceiling skip line: once per unit, as today, under the first member (+ `name` likewise);
   - fire **one** entry: `registrationKey` / `pipeline` = the first member that is not Off; for a declared unit add `group: { key: unit.key, members: <every served member, in order, as { registrationKey, pipeline }> }`; `allowStacking: unit.allowStacking`; returns the unit keys it queued.
6. `onSessionEvent`: `groups = await declaredGroupsOf(db, resolved)`; `wakes = wakesOf(wakeableUnits(routineUnitsOf(resolved.effective, groups?.groups), ev.fromRoutine))`; pass `resolved` and `groups` to `evaluateMoments`.
7. Header comment: units, one counter per (session, group), a group's `when` decides the whole firing, an Off member is skipped and the group keeps step, a group never wakes itself. Comments state the rule, never history.

### `tick.ts`
`systemTick`: per resumed session, `groups = await declaredGroupsOf(db, resolved)`; `onTick` = some wakeable unit whose cadence is on the system clock and wakes on `system-tick`; pass `resolved` and `groups` to `evaluateMoments`. Header: "each due routine group".

### `run.ts`
1. `routineLine` gains an optional `name?: string`: when given, `meta.routine.name = name` (the routine log reads it as the line's name). Nothing else changes in it.
2. `runRoutineFiring(f)`, restructured (one path for both kinds):
   - archived check, then `resolved = effectiveRegistrations(…)` (as today).
   - **No `f.group`**: `reg` by `f.registrationKey` as today (missing → today's "no longer registered" line; Off and not Run now → return silently). Its cadence: when `reg.group` is set, `sessionRoutineGroups(db, f.sessionId, { genreId: resolved.genreId, presetId: resolved.presetId })` and the named group's cadence if it is effective (Run now of a grouped routine: the pipeline is told the cadence that governs it), else `reg.trigger.cadence`. Do **not** call `sessionRoutineGroups` when `reg.group` is unset. The unit: key `reg.key`, caps `reg.caps`.
   - **`f.group`**: `g` = the group of that key from `sessionRoutineGroups(…, known)`; missing → today's "no longer registered" line under `f` (forPeople), return. Members = `f.group.members` looked up in `resolved.effective` by key (routine family). The unit: key `g.key`, cadence `g.cadence`, caps `groupSettingsOf(g, <found member regs>).caps`, label `g.label`.
   - Caps (only when `cadenceClock(unit cadence) === "system" && !f.runNow`, as today): `facts = sessionCapsFacts`; owner null → return; `why = capsPause(Date.now(), { lastInteractionAt: facts.lastInteractionAt, runsSinceInteraction: facts.groupRuns?.[unit.key] ?? 0 }, capsOf(facts.system, facts.user, unit.caps))`; paused → `if (pause(f.sessionId, unit.key, why))` one line (kind "paused", forPeople, userId owner, and `name` = the group's label in English (`i18nText`-style: a string, or `.en`) for a declared group that has one) — **once per firing, never per member**; return. Otherwise `countSystemClockRun(db, f.sessionId, unit.key)` — once per firing, however many members run.
   - Run: no `f.group` → run that one registration. `f.group` → each member in the entry's order: missing → today's "no longer registered" line for that member (`firing: { sessionId, registrationKey: m.registrationKey, pipeline: m.pipeline }`), continue; Off → continue silently; else run it and `await` it to its end or its park at review before the next. Put this rule in a comment: *Members run one after another, each to its end or its park at review, whatever the group's `run` says: side by side is not run by this runtime.*
   - Factor the body that runs one registration today (from `loadPublished` to `await Promise.race([run, parkedAt])`) into a helper taking the firing (with that member's `registrationKey` / `pipeline`), the registration, the cadence to tell the pipeline (`routine.cadence` and `meta.routine.cadence`: the unit's cadence), the owner and the preset id. Its behaviour is unchanged.
3. `runRoutineNow`: unchanged except (a) `allowStacking` = for a grouped routine (`reg.group` naming an effective group), `groupSettingsOf(g, <members in order>).allowStacking`, else `reg.allowStacking === true`; (b) its entry carries **no** `group` (it runs that routine alone, keyed by its own registration key); (c) its doc says so (RN4: the group's cadence counter is untouched; it still counts as an interaction, so every run count starts again). Keep `noteInteraction(db, req.sessionId, "run-now")` exactly where it is.
4. Header: a group firing checks the run limit once and counts once.

### `log.ts`
- `sessionRoutines`: groups via `sessionRoutineGroups(db, sessionId, { genreId: resolved.genreId, presetId: resolved.presetId })` only when some routine carries `group`. For each routine `r`: `g` = its effective group if any; the cadence it shows, its `clock` and `paused` come from `g?.cadence ?? r.trigger.cadence`; `paused` reads `pauseOf(sessionId, g?.key ?? r.key)` (the restart pause as today); `allowStacking` = `g ? groupSettingsOf(g, members).allowStacking : r.allowStacking === true`; `waiting` = waiting entries whose `members` include `r.key`; `running` = the running entry's `members` include `r.key`.
- `routineLog`: no code change needed (a line's `meta.routine.name` is already read). Header: a group firing leaves one line per member run; a pause or a `when` skip leaves one line for the whole firing, named by the group's label when it has one.
- Do **not** add a reader for the note kind `remarked` and do not touch `RoutineLogEntry`'s shape.

### `evaluate.test.ts` (plan §5 lines; find them by name)
Update the state mock to add `groupCadenceStateOf` / `saveGroupCadenceState` (store under `${sessionId}:group:${key}`) and pass groups explicitly (`evaluateMoments(…, resolvedOf(...), groupsOf(...))` where `groupsOf` builds a `SessionRoutineGroups`-shaped object `{ genreId, presetId, groups: [...], rows: [] }`; `resolvedOf` must also carry `sessionId`, `genreId`, `presetId`). Keep every existing case passing (groups of one) and add:
- "a routine that is Off is never asked (R37)" (~126): plus — a group whose members are all Off is not asked and keeps no state; a group with one member Off still fires one entry carrying both members, its state under the group key.
- "routines are not recursive (R19)" (~132): plus — a moment one member's write caused does not wake its group.
- "a routine's `when` …" (~143): plus — a group's `when` decides the whole firing: one entry or none, one skip line under the first member.
- the system clock (~195, 201, 212): plus — a pause keyed by the group key holds the whole group.
- the story clock (~247, 256): plus — a jump past the ceiling leaves one line per group, not per member.
- **a declared group of two fires both on the same moment after one member was switched Off and On again**: a group on `whenValue` or a plugin cadence with state, or on `systemCron` (stateful): member A Off for one due moment (the entry still lists A and B; state advances under the group key), On again: the next due moment fires one entry with both.

## Tests to run (under the shared lock, exactly; paths first, never `-u`)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/routines --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1c-w3-1.log 2>&1"`
All of `routines/` must pass (including `routineGroups.int.test.ts`, `routines.int.test.ts`, `run.frames.test.ts`, `run.test.ts`, `sceneBoundaries.routine.int.test.ts`, `sceneSummaries.routine.int.test.ts`). If an integration test in `routineGroups.int.test.ts` fails on what looks like a **test** mistake (setup, a wrong expectation against the rules above), do not edit it: report the test, the assertion and why. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` must be clean.

## Out of scope (never build)
Keep running while nobody is playing (`idle_run_minutes`, an origin mark on firings / `fromRoutine` / `RoutineRunFact`, an Off sentence) — another lane's. `routines/runs.ts`. Side by side (`run: 'parallel'`). Counting per-message firings. A reader of `remarked`. Any SDK change (e.g. a `group` on the routine inlet's `RoutineFiring`), migration, schema change. Any file not owned.

## Stop and ask (in your report, and stop that part) when
A name not given here is needed beyond the internal helpers named; a file outside Files owned must change; a test cannot express the rule without deleting what it protected; anything would change a published SDK shape.

## Rules (verbatim from the guide and the common brief)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This task needs no `sdk:build`: do not run one.)
- Changes to existing files **only with the Edit tool** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no app build, no npm install. Never `kill -9`. Never pipe vitest into `head`.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.

## Report (final message, under 500 words)
Changed files; the exported names you added; tests run with counts and log path; tsc result; every sentence a person reads that you wrote or changed; assumptions; Noticed, not done; any rule you broke.
