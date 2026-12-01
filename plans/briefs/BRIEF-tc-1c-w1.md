# BRIEF tc-1c-w1 — the turn controls stored-data pass (module only) — 2026-11-19

**Edit with the Edit / Write tools only.** No `sed -i`, no `cat >>`, no shell redirects into source files, no scripted rewrites, no `prettier --write`. The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`: this lane is app only.)

Also: never `git checkout` / `restore` / `add`; never `kill -9`. Comments state the rule, never history (the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" in comments). It is a session, never a chat. Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently; never catch a failed statement inside a transaction and continue.

## Goal

Write `src/lib/server/pipelines/boot/turnControlsPass.ts`: a boot pass that rewrites every stored turn-control value still in an old shape into the new shapes, **so that no existing session behaves differently**, and that writes nothing on a second run. Not wired into boot here (another worker does that); a test worker writes `turnControlsPass.int.test.ts` against the API below at the same time, so keep the API exactly.

## Files owned (edit only these)

- `src/lib/server/pipelines/boot/turnControlsPass.ts` (new)
- `src/lib/server/sessions/turnControlsMapping.ts` — two additions only (below); change nothing else in it.
- `src/lib/server/attic/notes.ts` — one optional parameter (below); nothing else.

## Files to read (do not edit)

`src/lib/server/sessions/turnControlsMapping.ts` (the bridge: read all of it), `src/lib/server/pipelines/registrations/resolve.ts` 330–440 (`invalidateRegistrations`, `effectiveRegistrations`, row order) and 542–620 (`oneToRun`, `storedChoiceOf` — the reading you reproduce), `src/lib/server/pipelines/registrations/values.ts` 59–101 (the values bridge you reproduce), `src/lib/server/sessions/autoAdvance.ts` 209–224 (how Auto-advance is read), `src/lib/server/pipelines/entities/sessionGenres.ts` 530–599 (`cascadeFields`, `cascadeSessionFields`), `src/lib/server/sessions/exposure.ts` 100–128 (`genreLayerValues`), `src/lib/server/pipelines/boot/seed.ts` 670–821 (`moveSpeakerRebinds`: its constants and its move rule, which this pass replaces), `src/lib/server/sockets/sessions.create.ts` 1117–1210 (how a preset's swaps map at create), `src/lib/server/pipelines/registrations/rows.ts` (`rowOfChange`, `genreChangeKey`, `baseKeyOf`, `registers`), `presetRows.ts` 33 (`ADMIN_PRESET_ORIGINS`), `src/lib/server/sessions/honorModeRetired.ts` (precedent: a boot pass, plugin presets skipped), `src/lib/server/attic/notes.ts`, `src/lib/server/attic/finish.ts` 179–245 (the attic's turn-order notes: the form to follow).

## The API (exact)

```ts
export interface TurnControlsPassReport {
	/** Sessions whose stored values were rewritten. */
	sessions: number
	/** Administrators' presets rewritten (settings, swaps, or their registration rows). */
	presets: number
	/** Genres whose administrator's genre-scope rows were rewritten. */
	genres: number
	/** Old turn-order rebind rows deleted. */
	rebindsDeleted: number
	/** Old per-event turn-order value rows deleted (after their values were carried). */
	valueRowsDeleted: number
	/** TN3 upgrade notes written. */
	notes: number
	left: {
		/** Sessions left exactly as they were: the new shapes cannot reproduce their reading. Their ids. */
		sessions: number[]
		/** Administrators' presets whose settings or swaps were left in the old shape. Their ids. */
		presets: number[]
		/** Rebind rows naming a task this pass does not know (a plugin's): never touched. */
		pluginRebinds: number
		/** Rows at an old per-event key that register a pipeline (a trigger): never touched. */
		registeringRows: number
	}
	/** `dropped` rows at old per-event turn-order keys, left alone (the new shape cannot say them). */
	oldDropped: number
}
export async function turnControlsPass(db: Db): Promise<TurnControlsPassReport>
/** The upgrade note's sentence for a Story session that played an administrator's Scripted turn order (★, one line to change). */
export const SCRIPTED_SESSION_NOTE: (sessionName: string) => string
/** The logbook event this pass's notes carry (★). */
export const TURN_CONTROLS_NOTE_EVENT = "upgrade:0.6.0-pr-8"
```

`SCRIPTED_SESSION_NOTE` text (★, provisional, keep exactly):
`` (name) => `The session "${name}" took turns by an administrator's script on the Scripted turn order; Scripted is not a turn order option, so the session takes turns in order (Round robin) and the script does not run.` ``

## The rule that governs everything (lead's correction 3, verbatim)

> "The target is the bridge's reading, taken before any write. For each session: first compute, through today's bridge over the cascaded shape, the turn order it runs (`turnOrderOfOldShape`) and its Auto-advance reading (`autoAdvanceOf` with `manual`), then write whatever stored values reproduce that reading under the new reader, then delete the old rows. Never map field by field. … only an own **boolean** beats Manual today; an own old string does not … a locked `true` at preset or genre level + Manual (if the new shapes cannot reproduce "off under a lock above", stop that case and report it — do not pick a winner); speaker and retired-spec rows the bridge never reads (`seed.ts` 717–719 leaves them on single-option genres): **delete them and write no behaviour**, since they have no effect today."

"Stop that case" in code: **leave that session exactly as it is** (no write at all), and list its id in `left.sessions`. The bridge's readers stay in place after this pass (the supervisor decides their removal separately), so a session left untouched keeps reading as it did.

Plugin rows (correction 1, verbatim): "the pass **skips rows with `owner_plugin_id` set**" — a preset with `owner_plugin_id` set is never read or written by the pass, nor are its registration rows. "A rebind naming a task this pass does not know (a plugin's) is left exactly as it is and counted in the report line (never deleted)."

Values (correction 2, verbatim): "The values bridge (`registrations/values.ts` 86–99, `turnControlsMapping.ts` 118–119) reads the genre, preset and session layers and copies `pool`, `mentioned`, `voices`, `unprompted`, `history`, renaming `decide.model.advise` → `advise`. Preset and session values **replace** the layer only when no row exists at the option's key; genre values are **merged**. The pass reproduces exactly that, per layer, then drops the old-key value rows. **`dropped` rows at old per-event keys are left alone**."

## Design (build exactly this; ask the supervisor in your report if something cannot be built as written)

### Constants and helpers

- `ASK = eventIdOf(CORE_EVENTS.turnOrderAsked)`; handles = `TURN_ORDER_BY_GENRE` (core-catalog; `{ genre: { id }, spec, options: [{ spec, strategy }] }`). An option's key: `registrationKeyOf({ family: "event", event: ASK }, o.spec)`. A handle's old-key suffix: exactly as `oldTurnOrderValues` computes it (`registrationKeyOf({ family: "event", event: "core:event/x@1" }, handle.spec).replace(/^[^→]*/, "")`). An **old key** of a handle: ends with that suffix, is not the ask's key for `handle.spec`, contains no `#`. A **genre change key** is stored with the `admin:` prefix (`genreChangeKey` / `baseKeyOf`).
- Move `SPEAKER_REBIND_SPECS` and `RETIRED_TURN_ORDER_SPECS` (seed.ts 680–687) into this module as module constants (copy them; the wiring worker deletes them from seed.ts).
- **Known rebind tasks** (bare id, `@n` stripped like the bridge's `bare`): `core:task/turn-round-robin`, `turn-user-split`, `turn-random`, `turn-narrator`, `turn-manual`, `turn-none`, `turn-scripted` (all `core:task/…`), plus every handle option's bare strategy. Anything else is a plugin's.
- Equality of two readings `{ option, drops, on, runs }`: `option`, `drops` and `on` equal, and `runs` equal **when `on` is true** (while off nothing fires, and the form replaces an old string on the first switch-on, so the extent while off is not behaviour). Name this rule in a comment.

### Additions to `turnControlsMapping.ts` (pure; beside `autoAdvanceOf`)

1. `export` the existing `OLD_TURN_MODE_FIELD` (add `export`, nothing else).
2. A new pure function (★ name):
```ts
/**
 * A stored layer's Auto-advance in the old shape written in the new one, through `autoAdvanceOf`: `autoAdvance`
 * `off` · `next` · `round` (a plain value, or a preset's `{ value, lock?, askAtStart? }`) becomes the switch, and
 * `next` / `round` also becomes `autoAdvanceRuns` at the same layer, locked when the switch was. Where the genre
 * pins its extent (`runsDeclared` false), the extent is not written, and an old extent that differs from the
 * pinned one (`pinnedRuns`) cannot be said: null. Null too when the record holds no old string. Never mutates.
 */
export function autoAdvanceInNewShape(
	record: Readonly<Record<string, unknown>>,
	opts: { runsDeclared: boolean; pinnedRuns?: unknown }
): Record<string, unknown> | null
```
Rules: read `raw = record.autoAdvance`; a wrapper is a plain object with `value`. `v` = the wrapper's value or `raw`; not one of the three strings → null. `s = autoAdvanceOf(v, undefined)`. If `s.on` and `!opts.runsDeclared` and `opts.pinnedRuns !== s.runs` → null. Output = a copy of `record` with `autoAdvance` = the switch value, written canonically: `{ value, lock: true }` / `{ value, askAtStart: true }` / both when the old wrapper had them (only `true` counts), else the plain value. When `s.on` and `opts.runsDeclared`: `autoAdvanceRuns` = `s.runs`, as `{ value, lock: true }` when the old wrapper was locked, else plain (an old string's extent overrides any `autoAdvanceRuns` already there: that is how `autoAdvanceOf` reads it). `off` writes no `autoAdvanceRuns` and leaves an existing one alone.

### `attic/notes.ts`

`writeUpgradeNotes(db, notes, event: string = UPGRADE_NOTE_EVENT)` — the third parameter is used for `event:` instead of the constant. No other change, no new export.

### Reads (fixed when nothing is old: exactly these four statements)

R1 sessions in an old genre-field shape: `id, name, genreId, presetId, genreFields, turnOrderOption` where `jsonb_typeof(genre_fields::jsonb -> 'autoAdvance') = 'string' or (genre_fields::jsonb -> 'turnMode') is not null`.
R2 session-scope rebinds: `pipeline_node_rebinds` ⋈ `pipeline_specs` (slug), `scope_kind = 'session'`, and (slug in the handles' `spec`s and `node_key in OLD_STRATEGY_NODES`) or (`node_key = 'speaker'` and slug in `SPEAKER_REBIND_SPECS`) or (`node_key = 'strategy'` and slug in `RETIRED_TURN_ORDER_SPECS`); select `id, scopeId, nodeKey, slug, definitionId`, order by id.
R3 registration rows at old keys: `key like '%' || <suffix>` for any handle (an `or` of `like`s), excluding the ask's key prefix (`key not like <ask trigger key>→%`); all columns; order by id. Split in JS: drop rows with `#`; count `dropped` rows into `oldDropped`; keep non-dropped rows at session scope (any origin), preset scope (origin in `ADMIN_PRESET_ORIGINS`, preset not plugin-owned — known after R4/R5), genre scope (origin `admin`).
R4 administrators' presets with an old shape: `id, genreId, settings, defaults` from `session_presets` where `owner_plugin_id is null` and (`jsonb_typeof(settings::jsonb -> 'autoAdvance') = 'string'` or `jsonb_typeof(settings::jsonb -> 'autoAdvance' -> 'value') = 'string'` or `(settings::jsonb -> 'turnMode') is not null` or `(defaults::jsonb -> 'swaps') is not null`). Keep in JS only presets with something to do: an old `autoAdvance` string, a `turnMode` key, or a turn-order swap (an entry of `storedSwapsOf(defaults.swaps)` whose `spec` is the preset genre's `handle.spec` and whose `node` is in `OLD_STRATEGY_NODES` — the create path's test).
Nothing old → return the zero report after these four statements.

Then, only when something is old: the session rows not yet loaded (the sessions of R2 and R3 rows, and every session whose `preset_id` is a preset R4 kept); the presets of those sessions (`settings`, `owner_plugin_id`) for the cascade; `effectiveRegistrations(db, sessionId)` per affected session (its `effective` and `rows` are what the bridge reads); per affected preset its rows (`rowsAt`-order: by id); per genre with an `admin` old row its genre-scope rows (by id); `getSessionGenre(db, genreId)` once per genre (cache it); and, only when a Story session is a TN3 candidate, `pipeline_specs.instance_values` of Story's `handle.spec`. Read **everything** before the first write.

### The reading (one evaluator, used for before and after)

Per session, given a state `{ fields, column, rebind, presetSettings, defaultKey }`:
- `genre` = `getSessionGenre(db, session.genreId ?? STANDARD_GENRE_ID)`; `declared` = `genre.shape.fields ?? {}`; `pins` = `await genreLayerValues(genreId, genre?.settings)`; `pinsNoCarry` = `await genreLayerValues(genreId, undefined)` (what the bridge's turnMode cascade reads).
- `handle` = the session genre's handle or null. `candidates` = `resolved.effective` registrations on `ASK` whose pipeline is a handle option, as `{ key, strategy }` (the bridge's mapping in `storedChoiceOf` 612–615). `defaultKey` (before) = the first candidate with `default === true`, else null.
- `turnMode` = only when the handle has an option whose bare strategy is `core:oracle/turn-advise`: `cascadeFields({ declared: { turnMode: OLD_TURN_MODE_FIELD }, pinned: pinsNoCarry, preset: presetSettings, stored: fields }).turnMode`.
- option / drops, as `storedChoiceOf` + `oneToRun` read it:
  - `column` set → option = `column` when a candidate has that key, else `defaultKey`; drops `""`.
  - no handle → option `defaultKey`, drops `""`.
  - else drops = the sorted, joined keys of the `dropped` rows at old keys in the session's rows, its preset's rows and its genre's change rows (`registers(r)` false, key through `baseKeyOf`) — the rows `droppedOldTurnOrder` reads; then options < 2 → `defaultKey`; else `turnOrderOfOldShape({ rebind, turnMode }, candidates).option` when a candidate has it, else `defaultKey`.
- `manual` = handle && !column && `typeof fields.autoAdvance !== "boolean"` && `turnOrderOfOldShape({ rebind, turnMode }, handle.options.map((o) => ({ key: o.spec, strategy: o.strategy }))).manual` (as `oldManualOf`).
- `{ on, runs }` = `autoAdvanceOf(c.autoAdvance, c.autoAdvanceRuns, { manual })` with `c = cascadeFields({ declared, pinned: pins, preset: presetSettings, stored: fields })`.

**Before** state: the stored fields, column, preset settings, `defaultKey`, and `rebind` = the session's own rows on `handle.spec` read in `OLD_STRATEGY_NODES` order (first found); when none and the handle has more than one option (Story), the first R2 row by id on a speaker or retired spec for this session (`moveSpeakerRebinds` moved exactly that one; `core:task/turn-none@1` reads as `core:task/turn-manual@1`). Rows the bridge never reads (a single-option genre's speaker / retired rows, rows on another genre's spec) have no effect.

### Presets (administrators' only) — the proposed after-state

For each preset R4 kept, propose `P'`:
- `settings`: an old `autoAdvance` → `autoAdvanceInNewShape(settings, { runsDeclared: "autoAdvanceRuns" in declared, pinnedRuns: <the genre layer's autoAdvanceRuns value> })`; null (cannot be said) → keep the old value and add the preset id to `left.presets`.
- `turnMode` key → deleted; when its value (plain or wrapper `value`) is `model` and the handle has the oracle option, the **fold key** is that option's key.
- turn-order swaps → reproduce the create path exactly (1131–1161: a `Map` keyed `${spec}#${node}`, last entry per node wins, iterate its values, the last turn-order entry decides): `turnOrderOfOldShape({ rebind: swap.definition }, options keyed by option registration key)`. A mapped option is the fold key (it beats `turnMode`'s, as the create path's column beats the cascade). A mapped Manual sets the preset's `autoAdvance` to `false` (canonical, keeping `askAtStart`) unless the preset's `autoAdvance` is locked (then the swap had no effect on Auto-advance). The turn-order entries leave `defaults.swaps`; an empty list removes the `swaps` key.
- A fold key on a preset that already marks a default (a row with `is_default`) → do not fold: keep `turnMode` and the swaps as stored, add the id to `left.presets`.
- The fold is a preset change row at the fold key with `isDefault: true` (`rowOfChange({ key, default: true }, …)`), or the existing preset row at that key updated to `is_default = true`. After the fold, `defaultKey` for the preset's sessions is the fold key.

### Sessions — the proposed after-state

Given the session's preset after-state (P' or P):
1. `fields'` = a copy without `turnMode`; an own old `autoAdvance` string → `autoAdvanceInNewShape(fields', { runsDeclared, pinnedRuns })` when not null (else keep the string for now).
2. `rebind'` = the own rows on `handle.spec` that are **not** known tasks (known ones are deleted), first in `OLD_STRATEGY_NODES` order; no moved row (the move is retired).
3. `column'` = `column`.
4. Read `after`. If option or drops differ and `column'` is null and the target option is not null: `column' = target.option`; read again. If `on` differs and `"autoAdvance" in declared`: `fields'.autoAdvance = target.on`; read again. If target `on` and `runs` differ and the target's runs is not null and `"autoAdvanceRuns" in declared`: `fields'.autoAdvanceRuns = target.runs`; read again.
5. Equal → planned. Not equal → the session fails.

**Groups.** Sessions are grouped by preset. For a preset with a proposed `P'`: try every session of the group against `P'` (attempt A); if any fails, drop `P'` (the preset's settings, `turnMode` and swaps stay as stored; add its id to `left.presets`) and plan the group against the stored preset (attempt B), where a session that still fails is **left** (no write; id in `left.sessions`). Sessions with no preset or an unchanged preset: planned against the stored preset; a failure is left.

### Values (part 6) — always exact, done for every layer that has old rows

- **Session layer** (planned sessions only; never a left one): the target option key `T`; when the session has no row at `T` and `oldTurnOrderValues(resolved.rows.session, { handle, ownKey: T, advise: <T's option strategy is the oracle> })` is not null, insert `rowOfChange({ key: T, values }, { kind: "session", sessionId }, <origin>)` — origin: the one the session settings writer gives a session's own row (find it: `patchSessionRow` / `registrations/sessionRows.ts`; name it in your report). Then delete the session's old-key rows that are not `dropped` and do not register (`trigger_family` null). An old-key row that registers: untouched, counted in `left.registeringRows`.
- **Preset layer** (administrators' presets with old rows): for **each** option `O` of the preset genre's handle with no preset row at `O.key`: `v = oldTurnOrderValues(presetRows, { handle, ownKey: O.key, advise })`; when not null, insert a change row at `O.key` (merged into the fold row when the same key). Then delete the preset's old-key, non-dropped, non-registering rows of origins in `ADMIN_PRESET_ORIGINS`. Origin of new rows: `"admin"`.
- **Genre layer** (genres with `admin` old rows): with `changes` = the genre's rows that do not register, keys through `baseKeyOf`, by id: for each option `O` with no change row at `O.key`: `v = oldTurnOrderValues(changes, …)`; when not null, insert a change row at `genreChangeKey(O.key)`, scope genre, origin `"admin"`. Then delete the genre's `admin`-origin old-key, non-dropped, non-registering rows.

### TN3's note (part 4)

A **Story** session (`storyGenre.id`) whose before-state has `column` null, `rebind` bare `core:task/turn-scripted`, and is not on the model path (`turnMode` cascaded to `model` with the oracle option), and where a non-empty array sits at `values[<node>].scripts.select` for a node in `OLD_STRATEGY_NODES` in any of: the session's rows, its preset's rows of origins in `ADMIN_PRESET_ORIGINS`, its genre's `admin` rows — each a row whose key ends with Story's handle suffix (old keys and the ask's key alike) — or Story `handle.spec`'s `instance_values` (the layers an administrator places a script in; the catalogue's own placement is `pipeline_preset_values`, never read here). Then, in that session's own transaction, `writeUpgradeNotes(tx, [{ topic: "wiring", objectLabel: name, summary: SCRIPTED_SESSION_NOTE(name) }], TURN_CONTROLS_NOTE_EVENT)` with `name = session.name ?? \`session ${id}\``. Only for a session that is planned (a left one gets no note). Never raise `DATA_UPGRADE_DONE` or any notification.

### Writes (after every plan is made)

One transaction per preset (its `settings` / `defaults` and its registration rows), one per genre (its genre-scope rows), one per session (`genre_fields` / `turn_order_option` when changed; deleting its known rebind rows — its own rows on `handle.spec` and its speaker / retired / other-spec rows from R2 — that are known tasks; its value rows; its note). Unknown-task rebind rows: never deleted, counted in `left.pluginRebinds`. A session with nothing to change gets no transaction. After any registration row was written, call `invalidateRegistrations()` once (outside the transactions). Log one `console.log` line when anything changed, and one `console.warn` naming the left session ids and preset ids when any were left.

### Imports

Leaf where possible; dynamic `await import(...)` for heavy modules is the house style in boot code (see `seed.ts`). `db` is a parameter. No top-level await.

## Out of scope

Wiring into `bootstrap.ts`, retiring `moveSpeakerRebinds`, `registrySync.ts`, any test file, removing any bridge reader, NOMENCLATURE, docs.

## Stop and ask (in your report) when

Something in the design cannot be built as written; you need a file not listed; a name beyond those given; a migration.

## Done means

`NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` shows no error in your three files (errors in `bindings.retrieval.ts` / `state/reading.ts` belong to another lane; list any others). `npx prettier --check` on your three files. No test run is needed from you (the test worker's file exercises it); if you run one, wrap it: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1c-w1-<n>.log 2>&1"` — never pipe vitest into `head`.

## Report

In your final message: the files changed, the session-row origin you used, any deviation from this design and why, tsc / prettier results, open questions.
