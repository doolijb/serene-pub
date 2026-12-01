# BRIEF rg-1e-w3 — a preset's routine groups: the wire, the save, the door, the editor's read, and the admin layering — 2026-11-20

Worker of lane rg-1e (supervisor checks your diff). App repo `/home/jody/github/serene-pub` only. No SDK change, no migration (`routine_groups` exists), no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

## Goal
An administrator's preset can declare routine groups, change a genre's group (cadence, limits, order of its routines, Run its routines) and place a routine into a group; the save is judged at the door against the effective groups; the preset editor's read carries the groups. An administrator-origin change stored as `admin:<key>` at a preset's scope layers **after** that preset's own `groups` declaration.

## Files owned (edit only these)
- `src/lib/server/pipelines/registrations/presetRows.ts`
- `src/lib/server/pipelines/registrations/resolve.ts` — only `mergeGroupLayers` (~298–314)
- `src/lib/server/pipelines/registrations/groupRows.ts` — only if a helper must change (say which and why)
- `src/lib/server/sessions/presetEditor.ts` — only `regView` and `presetEditorView`
- `src/lib/server/sockets/sessionAdmin.ts` — only the `sessionPresets:update` registrations branch (~1222–1248)
- `src/lib/shared/sockets/types.ts` — **only** `Sockets.SessionAdmin.PresetRegistrations` (~4352) and `namespace PresetEditor` (~4486–4566)
- new `src/lib/server/pipelines/registrations/presetGroups.int.test.ts`; additions to `registrations/resolve.test.ts` (pure)

Readable: SDK `../serene-pub-sdk/sdk/src/registrations.ts` (`effectiveRoutineGroups` ~1492, `routineGroupFindings` ~1087, `RoutineGroupDecl` ~203, `RoutineGroupChange` ~1285), `registrations/{door,rows,write,project}.ts`, `sessionAdmin.int.test.ts`, `sessions/presetEditor.int.test.ts`, `registrations/groupRows.int.test.ts`, `pipelines/routines/routineGroups.int.test.ts` (fixture helpers ~214–245).

## Rules you must follow (quoted)
- Owner RG1 (2026-11-18): "Presets can declare groups, genre has a default preset."
- Owner RGN2 (2026-11-20), "All three as built": a preset's group with a genre's key replaces it whole (to alter one setting a preset uses a change); a preset may change a group's cadence, limits and order; a placed routine keeps its id; a group cannot be removed by a preset, its routines can be switched off.
- Brief correction 1: "`normalizePresetChanges` / `CHANGE_FIELDS` ~50 drops `group` and reads no `groups` / `changeGroups`; `presetChangesRefusal` ~224–260 checks no group" — fix both.
- Brief correction 2 (the design, quoted): "store it as an `admin:<key>` change row at preset scope, as genre scope already does (`groupRows.ts` ~165–176; `groupChangeOfRow` strips the prefix ~72–79); `mergeGroupLayers` (`resolve.ts` ~298–307) passes admin-origin preset changes in `effectiveRoutineGroups`' third parameter, ahead of the session's changes, so they layer after the preset's own `groups` declaration. No SDK change, no new column. Test with a fixture package preset that declares a group."
- Brief correction 6: "the door's 'routine group empty' finding stays a warning that never blocks a preset save".
- Standing (code, `sessionAdmin.ts` ~1225): "Shipped presets stay as shipped — duplicate one to change what it registers." **Do not open the update path to shipped (`isImmutable`) presets.** The `admin:<key>` layering is built in the resolver and tested with rows written directly; report that nothing reachable writes such a row.
- The update handler's convention: "absent leaves it alone" (a field the client does not send is not cleared).
- Changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). New files with Write. No git command that changes the index or working tree. Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" as history). No other product's name. Never the bare word *group* in a sentence a person reads (retired): *routine group*.

## What to build
1. **Wire** (types.ts): `PresetRegistrations` gains `groups?: Array<Record<string, unknown>>` (`{ key, cadence: { id, options }, label?, when?, allowStacking?, caps?, run? }`) and `changeGroups?: Array<Record<string, unknown>>` (`{ key, cadence?, …the same fields }`); its doc says `register` / `change` entries may carry `group`. `PresetEditor.Registration` gains `group?: string`. `PresetEditor.Response` gains `groups?: RoutineGroup[]` (the effective routine groups a session on this preset would run: the genre's with this preset's changes and declarations) and `defaultGroups?: RoutineGroup[]` (the genre's alone), with a new `PresetEditor.RoutineGroup { key: string; label?: string; cadence: Record<string, unknown>; allowStacking?: boolean; caps?: { idleTimeoutMinutes?: number; maxRunsInRow?: number }; run?: "sequential" | "parallel"; origin: "genre" | "preset" | string; changedBy?: string[] }`.
2. **`normalizePresetChanges`**: `CHANGE_FIELDS` adds `group` (a string). Parse `groups` (each: an object with a non-empty string `key` and `cadence` `{ id: string, options?: object }`, else refuse `routine group ${i + 1} needs a key and a cadence.`) and `changeGroups` (a non-empty `key`, else `routine group change ${i + 1} names no routine group key.`; `cadence` optional, shaped as above when present), copying only `label`, `when`, `allowStacking`, `caps`, `run`. Return `statesGroups: boolean` beside `changes` (true when the raw object has a `groups` or `changeGroups` property).
3. **`writePresetChanges(db, presetId, changes, origin = "admin", opts?: { groups?: boolean })`**: after the registrations, when `opts?.groups !== false`, `replaceGroupRows(db, scope, presetGroupRowsOf(changes, scope, origin), [...ADMIN_PRESET_ORIGINS])`. `sessionAdmin.ts` passes `{ groups: normalized.statesGroups }` (a client that sends no groups leaves the stored ones alone).
4. **`presetChangesOfPreset`**: also the preset's group rows that are not `admin:`-keyed, through `presetGroupChangesOfRows` (one extra read). **`copyPresetChanges`**: the groups now ride `presetChangesOfPreset` → `writePresetChanges`, so remove the `copyGroupRows` call there (a clone must not insert the rows twice: one row per (scope, key)). Leave `copyGroupRows` itself (check its other callers).
5. **`presetChangesRefusal`**: also touched — the keys of `changes.groups` / `changeGroups` and the group a registered or changed entry names. When any group is touched: the genre's groups (`genreRoutineGroupsOf(db, genreId)`), `effectiveRoutineGroups(genreGroups, changes)` (origin / changedBy stripped), the standing registrations include every routine of a touched group, and `registrationDoor(..., { layer, genreId, groups })` judges them. Errors refuse in a sentence; warnings (the empty routine group) never do. With nothing touched, return null as today.
6. **`mergeGroupLayers`**: the preset rows whose key starts with `GENRE_CHANGE_PREFIX` (`rows.ts`) leave the preset layer and go, as `groupChangeOfRow`, at the front of `effectiveRoutineGroups`' third argument, before `sessionGroupChangesOfRows(rows.session)`. Update its doc comment (the order: genre with its `admin:` changes, the preset's changes then declarations, an administrator's `admin:` changes at that preset, then the session's).
7. **`presetEditorView`**: `groups` and `defaultGroups` as above (labels through `text`), and `regView` carries `group`.

## Tests
New `presetGroups.int.test.ts` (test db, `sync()`, `bootstrapPipelines`; an administrator's preset made through `sessionPresets:create` / `:update` handlers or `writePresetChanges` on a non-immutable preset of the Story genre):
1. normalize: `groups`, `changeGroups`, `group` read; each malformed shape refused by name; `statesGroups`.
2. Save and read back: groups stored as `admin` rows; `presetChangesOfPreset` returns them; a save without `groups`/`changeGroups` keeps them; a save with `groups: []` removes them.
3. A preset declares a routine group and places one of the genre's routines in it (`change: [{ key, group }]`): a session on that preset resolves the routine with `group` and `sessionRoutineGroups` lists the group.
4. A preset's `changeGroups` changes a genre-level group's cadence options, caps and `run` (declare the genre group in the test with a genre-scope row, origin `genre`).
5. The door: a change naming an unknown routine group is refused in a sentence; a declared group with no routine in it saves.
6. A clone (`sessionPresets:create` with `fromPresetId`) copies the groups once, as `admin` rows.
7. **The admin layering**: a fixture preset scope with a `package:test` declaration row (via `replaceGroupRows` with that origin) and an `admin:<key>` change row (`upsertGroupRow`, `isChange: true`, origin `admin`, a `caps` and a `run`): `sessionRoutineGroups` gives the administrator's values over the declaration; a session row still wins over the administrator's. Plus a pure `mergeGroupLayers` case in `resolve.test.ts`.
8. `presetEditorView` carries `groups` (with origin), `defaultGroups` and a member's `group`.
Then keep green: `sockets/sessionAdmin.int.test.ts`, `sockets/sessionAdmin.presetActions.int.test.ts`, `sessions/presetEditor.int.test.ts`, `registrations/` all.

Run (paths first, never `-u`, never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/pipelines/registrations src/lib/server/sessions/presetEditor.int.test.ts src/lib/server/sockets/sessionAdmin.int.test.ts src/lib/server/sockets/sessionAdmin.presetActions.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1e-w3-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — errors in client files another worker owns (`sessionForms/*`) may appear while it works; report them, do not touch them.

## Stop and ask (in your report, stop that part) when
A name not given here is needed; a file outside Files owned must change; making the layering work needs an SDK change or a column; a test outside these areas changes result.

## Report (return as your final message)
Changed files; tests run with counts and log paths; tsc output; every sentence a person reads that you added; any rule you broke; Noticed, not done.
