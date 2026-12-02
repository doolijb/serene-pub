# BRIEF pr10-0-w2 — pins before the port: script envelopes and Freeform's before-values — 2026-12-01

You are a `lane-worker` for lane pr10-0 (supervisor: the pr10-0 lane supervisor). Repo `/home/jody/github/serene-pub`; SDK at `/home/jody/github/serene-pub-sdk`.

## Goal
Two tests that pin, from the CURRENT code, things a later port must keep byte-for-byte. Both must be green against today's code. You change no source file.

### A. Script envelope pin (app): NEW `src/lib/server/rulesets/envelopes.test.ts`
A stored script body never sees the ruleset document; it sees fields the host derives. Pubs hold scripts written against these, so the port must keep every envelope field identical:
- Module bodies get `{ phase, function, ruleset: id, rigour, options, owner, bindings, event, session, settings }` plus, per phase, `check`, `degrees`, `answer`, `actor`, `aimedAt`, `blocks`, `outcomes` (`src/lib/server/rulesets/functionRun.ts:433-459`; the decide phase's `degrees` from `normaliseRuleset(...).conventions.degrees`, :745).
- Legacy bodies (`pipeline_scripts` rows by `seedKey`) get `values` keyed by selector, `pieces` keyed by repertoire id, and on a check `check.method { key, kind, options }` (`src/lib/server/rulesets/scripts.ts:33-45, 182-197, 401`, and `checkScriptDriver` :359).
Pin the envelope for **one shipped function of each kind**: a value function (module body), a changing function (module body), a deciding function's `decide` envelope (with `degrees`), and a legacy body (Vis Itineris's seeded scripts — e.g. `core:script/vis-itineris-derive` (derived) and `core:script/vis-itineris-heighten-spell` (pre-roll, carries `check.method`)). Use shipped rulesets from `@serene-pub/core-catalog` (Vis Itineris, Wherewithal) and shipped function modules from core's function catalogue; read `functionRun.test.ts`, `scriptPhases.test.ts`, `visItineris.test.ts`, `handlerWave3.test.ts` and `sandbox.ts` for how existing tests drive these phases. Capture the envelope by giving the run a sandbox / script runner that records what it is handed (`RulesetScriptDeps.run`, `sandboxScriptRunner`, `FunctionRunDeps.sandbox` — find the narrowest seam that sees the exact object a body receives) and returns a neutral answer. Assert the captured envelope with `JSON.stringify(...)` equality against an inline expected literal (key order matters: a script may iterate keys), written from what today's code produces. Strip nothing except values that are not deterministic (say which, if any). Keep each pin readable: one `it` per kind, the expected object inline.

### B. Freeform's before-values (SDK): NEW `/home/jody/github/serene-pub-sdk/sdk-tests/freeformSections.test.ts`
Freeform (`core:ruleset/freeform@1`, `core-catalog/src/registry/rulesets.ts:179-210`) is still declared in the shape before sections; a later step rewrites it in sections. Capture from the current build, as inline literals in the test, so the rewrite must keep them:
- its id; every derived entry type: ids (`core:entry/freeform.<…>@1`) AND each derived entry type declaration in full (`rulesetEntryTypeDecls` / `deriveRulesetEntryTypes` / `getEntryType` — find what the registry derives; pin what a lorebook would show);
- `rulesetEntryable(decl)`; `rulesetSections(decl)` (the whole object, as a literal or as a canonical digest **plus** the literal of its `options`, `outcomes`, `time`, `entryTypes` ids/visibility/tags/holders/renderDepth/entryable); its options (`rulesetSections(decl).options`, SDK `settingsOf(decl)`, `presetsOf(decl)` — expected empty/undefined; pin exactly what they are);
- `normaliseRuleset(decl).conventions`; `rulesetSelectors(decl)` entries; `rulesetDecides(decl)`; `rulesetProvides(decl)` if exported; `rulesetContext(decl)` repertoire ids and time unit;
- the document the editor reads: `rulesetInSections(rulesetDocumentOf(decl))` as a canonical digest (`canonicalize` + sha256, as `sdk-tests/catalogueParity.test.ts:43` does) and, separately, `rulesetDocumentOf(decl)`'s digest **recorded in a comment only** (the rewrite is expected to move the raw document; do not assert it).
Look at `sdk-tests/catalogueParity.test.ts` and `rulesetEntryTypes.test.ts` for patterns and imports (`../core-catalog/src/index.js`). Write every expected value as a literal captured by running the code now (a throwaway script is fine; keep it in the scratchpad, not the repo).

## Files owned (the only files you may create)
- NEW `src/lib/server/rulesets/envelopes.test.ts`
- NEW `/home/jody/github/serene-pub-sdk/sdk-tests/freeformSections.test.ts`
Throwaway scripts: only under `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`, named `pr10-0-w2-*`.

## Files readable
Anything.

## Rules (quoted; they bind you)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." For this lane: workers never run `sdk:build` at all; never `npm run build`, never vite.
- Never `git checkout` / `git restore` (and never in `../serene-pub-sdk`: most of it is uncommitted). Never `prettier --write`. Never `kill -9`, never `pkill -f`; never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- App tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pr10-0-w2-N.log 2>&1"` (long waits on the lock are normal; never bypass; never pipe vitest into head). SDK tests only as: `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock <same lock> systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx tsx --test --test-concurrency=2 <files> > <scratchpad>/pr10-0-w2-sdk-N.log 2>&1"`. Typecheck the app: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > <scratchpad>/pr10-0-w2-tsc.log 2>&1`. Foreground `sleep` is blocked; to wait use `read -t N < <(tail -f /dev/null)`.
- No migration, table, setting, socket event, or new/renamed/removed published SDK name. You edit no source file.
- An existing assertion is never loosened or deleted. Comments state the rule, never history. No other product names in any file.

## Done means
Both files exist and pass against today's code: `src/lib/server/rulesets/envelopes.test.ts` (vitest) and `sdk-tests/freeformSections.test.ts` (tsx --test). Report (your final message): changed files; for A, which shipped function/script each pin uses and the seam that captures it, any field stripped and why; for B, every pinned value's source call; test commands with real results and log paths; Noticed, not done.
