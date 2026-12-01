# BRIEF tq-1-w3 — make the genre starter template build clean on genre defaults; two test fallouts — 2026-11-19

Worker of lane tq-1 (supervisor writes this). Report back in your final message; do not write report files.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Where things stand
Lane tq-1 added (SDK repo `/home/jody/github/serene-pub-sdk`, already built): `ExtensionDecl.turnOrderOptions`, `turnOrderOptionFindings`, and `autoAdvanceWarnings` (through `genreWarnings`, CLI code `W_AUTO_ADVANCE`): a genre with no `shape.fields.autoAdvance` is warned; one with it and no `autoAdvanceRuns` (field, `settings` pin, or `defaults.settings`) is warned too.

Worker w2 changed the scaffold's genre template so the genre declares `fields: { autoAdvance: AUTO_ADVANCE_FIELD }` and calls `withGenreDefaults` in `genre.ts.tmpl` with one turn order registration and `settings: { autoAdvanceRuns: 'next' }`. **It fails**: a genre that states defaults names its create pipeline (and the rest) by registration (`createPipelineFindings`, `sdk/src/declarations.ts` ~512), so every `--genre` scaffold now reads `genre '…' has no create pipeline` (log `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-1-sup-sdktest-1.log`, search `scaffoldPlugin.test.ts`). The genre cannot register its own create/respond pipelines in `genre.ts` because they import the genre (`guides/genres-presets-and-routines.md` § "The genre's defaults" says: state defaults with `withGenreDefaults` where the pipelines are, and ship the returned genre).

## Goal
1. A freshly scaffolded genre plugin (every `--genre` combination) compiles with **no finding at all** (the existing `assertClean` tests), with no `W_AUTO_ADVANCE`, with one turn order option registered on Turn order asked marked `default: true` in the genre's defaults, and Auto-advance's extent stated (`autoAdvanceRuns: 'next'`). The `whole`, `zipped` and `runnable` scaffold tests pass, and the typecheck tests (`tc-genre…`) pass.
2. Two existing tests read the new warning: fix their assertions, nothing else.

## Files owned (edit only these)
- `/home/jody/github/serene-pub-sdk/cli/templates/plugin/genre/src/genre.ts.tmpl`
- `/home/jody/github/serene-pub-sdk/cli/templates/plugin/base/src/index.ts.tmpl` (the `{{#genre}}` parts)
- `/home/jody/github/serene-pub-sdk/cli/templates/plugin/base/README.md.tmpl` only if it lists what the genre files hold and is now wrong
- `/home/jody/github/serene-pub-sdk/sdk-tests/scaffoldPlugin.test.ts` (keep every existing assertion; adjust only the expectations the template change moves, e.g. the new test's manifest reading, and say each)
- `/home/jody/github/serene-pub-sdk/sdk-tests/widgetDecls.test.ts` ~line 444–447: `found.warnings` deepEqual gains the genre's Auto-advance warning, or filter out `/declares no Auto-advance/` before comparing — pick the one-line change; the test is about the layout warning.
- `/home/jody/github/serene-pub-sdk/sdk-tests/plugin.test.ts` ~line 1830–1838 (`a declared document that is not on disk is not this pass's finding`): the `unified-plugin` fixture's genre declares no Auto-advance, so `check` prints a `W_AUTO_ADVANCE` warning instead of `compiled cleanly`. Keep `r.code === 0`; replace the `compiled cleanly` match with assertions that say what the test means: no finding names `ui/tally.html`, and no error (`[E_`) is printed. Do not edit the fixture.

**Do not edit any SDK source (`sdk/src`, `cli/src`, `core-catalog`, `conformance`)**, not even `cli/src/scaffoldPlugin.ts` beyond what is there. If the template cannot build clean without an SDK source change, stop and report exactly the finding and where it comes from.

## How (suggested; you decide the structure inside the owned files)
- `genre.ts.tmpl`: declares the genre with `genre()` (with `fields: { autoAdvance: AUTO_ADVANCE_FIELD }`) and exports it; keeps `TURN_ORDER_SPEC_ID`, `CAUSES` and `turnOrder = roundRobinTurnOrder(<genre>, { id })` if they still fit there. No `withGenreDefaults` here.
- `index.ts.tmpl` (`{{#genre}}`): `withGenreDefaults(<genre>, { registrations: [...], settings: { autoAdvanceRuns: 'next' } })` where the pipelines are — registrations for the create pipeline (`coreEvents.sessionCreated`), the reply (`coreEvents.messageRespond`), the turn order option (`register(coreEvents.turnOrderAsked, turnOrder, { label: 'Round robin', when: { on: 'event.asked', in: CAUSES }, default: true })`) and whatever else the package pass then asks of a genre on defaults (read each finding and follow its fix; e.g. the guide's example registers `coreEvents.messageOffered` → `use('core:spec/save-message')`). Ship the returned genre in `genres`; the preset names it. Keep the guide's habit: the registrations in an object a preset can name (`export const registrations = { create, respond, turnOrder, … }`).
- With `--action`: the action specs must still be included as today (`actions: { include: [ask, answer] }` on the preset) and compile clean.
- Comments in the template's voice, with `✎ CHANGE:` where an author would change something. Comments state the rule, never history.

## Test commands (heavy, one at a time across lanes, under the shared lock; logs in the scratchpad, never in a repo)
The SDK dist is current for SDK sources; templates are read at run time, so template edits need no rebuild. Do not run `sdk:build` unless you are told an SDK source changed (you change none).
- `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx tsx --test scaffoldPlugin.test.ts widgetDecls.test.ts plugin.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-1-w3-test-<n>.log 2>&1"`
- `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock … bash -c "npx tsc --noEmit > …/tq-1-w3-tsc-<n>.log 2>&1"` (same wrapper).
- Another lane holds the same lock for its tests: wait for it, never bypass it. Never pipe test output into `head`.

## Rules (quoted; they apply to you)
- New files with Write; changes to existing files with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. No git command that changes the index or working tree in either repo.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."
- Never `git checkout` / `restore` / `stash` in `/home/jody/github/serene-pub-sdk`.
- No new published names. Template-local identifiers are fine; list them in the report.
- Comments state the rule, never history ("no longer", "used to", "previously", "now" are counted). No other product's name in any file. It is a session, never a chat.
- Do what this brief says at its size. Anything else goes under **Noticed, not done**.

## Done means
- `scaffoldPlugin.test.ts`, `widgetDecls.test.ts`, `plugin.test.ts` green; sdk-tests `tsc --noEmit` clean.
- Report (final message, under 350 words): files changed; the template's final structure in three lines; each finding you had to satisfy and how; test counts and log paths; deviations; Noticed, not done.
