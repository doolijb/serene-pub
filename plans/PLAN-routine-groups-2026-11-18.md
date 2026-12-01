# Routine groups (2.6) and Keep running while nobody is playing (2.8) — lane plan, 2026-11-18

Status: **GO (owner 2026-11-18, fifth answers: RN1 "Yes: that shape and those names"; RN2 Keep running starts OFF; RN3 the first routine's settings win with a routine-log line; RN4 Run now runs that routine alone).** §6 point 1 is therefore OFF by default, not the recommendation printed there; point 4 by the lead as recommended. Originally a draft from a read-only planning pass. Facts: `INVENTORY-routine-groups-2026-11-17.md` (stale in two places: a routine's `when` IS enforced, `routines/evaluate.ts` 256–271; `evaluate.test.ts` line numbers moved).

## RG1 as it fits the code
Owner 2026-11-18: "Presets can declare groups, genre has a default preset." Registrations are declared on `GenreDecl.defaults.registrations` (`sdk/src/genres.ts` 1305–1308); a preset is one set of changes on those defaults (`core-catalog/src/seed/presets.ts` 28–35: "A preset that changes nothing IS the genre's defaults"). So: the genre's groups live in the genre's defaults, which the default preset presents unchanged; any preset may declare further groups, change a group's settings, and place routines. Additive.

## 1. Target shape
**(a) Declaration.** `routineGroup(cadence, { key, label?, when?, allowStacking?, caps?, run? })`; `register(group, pipeline, opts)` accepts it as a fourth trigger input. The `RegistrationDecl` keeps `trigger: { family: 'routine', cadence }` copied from the group and gains `group?: string`. `triggerKeyOf` / `registrationKeyOf` untouched: every stored routine key stays. `GenreDefaults` and `PresetRegistrationChanges` gain `groups?`; `RegistrationChange` gains `group?` and a group-change list. A routine keeps `order`, `mode`, `values`, `minAge`, `label`; inside a declared group `when`, `allowStacking`, `caps` on the routine are refused at the door. `register(cadence, pipeline, opts)` stays valid as an implicit group of one (group key = registration key). One published behaviour changes: the door's `registration caps` warning ("caps apply to routines on the system clock", `registrations.ts` ~693) goes (RG2).

**(b) Stored state.** Declared groups: new table `routine_groups`, scoped genre / preset / session like `registrations`; members carry `registrations.group_key`. One cadence counter per (session, group): `routine_groups.state` on the session-scope row; an implicit group keeps `registrations.state`. Run count per group: `sessions.routine_group_runs` (jsonb map), reset in the UPDATE `noteInteraction` already makes; the pause map in `interaction.ts` re-keyed to the group key. `sessions.routine_runs_since_interaction` stops being written (no fold needed: R21, `evaluate.ts` 234; `interaction.ts` 54–67).

**(c) Sequence vs side by side.** The queue's unit becomes a group firing (group key + members in `order`, then key). Stacking compares group keys; the drain still runs one firing at a time behind `sessionBusyForRoutines`. Sequential: members one after another through `runRoutineFiring`. Side by side: all members start at once, the drain awaits all. Write order: the SDK executor's `WriteGate` / `parallelInOrder` (`sdk/src/executor.ts` 2302–2342) already make a write-class outlet wait for everything declared before it; add `RunOptions.writeAfter` seeding the root `runLevel` gate (2652); core passes each member the earlier members' "finished or parked" promises through `runSpec` (`runtime/runTurn.ts:1116`). Limits to document: reads are not ordered (a routine that reads an earlier member's writes needs Sequential); a detached child run escapes the gate (scene summaries outlet, per INTEGRATING §1i; not traced); a member parked at review releases the gate.

**(d) Idle running.** One session setting `sessions.idle_run_minutes`: null = up to the limit (today), 0 = off, n = at most n minutes; a new layer in `capsOf`: min(system, owner's user setting, session, group). Shown in the Routines card only when an effective group is on the system clock. Governs every firing whose chain began at a system tick. An off or paused group says why in the routine log.

## 2. Names proposed (none ruled; ★ = new published SDK name)
**routine group** (never bare *group*; retired, NOMENCLATURE 1548): ★ `routineGroup()`, ★ `RoutineGroupDecl`, ★ `RoutineGroupChange`, ★ `effectiveRoutineGroups()`, ★ `RegistrationDecl.group`, ★ `RoutineFiring.group`, ★ `run: 'sequential' | 'parallel'` (reusing `ClauseMode`; UI **Run its routines**: *One after another* / *Side by side*), ★ `RunOptions.writeAfter`. `caps` / `RoutineCaps` kept; prose and UI say **run limit**. Stored: `routine_groups` (with `run`), `registrations.group_key`, `sessions.routine_group_runs`, `sessions.idle_run_minutes`. Setting: **Keep running while nobody is playing**, *for at most ‹time›*.

## 3. Lanes, in order (SDK lanes one at a time)
- **rg-1a SDK declaration, merge, door, write seam** (sdk:build). SDK: `sdk/src/registrations.ts`, `genres.ts`, `announce.ts`, `descriptors.ts`, `executor.ts`, `index.ts`; `sdk-tests/registrations.test.ts`, `presetsAsChanges.test.ts`, new `routineGroups.test.ts`, new `writeAfter.test.ts`; `INTEGRATING.md` §1i; `guides/genres-presets-and-routines.md`.
- **rg-1b storage, projection, boot pass.** App: `db/schema.ts` + generated migration; `pipelines/registrations/`: new `groupRows.ts`, `project.ts`, `presetRows.ts`, `sessionRows.ts`, `resolve.ts`, `rows.ts`, `write.ts`; `pipelines/boot/`: new `routineGroupFold.ts`, `bootstrap.ts`. Tests: new `registrations/groupRows.int.test.ts`, `boot/routineGroupFold.int.test.ts` (second boot changes nothing), `registrations/resolve.int.test.ts`.
- **rg-1c group firings, one counter, one limit; sequential only.** `pipelines/routines/evaluate.ts`, `queue.ts`, `run.ts`, `state.ts`, `interaction.ts`, `log.ts`, `tick.ts`; tests `queue.test.ts`, `evaluate.test.ts`, `runtime.test.ts`, `routines.int.test.ts`, new `routineGroups.int.test.ts`.
- **rg-1d side by side.** `pipelines/routines/run.ts`, `pipelines/runtime/runTurn.ts`; new `routines/routineGroups.parallel.int.test.ts` (model calls overlap; two routines writing one lorebook entry land in declared order; the next firing waits for both).
- **rg-1e settings.** `sessions/settingsForm.ts`, `presetEditor.ts`; `sockets/sessionSettings.ts`; `shared/sockets/types.ts`; `sessionForms/SessionSettingsForm.svelte`, `SessionRoutineRow.svelte`, new `SessionRoutineGroupRow.svelte`, `pipelines/workspace/PresetPanel.svelte`, `settingsTabs/RoutineCapsCard.svelte`; `admin/sections/session-presets/IdPage.svelte`, `presetChanges.ts`. A group of one renders exactly as today.
- **rg-1f catalogue and words** (sdk:build). `core-catalog/src/genres/defaults.ts`, `sdk-tests/coreGenreDefaults.test.ts`; `docs/pipelines.md`, `docs/genres.md`, `NOMENCLATURE.md`; `routines/sceneBoundaries.routine.int.test.ts`, `sceneSummaries.routine.int.test.ts`. One sequential group for scenes + scene summaries on `everyNRounds({ n: 2 })` in Story, the Lair and Dungeon Crawler (`defaults.ts` 266–268, 348–350, 417–419); other routines stay groups of one.

**What changes for a player:** scene boundaries and scene summaries always fire on the same round (today a member switched Off stops counting and rejoins out of step); their cadence options, stacking and limits are one control; the run limit counts every group — with the default 12 nothing shipped trips it, but an owner who lowered **Most runs in a row** will see per-message routines (the Lair's notes) pause mid auto-advance, with the cause shown, until the next send.

## 4. Stored data
Migration (generated): the table and three columns, nullable or defaulted, no data rows. Boot pass `routineGroupFold`: the group's session row takes the cadence state of the first member in declared order that has one, only if the group has none; member state cleared; session and admin-preset rows carrying `cadence_options`, `allow_stacking`, `caps` or an R52 `trigger_ref` swap for a grouped member move to the group row. Idempotence test boots twice and compares both tables row for row.

## 5. Tests that must change
`routines/queue.test.ts` 58, 83, 97, 110; `routines/evaluate.test.ts` 126, 132, 143, 195, 201, 212, 247, 256; `routines/runtime.test.ts` 14, 28; `routines/routines.int.test.ts` 278, 352 (251 only if point 3 goes the other way); `sessions/settingsForm.int.test.ts` 196, 465; `sdk-tests/registrations.test.ts` 212, 245.

## 6. Open with the owner
1. Default of Keep running. ★ on, up to the limit (sessions keep behaving as today).
2. A session whose stored rows give the scene pair different cadence options or stacking. ★ the first member's values win, with a routine-log line.
3. Run now on a grouped routine. ★ runs that routine alone, group counter untouched.
4. Placing a genre's routine into a preset's group. ★ `change: [{ of, group }]` with the key unchanged (state and session values survive).

## 7. Rulings that disagree
- 2026-11-15 "sequential/async setting" vs NOMENCLATURE §23 (2026-09-15: *async* retired) and RG3 "Side by side": plan uses `parallel` / *Side by side*.
- RG2 "One counter and one run limit per group" (every kind) vs R11 (NOMENCLATURE 191: "The two limits on system-clock routines"): RG2 supersedes; the row and the door warning change.

## Cold review corrections (2026-11-18) — these rule over the text above

1. **Keep running is OFF unless switched on (RN2), and null means off.** `sessions.idle_run_minutes`: null = off (every existing session after the upgrade, and every new one); n ≥ 1 = on, for at most n minutes. There is no 0. Switching it on stores min(the person's limit, the system limit); `capsOf` (`routines/interaction.ts` 114–131) keeps clamping. Off has its own routine-log sentence (never "no one has played for 0 minutes"). Test: an existing session's system-clock group is paused after the upgrade, with that sentence.
2. **rg-1c owns the runtime half of 2.8:** the session layer in `capsOf`; an origin mark carried on `RoutineFiringEntry` and `fromRoutine` (a chain that began at a system tick vs one that began at a send; today only `ctx.fromRoutine.depth` exists, `evaluate.ts` ~212); the Off sentence. Tests: a tick-started chain is governed at every depth; a send-started chain is not.
3. **Interleaving with the other lanes.** SDK lanes never overlap (`tc-1a`, `sp-1`, `sm-1`, `rg-1a`, `tc-1d`, `tc-1e`, `rg-1f` one at a time). `rg-1b` starts only after every turn-control lane has finished (shared `db/schema.ts`, `registrations/resolve.ts`, `boot/bootstrap.ts`); its migration takes the next free index at generation. `rg-1e` runs after `tc-1g` (the settings form files). `rg-1f` runs after `tc-1d` and `sm-1` (`core-catalog/src/genres/defaults.ts`) and re-checks which genres register scene summaries then.
4. **The boot pass carries out RN3 exactly.** For a declared group, the group takes the first member's effective values field by field (`cadence_options`, `allow_stacking`, `caps`, a `trigger_ref` swap, `when`); where the first member has no row the declaration stands, and a later member's differing values are dropped. One routine-log line per affected session says so. A member's stored `when` is moved or cleared, never left behind. The idempotence test also counts `pipeline_runs` rows (a second boot writes no second line).
5. **Reach of the setting:** the session's owner, in the Routines card, with or without Show advanced controls, and only where an effective group is on the system clock (P3: the owner changes it; to let a world keep moving unattended; without it nothing runs between sends).
6. Citation drift: `GenreDefaults` is at `sdk/src/genres.ts` 1319–1322; `runtime/runTurn.ts:1116` is inside `runSpecOnce` (693), so `writeAfter` travels on `SpecRunRequest`.

## After the rg-1a cold review (2026-11-20)
- `src/lib/server/pipelines/registrations/door.ts` belongs to **rg-1b**: it calls the SDK's new group-wide findings function (rg-1a adds it; `registrationFindings` stays per registration) in its whole-list pass and admits its laws.
- A routine placed into a group by a preset change keeps its own trigger and key; the group's cadence governs when it fires (lead's reading; ★ for the owner).
- rg-1a brief: `plans/briefs/BRIEF-rg-1a.md`.

## After rg-1b (2026-11-20)
- **rg-1f may not start until the routine log reads the fold's line as a note** (owner: RGN3, the third kind in the published `RoutineLogEntryV1.kind`). Today the kind `remarked` has a writer (`routines/run.ts`, `boot/routineGroupFold.ts`) and no reader: such a line reads as "failed". No pub can fold before rg-1f declares a group.
- rg-1c: `routine_groups.state` through `groupRows.ts`; a cache for `sessionRoutineGroups` before any hot path; writers for `sessions.routine_group_runs` and `idle_run_minutes`; the reader of the note kind once RGN3 is answered.
- rg-1e: the door judges preset and session scopes against their effective groups (only the boot refit passes groups today).
- rg-1e also owns: **an administrator's change to a shipped preset's declared group.** Today one row per (scope, key) and the SDK lets a preset's `groups` declaration replace the group after `changeGroups`, so an admin change at that preset cannot win. Until rg-1e the fold leaves such a preset alone (the admin member row keeps its values; nothing is lost). Design in rg-1e: where the admin's change is stored and that it layers after the preset's declaration (the app may pass it with the session changes to `effectiveRoutineGroups`' third parameter; no SDK change needed if so).

## After the rg-1c cold review (2026-11-20)
- **Keep running (2.8), all of it, moves to rg-1e** (the `capsOf` session layer, the origin mark on `RoutineFiringEntry` / `fromRoutine` / `RoutineRunFact`, the Off sentence, the control): enforcing Off before the control exists would stop plugin and pub-made system-clock routines with no way back. No shipped setup registers a system-clock routine. Off is its own check before `capsOf` (`lower()` reads null as no limit); a child run that outlives its routine run reads as send-started (`routineRunOf`): state the limit in the docs.
- **The run limit's reach is with the owner (RGN4).** Today only system-clock firings are counted, one count per session. §3's "what changes for a player" said "with the default 12 nothing shipped trips it": false for an every-turn routine under a full auto-advance chain (13 firings). rg-1c builds per-group counting with today's reach; extending it to send-started firings waits for RGN4.
- A member still carrying `caps` / `allowStacking` / `when` inside a declared group: the first member in declared order that carries the field gives the group's value (RN3 at runtime), until rg-1e.

## After rg-1d cold review (2026-11-20)

- **A limit the plan did not state: state changes are not ordered side by side.** The SDK's write gate orders write-class outlets only; a routine that applies state itself (a reckoning's Apply / Propose, `core:task/set-state@1`) writes through a task, outside the gate. rg-1d builds the guarantee for outlets, documents the limit, and the question whether state should be ordered (an SDK change: a task declares a write effect) is with the owner as RGN5.
- Model calls overlap only where the LLM lane for the host is wider than 1 (a local server's default is 1): Side by side gives no speed-up on a default local install, and the docs say so.
- Stop stays per run, as in a sequential group; no firing-wide Stop is built (nobody ruled one).
- rg-1c scope review: Run now on a member follows the group's Allow stacking (★4 in `REPORT-rg-1c`).

## Rulings 2026-11-20 (owner, rulings page; quoted)

- **RGN1** — the extra published SDK names: "Use them as written".
- **RGN2** — a preset's group with a genre's key replaces it whole; a preset may change a group's cadence, limits and order; a placed routine keeps its id, a group cannot be removed by a preset: "All three as built". Unblocks rg-1e.
- **RGN3** — "Add a third kind to the published shape, named as proposed, and use the sentence as written" (`remarked`). Unblocks rg-1f.
- **RGN4** — "Count only routines on the system clock, as today, but per group". As rg-1c built it; nothing to change.
- **RGN5** — "Keep it as a stated limit: two routines that both change state belong in a group that runs one after another". No SDK change; INTEGRATING §1i, the docs and the group's setting say it; the door may later warn (catalogue lane).
