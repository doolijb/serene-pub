# BRIEF tc-1a-w1 — turn controls: SDK declarations (additive) — 2026-11-18

Worker for lane `tc-1a` (supervisor reads your report). You type; you decide nothing outside this brief. Repo: `/home/jody/github/serene-pub-sdk` (the SDK). Run every command with absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Rules you work under (quoted; they are binding)

- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`." Never `prettier --write`. Never `git checkout` / `restore` in either repo — most of the SDK is uncommitted work from other lanes today: build on it, never revert it.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You do not need `sdk:build`; the supervisor runs it.)
- **Edits are exact-string `Edit` tool calls only.** No sed/awk/python/perl rewrites of a file, no whole-file `Write` over an existing file. (A worker today deleted unrelated lines with a scripted rewrite.) The supervisor compares `git diff --stat` against the files below.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now". No other product's name. It is a session, never a chat.
- Docblocks state purpose, what the thing owns and what it is not (P6 charters).
- Code style: match the surrounding file (tabs, single quotes, no semicolons).
- **No name beyond the ones given here.** If you find you need another exported name, field, event or finding law, stop that part and say so in your report.
- Heavy commands go through the shared lock (exactly this form; always name test files; never pipe test output into `head`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsx --test <files> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1a-w1-<n>.log 2>&1"`
  Typecheck the tests the same way with `npx tsc --noEmit -p .` in `sdk-tests` (log `tc-1a-w1-tsc<n>.log`).

## Files owned (edit only these)

- `sdk/src/events.ts`
- `sdk/src/registrations.ts`
- `sdk/src/genres.ts`
- `conformance/src/index.ts`
- new `sdk-tests/turnOrderAsked.test.ts`

Readable: anything. Not to touch: `sdk/src/settings.ts`, `sdk/src/index.ts`, `sdk-tests/turnOrder.test.ts`, every other test, core-catalog, the app.

## Goal — exactly this

### 1. `sdk/src/events.ts`

a. `EventDef` gains, after `declaredRoot`:
```ts
	/**
	 * 🚧 **One registration runs** on this event: of the registrations a session's
	 * effective list holds on it, the host runs exactly one — the session's choice,
	 * else the one marked `default` (`RegistrationDecl.default`). Each registration
	 * is one entry a session's owner may pick, named by its `label`. Absent: every
	 * registration on the event runs, in `order`.
	 * ⚠ Not a lock: a preset adds and drops entries as on any event.
	 * @ruling programme 2.3, TC2 (owner 2026-11-18)
	 */
	runsOne?: true
```
b. `defineEvent` refuses a `runsOne` that is present and not `true` (throw, same style as the `carries` check):
`event '<slug>' declares runsOne as <JSON value> — it is true, or left out`.

c. In `CORE_EVENTS`, **append after `scheduleTick`** (the last entry, so every earlier event keeps its local id) a short section comment and:
```ts
	turnOrderAsked: defineEvent({
		slug: 'turn-order-asked',
		declaredRoot: true,
		name: { en: 'Turn order asked' },
		version: 1,
		family: 'action',
		carries: ['session'],
		affectsUser: true,
		runsOne: true,
		description:
			"Something that can change whose turn it is happened — the one turn-order entry the session runs answers it and prepares the turns. The payload carries the session, the event that caused the ask and that event's cause.",
	}),
```
with a docblock: 🚧; what it is (the host raises it after each event that can change whose turn it is; the payload carries the causing event and its `EventCause`); one registration runs (`runsOne`): the session's choice, else the registration marked `default`; each registration is a whole turn-order pipeline that ends in `core:outlet/set-turn-order@1`; **declared, not yet raised by core** (core raises it from the next step of this work; until then turn order runs on the per-event registrations); ⚠ not `turn-order-changed` (the fact after the write, core-internal); an action, like `message-deletion-asked`: a request, not a write's consequence. `@ruling programme 2.3, TC1, TC2, TN1 (owner 2026-11-18)`. No `payload:` shape id (none is declared for it yet — do not add one to `shapes.ts`).

### 2. `sdk/src/registrations.ts`

a. `RegistrationDecl` gains, after `label`:
```ts
	/**
	 * 🚧 On an event where one registration runs (`EventDef.runsOne`): the one that
	 * runs when the session chose none. At most one per event in a layer; a later
	 * layer's mark replaces the earlier layers' (`effectiveRegistrations`). Refused
	 * on any other trigger (`registrationFindings`).
	 * ⚠ Not a pipeline's default preset (`.defaults()`), not a field's `default` value.
	 * @ruling programme 2.3, TC2, TN1 (owner 2026-11-18)
	 */
	readonly default?: true
```
and `label`'s docblock becomes: `What the settings call it, when not the pipeline's name — on an event where one registration runs, the name of the entry a session's owner picks.`

b. `OPTION_KEYS` gains `'default'` (so `register(…, { label, default: true })` works). `RegistrationChange` gains `readonly default?: true` (one-line docblock: a preset marks the entry that runs by default). `CHANGE_KEYS` gains `'default'`.

c. `effectiveRegistrations`: **a later layer's default replaces the earlier layers'.** After the preset layer is applied (drop, change, register), and again after the session rows: for every event `E` on which *that layer* marked a registration `default: true` (a preset `change` carrying `default: true` on a registration whose trigger is event `E`; a preset `register` decl or a session row's `registration` with `default: true` on event `E`), every *other* registration on `E` that has `default` and was not marked by that layer loses it — replaced by a copy without the `default` key (keep `carried(…)`), with the layer's name (`'preset'` / `'session'`) appended to its `changedBy`. Two marks within one layer both stay (the door refuses them). Add one sentence to the function's docblock saying this. Keep the function pure.

d. `registrationFindings`, law `'registration default'` for all of these (use the existing `err` / `warn` helpers):
- per registration (inside the loop, near the routine-only fields), when `d.default !== undefined`:
  - not `true` → `err('registration default', \`${at}: default is true or left out\`, 'leave it out, or mark the one registration that runs when the session chose none with default: true')`
  - else if the trigger is not an event → `err('registration default', \`${at}: 'default' belongs to a registration on an event where one registration runs — this one is on ${d.trigger.family === 'action' ? 'an action' : 'a routine'}\`, "drop 'default'")`
  - else if `eventById(ev)` exists and has no `runsOne` → `err('registration default', \`${at}: 'default' belongs to a registration on an event where one registration runs — every registration on '${ev}' runs\`, "drop 'default'")`
- per list, after the loop (beside the duplicate check): group the well-formed registrations whose trigger is an event with `eventById(ev)?.runsOne === true` by event id; for each group:
  - two or more with `default === true` → `err('registration default', \`${n} registrations${layer} on '${ev}' are marked default (${keys.map((k) => \`'${k}'\`).join(', ')}) — one registration runs on it, so one is the default\`, 'keep default: true on one of them')`
  - none → `warn('registration default', \`registrations${layer} on '${ev}' mark none as default — a session that chose none has no entry to run\`, 'mark one: register(…, { default: true })')`

e. Add a short `## One registration runs` paragraph to the file's header docblock (three to five lines: the event flag, `default`, the label naming the entry, the merge rule).

### 3. `sdk/src/genres.ts` — `genreWarnings`

Widen the parameter to `Pick<GenreDecl, 'id' | 'shape'> & { readonly defaults?: GenreDecl['defaults'] }` and append one warning **only when the genre states defaults** (`decl.defaults !== undefined`) and none of `genreDefaultsOf(decl)?.registrations ?? []` has `trigger.family === 'event'` and `trigger.event === eventIdOf(CORE_EVENTS.turnOrderAsked)` (import what you need from `./events.js`; check for an import cycle — `genres.ts` may already import from `events.ts`):
`${decl.id}.defaults registers nothing on '${id}' — its sessions get no turn order prepared, and a person picks who speaks or presses Continue; register a turn order: register(coreEvents.turnOrderAsked, …, { default: true })`
A warning, never a refusal ("genres expect, never lock"). Update the docblock (one sentence: a genre whose defaults register no turn order is warned, never refused). Must not contain the word "template" (an app test filters genre warnings on it).

### 4. `conformance/src/index.ts` — requirement `C41`

Append after `C40` in `REQUIREMENTS`:
- `id: 'C41'`, `law: 'programme 2.3, TC2 (owner 2026-11-18)'`
- `title: 'on an event where one registration runs, every shipped genre’s defaults and every preset mark at most one registration default'`
- `consequence: 'Two defaults leave which turn order a new session runs to the order the rows were read in, and nobody can tell from the session which one plays.'`
- check: no `shipped()` → `report.skip('the host declares no catalogue — supply \`shipped()\` for its defaults to be judged')`. Else failures = the error findings with law `'registration default'` from the door (`doorFindings(shipped, decls, layer, 'registration default')`) over each genre's defaults (layer `the defaults of '<id>'`) and over each preset's **effective** registrations (`effectiveRegistrations(defaults, presetChangesOf(p, defaults))`, layer `preset '<slug>'`), de-duplicated; `must(!failures.length, failures.join('\n'))`. Pipelines are not needed for this check (do not skip when `pipelines` is absent). Place any helper beside the C35·C36 helpers.

### 5. New `sdk-tests/turnOrderAsked.test.ts`

`node:test` + `node:assert/strict`, imports from `@serene-pub/sdk` and `@serene-pub/conformance` (see `sdk-tests/turnOrder.test.ts`, `registrations.test.ts`, `presetsAsChanges.test.ts`, `conformance.test.ts` 476–500 and 1704–1795 for patterns). Header docblock: what it pins (programme 2.3, TC1, TC2). Cases:
1. **The declaration**: `eventIdOf(coreEvents.turnOrderAsked) === 'core:event/turn-order-asked@1'`; `name.en === 'Turn order asked'`; `runsOne === true`, `family === 'action'`, `declaredRoot === true`; `eventById` resolves it; it is the only core event with `runsOne`. `defineEvent` refuses `runsOne: false as never` with a message naming `runsOne`.
2. **register**: `register(coreEvents.turnOrderAsked, <pipeline>, { label: 'Round robin', default: true })` keeps `default: true` and the label.
3. **The merge** through `effectiveRegistrations` (genre ⊕ preset ⊕ session): genre A (default) + B; preset `change: [{ key: B.key, default: true }]` → B default, A without `default`, A's `changedBy` includes `'preset'`; a preset that `register`s C with `default: true` → only C default; a preset that marks nothing → A stays default; a session row `registration` with `default: true` → it alone is default.
4. **The door**: none marked → exactly one `registration default` warning; two marked → an error naming both keys; one marked → no `registration default` finding; `default` on `coreEvents.messageRespond` → error; `default: 'yes' as never` → error. (Filter findings by `law === 'registration default'`; string pipeline references add an unrelated warning — filter it out or use `use('…')`.)
5. **The genre warning**: a genre with defaults and no registration on the event → `genreWarnings` holds one line matching `/turn-order-asked/`; with one → none; a genre with no `defaults` → none. Use unique genre ids; see how other tests declare genres with defaults (`withGenreDefaults`, `_clearGenres`).
6. **C41**: core's catalogue passes (`conform(host, fixtures, { only: ['C41'] })` with a host whose `shipped()` returns `coreAnnouncement().document` genres and presets — build the smallest host and fixtures the kit accepts for `only: ['C41']`); a catalogue whose preset marks two defaults fails naming both keys; a host with no `shipped` skips.

Leave `sdk-tests/turnOrder.test.ts` untouched.

## Done means

- `turnOrderAsked.test.ts` green, and still green: `turnOrder.test.ts`, `registrations.test.ts`, `presetsAsChanges.test.ts`, `exposure.test.ts`, `announce.test.ts`, `conformance.test.ts`, `docsEvents.test.ts`, `coreGenreDefaults.test.ts` (one locked run naming them all; report counts).
- `sdk-tests` `tsc --noEmit -p .` clean (locked run).
- `git -C /home/jody/github/serene-pub-sdk diff --stat -- sdk/src/events.ts sdk/src/registrations.ts sdk/src/genres.ts conformance/src/index.ts` shows only your additions (paste it).

## Stop and ask (in your report, stop that part) when

A name, field, event, shape or finding law beyond this brief is needed; an existing test outside your files fails because of your change (report it with the failing assertion — do not edit that test); anything here contradicts the code you find.

## Report

Return it as your final message (no report file): changed files; tests run with pass/fail counts; the `git diff --stat`; anything you stopped on; Noticed, not done.
