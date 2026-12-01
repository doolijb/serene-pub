# BRIEF pgn-3-w1b — the owner slug: make the server tests green — 2026-11-19

Worker brief (lane pgn-3). Repository `/home/jody/github/serene-pub`; absolute paths only.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Where things stand (re-verify from disk; do not trust this summary blindly)

Worker pgn-3-w1 built the server half of "the pub's owner slug is one stored setting" (brief `plans/briefs/BRIEF-pgn-3-w1.md` — read it for the rules; do not redo its work). The column `system_settings.owner_slug` (migration `drizzle/0175_system_settings_owner_slug.sql`) is written only by `writeOwnerSlug` in `src/lib/server/admin/ownerSlug.ts`. The five mint paths (genre copy `createPubGenre`, ruleset `createPubRuleset`, pipeline fork `pipelines:fork`, composite `pipelines:composite:save`, variable layout references in `variableTemplates.ts`) resolve the owner through `ownerSlugForNewItem` and first-store it with `writeOwnerSlug(conn, slug, "first")` (`UPDATE … WHERE id = 1 AND owner_slug IS NULL`).

**59 tests in 13 files are red** because those test databases have no `system_settings` row (production seeds it in `defaults.ts:627`; `createTestDb()` does not), so the first store finds no row and refuses with "This pub's owner slug is '': …". The files (per w1):
- `src/lib/server/pipelines/entities/`: `pubGenres.int.test.ts`, `variableTemplates.int.test.ts`, `variableTemplates.writes.int.test.ts`, `contextTemplateFit.int.test.ts`
- `src/lib/server/rulesets/`: `pubRulesets.int.test.ts`, `archetypeCopies.int.test.ts`, `functionRemoval.int.test.ts`
- `src/lib/server/sockets/`: `pipelineDrafts.int.test.ts`, `pipelineComposites.int.test.ts`, `pipelinesVariableLayouts.int.test.ts`, `entries.pubRuleset.int.test.ts`, `sessionAdmin.sharedPipeline.int.test.ts`

## Do

1. In each red file's setup, seed the row the way 109 other test files already do: `await db.insert(schema.systemSettings).values({ id: 1 }).onConflictDoNothing()` (a test fixture; production code never inserts it — do **not** touch `src/lib/server/utils/testDb.ts`, `defaults.ts`, or add any insert to production code).
2. Then some files will mint under more than one owner in one database and get the stored-slug sentence (`This pub's owner slug is '…': everything made here is named under it. Reopen this form to use it.`). That refusal is correct behaviour. Fix the **test**, never the code: either use one owner throughout the file, or reset between tests with `db.update(schema.systemSettings).set({ ownerSlug: null }).where(eq(schema.systemSettings.id, 1))` in a `beforeEach` where the tests are independent. Do not weaken what a test asserts about the item it makes. If a test's point is two different owners (e.g. a plugin owner vs a pub owner), keep the point and reset the setting between the two writes; say which tests you did that in.
3. One small code change in `src/lib/server/admin/ownerSlug.ts` `ownerSlugSuggestion`: the `rulesets` arm must leave out a package's ruleset left retired by its uninstall (`rulesetOriginOf`, `src/lib/server/rulesets/origin.ts:17`: `created_by IS NULL AND retired_at IS NOT NULL` reads as a plugin's). Add `WHERE NOT (created_by IS NULL AND retired_at IS NOT NULL)` to that arm, and add one case to `src/lib/server/sockets/systemSettings.ownerSlugSuggestion.int.test.ts` (a retired, `created_by` null ruleset under `gone.plugin` plus nothing else → `suggested: null`). Edit tool only.
4. Do not change any other production file. If a red test cannot be made green without a production change, STOP and report the test, the assertion and why.

## Files owned
The 12 test files listed above, `src/lib/server/sockets/systemSettings.ownerSlugSuggestion.int.test.ts`, and `src/lib/server/admin/ownerSlug.ts` (item 3 only). Any other test file under the run scope below that turns out red for the same cause (no `system_settings` row) may get the same seed — name it.

## Test commands (shared lock, paths first, never `-u`, never pipe into `head`; one run at a time)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pgn-3-w1b-<n>.log 2>&1"`
Iterate on the red files first; finish with one run of the whole scope:
`src/lib/server/pipelines/entities src/lib/server/rulesets src/lib/server/sockets/pipelineDrafts src/lib/server/sockets/rulesets src/lib/server/sockets/pipelines src/lib/server/sockets/presetEditor src/lib/server/sockets/pipelineComposites src/lib/server/sockets/systemSettings src/lib/server/sockets/sessionAdmin src/lib/server/sockets/entries.pubRuleset src/lib/server/db src/lib/server/plugins src/lib/server/pipelines/config src/lib/server/adminLogbook src/lib/shared/conformance src/lib/shared/ownerSlug.test.ts src/lib/server/pipelines/runtime/statementFloor`
Standing reds left on purpose: `pipelines/config/panel/groups.int.test.ts`, `plugins/pluginDefaultConfigName.int.test.ts`, `plugins/pluginVariables.int.test.ts` (and `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts` if in scope). Anything else red: report it with its first error. Other lanes are editing other files at the same time; a red test whose cause is not owner-slug related is reported, not fixed.
Typecheck at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` → 0.

## Rules
- Changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This task runs no `sdk:build`, no `npm run build`, no npm install, no `vite dev`, no `db:generate`; never touch `build/`; signal no process you did not start; never `kill -9`.)
- No git command that changes the index or working tree. Inside `db.transaction(async (tx) => …)` only `tx`. Comments state the rule, never history ("no longer", "used to", "previously", "now" fail a ratchet).

## Report (final message; no report file)
Files changed (what in each, one line); tests where you reset the setting or aligned owners and why; the final scope run's pass/fail/skip counts and log path; any red left with its first error; tsc result; Noticed, not done.
