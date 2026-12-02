# BRIEF pr10-0-w3 — port the engine's reads to the reading layer — 2026-12-01

You are a `lane-worker` for lane pr10-0 (supervisor: the pr10-0 lane supervisor). Repo `/home/jody/github/serene-pub`. A second worker (w4) is porting other files at the same time; never touch its files.

## Goal
A behaviour-preserving port. The rules engine stops reading the old-shape view of a ruleset and asks the reading layer `src/lib/server/rulesets/sections.ts` instead (read it first, whole: its header states its rules; its exports are `sectionsOf`, `statsOf`, `selectorsOf`, `selectorFamilyOf`, `repertoireOf`, `repertoiresOf`, `libraryOf`, `settingDeclsOf`, `presetDeclsOf`, `settingValuesOf`, `presetOfValues`, `ownConventionsOf`, `sessionConventionsOf`, `normalisedConventionsOf`, `checkMethodFor`). `src/lib/server/rulesets/sections.parity.test.ts` proves each export equals the old reading. **Nothing a person, a session, a plugin, a script or a stored row sees may change.** You change where the engine asks, never what it is told.

## Files owned (the only files you may edit)
- `src/lib/server/rulesets/engine.ts`
- `src/lib/server/rulesets/scripts.ts`
- `src/lib/server/rulesets/functionRun.ts`
- `src/lib/server/rulesets/methods.ts`
- `src/lib/server/rulesets/common.ts`

## The sites (verify each line number yourself; port each exactly)
- engine.ts `rulesetSelectors(input.ruleset)` (:176, :461, :486, :748, :1243) → `selectorsOf(input.ruleset)`.
- engine.ts `selectorFamily` (:194-196): `rulesetSelectorFamily(input.ruleset, selector)` → `selectorFamilyOf(input.ruleset, selector)`.
- engine.ts `conventionsOf` (:284-315): the ruleset's own path (`normaliseRuleset(input.ruleset).conventions`) → `ownConventionsOf(input.ruleset)` (the layer memoises per declaration; drop the `OWN` map only if nothing else uses it); the session path (`normaliseRuleset({ conventions: raw, difficultyBands: input.ruleset?.difficultyBands }).conventions`) → `normalisedConventionsOf(raw, input.ruleset)`, keeping the `NORMALISED` cache keyed exactly as today. Same branches, same `input.ruleset` undefined handling.
- engine.ts `checkMethodOf` (:322-324): `rulesetCheckMethod({ stats: input.ruleset.stats, selectors: input.ruleset.selectors, conventions: conventionsOf(input) as RulesetConventions }, selector)` → `checkMethodFor(input.ruleset, conventionsOf(input), selector)`. Keep `checkMethodOf`'s signature (tests call it).
- engine.ts `repertoireTagged` (:333-337): `(input.ruleset.repertoires ?? [])` → `repertoiresOf(input.ruleset)`.
- engine.ts :1959 `(input.ruleset.stats ?? [])` → `statsOf(input.ruleset)`.
- Any other read in your files of `.stats`, `.repertoires`, `.selectors`, `.compendium`, `.conventions`, `.difficultyBands`, `.settings`, `.presets` **off a ruleset declaration** (`input.ruleset`, `decl`, `ruleset`) → the layer. `owner.repertoires` / `HeldRepertoire.repertoire` are the engine's own owner view, not the declaration: leave them.
- functionRun.ts :745 the decide envelope's `degrees`: `normaliseRuleset(input.conventions ? { conventions: input.conventions } : input.ruleset).conventions.degrees` → `(input.conventions ? normalisedConventionsOf(input.conventions, input.ruleset) : ownConventionsOf(input.ruleset)).degrees` (do not import `engine.ts` into functionRun.ts: import cycle). `src/lib/server/rulesets/envelopes.test.ts` pins this envelope byte for byte.
- scripts.ts `rulesetSelectors(input.ruleset)` (:218, :290) → `selectorsOf(input.ruleset)`. :401 already asks engine's `conventionsOf` — leave it.
- methods.ts `rulesetDecides` (:89-95): `normaliseRuleset(decl).conventions.methods` → `ownConventionsOf(decl).methods`; widen its parameter type to `object | null | undefined` only if the old type no longer compiles; callers must not change.
- common.ts `compendiumRow` (:82): `decl?.compendium?.rows` → `(decl ? libraryOf(decl) : undefined)?.rows` (keep null/undefined handling identical).
- Remove SDK imports that become unused. The old-shape TYPES (`RepertoireDecl`, `RulesetConventions`, `NormalisedConventions`, `CheckMethodDecl`) stay where still used: they are the answer shapes.

## Hard constraints (each is a stop-and-report: do not work around it)
- Script envelopes stay byte-for-byte (module bodies: `{ phase, function, ruleset, rigour, options, owner, bindings, event, session, settings }` + `check`, `degrees`, `answer`, `actor`, `aimedAt`, `blocks`, `outcomes`; legacy bodies: `values` keyed by selector, `pieces` keyed by repertoire id, `check.method { key, kind, options }`). `envelopes.test.ts` must stay green unchanged.
- Prompt text stays byte-for-byte (e.g. "A turn holds 3 actions and a reaction.", engine.ts:597). The reference fixtures (`src/lib/server/pipelines/registrations/fixtures/**`, `routines/**/fixtures/**`, any `*.json` fixture) are never edited or re-recorded.
- Timed effects, named fallbacks and turn counting (`expireTimed`, the `hp` / spell-points / long-rest / six-second fallbacks: engine.ts:1511, 2027-2029, 1910, 1976-1978; common.ts:109; `rounds.ts`) keep their behaviour exactly. Do not "fix" or tidy them.
- No published name removed or renamed; no change to `sections.ts` (if the layer lacks an answer you need, stop and report what and where); no change to any test file. An existing assertion is never loosened or deleted.
- If a site cannot be ported without a change in what it returns, leave it as it is and report it with file:line and the reason.

## Rules (quoted; they bind you)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." For this lane: workers never run `sdk:build` at all; never `npm run build`, never vite.
- Never `git checkout` / `git restore`. Never `prettier --write` (the existing files do not pass `--check`; that is not a gate — match the surrounding style by hand). Never `kill -9`, never `pkill -f`; never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w3-N.log 2>&1"` (another worker shares the lock; long waits are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w3-tsc.log 2>&1`; errors in w4's files (read.ts, resolve.ts, conventions.ts, settings.ts, tryOut.ts, replies.ts, lorebooks/*) are not yours — say so. Foreground `sleep` is blocked; to wait use `read -t N < <(tail -f /dev/null)`.
- No migration, table, setting, socket event, or new/renamed/removed published SDK name. Comments state the rule, never history. No other product names in any file.

## Done means
Every site above ported (or reported); `grep` shows none of `rulesetSelectors`, `rulesetSelectorFamily`, `normaliseRuleset`, `normaliseConventions`, `rulesetCheckMethod`, `rulesetConventionsFor`, `_entryTypeAsRepertoire`, `sectionsLegacyView`, `sectionsConventions`, `sectionsSettings` called in your files, and no old-shape field read off a declaration. Run green: `src/lib/server/rulesets/engine.test.ts src/lib/server/rulesets/methods.test.ts src/lib/server/rulesets/functionRun.test.ts src/lib/server/rulesets/scriptPhases.test.ts src/lib/server/rulesets/handlerWave3.test.ts src/lib/server/rulesets/timedEffects.test.ts src/lib/server/rulesets/spellPoints.test.ts src/lib/server/rulesets/expiryTasks.test.ts src/lib/server/rulesets/visItineris.test.ts src/lib/server/rulesets/zones.test.ts src/lib/server/rulesets/envelopes.test.ts src/lib/server/rulesets/sections.parity.test.ts src/lib/server/rulesets/catalogueRulesets.test.ts`; tsc clean for your files. Report (your final message): each site with file:line before → after; what still reads an old-shape name in your files and why; tests with real results and log paths; Noticed, not done.
