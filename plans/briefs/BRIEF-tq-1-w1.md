# BRIEF tq-1-w1 — `turnOrderOptions` declaration, its validation, and the Auto-advance warnings (SDK) — 2026-11-19

Worker of lane tq-1 (supervisor writes this). Report back in your final message; do not write report files.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
A plugin can add a turn order option to a genre it names (owner TQ1, 2026-11-19: "Build it: a plugin can add a turn order option to a genre it names"). Build the SDK declaration `ExtensionDecl.turnOrderOptions`, its validation at build (and as a function the app's install door will call), and the TA1 warning to a modder whose genre declares no Auto-advance. All in the SDK repo `/home/jody/github/serene-pub-sdk`.

## Files owned (edit only these)
- `/home/jody/github/serene-pub-sdk/sdk/src/declarations.ts`
- `/home/jody/github/serene-pub-sdk/sdk/src/extension.ts`
- `/home/jody/github/serene-pub-sdk/sdk/src/genres.ts` (only `genreWarnings` and one new function beside it)
- `/home/jody/github/serene-pub-sdk/cli/src/compiler.ts`
- `/home/jody/github/serene-pub-sdk/conformance/src/index.ts`
- `/home/jody/github/serene-pub-sdk/sdk-tests/turnOrderOptions.test.ts` (new, Write)
- `/home/jody/github/serene-pub-sdk/sdk-tests/exposure.test.ts` and `/home/jody/github/serene-pub-sdk/sdk-tests/announce.test.ts` — ONLY the assertions that count `genreWarnings(...)` results (exposure.test.ts ~286–291, announce.test.ts ~457–458), and only if they fail because of the new Auto-advance warning: make them count the template-exposure warnings (filter on `'exposes a context or variable template'`), nothing else.

Another worker (w2) is editing at the same time: `cli/templates/plugin/**`, `cli/src/scaffoldPlugin.ts`, `sdk-tests/scaffoldPlugin.test.ts`, `INTEGRATING.md`. Not yours. Failures in `scaffoldPlugin.test.ts` are w2's: ignore them.

## Files readable
Anything. Useful: `sdk/src/registrations.ts` (`register`, `RegistrationDecl`, `registrationFindings`), `sdk/src/genres.ts` (`genreWarnings` ~1059, `getGenre`, `genres()`, `assertGenreId`), `sdk/src/events.ts` (`CORE_EVENTS`, `eventIdOf`), `sdk/src/descriptors.ts` (`getDefinition`, `swapFitFinding` ~2580 for the R53 wording), `sdk/src/pluginRuleRef.ts` (`pluginRuleRef('connections')`), `core-catalog/src/factories/turnOrder.ts` (`roundRobinTurnOrder`, `modelTurnOrder`, `turnOrderSpec`), `core-catalog/src/registry/genres.ts` (core's five genres, `AUTO_ADVANCE_FIELD`), `sdk-tests/turnOrderAsked.test.ts` (the C41 test pattern with `conform(host, {} as never, { only: ['C41'] })`), `sdk-tests/manifestM0Decls.test.ts` (compile-test pattern with `compilePlugin`).

## Build

### 1. The declaration (`declarations.ts`, `extension.ts`)
In `declarations.ts`, beside the swap types, add (all tagged `@experimental`, with a short JSDoc stating the rule — the `@ruling` tag `TQ1, TQ2, TQ4 (owner 2026-11-19)`):

```ts
/** One turn order option a plugin adds to a genre it names — `{ genre: storyGenre, option: register(coreEvents.turnOrderAsked, natural, { label: 'Natural hand-off' }) }`. */
export interface TurnOrderOptionDecl {
	/** The genre it is offered in — the genre value, or its id for one you cannot import. Never this package's own genre. */
	genre: GenreDecl | string
	/** A registration on Turn order asked, made by `register()`. */
	option: RegistrationDecl
}
/** As stored in the manifest: the genre read down to its id. */
export interface StoredTurnOrderOption { genre: string; option: RegistrationDecl }
export const storedTurnOrderOption = (o: TurnOrderOptionDecl | StoredTurnOrderOption): StoredTurnOrderOption => …
```
`storedTurnOrderOption` reads defensively (as `storedSwap` does): `genre` is the string, or the value's `.id`, or `''`; `option` is the SAME object (never copied: the registration door recognises `register()`'s objects for its string-reference warning).

- `DeclaredPackage` gains `turnOrderOptions?: readonly (TurnOrderOptionDecl | StoredTurnOrderOption)[]` (doc line).
- `ExtensionDecl` (extension.ts) gains `turnOrderOptions?: TurnOrderOptionDecl[]` with a JSDoc: what it is (a plugin's option on a genre it names), that it registers on Turn order asked, that it never marks `default`, that its pipeline is one of `pipelines`, that a genre not installed is accepted (the instance offers the option once that genre arrives), and `@ruling TQ1, TQ2, TQ4`.
- `Extension` omits `'turnOrderOptions'` and redeclares `turnOrderOptions?: StoredTurnOrderOption[]`; `defineExtension` passes `turnOrderOptions: d.turnOrderOptions` into its `declarationFindings({...})` call and returns `...(d.turnOrderOptions ? { turnOrderOptions: d.turnOrderOptions.map(storedTurnOrderOption) } : {})` (same pattern as `swaps`).
- Reuse `register()`: no new builder.

### 2. Validation: `turnOrderOptionFindings` (declarations.ts)
```ts
export function turnOrderOptionFindings(
	options: readonly (TurnOrderOptionDecl | StoredTurnOrderOption)[],
	ctx: {
		/** The package's namespace; optional (a catalogue judged without one). */
		ns?: string
		/** The package's own pipelines, by spec id. */
		pipelines: ReadonlyMap<string, AnnouncedSpec>
		/** The package's own genre ids. */
		genres?: ReadonlySet<string>
		/** Whether a `core:` genre id is one core ships. Absent: the genre registry, when it holds core's genres; otherwise not judged. */
		knownGenre?: (id: string) => boolean
		/** Filled with the core events the options register on (a requirement on the host's version). */
		requires?: Set<string>
	},
): { errors: string[]; warnings: string[] }
```
Called from `declarationFindings` with `ns: p.ns`, `pipelines: declaredSpecs`, `genres: new Set(declaredGenres.keys())`, `requires`; its errors join `errors`, its warnings join `warnings`. It must work on both forms (value genre or id string) because the compiler and the app's install door run it over the stored form.

Each option, `at = turnOrderOptions[<i>] ('<genre id>')`. **Errors** (one sentence each, ending in what to do, in the voice of the neighbouring findings):
1. `option` is not a registration (no object / no `trigger` / no string `pipeline`) → error, `make it with register(coreEvents.turnOrderAsked, pipeline, { label })`; skip the rest for that option.
2. Genre is not a genre id (use `assertGenreId` in a try/catch) → error.
3. Genre is the package's own (in `ctx.genres`, or under `ctx.ns + ':'`) → error: register its options in the genre's defaults (`withGenreDefaults`), marking one `default: true`.
4. Genre starts with `core:` and is not known → error (name a genre core ships, by value from `@serene-pub/core-catalog`). "Known": `ctx.knownGenre(id)` when given; else, when the registry holds at least one `core:` genre (`genres().some(g => g.id.startsWith('core:'))`), `getGenre(id) !== undefined`; else not judged (no finding). A genre that is neither core's nor the package's is **accepted with no finding and is NOT added to `requires`** (owner TQ4: "Install, warn the administrator, and offer the option once that genre arrives" — the install must not be refused).
5. The trigger is not the event `eventIdOf(CORE_EVENTS.turnOrderAsked)` → error (`a turn order option registers on Turn order asked: register(coreEvents.turnOrderAsked, …)`).
6. `option.default !== undefined` → error: a plugin never changes a genre's default; the genre's own default stays its default; drop `default`.
7. Label missing or blank → error via `i18nFindings(option.label, `${at}.option.label`, { required: true })` (the owner reads the label; no id is ever shown).
8. The pipeline is not one of `ctx.pipelines` → error: runs '<id>', which this package does not ship — add it to `pipelines`.
9. The pipeline's input lock names a genre (`spec.input?.genre`) other than the option's genre → error (build the option for the genre it names). A spec with no genre in its lock (what `turnOrderSpec` builds) passes.
10. **R53**: for each node of the pipeline, `getDefinition(`${n.definitionId}@${n.definitionVersion}`)`; skip unknown definitions. (a) a definition with any slot of kind `connection` whose id does not start with `core:` → error; (b) a definition of kind `oracle` with a `connection` slot (a model call) whose id is not `core:oracle/turn-advise` → error. Wording for both: the step '<key>' uses a connection (`<definition id>`) — a plugin's turn order option asks a model only through core's turn advise (`core:oracle/turn-advise`, the strategy `modelTurnOrder` pins); a plugin's code never touches connection data or calls a model (R53) — followed by `pluginRuleRef('connections')`. Do not import `isModelCall` from builder.ts; write the small predicate inline.
11. Duplicate: the same genre and the same `option.key` twice → error on the second.
12. Then the one registration door over that option alone: `registrationFindings([option], { pipeline: (id) => ctx.pipelines.get(id), external: (id) => !ctx.pipelines.has(id), layer: at })`; each finding as `${f.message} — ${f.fix}` into errors or warnings by severity. (Per option, so two genres' options on one pipeline do not read as R34 duplicates; `external` so a pipeline already refused by rule 8 is not refused twice.)
13. When the trigger is a `core:event/` event, add it to `ctx.requires`.

### 3. The TA1 warnings (genres.ts)
Owner TA1 (2026-11-19): a genre that never declared Auto-advance is "Off, and say so: a warning to the modder at build and install, and a line on the Turn line for the session's owner." Standing: genres expect, never lock — **warn, never refuse**.

Add, beside `genreWarnings`, `export function autoAdvanceWarnings(decl: Pick<GenreDecl, 'id' | 'shape' | 'settings'> & { readonly defaults?: GenreDecl['defaults'] }): string[]` (`@experimental`, `@ruling TA1 (owner 2026-11-19)`), and have `genreWarnings` append its result (its `decl` parameter type widens to include `settings`). The host's reading it mirrors is the app's `turnStandstillOf` (`no-auto-advance` when `!("autoAdvance" in shape.fields)`; `no-extent` when the switch is on and nothing says how far):
- No `autoAdvance` key in `shape.fields` → warning, exactly:
  `genre '<id>': This genre declares no Auto-advance, so nothing starts by itself in its sessions; the session's owner is told so on the Turn line. Declare the field to offer the switch.`
- `autoAdvance` declared, and `autoAdvanceRuns` is neither a key of `shape.fields`, nor of `settings`, nor of `genreDefaultsOf(decl)?.settings` → warning, exactly:
  `genre '<id>': This genre declares Auto-advance and says nothing of how far it runs, so it never fires; the session's owner is told so on the Turn line. Pin autoAdvanceRuns in the genre's settings, or declare it as a field to offer the choice.`
Both sentences are provisional (★, the owner may reword); keep them in one place each, no copy elsewhere.

### 4. The compiler (`cli/src/compiler.ts`)
- Pass `turnOrderOptions: e.turnOrderOptions` into the `declarationFindings({...})` call (~1686). Errors already map to `E_INVALID_DECLARATION`.
- The `Manifest` interface gains `turnOrderOptions?: StoredTurnOrderOption[]` (JSDoc: the options this plugin adds to genres it names, genre as id; the instance offers each in that genre once it is installed). Emit `...(e.turnOrderOptions?.length ? { turnOrderOptions: e.turnOrderOptions.map(storedTurnOrderOption) } : {})` next to `swaps`, so a package declaring none emits a byte-identical manifest.
- In the `declared.warnings` loop (~1834): a warning that is one of `(e.genres ?? []).flatMap(autoAdvanceWarnings)` gets code **`W_AUTO_ADVANCE`**, located with `locate(input.sources, 'genre(')`, fix: `declare shape.fields.autoAdvance (AUTO_ADVANCE_FIELD from @serene-pub/core-catalog) and say how far it runs: pin autoAdvanceRuns in the genre's settings or declare it as a field` (one sentence; your wording may tighten it). Every other warning keeps today's mapping.

### 5. Conformance C42 (`conformance/src/index.ts`)
- `ShippedCatalogue` gains `turnOrderOptions?: readonly StoredTurnOrderOption[]` (🚧 doc line: the options the catalogue adds to genres it names, for C42).
- A check `C42`, law `TQ1, TQ2, TQ4 (owner 2026-11-19)`, title like `every turn order option a catalogue adds to a genre it names registers on Turn order asked, is labelled, marks no default and runs a pipeline the catalogue ships`, a consequence sentence in the voice of C41's. Skip (report.skip with a sentence) when `shipped()` is absent or has no `turnOrderOptions`. Otherwise run `turnOrderOptionFindings(shipped.turnOrderOptions, { pipelines: new Map((shipped.pipelines ?? []).map(d => [d.id, d])), genres: new Set(shipped.genres.map(g => g.id)) })` and fail on its errors (warnings do not fail it).

### 6. Tests (`sdk-tests/turnOrderOptions.test.ts`, new)
Use `node:test` + `node:assert/strict` like the neighbours. Build option pipelines with `roundRobinTurnOrder(storyGenre, { id: 'acme.tq:spec/natural' })` / `modelTurnOrder(...)` from `@serene-pub/core-catalog`. One test per rule at least:
- `defineExtension` accepts a valid option on `storyGenre` (by value) and on `'core:genre/story'` (by id); the returned `turnOrderOptions` hold the genre as id and the same option object.
- Each error rule 1–11 (call `turnOrderOptionFindings` directly over the stored form, as the app's door will, and at least two through `defineExtension` throwing `ExtensionError`).
- An option naming `'other.pkg:genre/far'` (not installed, not core) → no finding, and not in `requires` (TQ4).
- R53: an option whose pipeline uses a plugin's own oracle declaring a `connection` slot is refused; `modelTurnOrder` (core's turn advise) is accepted.
- `compilePlugin`: the manifest carries `turnOrderOptions: [{ genre: 'core:genre/story', option }]`; a package declaring none has no `turnOrderOptions` key; requires gains `core:event/turn-order-asked@1`.
- TA1: a genre without `autoAdvance` gets the first sentence from `genreWarnings` and `W_AUTO_ADVANCE` from `compilePlugin` (severity warning, `r.ok` true); a genre with the field and no extent gets the second; one with the field and `settings: { autoAdvanceRuns: 'next' }` or a `defaults.settings` pin or an `autoAdvanceRuns` field gets neither.
- **Core's five genres produce neither warning**: `autoAdvanceWarnings` over every `core:` genre core-catalog registers (`genres()` filtered, after importing `@serene-pub/core-catalog`; assert there are five) is empty.
- C42: passes for a valid catalogue, fails naming the rule for a marked-default option, skips with no `turnOrderOptions`.

## Rules (quoted; they apply to you)
- New files with Write; changes to existing files with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. No git command that changes the index or working tree in either repo.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." Also check `pgrep -af "node build/index.js"`.
- Never `git checkout` / `restore` / `stash` in `/home/jody/github/serene-pub-sdk`: most of it is uncommitted.
- **Additive only**: no published SDK name is renamed or removed.
- Comments state the rule, never the history: no "no longer", "used to", "previously", "now" (a conformance ratchet counts them). No other product's name in any file.
- New names: only the ones this brief gives (`TurnOrderOptionDecl`, `StoredTurnOrderOption`, `storedTurnOrderOption`, `turnOrderOptionFindings`, `autoAdvanceWarnings`, `turnOrderOptions`, `W_AUTO_ADVANCE`, `C42`). Every new export carries exactly one stability tag, `@experimental` (an untagged export fails `surface.test.ts`). If you need another name, stop that part and say so.
- Heavy commands, one at a time across lanes, under the shared lock, logs in the scratchpad (never in a repo). Build the SDK from the APP root:
  `cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npm run sdk:build > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-1-w1-build-<n>.log 2>&1"`
  Targeted SDK test files (sdk-tests imports the built dist, so build first):
  `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx tsx --test turnOrderOptions.test.ts exposure.test.ts announce.test.ts manifestM0Decls.test.ts turnOrderAsked.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-1-w1-test-<n>.log 2>&1"`
  Also typecheck the sdk-tests: same wrapper with `npx tsc --noEmit` in `sdk-tests`. Do not run the full `sdk:test`; the supervisor does. Never pipe test output into `head`.
- Another lane (pg-3) holds the same lock for its app tests: wait for the lock, never bypass it.
- Do what this brief says at its size. Anything else you notice goes under **Noticed, not done**.

## Done means
- `turnOrderOptions.test.ts` green; `exposure.test.ts`, `announce.test.ts`, `manifestM0Decls.test.ts`, `turnOrderAsked.test.ts` green; sdk-tests `tsc --noEmit` clean; `sdk:build` clean.
- Report (final message, under 400 words): files changed; each rule → its test name; test commands with pass/fail counts and log paths; any deviation from this brief and why; Noticed, not done.
