# BRIEF rg-1c-w1 — routine groups at runtime: foundations (queue, counts, state, cache, RN3) — 2026-11-20

Worker of lane rg-1c (supervisor: the rg-1c lane-supervisor). App repo `/home/jody/github/serene-pub` only. Return your report as your final message (you cannot write report files).

## Goal
Build the foundation half of "a group firing is the unit" (owner rulings below): the queue keyed by group key, the run count kept per group key, the routine group's cadence state on its own session row through a writer that invalidates nothing, a cache for `sessionRoutineGroups`, and the one function that gives a group's effective `caps` / `allowStacking` / `when` (RN3 at runtime). A second worker (w3) builds `evaluate.ts`, `tick.ts`, `run.ts`, `log.ts` on top of **exactly** the API below, so do not rename or reshape it.

## Rulings (owner; quoted, do not reinterpret)
- RG2 (2026-11-18): "One counter and one run limit per group" — every kind of group, including a group of one (a routine with no declared group).
- RN3: the first routine's settings win.
- RN4: Run now runs that routine alone, group counter untouched. Run now still counts as an interaction (R39) and so resets run counts exactly as today.
- The run limit keeps today's reach: only firings on the **system clock** that are not Run now are counted and capped (today `run.ts:355–362`). Only its **unit** changes: one count per group key instead of one per session.
- Standing: inside `db.transaction(async (tx) => …)` use only `tx`. A setup that has not enabled a feature pays nothing.

## Files owned (edit only these)
- `src/lib/server/pipelines/routines/queue.ts`
- `src/lib/server/pipelines/routines/interaction.ts`
- `src/lib/server/pipelines/routines/state.ts`
- `src/lib/server/pipelines/registrations/groupRows.ts`
- `src/lib/server/pipelines/registrations/resolve.ts`
- `src/lib/server/pipelines/routines/queue.test.ts`
- `src/lib/server/pipelines/routines/runtime.test.ts`

## Files readable
Everything. Read first: the five source files above in full where they are short; `resolve.ts` lines 1–80, 225–460 (cache, `sessionRoutineGroups`, `mergeGroupLayers`); `routines/run.ts` 318–363 and 481–534 (how the counts and pause are used today); `routines/evaluate.ts` 197–306; `db/schema.ts` `sessions.routineGroupRuns` (~2630–2648) and `routineGroups` (~8700–8795); `routines/run.frames.test.ts` 19–40 (it mocks `interaction` with exactly `capsOf, capsPause, countSystemClockRun, pause, sessionCapsFacts` and `resolve` with only `effectiveRegistrations` — keep those export names; do not change that test).

## The API to build (exact)

### `queue.ts`
- `RoutineFiringEntry` gains an optional field:
  ```ts
  /**
   * A declared routine group's firing (RG2): the group's key and its members,
   * in `order` then key. `registrationKey` and `pipeline` are then the first
   * member's — where a line about the whole firing is kept. Absent: a group of
   * one, keyed by `registrationKey`.
   */
  group?: { key: string; members: ReadonlyArray<{ registrationKey: string; pipeline: string }> }
  ```
- `export const groupKeyOf = (f: Pick<RoutineFiringEntry, "group" | "registrationKey">): string => f.group?.key ?? f.registrationKey`
- Allow stacking compares **group keys**: a firing that finds an entry with the same `groupKeyOf` WAITING is refused (unless `allowStacking`). A Run now entry carries no `group`, so it is keyed by its own registration key.
- `isWaiting(sessionId, groupKey)` / `isRunning(sessionId, groupKey)` compare `groupKeyOf`.
- `RoutineQueueView`: `running` and each `waiting` item add `groupKey: string` and `members: string[]` (registration keys: the group's members, or `[registrationKey]` for a group of one), keeping `registrationKey`, `queuedAt` (and `cause` on waiting).
- The drain is unchanged (one firing at a time). Update the header comment: the entry is a group firing; stacking compares group keys; keyed on the group key (a group of one: the registration key, §11-6).

### `interaction.ts`
- The pause map is keyed by **group key**: `pauseOf(sessionId, groupKey)`, `pause(sessionId, groupKey, reason)` (same signatures, renamed parameter, doc says group key).
- `noteInteraction`: the same one UPDATE, now `.set({ lastInteractionAt: new Date(now), routineGroupRuns: {} })`. **Never write `routineRunsSinceInteraction` anywhere** (the column stays in the schema; do not touch the schema).
- `countSystemClockRun(db, sessionId, groupKey: string)`: one UPDATE that adds 1 to `routine_group_runs[groupKey]`, e.g. `routineGroupRuns: sql\`jsonb_set(coalesce(${schema.sessions.routineGroupRuns}, '{}'::jsonb), array[${groupKey}]::text[], to_jsonb(coalesce((${schema.sessions.routineGroupRuns} ->> ${groupKey})::int, 0) + 1))\``. Never throws (as today).
- `capsOf(system, user, group: RoutineCaps | null | undefined)`: unchanged maths; doc: "min(system, the owner's user setting, the routine group's caps — a group of one: the routine's own) — R11 as RG2 has it".
- `capsPause` unchanged.
- `sessionCapsFacts` returns `{ ownerId, lastInteractionAt, groupRuns: Readonly<Record<string, number>>, system, user }` — `groupRuns` read from `schema.sessions.routineGroupRuns` (`?? {}`); `runsSinceInteraction` is removed from this return. Same three reads as today, no more.
- Header comment: the caps are checked per routine group (a group of one is the routine), counted per group key in `sessions.routine_group_runs`, reset by an interaction; only system-clock firings that are not Run now are counted. Comments state the rule, never history (no "no longer", "used to", "previously", "now" as a time word).

### `groupRows.ts`
- New writer, the only one for state:
  ```ts
  /**
   * Keep a routine group's cadence state on the session's own row (`state`) —
   * one statement: insert a change row that says nothing else, or set `state`
   * on the row already under that key. Invalidates nothing: the state is the
   * routine runtime's, read through its in-memory copy (`routines/state.ts`).
   */
  export async function saveGroupState(db: Db, sessionId: number, key: string, state: Record<string, unknown>, origin: string): Promise<void>
  ```
  `db.insert(schema.routineGroups).values({ ...scopeColumns({ kind: "session", sessionId }), key, isChange: true, origin, state }).onConflictDoUpdate({ target: [schema.routineGroups.scopeKind, schema.routineGroups.scopeRef, schema.routineGroups.key], set: { state, updatedAt: new Date() } })`. It may throw; the caller catches. **Never** call `invalidateRegistrations` here, and never use `upsertGroupRow` for state.
- Update the header ("every write that changes a row invalidates…") so it states the exception: the cadence state writer invalidates nothing.

### `state.ts`
- A second in-memory copy for routine groups (its own `globalThis` symbol map, so a group key never collides with a registration key), read and written like the routines' one:
  ```ts
  /** The cadence state of one routine group in one session — on the group's session row. `rows` (the groups resolution's rows) spares the read. */
  export async function groupCadenceStateOf(db: Db, sessionId: number, groupKey: string, ref: CadenceRef, rows?: ReadonlyArray<{ scopeKind: string; key: string; state?: unknown }>): Promise<CadenceState>
  /** Keep a routine group's new cadence state: in memory, and on its session row. Never throws. */
  export async function saveGroupCadenceState(db: Db, sessionId: number, groupKey: string, state: CadenceState): Promise<void>
  ```
  `groupCadenceStateOf`: memo first; else `rows?.find(r => r.scopeKind === "session" && r.key === groupKey)?.state`; when `rows` is not given, one read of `routine_groups.state` at session scope by key (`routineGroupScopeWhere({ kind: "session", sessionId })` + key). Through `cadenceStateFromStored` (R21 applies the same). `saveGroupCadenceState` stores `{ cadence: { ...state }, at: Date.now() }` via `saveGroupState(db, sessionId, groupKey, value, ROUTINE_STATE_ORIGIN)` inside try/catch with a `console.warn` like `saveCadenceState`'s.
- `forgetCadenceStates(sessionId?)` forgets both copies. Header: a declared routine group's state lives on its session row in `routine_groups`; a routine with no declared group keeps its state on its own registration row as before (say it as a rule).
- Watch the import cycle: `state.ts` imports from `groupRows.ts`; `groupRows.ts` must not import from `state.ts` (the origin is passed in).

### `resolve.ts`
- `sessionRoutineGroups(db, sessionId, known?: { genreId: string; presetId: number | null })`: same return shape; **cached** per database handle and session exactly as `effectiveRegistrations` is — the same `generation` counter and `cacheEnabled` flag (off under Vitest unless `setRegistrationCacheEnabled(true)`), the entry valid while `gen === generation` and its `genreId` / `presetId` equal the session's. With `known` given (the caller's resolution already read the session row) a hit costs **no statement**; without it the one session read as today. A miss reads as today (one statement for the three scopes). No second invalidation scheme: `invalidateRegistrations` bumping `generation` is what forgets it; nothing else does. Update its doc ("Uncached" goes).
- New pure function beside it:
  ```ts
  /**
   * A routine group's effective `caps`, `allowStacking` and `when` (RN3, the
   * first routine's settings win): for each, the first member in `order` then
   * key that carries a value gives it; where none does, the group's own value
   * stands. Members carry these only on rows the fold left alone.
   */
  export function groupSettingsOf(
  	group: Pick<RoutineGroupDecl, "caps" | "allowStacking" | "when">,
  	members: ReadonlyArray<Pick<EffectiveRegistration, "caps" | "allowStacking" | "when">>
  ): { caps?: RoutineCaps; allowStacking: boolean; when?: ConditionDecl }
  ```
  "Carries a value" = not `undefined` and not `null` (`false` is a value for `allowStacking`). `allowStacking` defaults to `false`. Members are passed already in order.

## Tests (yours)
- `queue.test.ts`: keep every existing case passing as written (a group of one is today's behaviour) and add, in the same style: a declared group's firing (key `g`, members `a`, `b`) WAITING refuses another firing of `g` with the inspector line; a firing of routine `a` alone (no `group`, as Run now queues it) is **not** refused by a waiting `g`; `view()` carries `groupKey` and `members`; `isWaiting(1, "g")`.
- `runtime.test.ts`: the `capsOf` cases (~line 14) say the third layer is the routine group's caps; the `capsPause` cases (~28) unchanged in substance. Add pure cases for `groupSettingsOf` (import from `$lib/server/pipelines/registrations/resolve`): none carries → the group's values; the first member carrying `caps` gives them while a later member's differing `caps` is ignored; `allowStacking: false` on the first member beats the group's `true`; `when` likewise.
- Run, under the shared lock, exactly (paths first, never `-u`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/routines/queue.test.ts src/lib/server/pipelines/routines/runtime.test.ts src/lib/server/pipelines/registrations/resolve.int.test.ts src/lib/server/pipelines/registrations/groupRows.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1c-w1-1.log 2>&1"`
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — errors in `routines/evaluate.ts`, `run.ts`, `tick.ts`, `log.ts` or `evaluate.test.ts` caused by your API change are expected (w3 owns those files); list them in your report, do not fix them. Every other file must be clean.

## Out of scope (never build)
Keep running while nobody is playing (`idle_run_minutes`, an origin mark, an Off sentence) — another lane's. `evaluate.ts`, `run.ts`, `tick.ts`, `log.ts` (w3). Any reader of the `remarked` note kind. Any SDK change, migration, schema change.

## Stop and ask (in your report, and stop that part) when
A name not given here is needed; a file outside Files owned must change; a test cannot express the rule without deleting what it protected; anything would change a published SDK shape.

## Rules (verbatim from the guide and the common brief)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This task needs no `sdk:build`: do not run one.)
- Changes to existing files **only with the Edit tool** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). New files with Write. No git command that changes the index or working tree (no add, checkout, restore, stash, reset). No migration, no SDK change, no app build, no npm install. Never `kill -9`. Never pipe vitest into `head`.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.
- `$state(new Set())` is not reactive (not relevant server-side). `socket.off(event)` always with the handler (not relevant here).

## Report (final message, under 400 words)
Changed files; the exact exported signatures you built; tests run with counts and the log path; tsc errors left for w3 (file:line); any assumption; Noticed, not done; any rule you broke.
