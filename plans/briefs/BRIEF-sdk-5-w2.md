# BRIEF sdk-5-w2 — PR3 SDK side: a prompt's `forPipeline` manifest field — 2026-11-18

Worker for lane `sdk-5` (the supervisor reads your report: return it as your final message, do not write a report file). Repository: `/home/jody/github/serene-pub-sdk` (most of it is uncommitted — never `git checkout` / `restore` / `stash` there). Another worker just finished in this repo (template-exposure warnings in `exposure.ts`, `genres.ts`, `declarations.ts` `declarationFindings`'s `warnings`, `cli/src/compiler.ts`); leave their lines as they are.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner ruling PR3 (2026-11-18): "Add both: a pipeline choice on a prompt for administrators, and a manifest field for plugins". This is the manifest half. In the app, `pipeline_prompts.created_for_spec_id` files a prompt under one pipeline: session owners are offered it on that pipeline's steps, and every other pipeline stops offering it (`promptsOffered`, app `src/lib/server/pipelines/entities/prompts.ts` ~609). A package has no way to say it; core resolves the new field to its local spec id at import (another worker, app side).

Build, additively (never remove or rename a published name):

1. `sdk/src/announce.ts` `PromptDecl` (~188–208): add `forPipeline?: string` with TSDoc:
   - what it is: the id of the pipeline (`<owner>:spec/<name>`, versionless — the spec's `id`) this prompt is filed under; session owners are offered it on that pipeline's steps, and other pipelines stop offering it. Absent: administrators only, as today.
   - it may name another package's pipeline (accepted; it resolves to nothing on a pub where that pipeline is not installed, and the prompt is then offered to administrators only);
   - ⚠ not `defaultForSpecs` (the app's column saying which pipelines' shipped configuration *starts* on a row — a different claim);
   - `@experimental`, `@ruling PR3`.
   **Only on `PromptDecl`** — not on `TemplateSeed` (`templateIds.ts`), not on any step.
2. `sdk/src/declarations.ts` `promptFindings` (~531): add optional parameters, additively: `promptFindings(prompts, ns?: string, declaredSpecs?: ReadonlyMap<string, AnnouncedSpec>)`. New refusals:
   - `forPipeline` present and not a string, or not a versionless spec id with an owner (`owner:slug`, no `@`; use `parseSpecId` from `identity.ts` plus the slug grammar `assertSpecId` uses — do not throw, return a sentence): `prompt '<slug>'.forPipeline is a pipeline id — '<owner>:spec/<name>'`.
   - when `ns` is given: `forPipeline` in the package's own namespace (`startsWith(\`${ns}:\`)`) that `declaredSpecs` does not hold → `prompt '<slug>' is filed under '<id>', which this package does not declare — declare that pipeline, or name one that exists`.
   - another package's id: accepted, and **not** added to `requires` (it is not an install requirement).
   State in the docblock that the own-namespace refusal is this function's own rule (new behaviour): it is not a copy of `configFindings`, which records another package's spec as a requirement; a prompt's pipeline never is one.
   In `declarationFindings` pass `p.ns` and `declaredSpecs` to it. Nothing else in `declarationFindings` changes.
3. Packaging: the CLI writes `prompts: e.prompts` verbatim (`cli/src/compiler.ts` ~2033) and `announce().build()` returns `prompts: this._prompts`; confirm `forPipeline` survives into the manifest and the announcement document (and through `defineExtension`, `sdk/src/extension.ts` ~619/918). Change code only if something strips it; say which.

## Files owned (edit only these)

`sdk/src/announce.ts` (only `PromptDecl`), `sdk/src/declarations.ts` (only `promptFindings`, its docblock, its call in `declarationFindings`, imports), `sdk/src/extension.ts` and `cli/src/compiler.ts` only if item 3 finds the field stripped, and tests `sdk-tests/announce.test.ts`, `sdk-tests/manifestM0Decls.test.ts` (add to them; keep the other worker's new tests intact).

## Files readable

Anything in either repo. `sdk/src/identity.ts` 20–60 (`parseSpecId`, `assertSpecId`), `sdk/src/declarations.ts` `configFindings` (~545), app `src/lib/server/pipelines/entities/prompts.ts` 600–643, app `src/lib/server/pipelines/boot/registrySync.ts` 1250–1300 (how core reads `manifest.prompts`).

## Tests to add (node:test, like the files around them)

`announce.test.ts`:
- a prompt whose `forPipeline` names a pipeline in the package's own namespace that the package does not declare → `announce(...).build()` throws `AnnouncementError` naming the prompt and the id;
- `forPipeline` naming one of its own declared pipelines → builds, and the built document's `prompts[0].forPipeline` is that id;
- `forPipeline` naming another package's pipeline (`other.pkg:spec/x`) → builds, and `declarationFindings(...).requires` does not include it;
- `forPipeline: 42` or `'acme:spec/x@2'` → refused.
`manifestM0Decls.test.ts`: a compiled package whose prompt says `forPipeline` carries it in `manifest.prompts` (look at how the file reads a compile result's manifest; if it has no manifest access, use whatever test file already asserts `manifest.prompts` — find it with grep — and say which).

## How to run (one heavy command at a time across lanes: always through the shared lock)

From `/home/jody/github/serene-pub-sdk/sdk-tests`, per file:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock npx tsx --test announce.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sdk-5-w2-<n>.log 2>&1`, then read the log. Run the test files you touched plus `declarations`-adjacent files that call `promptFindings` (grep `promptFindings` in `sdk-tests/`). Typecheck once at the end: `flock … npx tsc --noEmit -p . > …sdk-5-w2-tsc.log 2>&1` in `sdk-tests`. Do not run `npm run sdk:build` or `npm run sdk:test` (the supervisor does).

## Rules (quoted; each has cost data or hours)

- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You do not build.)
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" in comments). No other product's name. It is a session, never a chat.
- NOMENCLATURE: the only new name is `forPipeline`. Any other new exported name: stop and ask in your report. R3: qualify, never the bare noun.
- Additive only: no published name removed or renamed, no signature narrowed (new parameters are optional).
- Do what the brief says at the size it says. Anything else goes under **Noticed, not done**.

## Stop and ask (in your report, and stop that part) when

A behaviour choice not settled here; a new name not given here; a file outside **Files owned** must change; a test outside your files fails because of your change.

## Done means

The touched test files and every `sdk-tests` file that calls `promptFindings` pass (counts per file); the `sdk-tests` typecheck is clean (or lists only errors that exist without your change — say how you know).

## Report (your final message)

Changed files with one line each; the exact refusal sentences; tests run with counts; what item 3 found; **Noticed, not done**.
