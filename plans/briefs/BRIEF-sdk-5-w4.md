# BRIEF sdk-5-w4 — PR3 app server side: a prompt's pipeline, from the manifest and from the administrator — 2026-11-18

Worker for lane `sdk-5` (the supervisor reads your report: return it as your final message, do not write a report file). Repository: `/home/jody/github/serene-pub` (the app). The SDK is already built; do not edit `../serene-pub-sdk` and do not run `sdk:build`. Another worker runs at the same time in `sessions/exposure.ts`, `plugins/install.ts`, `plugins/pluginRulesets.ts`, `sockets/plugins.ts`; another lane (`core-4`) edits `pipelines/runtime/host.ts`, `sessionEvents.ts`, `capPause.ts`, `loreMatch.ts`, `fireAction.ts`, `routines/evaluate.ts`, `attachments/*`, `sessions/speakerInCast.ts`, `plugins/providedBooks.ts`, `plugins/providedPrimers.ts`. Touch none of those. The admin pages (`src/lib/client/admin/sections/prompts/*`) are the next worker's; do not edit them.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner rulings: **PR3** (2026-11-18) "Add both: a pipeline choice on a prompt for administrators, and a manifest field for plugins". **P1** (2026-11-17) "Prompts should always be listed under a specific. Offer all for that node/pipeline to any user that owns a session. Only show disabled/hidden prompts to admins for use." **PR2** (2026-11-18) "A switched-off plugin's prompts are offered to nobody".

`pipeline_prompts.created_for_spec_id` (FK `pipeline_specs.id`) files a prompt under one pipeline; null = administrators only (`src/lib/server/pipelines/entities/prompts.ts` 609–643 `promptsOffered` — read its rules; it is not changed). **No migration.**

The SDK's `PromptDecl` (manifest `prompts[]`) gained `forPipeline?: string`: a versionless pipeline id (`acme:spec/x`, the same string as `pipeline_specs.slug`). The build refuses an id in the package's own namespace that the package does not declare; another package's id is accepted.

### (b) The manifest field, imported

In `src/lib/server/pipelines/boot/registrySync.ts`:
1. `declaredTemplateSeeds` (~1270): for a `prompts[]` declaration, carry `forPipeline` onto the seed it builds **only when it is a string** (`as TemplateSeed & { forPipeline?: string }` — the SDK's `TemplateSeed` type does not get the field; do not edit the SDK). If the SDK's `templateSeedProblems` refuses an unknown key, carry it beside the seed in the `declared` map instead and say so.
2. `writeTemplateSeed` (~1401) — not `projectionOf`, which is synchronous and has no db: for kind `prompts`, resolve the seed's `forPipeline` to the local `pipeline_specs.id` by `slug`; a non-string value or a pipeline not installed resolves to `null`. Write it as `createdForSpecId` on insert **and on every refresh** — a shipped prompt's pipeline is its source's; the manifest wins on every sync (core's own rows are rewritten every boot by `boot/seedPrompts.ts` ~175 the same way; leave that file alone).
3. Rewrite `projectionOf`'s comment on `createdForSpecId` (it says a manifest cannot carry one) to state the rule: null here; `writeTemplateSeed` resolves `forPipeline`. Rewrite the stale sentence in `syncPluginTemplates`' docblock (~1497–1502, "…is selected by nothing until one of them selects it. There is nothing to approve.") so it is true: a prompt the package files under a pipeline (`forPipeline`) is offered to session owners on that pipeline's steps from the moment it lands; everything else waits for an administrator to select it.
4. Ordering: a plugin's pipeline rows must exist before `syncPluginTemplates` resolves the id. Check both callers (`src/lib/server/plugins/index.ts` ~254 at boot, `src/lib/server/sockets/plugins.ts` ~399 on install/enable via `syncDeclarations`) and `install.ts` (`projectPluginPackage` writes spec rows before `syncDeclarations` runs). Also: a prompt naming another package's pipeline that is installed later — does that later install's sync refresh it? Report what you find with file:line. **Do not restructure** ordering; if it cannot be guaranteed, report it.

### (a) The administrator's choice

5. `entities/prompts.ts`:
   - An exported `assertPipelineUsesPool(db, specId, nodeDefinitionId, slot)`: throws `PromptNotUsableError` unless the spec exists, has an active version, and one of that version's declarations (`declarations(db, versionId)`, already imported) is `control === "prompts-ref"` with `poolKeyFor(d.nodeDefinitionId) === poolKeyFor(nodeDefinitionId)` and `d.slot === slot`. Sentences: unknown spec → `That pipeline is not installed.`; no step → `'<spec name>' has no step that uses this prompt, so it could never offer it. Pick a pipeline from the list.`
   - `updatePrompt`'s patch gains `createdForSpecId?: number | null`. The existing immutable refusal stays first (a shipped row — core's or a plugin's, `isImmutable` — is never changed here; the administrator copies it first). A number is checked with `assertPipelineUsesPool` against the row's own pool; `null` clears it. Written in the same explicit-field `set` (keep the comment about why fields are named explicitly).
6. `src/lib/server/sockets/pipelines.ts`:
   - `pipelines:libraryUpdatePrompt` (~2241): accept `params.createdForSpecId` (`number | null`, absent = unchanged) and pass it into `updatePrompt` (include it in the "anything to update" condition).
   - `pipelines:libraryClonePrompt` (~2198): accept `params.createdForSpecId`; when a number, `assertPipelineUsesPool` against the source row's pool before `duplicatePrompt(db, id, name, createdForSpecId)`. Absent or null → null, as today.
   - Both are already administrators only (`libraryGate`); keep it.
7. `src/lib/shared/sockets/types.ts`: `Pipelines.LibraryPromptWrite.CloneParams` and `UpdateParams` gain `createdForSpecId?: number | null` with a one-line TSDoc; `Pipelines.Library.LibraryPipeline` gains `specId: number`; `Pipelines.Library.LibraryPrompt` gains `createdForSpecId: number | null`. `src/lib/server/pipelines/config/library.ts`: fill both (`LibraryPipeline.specId = spec.id`; `LibraryPrompt.createdForSpecId = p.createdForSpecId ?? null`), with the same TSDoc in its own interfaces. These are the only new names you add.

## Files owned (edit only these)

`src/lib/server/pipelines/boot/registrySync.ts` (the template-seed functions and their docblocks), `src/lib/server/pipelines/entities/prompts.ts`, `src/lib/server/sockets/pipelines.ts` (the two library prompt handlers), `src/lib/server/pipelines/config/library.ts` (the two fields), `src/lib/shared/sockets/types.ts` (the four fields), and tests: `src/lib/server/pipelines/entities/prompts.int.test.ts`, `promptsOffered.test.ts`, `promptsOffered.int.test.ts`, `src/lib/server/pipelines/boot/pluginTemplates.int.test.ts`, `registrySync.int.test.ts`.

## Files readable

Anything. `entities/promptPool.ts` (`poolKeyFor`), `config/panel` (`declarations`, `Decl`), `boot/seedPrompts.ts`, `plugins/install.ts`, `plugins/index.ts`, `sockets/plugins.ts`, `../serene-pub-sdk/sdk/src/announce.ts` (`PromptDecl.forPipeline`), `../serene-pub-sdk/sdk/src/templateIds.ts` (`templateSeedProblems`).

## Tests to add

- `prompts.int.test.ts`: on an owned (non-immutable) prompt, set `createdForSpecId` to a pipeline whose step uses its pool, then clear it to null (row reads back each time); a pipeline with no step using the pool is refused with the sentence; an immutable row is refused (even with only `createdForSpecId` in the patch).
- `pluginTemplates.int.test.ts`: a plugin manifest prompt with `forPipeline` naming an installed pipeline → its row's `created_for_spec_id` is that spec's id, and a second sync keeps it (and rewrites it if someone changed the row in between); one naming a pipeline not installed → null; a non-string `forPipeline` → null; `promptsOffered` with `administrator: false` on that pipeline offers the imported prompt to the session's owner; with the plugin switched off (`pluginsOff`) it is offered to nobody (use the real off-set reader the other tests use, if any).
- Keep `promptsOffered.test.ts` / `promptsOffered.int.test.ts` / `registrySync.int.test.ts` green; add a case only if a rule above is untested there.

## How to run (one heavy command at a time across lanes: always through the shared lock)

From `/home/jody/github/serene-pub`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sdk-5-w4-<n>.log 2>&1"`
(always at least one path; never pipe vitest into `head`). Then read the log. Typecheck once at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` under the same lock, output to a log; report only errors in files you touched (other lanes are mid-edit).

## Rules (quoted; each has cost data or hours)

- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You do not build.)
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently.
- Migrations are generated, never hand-written; this change needs none — if you think it does, stop and ask. Never seed a row at a hardcoded id.
- An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Sockets: one domain context per event family is the only listener and the only place that toasts; a scoped event carries its scope key in the payload. (These handlers answer the asker; keep their shape.)
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat. Members never see model plumbing.
- The only new names: `assertPipelineUsesPool`, `LibraryPipeline.specId`, `LibraryPrompt.createdForSpecId`, the two params' `createdForSpecId`. Anything else (setting, event, table, migration, name): stop and ask.
- Standing failing app tests, left on purpose: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.
- Do what the brief says at the size it says. Anything else goes under **Noticed, not done**.

## Stop and ask (in your report, and stop that part) when

A behaviour choice not settled here; a new name not given here; a migration; a file outside **Files owned** must change; a test outside your files fails because of your change.

## Done means

The five test files pass (counts per file); `tsc` shows no error in a file you touched; `npx prettier --check` passes on each file you touched (or say it failed before you touched it and how you know).

## Report (your final message)

Changed files with one line each; the refusal sentences; tests run with counts; the ordering finding (item 4) with file:line; **Noticed, not done**.
