# BRIEF rg-1e-w1 — the session settings form: a routine group row's fields, and Keep running — 2026-11-20

Worker of lane rg-1e (supervisor checks your diff). App repo `/home/jody/github/serene-pub` only. No SDK change, no migration (0176 has every column), no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

## Goal
In `sessions:settingsForm` (server), a **declared routine group** becomes one entry the client can draw as a group row; its routines inside it carry only their mode; a group of one (a routine in no declared group) stays **byte-for-byte as today**. Add the **Keep running while nobody is playing** control to the Routines group. Every write goes through `updateSetting` (the session settings door).

## Files owned (edit only these)
- `src/lib/server/sessions/settingsForm.ts`
- `src/lib/server/sockets/sessionSettings.ts` (only the `changes` union, and `tellSettingChanged` if it must treat the new value)
- `src/lib/shared/sockets/types.ts` — **only** inside `namespace SettingsForm` and `namespace UpdateSetting` (~5965–6120)
- new `src/lib/server/sessions/settingsForm.routineGroups.int.test.ts`

Readable: `src/lib/server/pipelines/registrations/{groupRows,resolve,door,rows}.ts`, `src/lib/server/pipelines/routines/{evaluate,interaction}.ts`, `src/lib/server/sessions/settingsForm.int.test.ts` (patterns), `src/lib/server/pipelines/routines/routineGroups.int.test.ts` (fixture helpers `declareGroup`, `member`, `lone` ~214–245), `@serene-pub/sdk` (`routineGroup`, `register`, `systemCron`, `everyNTurns`, `cadenceClock`).

## Rules you must follow (quoted)
- Owner RG2 (2026-11-18): "One counter and one run limit per group". RGN4: "Count only routines on the system clock, as today, but per group" — so a group's run limit fields show **only for a group on the system clock** (`cadenceClock(g.cadence) === "system"`).
- RGN5: "Keep it as a stated limit: two routines that both change state belong in a group that runs one after another".
- Brief correction 4: "A group's cadence options, **Allow stacking**, run limit and **Run its routines** are administrator-only, as their per-routine counterparts are today (R36 …). **Keep running** is the session owner's, administrator or not. A routine's own row keeps exactly the fields it has today (order and values are not fields in the session form)."
- Brief item 1: "Inside a declared group a routine offers no stacking and no limits. A group of one (an ungrouped routine) renders exactly as today."
- Brief correction 6: "a group whose every routine is dropped or Off shows no group row".
- Plan cold-review 1 (Keep running): "`sessions.idle_run_minutes`: null = off …; n ≥ 1 = on, for at most n minutes. There is no 0. Switching it on stores min(the person's limit, the system limit)". Reach (correction 5 of the plan): "the session's owner, in the Routines card, with or without Show advanced controls, and only where an effective group is on the system clock".
- Brief correction 3: "Reading `idle_run_minutes` rides the existing … read: no added statement." The session row is already selected whole in `build()`.
- Stop condition: "A session with no declared group and no system-clock routine gains a statement per turn or per settings read." → pin it with a test.
- Members never see model plumbing. Absent, never disabled (a control a person cannot use is not sent, never sent disabled). It is a session, never a chat; never "mode" for a session.
- Changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). New files with Write. No git command that changes the index or working tree. Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history (the conformance ratchet rejects "no longer", "used to", "previously", "now" as history). No other product's name.

## What to build

### Wire (types.ts, inside `SettingsForm`)
```ts
type Address = …existing…
  | {
      kind: "routineGroup"
      /** The routine group's key. */
      groupKey: string
      /** `cadence` (after each turn ⇄ after each round, the owner's), `cadence.<option>`, `allowStacking`, `idleTimeoutMinutes`, `maxRunsInRow`, or `run`. */
      field: string
    }
  /** 🚧 Keep running while nobody is playing (`sessions.idle_run_minutes`): `on`, or `minutes`. */
  | { kind: "idleRun"; field: "on" | "minutes" }
interface Routine { …; /** 🚧 The declared routine group it runs in (its key); absent: a routine in no group. */ group?: string }
/** 🚧 A declared routine group as its row draws it. */
interface RoutineGroup {
  key: string
  label: string
  cadence: { id: string; name: string; options: Record<string, unknown> }
  run: "sequential" | "parallel"
  /** What belongs to the group: When it runs for anyone with the settings; cadence options, Allow stacking, the run limit (system clock only) and Run its routines for administrators. */
  fields: Field[]
}
interface Group { …; /** 🚧 `routines`: the declared routine groups that have a routine that is not Off. */ routineGroups?: RoutineGroup[] }
```
`addressId`: `["routineGroup", groupKey, field]`, `["idleRun", field]`. Add both kinds to `updateSetting`'s accepted list. `formFields` must also return every `routineGroups[].fields`.

### The routines group (`routinesGroup`, ~1222)
- Read the session's declared groups with `declaredGroupsOf(db, resolved)` (`routines/evaluate.ts` ~183; it reads nothing unless a routine names a group). Order units with `routineUnitsOf(resolved.effective, groups?.groups)` where you need members in order.
- A routine whose `r.group` names an effective declared group: push it with `group: <key>`, `cadence` = the group's cadence (`{ id, name, options }`), and **only its `mode` field** (no When it runs, no cadence options, no Allow stacking, no caps). Every other routine: exactly as today — do not change its code path or field order.
- For each effective declared group with at least one member in `resolved.effective` that is not Off, push a `RoutineGroup` into `routineGroups` (absent when none): `label` = `labelNameOf(g.label)` (exported from `evaluate.ts`) or the key; `run` = `g.run ?? "sequential"`; `fields`, built by a helper parallel to `routineField` with address `{ kind: "routineGroup", groupKey, field }`:
  - `cadence` — "When it runs", the same enum and members as a routine's (`TURN_OR_ROUND_CADENCES`), only when the group's cadence without the session layer is one of them; reach **owner**.
  - `cadence.<opt>` — one per option of the group's cadence definition, as the routine's (~1349–1377); admin.
  - `allowStacking` — "Allow stacking", boolean, admin, description: "When on, a firing while this group already has one waiting queues another; when off, it is skipped."
  - only when `cadenceClock(g.cadence) === "system"`: `idleTimeoutMinutes` "Idle cron timeout (minutes)" (description: "How long the session may go without anyone's interaction before this group stops running.") and `maxRunsInRow` "Most cron runs in a row" (description: "How many times this group may run since the last interaction."), integer min 1, max the system cap as the routine's; admin.
  - `run` — "Run its routines", enum, admin, members:
    - `sequential` label "One after another", description "Each routine finishes, or waits for review, before the next one starts."
    - `parallel` label "Side by side", description "All start at once, which is faster only where the model server takes more than one call at a time; what they write lands in the listed order, but two routines that both change state belong one after another."
  - `value`: the effective group's (the session's `sessionRoutineGroups` result `groups`); `inherited`: the same merge without the session layer (`mergeGroupLayers({ genre, preset, session: [] })` over that result's `rows`); `source`: `"session"` when the session row states the column, else `"preset"` when a preset-scope row (key, or `admin:`+key) states it, else `"genre"`.
  - **write** (one `upsertGroupRow(tx, …)` at session scope, `isChange: true`, key = the group key): `cadence` → `cadenceId` (null clears), `cadence.<opt>` → `cadenceOptions` merged over the session row's own (delete the key on null; null when empty), `allowStacking`, `caps` merged as the routine's (~1399–1404), `run`. Reset (`null`, or the value it inherits) writes null for that column. If the session row exists, keep its `origin` (it may be the cadence state's row); otherwise `viewer.isAdmin ? "admin" : "owner"`. Never write `state`.
  - **check** (the door, before the write): build the session rows as this write would leave them (in memory), `mergeGroupLayers`, take that group; call `registrationDoor(tx, members, { layer: "this session", genreId: resolved.genreId, sessionId, groups: [group] })` with `members` = the effective routine registrations whose `group` is this key (strip `origin` / `changedBy` as `routineAfter` does); refuse with `doorSentence(verdict.errors)`; warnings never refuse.
- A group whose members are all Off has no `RoutineGroup` entry; its members still carry `group` and only their mode (so the client draws them as plain rows and they can be switched on).

### Keep running (in the routines `Group.fields`)
Only when some unit of `routineUnitsOf(resolved.effective, groups?.groups)` has `cadenceClock(unit.cadence) === "system"`; otherwise no field and **no extra statement**. Both fields reach **owner**, never `advanced`, editable, `changes: "idleRun"` (add `"idleRun"` to every `changes` union: `Located`, `updateSetting`'s return, `sessionSettings.ts` ×2; `tellSettingChanged` restates nothing extra for it).
- `{ kind: "idleRun", field: "on" }` — boolean, label "Keep running while nobody is playing", description "Lets this session's real-time routines go on running between visits, for at most the time below." value `session.idleRunMinutes != null`, inherited `false`, source `"session"` when not null else `"declaration"`. Write `true`: if already on, nothing; else store `min(owner's user cron_idle_timeout_minutes ?? system, system)` (`systemCronCaps(db)`; the user row of `session.userId` from `schema.userSettings.cronIdleTimeoutMinutes` — read only on this path and when building this field). Write `false`/`null`: store null.
- `{ kind: "idleRun", field: "minutes" }` — integer, label "For at most (minutes)", description "How long after anyone last played they keep running.", `min: 1`, `max` = that same clamp; value `session.idleRunMinutes`, inherited = the clamp. Write when off: refuse with `SettingRefusal("Switch on Keep running while nobody is playing first. Nothing was saved.")`. A reset stores the clamp (never null: only **on** switches it off).
- Write the column with `tx.update(schema.sessions).set({ idleRunMinutes }).where(eq(schema.sessions.id, session.id))`.

## Tests — new `settingsForm.routineGroups.int.test.ts`
Fixture (nothing shipped declares a group): copy the helper style of `routineGroups.int.test.ts` (a test db, `sync()`, `bootstrapPipelines`, a Story Living session; declare a group at the session's preset scope with `rowOfGroupDecl` + `upsertGroupRow`, origin `admin`; members as session-scope registering rows from `register(group, pipeline, { order })`). Use distinct group keys per test (the preset is shared). One two-member group on a turn cadence, one on `systemCron(...)`.
1. **A group of one unchanged**: FIRST, before you edit any code, run the test that captures the Living session's routines group (`JSON` of `{ fields, routines }` for owner and admin) and paste the captured objects into the test as literal expectations; then implement and keep it green. Report that you did it in this order.
2. A declared group: one `routineGroups` entry; members carry `group` and only `mode`; admin sees `allowStacking`, `run`, cadence options, and the two caps only on the system-clock group; a non-admin owner sees none of those (the turn/round choice only where it applies).
3. Writes: `run` → session row `run = 'parallel'`, value reads back, reset → column null; `allowStacking`; caps merged; a door refusal in a sentence (e.g. a cap above the system's); a non-admin write to `run` refused; the session row's `state` untouched by a write.
4. All members Off → no `routineGroups` entry; members still have `group` and only mode.
5. Keep running: absent on a Living session with no system-clock routine; present with a system-clock group; **on** stores min(user, system) (set the owner's user cap below the system's); `minutes` above the clamp refused; `minutes` while off refused; **off** stores null; a non-admin owner sees and writes it.
6. Statement pin: on a Living session with no declared group and no system-clock routine, `settingsForm(...)` sends no statement naming `routine_groups` or `user_settings` (wrap the client's `query` as `statementsOf` does in `routineGroups.int.test.ts` ~157).

Run (paths first, never `-u`, never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/sessions/settingsForm.routineGroups.int.test.ts src/lib/server/sessions/settingsForm.int.test.ts src/lib/server/sessions/settingsForm.turnOrderGroups.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1e-w1-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — errors in files another worker owns (`routines/*`) may appear while they work; report them, do not touch them.

## Stop and ask (in your report, stop that part) when
A name not given here is needed; a file outside Files owned must change; the door refuses a write this brief says is fine; anything would add a statement to a session with no declared group.

## Report (return as your final message)
Changed files; tests run with counts and log paths; tsc output; every label and sentence a person reads that you added; any rule you broke; Noticed, not done.
