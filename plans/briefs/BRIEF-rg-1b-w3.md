# BRIEF rg-1b-w3 — routine groups: the session resolver, the boot fold, the boot wiring — 2026-11-20

Worker for lane rg-1b (supervisor: rg-1b). You type; the supervisor decided the shape below. Where this brief does not say, choose the smallest change that fits the existing code's patterns and name the choice in your report. Anything that needs a name, column, field, finding or sentence not given here: stop that part and report it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Where things stand (built by two earlier workers; read, do not change)

- `routine_groups` table (`schema.routineGroups`; migration `drizzle/0176_routine_groups.sql`): scope columns as `registrations`, `key`, `is_change` (false: a `RoutineGroupDecl`; true: a `RoutineGroupChange`; every session row is a change), `cadence_id`, `cadence_options`, `label`, `when`, `allow_stacking`, `caps`, `run`, `origin`, `state` (the session row's cadence state). `registrations.group_key`. Read the schema comment (`schema.ts` ~8698–8796).
- `src/lib/server/pipelines/registrations/groupRows.ts` — the ONLY writer of `routine_groups`. Use its exports: `RoutineGroupRow`, `groupDeclOfRow`, `groupChangeOfRow`, `sessionGroupChangesOfRows`, `presetGroupChangesOfRows`, `genreLayerGroups`, `routineGroupScopeWhere`, `upsertGroupRow` (insert, or update the row under (scope, key) with the columns given), `scopeColumns` comes from `rows.ts`.
- `rows.ts`: a registration row's `group_key` reads as `group` (`declOfRow`, change rows), so `effectiveRegistrations(db, sessionId)` and `presetRegistrations(db, presetId)` already carry `group` on each grouped routine, sorted by `order`, then key.
- `project.ts`: `projectRegistrations` reads `routine_groups` ONCE and returns `report.routineGroups = { changed, rows }` — the whole table after the pass.
- `fit.ts`: `refitRegistrations(db, names?, docs?, genreGroups?)` — `genreGroups: ReadonlyMap<genreId, RoutineGroupDecl[]>`.
- `routines/run.ts`: `routineLine(db, { firing: { sessionId, registrationKey, pipeline }, reason, kind: "remarked", forPeople: true })` writes one halted routine-log line.

## Files owned (the only files you may edit or create)

- `src/lib/server/pipelines/registrations/resolve.ts`
- `src/lib/server/pipelines/registrations/resolve.int.test.ts` (additions only; existing tests untouched)
- new `src/lib/server/pipelines/boot/routineGroupFold.ts`
- `src/lib/server/pipelines/boot/routineGroupFold.int.test.ts` — replace its temporary content entirely (Write is fine for this one file)
- `src/lib/server/pipelines/boot/bootstrap.ts`

## Files readable

Anything. Start with: `resolve.ts` 215–345 (`withSessionCadences`, `mergeLayers`), 373–505; `routines/state.ts` (`ROUTINE_STATE_ORIGIN`, the stored state shape `{ cadence, at }`); `routines/run.ts` 215–320 (`labelOf`, `routineLine`); `registrations/presetRows.ts` 33 (`ADMIN_PRESET_ORIGINS`); `registrations/sessionRows.ts` (the "a change row left with nothing to say is removed" rule); `boot/bootstrap.ts` 445–525; `boot/turnControlsPass.ts` and `boot/sessionOverrideFold.ts` (boot pass shape, report); `registrations/groupRows.int.test.ts` (fixtures: a test genre declaring a group, reprojection); `boot/bootstrap.queries.int.test.ts` 30–60 (a counting drizzle handle); SDK `../serene-pub-sdk/sdk/src/registrations.ts` 1465–1525 (`effectiveRoutineGroups`).

## Rulings and rules you depend on (quoted)

- Owner RN3 (2026-11-18): the first routine's settings win, with a routine-log line. Plan correction 4, exactly: "For a declared group, the group takes the first member's effective values field by field (`cadence_options`, `allow_stacking`, `caps`, a `trigger_ref` swap, `when`); where the first member has no row the declaration stands, and a later member's differing values are dropped. One routine-log line per affected session says so. A member's stored `when` is moved or cleared, never left behind. The idempotence test also counts `pipeline_runs` rows (a second boot writes no second line)."
- Lane brief 5: "the group's session row takes the cadence state of the first member in declared order that has one, only if the group has none; member state cleared".
- Lane brief, cold review 3: "`effectiveRoutineGroups(genre, preset)` first; then the session's cadence swap and options are applied to the group by the same rule `withSessionCadences` applies to a routine (one shared function, not a copy); only the other fields (`allowStacking`, `caps`, `when`, `run`, `label`) go in as `sessionChanges`. Admin changes at genre scope (the `admin:` prefix) layer for groups as they do for registrations."
- Lane brief, cold review 4: "Allowed: **one** boot read of `routine_groups` (the whole table, one statement), shared by the projection and the fold; with it empty and no group declared, no further statement runs."
- RGN2 is open with the owner (may a preset change a group's cadence): nothing here decides it.
- P1: a pub with no declared group pays nothing and behaves exactly as today. "0.6 is in users' hands … a test that a second boot changes nothing."
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- Comments state the rule, never the history (no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.

## 1. Resolver (`resolve.ts`)

- Extract the per-row computation inside `withSessionCadences` into `export function sessionCadenceOf(cadence: CadenceRef, swapTo: string | null | undefined, options: Record<string, unknown> | null | undefined): CadenceRef` (the swap only between the two `TURN_OR_ROUND_CADENCES`; a swap starts from no options; `options` merged over). `withSessionCadences` calls it; its behaviour is unchanged.
- `export function mergeGroupLayers(rows: { genre: readonly RoutineGroupRow[]; preset: readonly RoutineGroupRow[]; session: readonly RoutineGroupRow[] })` — pure: `effectiveRoutineGroups(genreLayerGroups(rows.genre), presetGroupChangesOfRows(rows.preset), sessionGroupChangesOfRows(rows.session))`, then each resulting group with a session row (same key) stating `cadence_id` or `cadence_options` gets `cadence: sessionCadenceOf(g.cadence, row.cadenceId, row.cadenceOptions)`. Returns the SDK's effective routine groups (with `origin`, `changedBy`).
- `export async function sessionRoutineGroups(db, sessionId)` → `{ genreId, presetId, groups, rows } | null` — one read of the session (`genreId ?? STANDARD_GENRE_ID`, `presetId`), one read of the `routine_groups` rows of its three scopes (one statement), then `mergeGroupLayers`. Uncached; called by nothing that exists (the Chat and Story statement baselines must not move). Doc: the one function that gives a session's effective routine groups (genre → preset → session).
- Do not change `effectiveRegistrations`, `mergeLayers`, `turnOrderOptionBringerOf` or anything else.

## 2. The boot fold (new `boot/routineGroupFold.ts`)

`export async function routineGroupFold(db, groupRows: readonly RoutineGroupRow[]): Promise<RoutineGroupFoldReport>`, report `{ sessions: number; presets: number; moved: number; dropped: number; states: number; lines: number }`. Header comment: what it does, why (RN3), idempotent, its cost. Never throws for one session or preset (try/catch per unit, `console.warn`).

1. If `groupRows` holds no declaration (`!isChange`) at genre or preset scope → return the zero report. NO statement.
2. Read A (one statement): registration rows with `group_key` not null → the member keys. None → return.
3. Read B (one statement): registration rows with `key` in the member keys at session scope, or at preset scope with an origin in `ADMIN_PRESET_ORIGINS`, that carry `state` (session scope only), or are change rows (`trigger_family` null, not dropped) carrying any movable field — session: `cadence_options`, `trigger_ref`, `allow_stacking`, `caps`, `when`; preset: `allow_stacking`, `caps`, `when` only (a preset change row's cadence is inert today, and moving it would make a preset retime a group: RGN2). None → return. (This is the steady state after a first fold: two statements, only on a pub that declares a group.)
4. Per session among B's rows: `effectiveRegistrations(db, sessionId)`; its effective routine groups = `mergeGroupLayers` over `groupRows` filtered in memory to the session's genre scope, preset scope and session scope (no statement). For each effective group G: members = the effective registrations with `group === G.key` and a routine trigger, in their order (`order`, then key — the declared order). The member rows = B's session rows of those keys. In ONE `db.transaction(async (tx) => …)` per session (tx only):
   - **State:** when G's session row (in `groupRows`) has no `state`, it takes the `state` of the first member, in order, whose row has one. Every member row's `state` is cleared.
   - **Fields**, each on its own: the first member M1's row (a change row) gives `cadence_options` → `cadence_options`, `trigger_ref` → `cadence_id`, `allow_stacking`, `caps`, `when` to G's session row, only where M1's row states it and G's row does not already (G's own value stands). Where M1 has no row, the declaration stands. Each member's change-row value of those fields is cleared; a later member's value that differs from what G ends with counts as dropped. Never touch `trigger_ref`/`cadence_options` on a registering row.
   - A member change row left saying nothing (every field null, `is_default` false, `dropped` false, no `state`, no `group_key`) is deleted.
   - G's session row is written with `upsertGroupRow(tx, …)`: `is_change` true; an existing row keeps its origin; a new row takes M1's row's origin when a field moved, else `ROUTINE_STATE_ORIGIN`.
   - After the transaction, when any field moved or was dropped in this session: ONE `routineLine(db, { firing: { sessionId, registrationKey: M1.key, pipeline: M1.pipeline }, kind: "remarked", forPeople: true, reason })` for the session (several groups affected: their sentences joined by a space, hung on the first affected group's M1). Sentence per group (★ awaiting the owner; use exactly): `“‹M1›” and “‹the others, joined with ”, “›” now run together, with the settings of “‹M1›”.` and, when something was dropped, ` The settings of “‹the members whose values were dropped›” were set aside.` — names by `labelOf`'s rule (own label, else the pipeline's name, else its id; copy the small lookup, `run.ts`'s `labelOf` is not exported). A fold that moved only state writes no line.
5. Per admin preset among B's preset rows: read the presets' genre ids (one statement, only then); `presetRegistrations(db, presetId)` (`offered`, with `group`); groups = `mergeGroupLayers` over the genre and preset rows in memory. The same field rule for `allow_stacking`, `caps`, `when` into a preset-scope change row of G (`upsertGroupRow`, origin of M1's row); member values cleared; empty change rows deleted. No state, no line.
6. Return the report.

## 3. Boot wiring (`bootstrap.ts`)

Inside the existing projection block: after `projectRegistrations`, build `genreGroups` from `report.registrations.routineGroups.rows` (genre-scope rows grouped by `scopeRef` → `genreLayerGroups`; `undefined` when no genre row) and pass it as `refitRegistrations(db, undefined, docs, genreGroups)`. Then a new block right after it, before `foldSessionOverrides`: `report.routineGroupFold = await routineGroupFold(db, report.registrations?.routineGroups.rows ?? [])`, with a comment (after the projection and the refit, which decide each session's routine groups; idempotent; with no routine group declared it runs no statement). `BootstrapReport` gains `routineGroupFold?: RoutineGroupFoldReport` with a doc line. Add `routineGroupFold — registrations, routine_groups, pipeline_runs (routineGroupFold.ts);` to the comment list of steps (~457–468). Keep the turn controls pass and the pub genre heal exactly as they are.

## Tests

`resolve.int.test.ts` (additions): `mergeGroupLayers` / `sessionRoutineGroups` across the three scopes — a genre declaration, an `admin:` genre change, a preset change (fields) and a preset declaration replacing a genre group of its key, a session row with `allow_stacking` and a turn ↔ round swap with options (the shared rule); a change for an absent key is ignored. A registration row with no `group_key` resolves with no `group` key at all; one with `group_key` resolves with `group`.

`routineGroupFold.int.test.ts` (whole file):
1. Fold: a test genre with two routines (no group) and a session; session rows: member A with state and `allow_stacking: true` + `caps`, member B with state and `allow_stacking: false` + a `when`. Then the genre declares them one group (reproject, as `groupRows.int.test.ts` does), run the fold: G's session row has A's state and A's `allow_stacking`/`caps`; B's `when` is gone (cleared, not moved); both members' state and fields cleared (rows deleted where empty); exactly one new `pipeline_runs` row with `meta.routine.remarked` true and the sentence. Run the projection + fold (or a whole boot) again: `registrations` and `routine_groups` identical row for row (including `updated_at`) and the `pipeline_runs` count unchanged.
2. A group already holding state keeps it; members' state is still cleared.
3. An admin preset's member row with `caps` moves to the preset's group change row; no line.
4. No group declared: on a booted test db, a second `bootstrapPipelines` through a counting handle issues exactly ONE statement naming `routine_groups` and none reading `group_key`; `routineGroupFold` called with `[]` issues no statement.

## Commands

- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1b-w3-<n>.log 2>&1"`
- Run: your two test files, `src/lib/server/pipelines/registrations`, `src/lib/server/pipelines/boot/bootstrap.int.test.ts`, `src/lib/server/pipelines/boot/bootstrap.queries.int.test.ts`, `src/lib/server/pipelines/boot/turnControlsPass.int.test.ts`. An int test that opens a database inside an `it` needs a 60 s timeout.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors.

## Rules

- New files with Write; changes to existing files with the Edit tool only — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (This task needs no `sdk:build`: never run it.) No SDK edit, no app build, no npm install. No git command that changes the index or working tree. Never `kill -9`.

## Report (your final message, under 500 words)

Changed files; the fold as built (statement counts per step); tests run with counts and log paths; tsc result; every choice you made that this brief did not state; anything you stopped on.
