# BRIEF sdk-5-w3 — X4 app side: genre template fields administrator-only; warnings on the install report — 2026-11-18

Worker for lane `sdk-5` (the supervisor reads your report: return it as your final message, do not write a report file). Repository: `/home/jody/github/serene-pub` (the app). The SDK is already built with the new names; do not edit `../serene-pub-sdk` and do not run `sdk:build`. Another worker runs at the same time in other app files (prompts: `entities/prompts.ts`, `sockets/pipelines.ts`, `boot/registrySync.ts`, `config/library.ts`, `shared/sockets/types.ts`); another lane (`core-4`) edits `pipelines/runtime/host.ts`, `sessionEvents.ts`, `capPause.ts`, `loreMatch.ts`, `fireAction.ts`, `routines/evaluate.ts`, `attachments/*`, `sessions/speakerInCast.ts`, `plugins/providedBooks.ts`, `plugins/providedPrimers.ts`. Touch none of those.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner rulings: 2026-11-16 (G7) "SDK should ignore context/variable template exposure to users on build, possibly with a warning." · 2026-11-18 "Add a warning for genres and rulesets too".

New SDK names (built, exported from `@serene-pub/sdk`):
- `isTemplateSetting(key, decl?)` — true for a setting keyed `template` / `templates` / `variables` that does not source its options from a connection. The SDK's own key test for template exposure.
- `genreWarnings(decl: { id, shape })` — one sentence per genre `shape.fields` field that exposes a template to the owner (a genre field's reach defaults to `'owner'`, so an unmarked `template` field counts).
- `rulesetDocumentWarnings(doc)` — one sentence per ruleset document `options.fields` field keyed like a template that says `reach: 'owner'`.

1. **Genre template fields are administrator-only in core.** Today a genre field's reach defaults to `'owner'` (`src/lib/server/sessions/exposure.ts` `resolveGenreSettings` ~192: `reach: (decl.reach ?? "owner")`), and the owner's settings form shows every owner-reach genre field (`sessions/settingsForm.ts` 269–271: `const ownerVisible = s.reach === "owner"; if (!viewer.isAdmin && !ownerVisible) continue`). So a genre's `template` field reaches a session's owner (read-only, because the SDK's `resolveExposure` already sets `ownerSees: false` for it as model plumbing). In `resolveGenreSettings`, force `reach: "admin"` for a key where `isTemplateSetting(key, decl)` holds — import it from `@serene-pub/sdk`; do not restate the key list. Do not change `settingsForm.ts`. One line in the function's docblock saying so (G7).
2. **The install report carries a genre's and a ruleset's warnings.**
   - `src/lib/server/plugins/install.ts` `installPluginPackage` (~706–830): push `genreWarnings(g)` for each `pkg.manifest.genres` entry with a string `id` into `warnings` (the sentence already starts with the genre id; no prefix).
   - `src/lib/server/plugins/pluginRulesets.ts` `publishPluginRulesets`: `PluginRulesetsReport` gains `warnings: string[]` — `rulesetDocumentWarnings(d)` for each document it publishes (after the refusal checks pass). In `install.ts`, push each as `ruleset ${line}` beside the refused lines. These flow to `installPackageFromDir`'s `warnings` (`sockets/plugins.ts` ~967–987) unchanged — verify, do not edit that function.
   - The bundle path `plugins:install` (`sockets/plugins.ts` ~633–640) calls `publishPluginRulesets` and logs refusals with `console.warn`; log its new warnings the same way, one `console.warn` per line, and log `genreWarnings` for `params.manifest.genres` there too, beside the other `console.warn` lines. That handler's response is not changed.
   - Each warning reaches the report once (not twice through two paths).
3. Do **not** change the ruleset editor's findings list, `rulesets/settings.ts`, or `sockets/state.ts`.

## Files owned (edit only these)

`src/lib/server/sessions/exposure.ts` (`resolveGenreSettings` and its docblock), `src/lib/server/plugins/install.ts` (the warnings lines), `src/lib/server/plugins/pluginRulesets.ts`, `src/lib/server/sockets/plugins.ts` (only the `plugins:install` ruleset block ~625–645), and tests: `src/lib/server/sessions/exposure.test.ts`, `src/lib/server/sessions/settingsForm.int.test.ts`, `src/lib/server/plugins/pluginRulesets.int.test.ts`, and one existing test file that drives `installPluginPackage` or `installPackageFromDir` (find it: `grep -rln "installPluginPackage\|installPackageFromDir" src --include=*.test.ts`) — name it in your report.

## Files readable

Anything. `sessions/settingsForm.ts` 240–300, `sessions/exposure.ts` whole top docblock, `../serene-pub-sdk/sdk/src/exposure.ts` 120–180, `../serene-pub-sdk/sdk/src/genres.ts` (`genreWarnings`), `../serene-pub-sdk/sdk/src/rulesetDocument.ts` (`rulesetDocumentWarnings`).

## Tests to add

- `exposure.test.ts`: `resolveGenreSettings` with a declared `template: { type: 'string' }` field (no reach) returns `reach: 'admin'` for it, and an ordinary owner field keeps `'owner'`.
- `settingsForm.int.test.ts`: a session whose genre declares such a field — the owner's (non-admin) settings form has no field for it; an administrator's has it. Follow how the file already builds a genre with declared fields and a non-admin viewer.
- `pluginRulesets.int.test.ts`: a published document with `options.fields.template: { type: 'enum', label: 'Template', members: [{ key: 'a', label: 'A' }], default: 'a', reach: 'owner' }` is published (not refused) and `report.warnings` has exactly one line.
- The install test file: a package whose genre has `shape.fields.template` with `reach: 'owner'` installs and its report's `warnings` carries that genre's line once; if the file can also ship a ruleset easily, its line once too.

## How to run (one heavy command at a time across lanes: always through the shared lock)

From `/home/jody/github/serene-pub`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sdk-5-w3-<n>.log 2>&1"`
(always at least one path; never pipe vitest into `head`). Then read the log. Typecheck once at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` under the same lock, output to a log; report only errors in files you touched (other lanes are mid-edit).

## Rules (quoted; each has cost data or hours)

- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You do not build.)
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently.
- An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat. Views never toast. Members never see model plumbing.
- No new names beyond `PluginRulesetsReport.warnings`. Any other new exported name, setting, event or migration: stop and ask in your report.
- Standing failing app tests, left on purpose: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.
- Do what the brief says at the size it says. Anything else goes under **Noticed, not done**.

## Stop and ask (in your report, and stop that part) when

A behaviour choice not settled here; a new name not given here; a file outside **Files owned** must change; a test outside your files fails because of your change.

## Done means

The four test files pass (counts per file); `tsc` shows no error in a file you touched; `npx prettier --check` passes on each file you touched (or say it failed before you touched it, and how you know without stash/checkout — e.g. `git show HEAD:<path> | npx prettier --check --stdin-filepath <path>`).

## Report (your final message)

Changed files with one line each; tests run with counts; the install test file you used; **Noticed, not done**.
