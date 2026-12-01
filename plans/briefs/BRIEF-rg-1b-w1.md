# BRIEF rg-1b-w1 — routine groups in the app: schema, migration, group rows, projection, pub genre copy — 2026-11-20

Worker for lane rg-1b (supervisor: rg-1b). You type; the supervisor decided the shape below. Where this brief does not say, choose the smallest change that fits the existing code's patterns and name the choice in your report. Anything that needs a name, column, field, finding or sentence not given here: stop that part and report it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Store **routine groups** (declared by the SDK since lane rg-1a: `RoutineGroupDecl`, `RoutineGroupChange`, `GenreDefaults.groups`, `PresetRegistrationChanges.groups` / `changeGroups`, `RegistrationDecl.group`, `RegistrationChange.group`, `effectiveRoutineGroups`) in the app: one new table, three new columns, one generated migration, one module that owns every write to the new table, and the boot projection writing a genre's and a preset's groups. A pub with no declared group pays nothing and behaves exactly as today (P1): no shipped genre or preset declares a group yet.

## Files owned (the only files you may edit or create)

- `src/lib/server/db/schema.ts`
- the ONE generated migration `drizzle/0176_*.sql`, `drizzle/meta/0176_snapshot.json`, `drizzle/meta/_journal.json` (by `npm run db:generate` only)
- `src/lib/server/pipelines/registrations/rows.ts`
- `src/lib/server/pipelines/registrations/write.ts`
- new `src/lib/server/pipelines/registrations/groupRows.ts`
- `src/lib/server/pipelines/registrations/project.ts`
- `src/lib/server/pipelines/registrations/presetRows.ts` (only `copyPresetChanges`)
- `src/lib/server/pipelines/entities/pubGenres.ts` (only the registrations block of `createPubGenre` ~573–591 and its `rollback` ~514–529)
- new `src/lib/server/pipelines/registrations/groupRows.int.test.ts`

Another worker edits `door.ts`, `door.int.test.ts`, `fit.ts` and `routines/run.ts` at the same time; a later worker edits `resolve.ts`, `bootstrap.ts` and adds `boot/routineGroupFold.ts`. Never touch those. Never touch `NOMENCLATURE.md` (the supervisor writes it).

## Files readable

Anything. Start with: `src/lib/server/db/schema.ts` 8562–8680 (`registrations`) and 2620–2640, 2755–2762 (`sessions`); `registrations/rows.ts` (whole), `write.ts` (whole), `project.ts` (whole), `presetRows.ts` 95–115; `entities/pubGenres.ts` 180–215, 315–355, 505–620; `registrations/resolve.ts` 270–300 (`mergeLayers`: the `admin:` genre changes); `registrations/genreDefaults.ts`; SDK `../serene-pub-sdk/sdk/src/registrations.ts` 186–215 (`RegistrationDecl.group`, `RoutineGroupDecl`), 1250–1312 (`RegistrationChange`, `RoutineGroupChange`, `PresetRegistrationChanges`), 1465–1525 (`applyGroupChange`, `effectiveRoutineGroups`); `src/lib/server/db/ownerSlug0175.int.test.ts` (the migration chain test pattern); `registrations/project.timelineDefault.int.test.ts`, `entities/pubGenres.registrations.int.test.ts` (fixtures: a test genre, a pub genre made).

## Rulings and rules you depend on (quoted)

- Owner RG1 (2026-11-18): "Presets can declare groups, genre has a default preset."
- Owner RN1: "Yes: that shape and those names" — stored names: `routine_groups` (with `run`), `registrations.group_key`, `sessions.routine_group_runs`, `sessions.idle_run_minutes`.
- Owner RN2: Keep running starts OFF — `sessions.idle_run_minutes` null = off; there is no 0.
- RGN2 is open with the owner (whether a preset may change a group's cadence): "Build the storage so either answer needs no migration (a preset-scope group row may carry cadence options or not; nothing here decides it)."
- "0.6 is in users' hands. A change to stored data or ids ships with a forward migration or boot pass and a test that a second boot changes nothing."
- "Migrations are **generated** (`db:generate`). A new migration's index must exceed the highest applied or it is *silently skipped*. Never seed a row at a hardcoded id." The highest is `0175`; yours is `0176`, exactly one migration, no data rows.
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- P2: "A module owns its data and every write to it." `groupRows.ts` is the only module that writes `routine_groups`. `sessions.routine_group_runs` and `sessions.idle_run_minutes` get NO writer in this lane (a later lane owns them).
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat.

## 1. Schema (`schema.ts`) — exactly this

Table `routineGroups = pgTable("routine_groups", …)`, placed right after `registrations`, with a doc comment in the style of the `registrations` one saying: three scopes like `registrations` (`genre` — a genre's declared groups, scope_ref the genre id; `preset` — a preset's groups and changes, scope_ref the preset id; `session` — a session's changes and the group's cadence state, scope_ref the session id); the same scope and origin columns; and the ONE place it does not mirror `registrations`: a declaration and a change are told apart by `is_change` (a change may carry a cadence, so "a cadence is set" cannot mean "a declaration"; a declaration replaces the whole group, a change patches it and is ignored where no group of that key stands below), and there is no `dropped` (a routine group cannot be dropped). `writes: groupRows.ts only`.

Columns (drizzle name → SQL name):
- `id` integer identity primary key (as `registrations`)
- `scopeKind` text not null `scope_kind`; `scopeRef` text not null `scope_ref`
- `presetId` integer `preset_id` → `sessionPresets.id` on delete cascade; `sessionId` integer `session_id` → `sessions.id` on delete cascade
- `key` text not null — the routine group's key; an administrator's genre-scope change is stored under `admin:<key>` (the registrations' `GENRE_CHANGE_PREFIX`)
- `isChange` boolean not null default false `is_change` — false: a `RoutineGroupDecl`; true: a `RoutineGroupChange` (every session-scope row is a change)
- `cadenceId` text `cadence_id` — the cadence's id: a declaration's cadence; on a preset change, the cadence it replaces the group's with (only when set); on a session row, the turn ↔ round swap (the registrations' session `trigger_ref` rule)
- `cadenceOptions` jsonb `cadence_options` `$type<Record<string, unknown> | null>()`
- `label` jsonb `$type<unknown>()`; `when` jsonb `$type<Record<string, unknown> | null>()`; `allowStacking` boolean `allow_stacking`; `caps` jsonb (same type as `registrations.caps`); `run` text — `sequential` or `parallel`
- `origin` text not null — `genre`, `preset`, `package:<plugin id>`, `pub`, `admin`, `upgrade`, `owner`, `routine-state` (the registrations' words)
- `state` jsonb `$type<Record<string, unknown> | null>()` — the session row's cadence state, one counter per (session, routine group)
- `createdAt`, `updatedAt` exactly as `registrations`

Constraints: `unique("routine_groups_scope_key_uq").on(scopeKind, scopeRef, key)`; indexes `routine_groups_scope_idx` (scopeKind, scopeRef), `routine_groups_preset_idx`, `routine_groups_session_idx`; checks `routine_groups_scope_check` (`scope_kind IN ('genre','preset','session')`), `routine_groups_run_check` (`run IS NULL OR run IN ('sequential','parallel')`), `routine_groups_declaration_check` (`is_change OR cadence_id IS NOT NULL`). Add a `relations` block only if `registrations` has one (it does not: then none).

`registrations`: add `groupKey: text("group_key")` after `isDefault`, doc: the routine group this routine belongs to (`RegistrationDecl.group` / `RegistrationChange.group`); null: a routine group of its own.

`sessions`: after `routineRunsSinceInteraction`, add `routineGroupRuns: jsonb("routine_group_runs").$type<Record<string, number>>().notNull().default({})` (doc: runs per routine group since the last interaction, by routine group key — what a routine group's run limit counts, RG2) and `idleRunMinutes: integer("idle_run_minutes")` (doc: Keep running while nobody is playing — null is off, n ≥ 1 runs routines on the system clock for at most n minutes after the last interaction; RN2).

Then `npm run db:generate -- --name routine_groups` from the app root (it runs `scripts/check-db-lock.js`; if that refuses because a database is locked, stop and report the message). Check the SQL: one CREATE TABLE, three ADD COLUMNs, the constraints, no INSERT. Never hand-edit the generated SQL. Never run `db:migrate` against any real database.

## 2. Group rows (`rows.ts`, `write.ts`, new `groupRows.ts`)

`rows.ts`: `changeFields` reads `groupKey` → `group` (only when set); `fieldColumns` writes `group` → `groupKey` (`d.group ?? null`, and add `"groupKey"` to its `Pick`). A row with no `group_key` reads exactly as today. Nothing else changes there.

`write.ts`: `comparable` gains `r.groupKey ?? null`. Nothing else.

`groupRows.ts` (new; header comment in the style of `rows.ts` + `write.ts`: it owns every write to `routine_groups`, every write invalidates the resolver's cache via `invalidateRegistrations`). Export exactly:
- `type RoutineGroupRow`, `type RoutineGroupInsert` (`$inferSelect` / `$inferInsert`)
- `routineGroupScopeWhere(scope: RegistrationScope): SQL` (columns from `rows.ts`'s `scopeColumns`)
- `groupDeclOfRow(row): RoutineGroupDecl | null` — a non-change row with a cadence id; fields stated only when set (`run` only if `sequential`/`parallel`)
- `groupChangeOfRow(row): RoutineGroupChange` — key through `baseKeyOf` (rows.ts); `cadence` only when `cadence_id` is set (`{ id, options: cadence_options ?? {} }`); other fields only when set
- `sessionGroupChangesOfRows(rows): RoutineGroupChange[]` — session rows that state at least one of `label`, `when`, `allowStacking`, `caps`, `run`, as changes WITHOUT `cadence` (the session's cadence swap and options are applied by the resolver with the registrations' rule; another worker)
- `rowOfGroupDecl(g, scope, origin): RoutineGroupInsert` and `rowOfGroupChange(c, scope, origin): RoutineGroupInsert` (null for every unstated field; `state` not set)
- `presetGroupRowsOf(changes: PresetRegistrationChanges, scope, origin): RoutineGroupInsert[]` — one row per key, first of two wins: `groups` as declarations, then `changeGroups` as changes for keys not already taken
- `presetGroupChangesOfRows(rows): { groups?: RoutineGroupDecl[]; changeGroups?: RoutineGroupChange[] }` (keys absent when empty)
- `genreLayerGroups(genreRows): RoutineGroupDecl[]` — a genre scope's declarations, with any `admin:` change rows layered over them through the SDK's `effectiveRoutineGroups(decls, { changeGroups })`, `origin`/`changedBy` stripped (exactly how `mergeLayers` folds `admin:` registration changes, resolve.ts ~286–296); declarations alone when there is no change row
- `allGroupRows(db): Promise<RoutineGroupRow[]>` — the whole table, ONE statement, ordered by id (the boot's one read)
- `groupRowsAt(db, scope)` — one scope, ordered by id
- `replaceGroupRows(db, scope, rows, origins, stored?): Promise<{ changed: boolean; rows: RoutineGroupRow[] }>` — `replaceRows`' rule exactly (rows of other origins at the scope left alone, and their key wins; unchanged rows not rewritten; an update keeps `state`; new rows inserted in one statement with `.returning()`; removed rows deleted in one statement), comparing key, isChange, cadenceId, cadenceOptions (sorted JSON), label, when, allowStacking, caps, run, origin. `stored` = the rows at this scope as the caller already read them: given, it reads nothing; absent, it reads `groupRowsAt`. Returns the scope's rows after the write. Nothing to do → NO statement at all.
- `upsertGroupRow(db, row): Promise<RoutineGroupRow>` — insert, or update the row under (scope, key) with the columns `row` states (a later worker's boot pass uses it)
- `copyGroupRows(db, from, to, origin)` — every row at `from` written at `to` with `origin` (state not copied)
- `clearGroupScope(db, scope)`
- `genreRoutineGroupsOf(db, genreId): Promise<RoutineGroupDecl[]>` — `groupRowsAt` + `genreLayerGroups`

## 3. Projection (`project.ts`)

- After `invalidateRegistrations()`, read `allGroupRows(db)` ONCE. Every replace below passes the stored rows of its scope, so the projection issues no other statement against `routine_groups` when nothing changes; with the table empty and no group declared it issues none beyond that one read.
- Genre loop (non-pub genres only, the same `isPubGenre` skip): the genre's declared groups are `genreDefaultsOf(getGenre(genreId))?.groups ?? []` (SDK; plugin genres in the registry included; a genre derived from old locks has none) → `replaceGroupRows(db, scope, groups.map(g => rowOfGroupDecl(g, scope, "genre")), ["genre"], stored)`. Member registrations get `group_key` through `rowOfDecl` already (step 2).
- Core's shipped presets (immutable rows): `presetGroupRowsOf(seed.registrations ?? {}, scope, "preset")`, origin `["preset"]`.
- A package's presets (`projectPluginPresets`): when the package states `registrations`, `presetGroupRowsOf(stated, scope, origin)`; otherwise `[]`; origins `[origin]`. Keep `packagePresetRows`' signature and result as they are; add a sibling exported helper if you need one.
- `RegistrationProjectionReport` gains `routineGroups: { changed: boolean; rows: RoutineGroupRow[] }` — `rows` = the whole table as it stands after the pass (the stored rows with each replaced scope's result swapped in). A later worker hands these rows to the boot's fold and the refit, so nothing reads the table again at boot.
- Keep the recent code exactly as it is: plugin turn order options, pub genres writing nothing of origin `genre`, the clears at the end.

## 4. Clone and pub genre copy

- `presetRows.ts` `copyPresetChanges`: after the registrations copy, `copyGroupRows(db, {preset from}, {preset to}, "admin")` (clone = copy the changes, R2; the clone's members would otherwise name a routine group the clone does not declare). `writePresetChanges` does NOT touch group rows.
- `pubGenres.ts` `createPubGenre`: right after the registrations `replaceRows` block, the copy writes the source's effective genre groups (`genreRoutineGroupsOf(db, params.from)`) as declaration rows of origin `pub` at the copy's genre scope (`replaceGroupRows(…, ["pub"])`); its members keep `group_key` (they carry `group` from the resolver once `rows.ts` reads it). `rollback` also clears the copy's genre-scope group rows (`clearGroupScope`). Nothing reads a pub genre's groups from its declaration: the projection skips pub genres, so the copy's rows are its truth. No heal for older copies.

## Tests — new `groupRows.int.test.ts` only

1. Migration 0176 (pattern of `db/ownerSlug0175.int.test.ts`, `migrationsFolderThrough("0175_system_settings_owner_slug")`): a 0175 database with one session row; migrate to the real folder: the table exists, `registrations.group_key` null, the session row keeps every value with `routine_group_runs = {}` and `idle_run_minutes` null; a second migrate changes nothing (ledger + rows).
2. Projection: a test genre declaring ONE routine group of two routines (`routineGroup(everyNRounds({ n: 2 }), { key: 'scenes' })`, `register(group, spec)` twice) → one genre-scope row (`is_change` false, origin `genre`), two member registrations with `group_key = 'scenes'`, their keys equal to the keys `register(cadence, spec)` gives; a shipped-style preset (a package preset stating `registrations.changeGroups`, or call the replace path the projection uses) changing the group → one preset-scope row with `is_change` true; a second `projectRegistrations` writes nothing (`registrations` and `routine_groups` compared row for row, including `updated_at`).
3. Core and plugin genres: on a fresh test db, `registrations` rows (count and keys per scope) identical to what the projection wrote before this change — assert no row has `group_key` set and `routine_groups` is empty after a boot.
4. `replaceGroupRows` with nothing to do issues no statement (a counting drizzle handle, as `boot/bootstrap.queries.int.test.ts` builds one).
5. Pub genre: a copy made from a genre whose genre scope holds a group gets that group as an origin-`pub` row and its members keep `group_key`; a copy made before its source gained a group stays ungrouped after the source's group appears and the projection runs again.
6. `copyPresetChanges` copies a preset's group rows as origin `admin`.

## Commands

- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1b-w1-<n>.log 2>&1"`
- Run: your new test file, `src/lib/server/pipelines/registrations`, `src/lib/server/db/ownerSlug0175.int.test.ts`, `src/lib/server/pipelines/entities/pubGenres.registrations.int.test.ts`, `src/lib/server/pipelines/entities/pubGenres.int.test.ts`.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — 0 errors in your files (another worker edits other files at the same time; report errors outside your files without fixing them).

## Rules

- New files with Write; changes to existing files with the Edit tool only — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (This task needs no `sdk:build`: never run it.) No SDK edit, no app build, no npm install. No git command that changes the index or working tree. Never `kill -9`.

## Report (your final message, under 500 words)

Changed files; the migration's file name and its SQL statements (one line each); the exported API of `groupRows.ts` as built (signatures); tests run with counts and log paths; tsc result; every choice you made that this brief did not state; anything you stopped on.
