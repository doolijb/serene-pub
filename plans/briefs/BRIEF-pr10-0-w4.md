# BRIEF pr10-0-w4 — port the other server readers to the reading layer — 2026-12-01

You are a `lane-worker` for lane pr10-0 (supervisor: the pr10-0 lane supervisor). Repo `/home/jody/github/serene-pub`. A second worker (w3) is porting engine.ts, scripts.ts, functionRun.ts, methods.ts and common.ts at the same time; never touch its files.

## Goal
A behaviour-preserving port. The server readers stop reading the old-shape view of a ruleset and ask the reading layer `src/lib/server/rulesets/sections.ts` instead (read it first, whole: its header states its rules; its exports are `sectionsOf`, `statsOf`, `selectorsOf`, `selectorFamilyOf`, `repertoireOf`, `repertoiresOf`, `libraryOf`, `settingDeclsOf`, `presetDeclsOf`, `settingValuesOf`, `presetOfValues`, `ownConventionsOf`, `sessionConventionsOf`, `normalisedConventionsOf`, `checkMethodFor`). `src/lib/server/rulesets/sections.parity.test.ts` proves each export equals the old reading. **Nothing a person, a session, a plugin, a script or a stored row sees may change.** You change where a reader asks, never what it is told.

## Files owned (the only files you may edit)
- `src/lib/server/rulesets/read.ts`
- `src/lib/server/rulesets/resolve.ts`
- `src/lib/server/rulesets/conventions.ts`
- `src/lib/server/rulesets/settings.ts`
- `src/lib/server/rulesets/tryOut.ts`
- `src/lib/server/rulesets/replies.ts`
- `src/lib/server/lorebooks/rulesLists.ts`
- `src/lib/server/lorebooks/starterKits.ts`

## The sites (verify each line number yourself; port each exactly)
- conventions.ts: `settingValues` → `settingValuesOf`, `presetOf` → `presetOfValues`, `conventionsFor` → `sessionConventionsOf` (keep the three exported names and signatures: settings.ts and resolve.ts import them); update its header comment to state the rule as it now is (the layer reads the ruleset; the SDK's rules run on its answers).
- settings.ts: SDK `settingsOf(decl)` / `presetsOf(decl)` (:156, :174-175, :240, :252) → `settingDeclsOf(decl)` / `presetDeclsOf(decl)`.
- read.ts: `decl.repertoires` (:246) → `repertoiresOf(decl)`; `_entryTypeAsRepertoire(et)` (:401) → `repertoireOf(et)`; `ruleset.stats` (:418) → `statsOf(ruleset)`; `ruleset.repertoires.find(...)` (:472) → `repertoiresOf(ruleset).find(...)` keeping the `?? entryTypeRepertoire(...)` fallback as is; `ruleset.repertoires.map(...)` (:494) → `repertoiresOf(ruleset).map(...)` (the Map built there must come out identical, duplicates included).
- resolve.ts :1181-1182: the dynamic `rulesetSelectors` import → `selectorsOf` from `./sections` (keep the `i18nText` import as it is).
- tryOut.ts: `_entryTypeAsRepertoire(e)` (:253) → `repertoireOf(e)`; `decl.stats` (:269) → `statsOf(decl)`; `decl.repertoires` and `decl.compendium?.rows` (:287-288) → `repertoiresOf(decl)` / `libraryOf(decl)?.rows`; `rulesetSettingValues(decl, …)` (:350) → `settingValuesOf(decl, …)`. First find out what `decl` is at each site (a registered declaration, `_rulesetDeclOf`'s result, or a bare document): the layer reads a ruleset's `id` for attribute slots, and the answer must equal what the site read before for every caller. If it would not, leave the site and report why.
- replies.ts :184: `(ruleset.repertoires ?? []).map((r) => r.id)` → `repertoiresOf(ruleset).map((r) => r.id)`.
- lorebooks/rulesLists.ts: `rules.repertoires.find(...)` (:60) → `repertoiresOf(rules).find(...)`; `rules.compendium` (:69, :180, :196, :210) → `libraryOf(rules)` (keep every null/undefined branch identical).
- lorebooks/starterKits.ts :871: `ruleset?.repertoires.find(...)` → `(ruleset ? repertoiresOf(ruleset) : undefined)?.find(...)` or equivalent with identical undefined handling.
- Any other read in your files of `.stats`, `.repertoires`, `.selectors`, `.compendium`, `.conventions`, `.difficultyBands`, `.settings`, `.presets` **off a ruleset declaration or document** → the layer. `owner.repertoires` / `HeldRepertoire.repertoire` are the engine's own owner view, not the declaration: leave them. Wire shapes sent to the client (`repertoiresOnWire` etc.) are not declarations: leave them.
- Remove SDK imports that become unused. The old-shape TYPES stay where still used: they are the answer shapes.

## Hard constraints (each is a stop-and-report: do not work around it)
- Script envelopes stay byte-for-byte (`src/lib/server/rulesets/envelopes.test.ts` must stay green unchanged).
- Prompt text and every socket payload a person's client receives stay byte-for-byte. The reference fixtures (`src/lib/server/pipelines/registrations/fixtures/**`, `routines/**/fixtures/**`, any `*.json` fixture) are never edited or re-recorded.
- Stored data: no migration, no data upgrade, no boot pass, no change to any stored id or key. Do not touch `src/lib/server/db/dataUpgrades/**` (they read stored documents in the shape before sections on purpose).
- Timed effects, named fallbacks and turn counting keep their behaviour exactly; do not "fix" or tidy anything.
- No published name removed or renamed; no change to `sections.ts` (if the layer lacks an answer you need, stop and report what and where); no change to any test file. An existing assertion is never loosened or deleted.
- If a site cannot be ported without a change in what it returns, leave it as it is and report it with file:line and the reason.

## Rules (quoted; they bind you)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." For this lane: workers never run `sdk:build` at all; never `npm run build`, never vite.
- Never `git checkout` / `git restore`. Never `prettier --write` (the existing files do not pass `--check`; that is not a gate — match the surrounding style by hand). Never `kill -9`, never `pkill -f`; never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w4-N.log 2>&1"` (another worker shares the lock; long waits are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w4-tsc.log 2>&1`; errors in w3's files are not yours — say so. Foreground `sleep` is blocked; to wait use `read -t N < <(tail -f /dev/null)`.
- No migration, table, setting, socket event, or new/renamed/removed published SDK name. Comments state the rule, never history. No other product names in any file.

## Done means
Every site above ported (or reported); `grep` shows none of `rulesetSelectors`, `normaliseRuleset`, `rulesetConventionsFor`, `rulesetSettingValues`, `rulesetPresetOf`, SDK `settingsOf` / `presetsOf`, `_entryTypeAsRepertoire`, `sectionsLegacyView`, `sectionsConventions`, `sectionsSettings` called in your files, and no old-shape field read off a declaration. Run green: `src/lib/server/rulesets/tryOut.test.ts src/lib/server/rulesets/settings.int.test.ts src/lib/server/rulesets/replies.test.ts src/lib/server/rulesets/resolve.int.test.ts src/lib/server/rulesets/memberForm.int.test.ts src/lib/server/rulesets/pubRulesets.int.test.ts src/lib/server/rulesets/bookRules.test.ts src/lib/server/rulesets/rollForms.test.ts src/lib/server/rulesets/rulesActions.test.ts src/lib/server/rulesets/piecesOnWire.test.ts src/lib/server/rulesets/envelopes.test.ts src/lib/server/rulesets/sections.parity.test.ts`, plus every test file next to `lorebooks/rulesLists.ts` and `lorebooks/starterKits.ts` (find them: `ls src/lib/server/lorebooks/ | grep -i -E "rules|starter"`); tsc clean for your files. Report (your final message): each site with file:line before → after; what `decl` is at each tryOut site; what still reads an old-shape name in your files and why; tests with real results and log paths; Noticed, not done.
