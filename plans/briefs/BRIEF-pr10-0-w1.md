# BRIEF pr10-0-w1 — the rules reading layer and its parity test — 2026-12-01

You are a `lane-worker` for lane pr10-0 (supervisor: the pr10-0 lane supervisor). Repo `/home/jody/github/serene-pub`; SDK sources at `/home/jody/github/serene-pub-sdk` (read only for you).

## Goal
Today a ruleset declared in sections (the newer shape) gets an old-shape view hung on its registered declaration (`_rulesetDeclOf`, `sdk/src/rulesets.ts:1797-1834`: `stats`, `repertoires`, `selectors`, `compendium`), its conventions are read back by `normaliseRuleset` / `rulesetConventionsFor` (`sdk/src/rulesets.ts:1145-1376`, through `sectionsConventions`), its settings by `settingsOf` (`sectionsSettings`). The conversion functions are `sectionsConventions` :1202, `sectionsSettings` :1242, `_entryTypeAsRepertoire` :1297, `sectionsLegacyView` :1339 in `sdk/src/rulesetSections.ts`. Build ONE app-side module that answers the engine's questions **from sections only**, and a parity test proving its answers equal the old view's. You do not change any engine file (a later worker ports the call sites).

## Files owned (the only files you may create or edit)
- NEW `src/lib/server/rulesets/sections.ts` — the reading layer.
- NEW `src/lib/server/rulesets/sections.parity.test.ts` — the parity test.
- `src/lib/server/rulesets/functionRun.ts` — ONLY: move `SECTIONS` / `sectionsOf` (:103-109) into `sections.ts` and replace them here with `import { sectionsOf } from "./sections"` plus `export { sectionsOf } from "./sections"` so every existing importer keeps working. Nothing else in this file.

## Files readable
Anything. Start with: `src/lib/server/rulesets/functionRun.ts:100-110`, `engine.ts:170-200, 284-337`, `conventions.ts`, `settings.ts:150-260`, `read.ts:240-250, 395-500`; SDK `sdk/src/rulesets.ts:690-780, 1090-1160, 1255-1430, 1795-1834`, `sdk/src/rulesetSections.ts:900-1360`, `sdk/src/checkMethods.ts` (`rulesetCheckMethod` is in rulesets.ts :1403), `sdk-tests/catalogueParity.test.ts` (the precedent parity test: same idea, SDK side). The app imports `@serene-pub/sdk` and `@serene-pub/core-catalog` from their `dist` (built this morning from the current sources); every helper named below is exported there (`export *` in `sdk/src/index.ts`).

## The layer: `sections.ts`
Header comment: what the module is for, in rule form (it is the one place the rules engine reads a ruleset's sections; answers keep the engine's shapes). Comments state the rule, never history. No other product names.

It reads only `rulesetSections(decl)` (memoised per declaration object — the `sectionsOf` you move) and SDK section-level helpers (`rulesetAttributeSlots`, `rulesetAttributeOwners`, `slotSlug`, `functionRefKey`, `CORE_FUNCTION_IDS`, `checkMethodKindOfFunction`, `entryTypeFields`, `RULESET_ID_PATTERN` or equivalent, `DEFAULT_DEGREES`, `LEGACY_DIE_METHOD`). It must NEVER: call `sectionsLegacyView`, `sectionsConventions`, `sectionsSettings`, `_entryTypeAsRepertoire`, `_rulesetDeclOf`; call `normaliseRuleset`, `normaliseConventions`, `rulesetConventionsFor`, `rulesetSettingValues`, `rulesetPresetOf`, SDK `settingsOf` / `presetsOf`, `rulesetSelectors`, `rulesetSelectorFamily`, `rulesetCheckMethod` **on a declaration**; or read `.stats`, `.repertoires`, `.selectors`, `.compendium`, `.conventions`, `.difficultyBands`, `.settings`, `.presets` off a declaration. Where the SDK owns a pure rule, feed the rule the layer's own answers in a synthetic object instead of copying the rule (one owner per rule): e.g. `rulesetSelectors({ stats: statsOf(d), selectors: <layer selectors record> })`, `rulesetSelectorFamily({ stats, selectors }, sel)`, `rulesetCheckMethod({ stats, selectors, conventions }, sel)`, `rulesetSettingValues({ settings, presets }, chosen)`, `rulesetPresetOf(...)`, `rulesetConventionsFor({ conventions, settings, presets }, values)`, `normaliseConventions({ conventions })`. The conversions themselves (sections → stats, → selectors, → repertoire, → conventions, → settings) are written in the layer, matching the SDK functions above exactly (same keys, same key order, same conditions).

Exports (memoise per declaration object with a `WeakMap` where the answer is a pure function of the declaration):
- `sectionsOf(ruleset: object): RulesetSections` (moved verbatim).
- `statsOf(ruleset): readonly RulesetStatEntry[]` — the attributes as slot entries (sectionsLegacyView's `stats`; `[]` when no attributes).
- `selectorsOf(ruleset): ReadonlyMap<string, RulesetSelectorDecl>` — equal, entries in order, to `rulesetSelectors(<registered decl>)`.
- `selectorFamilyOf(ruleset, selector): readonly string[]`.
- `repertoireOf(entryType: RulesetEntryTypeDecl): RepertoireDecl` and `repertoiresOf(ruleset): readonly RepertoireDecl[]` (`[]` when none).
- `libraryOf(ruleset): CompendiumDecl | undefined` — the library section.
- `ownConventionsOf(ruleset): NormalisedConventions` — equal to `normaliseRuleset(decl).conventions`.
- `sessionConventionsOf(ruleset, values?: Readonly<Record<string,string>>): RulesetConventions` — equal to `rulesetConventionsFor(decl, values)`.
- `normalisedConventionsOf(conventions: RulesetConventions, ruleset?): NormalisedConventions` — normalises a session's conventions object as `engine.ts` `conventionsOf` does today (:305-311), with the ruleset's top-level difficulty bands taken from the layer (the bands of the ruleset's own `die` method, `LEGACY_DIE_METHOD`), not off the declaration. Check this equals today's result for every case in the parity test.
- `settingDeclsOf(ruleset): Readonly<Record<string, RulesetSettingDecl>>`, `presetDeclsOf(ruleset): readonly RulesetPresetDecl[]`, `settingValuesOf(ruleset, chosen?)`, `presetOfValues(ruleset, values)`.
- `checkMethodFor(ruleset, conventions: NormalisedConventions, selector?)` — equal to `rulesetCheckMethod({ stats: decl.stats, selectors: decl.selectors, conventions }, selector)`.
Names: these function names are internal and listed above; do not add other exported names (helpers stay unexported). Do not add any option, flag or extension point.

## The parity test: `sections.parity.test.ts`
It stays in the repo as the lane's proof. Rulesets compared:
1. Registered: `getRuleset("core:ruleset/freeform@1")`, Vis Itineris, Wherewithal (ids from `@serene-pub/core-catalog`; importing core-catalog registers them — see how `catalogueRulesets.test.ts` gets them).
2. Every template in core-catalog's `RULESET_TEMPLATES` (seven expected; assert the count you find and name them in your report): old view = `_rulesetDeclOf(<template ruleset id>, <template props>)` (pure, does not register).
3. A stored document: an old-shape document read the way `pubRulesets.ts:891-901` (`inSections`) reads it — `rulesetInSections(doc)` — then `_rulesetDeclOf(id, props)`. Use two: Freeform's current document (`rulesetDocumentOf(freeform)`), and an old-shape Vis Itineris built from core-catalog's exported constants the way `sdk-tests/catalogueParity.test.ts:44-70` builds `VI_BEFORE` (it has dice/methods, settings, presets, selectors, a compendium).
4. One old-shape declaration read directly (not through `_rulesetDeclOf`): that `VI_BEFORE`-style object with an `id`. Old view = its own fields / the SDK functions on it. **If this case diverges, do not change the layer to hide it and do not drop or skip the case: keep the assertion (it will fail), and report the exact differing values** — it is a finding the supervisor must judge and report. The same applies to any other case that diverges.
For each ruleset, assert equality (order-sensitive: compare `JSON.stringify` of the ordered form as well as `toEqual`) of:
- `selectorsOf` vs `rulesetSelectors(view)` as entry arrays; `selectorFamilyOf` vs `rulesetSelectorFamily(view, s)` for every selector;
- `statsOf` vs `view.stats`; `repertoiresOf` vs `view.repertoires`; `libraryOf` vs `view.compendium`;
- `ownConventionsOf` vs `normaliseRuleset(view).conventions`;
- `sessionConventionsOf` vs `rulesetConventionsFor(view, values)` and `normalisedConventionsOf(that)` vs today's `conventionsOf({ conventions: that, ruleset: view })` (import from `./engine`), for: no values, every preset's values, and every single (setting, choice);
- `settingDeclsOf` / `presetDeclsOf` vs SDK `settingsOf` / `presetsOf`; `settingValuesOf` / `presetOfValues` vs `rulesetSettingValues` / `rulesetPresetOf` for the same value sets;
- `checkMethodFor` vs `rulesetCheckMethod` for every selector and for `undefined`;
- `turnEconomyLine(sessionConventionsOf(...))` vs `turnEconomyLine(rulesetConventionsFor(...))` (`engine.ts:597`), and the `degrees` of both.
`view` for a registered ruleset is the registered declaration itself (its hung fields are the old view).

## Rules (quoted; they bind you)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." For this lane: workers never run `sdk:build` at all; never `npm run build`, never vite.
- Never `git checkout` / `git restore`. Never `prettier --write`. Never `kill -9`, never `pkill -f`; never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w1-N.log 2>&1"` (long waits on the lock are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w1-tsc.log 2>&1`. Foreground `sleep` is blocked; to wait use `read -t N < <(tail -f /dev/null)`.
- No migration, table, setting, socket event, or new/renamed/removed published SDK name. You do not edit the SDK at all.
- An existing assertion is never loosened or deleted. Comments state the rule, never history. No other product names in any file.
- Decide implementation inside the item; anything outside **Files owned** is reported, not done.

## Done means
`sections.ts` and `sections.parity.test.ts` exist; functionRun.ts changed only as stated; run `src/lib/server/rulesets/sections.parity.test.ts src/lib/server/rulesets/functionRun.test.ts src/lib/server/rulesets/engine.test.ts` green (or the parity divergences listed); tsc clean for your files. Report (your final message): changed files; each export with file:line; every parity case and its result; any divergence with the exact differing values; test commands with real results and log paths; Noticed, not done.
