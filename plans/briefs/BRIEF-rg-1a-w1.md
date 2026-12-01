# BRIEF rg-1a-w1 — routine groups in the SDK: declaration, merge, door, preset authoring, docs — 2026-11-20

Worker for lane rg-1a (supervisor: rg-1a). You type; the supervisor decided the shape below. Where this brief does not say, choose the smallest change that fits the existing code's patterns and name the choice in your report. Anything that needs a name, field, finding or sentence not given here: stop that part and report it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Add **routine groups** to the SDK (repo `/home/jody/github/serene-pub-sdk`): a genre's defaults and a preset may declare groups of routines that share one cadence, one `when`, one stacking switch and one run limit. Nothing automatic: a registration with no group, and every genre that declares no group, behaves and serialises exactly as today. Core's catalogue and genres are NOT changed (another lane does that).

## Files owned (the only files you may edit)

- `/home/jody/github/serene-pub-sdk/sdk/src/registrations.ts`
- `/home/jody/github/serene-pub-sdk/sdk/src/genres.ts`
- `/home/jody/github/serene-pub-sdk/sdk/src/announce.ts`
- `/home/jody/github/serene-pub-sdk/sdk/src/index.ts` (only if an export is missing; `export * from './registrations.js'` already exports that module)
- `/home/jody/github/serene-pub-sdk/sdk-tests/registrations.test.ts`
- `/home/jody/github/serene-pub-sdk/sdk-tests/presetsAsChanges.test.ts`
- new `/home/jody/github/serene-pub-sdk/sdk-tests/routineGroups.test.ts`
- `/home/jody/github/serene-pub-sdk/INTEGRATING.md` — §1i only, one new bullet (see Docs)
- `/home/jody/github/serene-pub-sdk/guides/genres-presets-and-routines.md`
- `/home/jody/github/serene-pub/NOMENCLATURE.md` — rows in §4 "Registrations, routines and cadences" (lines ~176–211) and one §25 bullet at the end of the file

Another worker edits `sdk/src/executor.ts`, `sdk-tests/writeAfter.test.ts` and adds a `writeAfter` bullet to INTEGRATING §1i at the same time. Never touch those two files; in INTEGRATING use only the anchor given below.

## Files readable

Anything. Start with: `sdk/src/registrations.ts` (whole), `sdk/src/genres.ts` 262–290 and 1355–1440, `sdk/src/announce.ts` 365–392, 555–680, 940–980, `sdk/src/cadences.ts` (`isCadenceRef`, `cadenceOptionFindings`, `cadenceClock`), `sdk/src/clauses.ts` (`ClauseMode`, `CLAUSE_MODES`), `sdk-tests/registrations.test.ts`, `sdk-tests/presetsAsChanges.test.ts`, `sdk-tests/coreGenreDefaults.test.ts` 1–60 (how core's genres are imported), `sdk-tests/surface.test.ts` header, INTEGRATING.md 1355–1462, NOMENCLATURE.md §1 (29–64), §24 (1759–1770), rows 182–211, the end of the file (§25 bullets ~4490–4502).

## Out of scope (never build)

- `sdk/src/executor.ts`, `writeAfter` (the other worker's).
- `sdk/src/declarations.ts`, `cli/`, `conformance/`, `core-catalog/` — even though a package build (`registrationDeclarationFindings`) and C37 do not call the new door yet: write it under "Noticed".
- A preset **dropping** a group; a session row type for groups beyond what is below; making `register(cadence, …, { group })` work; any app source file.
- No `@2` version bumps. No renames or removals of published names.

## Rulings and rules you depend on (quoted)

- Owner RG1 (2026-11-18): "Presets can declare groups, genre has a default preset."
- Owner RN1 (2026-11-18): "Yes: that shape and those names" — the plan's names: `routineGroup()`, `RoutineGroupDecl`, `RoutineGroupChange`, `effectiveRoutineGroups()`, `RegistrationDecl.group`, `run: 'sequential' | 'parallel'` (reusing `ClauseMode`). `caps` / `RoutineCaps` kept; prose and UI say **run limit**.
- Owner RG2: "One counter and one run limit per group" (supersedes R11; the door's `registration caps` warning goes).
- Owner RG3: "Side by side" — the stored word is `parallel`; *async* is a retired word, never use it.
- P1: nothing automatic — a registration with no group behaves exactly as today.
- CLAUDE.md: "It is a **session**, never a *chat*." Comments state the rule, never the history: never write "no longer", "used to", "previously", "now" (a conformance ratchet counts them). No other product's name in any file.
- NOMENCLATURE R3: "Qualify, never abbreviate to the bare noun" — always **routine group**, never bare *group* in prose, docs or sentences (bare *group* is a retired word, NOMENCLATURE ~1574). The field names `group` / `groups` are fine (they sit on a registration / defaults).
- NOMENCLATURE §24: "When you add or rename a term, record it in §25 Change ledger in the same change." Each row states (P6 charter) purpose, why it exists, what it owns and what it does not (and who does).
- Surface (`sdk-tests/surface.test.ts`): every export carries exactly one of `@public` / `@experimental` / `@internal` — tag every new export `@experimental` (or `@internal`). `GenreDecl` is `@public`: its `defaults` type must stay written inline, naming no SDK type, so the leaks golden does not grow. **If `sdk-tests/goldens/surface-public.json` or `surface-public-leaks.json` would have to change, stop and report; never run `SURFACE_UPDATE`.**

## The shape to build (supervisor's decisions; follow exactly)

### registrations.ts

1. `RoutineGroupDecl` (`@experimental`, 🚧):
   ```ts
   export interface RoutineGroupDecl {
   	readonly key: string            // author-chosen slug: /^[a-z0-9]+(?:-[a-z0-9]+)*$/
   	readonly cadence: CadenceRef     // when the routine group fires
   	readonly label?: I18n
   	readonly when?: ConditionDecl    // over the session's published values; no event to read
   	readonly allowStacking?: boolean // default false
   	readonly caps?: RoutineCaps      // the routine group's run limit
   	readonly run?: ClauseMode        // 'sequential' (default) | 'parallel' — UI "Run its routines": One after another / Side by side
   }
   ```
2. `routineGroup(cadence: CadenceRef, opts: { key: string; label?; when?; allowStacking?; caps?; run? }): RoutineGroupDecl` — throws (like `register()` does) when `cadence` is not a cadence (`isCadenceRef`), when `opts` is not an object, when an option key is unknown (list the allowed ones), when `key` is missing or not a slug. Returns a frozen object `{ key, cadence, …stated options }` (omit undefined options). It judges nothing else: values are the door's.
3. A private (not exported) shape test `isRoutineGroupShaped(v)`: object, `typeof key === 'string'`, `isCadenceRef(v.cadence)`.
4. `TriggerInput` gains `RoutineGroupDecl`. `triggerOf` checks for a routine group **before** the cadence and `family` checks and returns `{ trigger: { family: 'routine', cadence: group.cadence }, group: group.key }` (add `group?: string` to its return type). `registrationKeyOf` keeps reading `.trigger` only — a routine registered on a routine group gets exactly the key `register(group.cadence, pipeline)` gets. `triggerKeyOf` and `registrationKeyOf` bodies are not changed.
5. `RegistrationDecl` gains, after `default`:
   `readonly group?: string` — 🚧 the routine group this routine belongs to (its key). Set by `register(routineGroup(…), …)` or a preset's `change: [{ of, group }]`. Absent: the routine is a routine group of its own (the host's reading); the SDK never adds `group` to such a declaration.
6. `RegistrationOptions = Omit<RegistrationDecl, 'key' | 'trigger' | 'pipeline' | 'group'>`. `OPTION_KEYS` unchanged (no `group` option).
7. `register()`: when `triggerOf` returned a `group`, the frozen declaration is `{ key, trigger, pipeline, group, …options }` (group right after pipeline); otherwise byte-identical output to today (no `group` key at all). Update its doc comment (one sentence: a routine group as the trigger makes the routine a member).
8. `RoutineCaps` doc and the `caps` doc on `RegistrationDecl`: replace "for routines on the system clock" with the RG2 reading: the run limit counts a routine group's runs (a routine with no routine group is one of its own); valid on any cadence.
9. **Remove** the `registration caps` warning block in `registrationFindings` ("caps apply to routines on the system clock, and this one is not", ~730–737). Keep the whole-number and above-the-system's checks. Fix the door's doc comment bullet "caps on the system clock and within the system's (R11)" to "caps within the system's (RG2)". `registrationFindings`' signature and every other finding are unchanged. It does not look at `group`.
10. **The routine group door** — new exported function (★ name for the owner):
    ```ts
    export function routineGroupFindings(
    	decls: readonly RegistrationDecl[],
    	groups: readonly RoutineGroupDecl[] | null | undefined,
    	ctx: RegistrationContext = {},
    ): Finding[]
    ```
    Returns `[]` when `groups` is `null`/`undefined` ("a check the context cannot support is skipped"). An empty list still judges the registrations. Uses the module's `err` / `warn` and `layer` suffix exactly like `registrationFindings` (`const layer = ctx.layer ? \` in ${ctx.layer}\` : ''`). Findings, with these laws and sentences (use them verbatim; `g` is the routine group's key, `at` is `registration '<key>'${layer}`, `gat` is `routine group '<key or #n>'${layer}`):
    - law `routine group`, error — not a routine group (not an object, no string key, cadence not a cadence): `${gat} is not a routine group` / fix `make it with routineGroup(cadence, { key })`. Skip its other checks.
    - law `routine group`, error — key not a slug: `${gat}: the key is lowercase letters, digits and dashes` / fix `name it like 'scenes' or 'world-turns'`.
    - law `cadence options`, error — each `cadenceOptionFindings(group.cadence, \`${gat} cadence\`)` sentence, fix as in `registrationFindings`.
    - law `cadence clock`, error — `ctx.storyClock === false` and the cadence is on the story clock: `${gat}: needs a story clock, and the session has none` / same fix as the registration one.
    - law `routine group`, error — `run` not `sequential`/`parallel`: `${gat}: run is 'sequential' or 'parallel'` / fix `leave it out to run its routines one after another`.
    - law `routine group`, error — `allowStacking` not boolean: `${gat}: allowStacking is true or false` / fix `leave it out for the default (off)`.
    - law `registration caps`, errors — the same two caps checks as `registrationFindings` (whole number ≥ 1; above the system's), with `gat` in place of `at`. Factor the caps checks into one private helper both functions call, so the sentences cannot drift.
    - law `registration when`, error — `conditionFindings(group.when, \`${gat} when\`)`, same fix; and the warning when its `when` reads `event.…`: `${gat}: a routine group's \`when\` has no event to read — 'event.…' is the payload of the event an event registration answers` / fix `read a published value instead`.
    - law `registration label`, error — `i18nFindings(group.label, \`${gat} label\`)`, same fix.
    - law `routine group duplicate`, error — two or more routine groups with one key: `${n} routine groups${layer} have the key '${g}' — one key names one routine group` / fix `rename one: routineGroup(cadence, { key })`. Once per key.
    - law `routine group member`, error — a registration with `group` that is not on a routine: `${at}: 'group' is a routine's — this registration is on an event` (or `an action`) / fix `drop 'group'`.
    - law `routine group unknown`, error — a routine's `group` names no routine group in `groups`: `${at} is in routine group '${g}', which is not declared${layer}` / fix `declare it — routineGroup(cadence, { key: '${g}' }) — or register the routine on a cadence of its own`.
    - law `routine group member`, error, one per field present on a member of a declared routine group:
      - `when`: `${at}: 'when' belongs to its routine group '${g}' — a member runs whenever its routine group fires` / fix `state it on the routine group: routineGroup(cadence, { key, when })`
      - `allowStacking`: `${at}: 'allowStacking' belongs to its routine group '${g}' — the routine group's firing is what waits or stacks` / fix `state it on the routine group: routineGroup(cadence, { key, allowStacking })`
      - `caps`: `${at}: 'caps' belongs to its routine group '${g}' — one run limit counts the whole routine group` / fix `state it on the routine group: routineGroup(cadence, { key, caps })`
    - law `routine group empty`, **warning** — a declared routine group no registration in `decls` names: `routine group '${g}'${layer} has no routine — it fires nothing` / fix `register a routine on it — register(group, pipeline) — or leave it out`.
    - No finding for a member whose own trigger's cadence differs from its routine group's (a routine placed into a routine group by a preset keeps its own trigger; the routine group's cadence governs when it fires).
    Doc comment: what it judges, that `registrationFindings` stays per registration and this is the whole-list check a host calls beside it, and that a host passes the effective routine groups (`effectiveRoutineGroups`) with the effective registrations.
11. **Merge.**
    - `RegistrationChange` gains `readonly group?: string` (places the routine into a routine group; its key, trigger and state are unchanged). Add `'group'` to `CHANGE_KEYS` so `applyChange` copies it.
    - `RoutineGroupChange` (`@experimental`, 🚧): `{ readonly key: string; readonly cadence?: CadenceRef; readonly label?: I18n; readonly when?: ConditionDecl; readonly allowStacking?: boolean; readonly caps?: RoutineCaps; readonly run?: ClauseMode }` — a change to one routine group, named by its key; each stated field replaces the earlier layer's whole (caps included, as `applyChange` does for registrations).
    - `PresetRegistrationChanges` gains `readonly groups?: readonly RoutineGroupDecl[]` (routine groups this preset declares) and `readonly changeGroups?: readonly RoutineGroupChange[]` (★ name for the owner: changes to the genre's routine groups).
    - `effectiveRoutineGroups(genreGroups: readonly RoutineGroupDecl[] | undefined, presetChanges?: PresetRegistrationChanges | null, sessionChanges?: readonly RoutineGroupChange[] | null)` returning `Array<RoutineGroupDecl & { readonly origin: 'genre' | 'preset' | (string & {}); readonly changedBy?: readonly string[] }>` (inline type; no new type name). Same layering as `effectiveRegistrations`: genre groups by key (first of two alike in a layer wins); then the preset's `changeGroups` applied to groups present (unknown keys ignored), then the preset's `groups` set by key (first alike wins; replaces a genre group of that key, origin `preset`); then `sessionChanges` applied to groups present (`changedBy` `'session'`). Sorted by key. Pure; refuses nothing (the door judges).
    - `effectiveRegistrations` is not changed in code beyond what `CHANGE_KEYS` gives; extend its doc comment by one sentence: a routine in a routine group carries `group` (from its declaration, or a layer's change), and nothing else about it changes; its routine group's cadence, `when`, stacking and run limit are read from `effectiveRoutineGroups`.

### genres.ts

- `GenreDecl.defaults` (inline, `@public` interface): add `readonly groups?: readonly { readonly key: string; readonly cadence: { readonly id: string } }[]` between `registrations` and `settings`, and one doc sentence (routine groups the genre's routines share; read typed with `genreDefaultsOf`).
- `GenreDefaults` gains `readonly groups?: readonly RoutineGroupDecl[]` (doc: the genre's routine groups; its default preset presents them unchanged, RG1).
- `genreDefaultsShapeFindings`: admit `groups` — when present it must be a list whose items are routine-group-shaped (`{ key: string, cadence: { id: string } }`): `${at}.groups: a list of routine groups — routineGroup(cadence, { key })`, `${at}.groups[${i}]: not a routine group — make each with routineGroup(cadence, { key })`. Update the two existing sentences that list the parts: `{ registrations: [ … ], groups?, settings? }` and `registrations, groups and settings`.
- `freezeGenreDefaults`: carry `groups: Object.freeze([...d.groups])` only when `d.groups` has at least one item; **absent** otherwise, so every existing genre freezes, compares and hashes byte-identically.

### announce.ts (preset authoring)

- `PresetInput` gains `groups?: readonly RoutineGroupDecl[]` and `changeGroups?: ReadonlyArray<{ of: RoutineGroupDecl } & Partial<Pick<RoutineGroupDecl, 'cadence' | 'label' | 'when' | 'allowStacking' | 'caps' | 'run'>>>`, each with a 🚧 doc line.
- The `change` entry type gains `group?: RoutineGroupDecl` (the routine group object; stored as its key). Add `'group'` to `PRESET_CHANGE_KEYS`; in `presetRegistrationsOf`, a `group` that is not routine-group-shaped throws `${at}.group is not a routine group — pass routineGroup(…)`; the stored change carries `group: <that routine group's key>`.
- `presetRegistrationsOf`: the early `return undefined` also requires `groups` and `changeGroups` to be absent (a preset that only declares or changes routine groups is kept). Read `groups` (each routine-group-shaped, else throw `${where}.groups[${i}] is not a routine group — make it with routineGroup(cadence, { key })`; a non-list throws `${where}.groups is a list of routine groups`) and `changeGroups` (each `{ of: routine group, …fields }`, fields only from `cadence, label, when, allowStacking, caps, run`, else throw like the `change` reader; stored as `RoutineGroupChange` with `key: of.key`). Store both on the frozen result only when non-empty.
- `presetLevelFindings` gains an optional third parameter `genreGroups?: readonly RoutineGroupDecl[]`. Only when it is given: each `changeGroups` key that neither `genreGroups` nor the preset's own `groups` declares adds `${where} changes routine group '${key}', which its genre's defaults do not declare — a preset changes the genre's defaults, never another preset's changes (R2)`. When it is not given the check is skipped (today's callers are unaffected).

### Tests

- `registrations.test.ts`: the caps test (~245–270) — change the last assertion so a story-clock routine with caps gives **no** `registration caps` finding (rename the test: caps are whole numbers within the system's, on any cadence). Nothing else in this file changes unless a new assertion belongs there.
- `presetsAsChanges.test.ts`: add cases — a preset that only declares routine groups keeps them (`registrations.groups`); `changeGroups` stored by key; `change: [{ of, group }]` stored as the key; a bad routine group throws with the sentence; `presetLevelFindings` with and without `genreGroups`.
- new `routineGroups.test.ts` (`node:test`, `assert/strict`, imports from `@serene-pub/sdk` like the others; core genres from `@serene-pub/core-catalog` like `coreGenreDefaults.test.ts`):
  1. `routineGroup()` shape and its throws; `register(group, p, opts)` = `register(group.cadence, p, opts)` plus `group`, same key; `register(cadence, p, opts)` has no `group` property (`'group' in decl === false`).
  2. Keys byte-identical: for each of core's five genres (`coreGenres()`), every default registration's `key === registrationKeyOf(trigger, pipeline)`, none carries `group`, and `genreDefaultsOf(g)` has no `groups` property; re-declaring a test genre with `withGenreDefaults` and no groups gives a `defaults` with no `groups` key (and `JSON.stringify` equal to one declared before the field existed — i.e. `{ registrations, settings? }` only).
  3. Every door finding above: one test each for the error cases, the empty warning (law `routine group empty`, severity `warning`), the `null`/`undefined` skip, and that `registrationFindings([member])` of a grouped member gives none of the new laws.
  4. `effectiveRoutineGroups`: genre only; preset `changeGroups` (fields replaced, `changedBy: ['preset']`); preset `groups` replacing a genre key; session changes; unknown keys ignored; sorted by key.
  5. `effectiveRegistrations` with a preset `change: [{ key, group }]`: the routine carries `group`, its `key` and `trigger` unchanged.

### Docs

- **INTEGRATING §1i**: insert ONE new bullet immediately **before** the line that starts `- **Conformance.** C35` (use that line as your Edit anchor). Title `- 🚧 **Routine groups (2026-11-20).**` Say, in the section's dense style: `routineGroup(cadence, { key, label?, when?, allowStacking?, caps?, run? })` and `register(group, pipeline, opts)` (the member keeps `order`, `mode`, `values`, `minAge`, `label`; its trigger is the routine group's cadence and its key is the one the cadence alone derives, so every stored key stays); `GenreDefaults.groups`, a preset's `groups` / `changeGroups` / `change: [{ of, group }]`; `effectiveRoutineGroups(genreGroups, presetChanges, sessionChanges)` beside `effectiveRegistrations`; the host's obligations: call `routineGroupFindings(effective registrations, effective routine groups, ctx)` in its whole-list pass beside `registrationFindings` (which stays per registration), fire a routine group as one unit on the routine group's cadence (a member placed by a preset change keeps its own trigger, and the routine group's cadence governs), keep one cadence counter and one run limit per routine group (RG2), read a routine with no `group` as a routine group of one; an older host that ignores `groups` runs each member as a routine of its own on the trigger it carries. `run: 'parallel'` and write order: one clause pointing to the `writeAfter` bullet (written by the other worker; just say "see `RunOptions.writeAfter` below").
- **The guide** (`guides/genres-presets-and-routines.md`): a short section `### Routine groups` inside `## Routines and cadences` (before `### Weather each day` or after `### Allow stacking`, your choice), with one example: a sequential routine group of the scenes routine and the scene summaries routine on `everyNRounds({ n: 2 })`, in a genre's `withGenreDefaults`, and one line on a preset placing another routine into it with `change: [{ of, group }]`, and one sentence: a routine placed into a routine group fires on the routine group's cadence, whatever cadence it was registered on. Mention that `when`, `allowStacking` and `caps` belong on the routine group, and *Side by side* (`run: 'parallel'`) runs its routines at once with writes still landing in order.
- **NOMENCLATURE.md**:
  - New row after **Allow stacking** (~191): **routine group** 🚧 — `RoutineGroupDecl` made with `routineGroup(cadence, { key, … })`, members by `register(group, …)` or a preset's `change: [{ of, group }]` (`RegistrationDecl.group`), `GenreDefaults.groups`, `PresetRegistrationChanges.groups` / `changeGroups`, `RoutineGroupChange`, `effectiveRoutineGroups`, `routineGroupFindings` (laws `routine group` · `routine group duplicate` · `routine group unknown` · `routine group member` · `routine group empty`), `run` (`ClauseMode`; UI **Run its routines**: *One after another* / *Side by side*), and `RunOptions.writeAfter` (a run's write-class outlets wait for the promises the host gives — how *Side by side* keeps writes in order). Charter: purpose (routines that fire together on one cadence, counted and limited as one — RG1, RG2, RG3), why (scene boundaries and scene summaries fell out of step when one was off), owns (the shared cadence, `when`, stacking, run limit and run order of its members), does not own (a member's `mode`, `values`, `order`, `minAge`, label — the registration's; the counter and storage — the host's; write ordering itself — the executor's `WriteGate`). ⚠ never bare *group* (retired, §23). 🚧 until 0.7.
  - Correct the **cron caps** row (~192): RG2 (owner 2026-11-18, "One counter and one run limit per group") supersedes R11's "two limits on system-clock routines": a routine group's (or a lone routine's) `caps` are valid on any cadence; prose says **run limit**; the door's warning on caps off the system clock is gone. Keep the rest of the row.
  - Add to the **registration** row's field list `group?` (one word, in the `RegistrationDecl { … }` list).
  - §25: one bullet at the very end of the file, in the style of the last bullets: `- **2026-11-20 (lane rg-1a — routine groups in the SDK; owner RG1, RN1, RG2, RG3; no migration, no app change).** *new* 🚧 …` listing every new name above (plus `RoutineCaps` doc and the removed `registration caps` warning), and naming `routineGroupFindings` and `changeGroups` as ★ awaiting the owner.

## Exact-edit rule

New files with the Write tool; changes to existing files with the Edit tool only. Never `sed -i`, `cat >>`, `tee`, `awk`/`perl`/python rewrites, or `prettier --write`. Never pipe prettier output into a file. You may run `npx prettier --check <file>` from `/home/jody/github/serene-pub-sdk/sdk-tests` (the SDK uses tabs, single quotes, no semicolons; match the file you edit).

## Commands you may run

- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. — **You do not build at all in this brief**; the supervisor builds.
- No git command that changes the index or working tree in either repo (no checkout, restore, stash, reset, add, commit). `git diff` / `git status` are fine.
- Targeted tests only, under the shared lock, from the sdk-tests dir (they resolve the SDK from source):
  `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx tsx --test routineGroups.test.ts registrations.test.ts presetsAsChanges.test.ts surface.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1a/w1-<n>.log 2>&1"`
  and the typecheck the same way with `npx tsc --noEmit -p .` (log `w1-tsc-<n>.log`). Never pipe test output into `head`. Do not run the whole suite (the supervisor does). The other worker's in-progress edits to `executor.ts` may briefly break the typecheck; if a tsc error is only in `executor.ts` / `writeAfter.test.ts`, ignore it and say so.

**Baseline (before any edit, full suite): 4961 tests, 5 fail** — `deriveDontSpell.test.ts` ×2 (core-catalog spellings), `guideSnippets.test.ts` (only `guides/extending.md` fences), `surface.test.ts` "every export is tagged" (only `STORY_CREATE_SPEC_ID`, `CREATE_SESSION_PERSONA_DESCRIPTION_MAX`, `CREATE_SESSION_PERSONA_NAME_MAX`), `vocabulary.test.ts` (only `guides/your-first-plugin.md`). Your change must not add a line to any of those lists: your guide example is a plain `ts` fence that `guideSnippets.test.ts` type-checks against the SDK, and `vocabulary.test.ts` reads the guides' words. So also run `guideSnippets.test.ts vocabulary.test.ts` in your targeted run and compare with that baseline.

## Stop and ask (in your report, and stop that part) when

A name, field, law or sentence not given here is needed; a file outside Files owned must change; the surface goldens would change; an existing test outside the three named test files fails because of your change.

## Done means

`routineGroups.test.ts`, `registrations.test.ts`, `presetsAsChanges.test.ts`, `surface.test.ts` green; `tsc --noEmit -p sdk-tests` clean except the other worker's files. Report (under 500 words) to your final message: files changed; tests run with counts and log paths; every new exported name; every finding law and sentence as built; choices you made where the brief was silent; anything you could not do; Noticed, not done.
