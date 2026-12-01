# BRIEF sdk-5-w1 — X4 SDK side: template-exposure warnings for genres and rulesets — 2026-11-18

Worker for lane `sdk-5` (supervisor reads your report: return it as your final message, do not write a report file). Repository: `/home/jody/github/serene-pub-sdk` (the SDK; most of it is uncommitted — never `git checkout` / `restore` / `stash` there).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner rulings: 2026-11-16 (G7) "SDK should ignore context/variable template exposure to users on build, possibly with a warning." · 2026-11-18 "Add a warning for genres and rulesets too".

Today a node's slot that exposes a template to the owner is ignored with a warning (`sdk/src/exposure.ts` `templateExposureWarnings` ~146; `descriptors.ts` `templateExposureOf` ~2498; `registrations.ts` ~824). A genre (`genres.ts` ~1217, `genre()` calls `exposureFindings` on `shape.fields`) and a ruleset (`rulesetSections.ts` `optionsFindings` ~1588) accept such a field silently. A genre field's reach **defaults to `'owner'`** (`sdk/src/settings.ts:199`), so an unmarked genre `template` field reaches a session's owner today.

Build, additively (never remove or rename a published name):

1. `sdk/src/exposure.ts`
   - `templateExposureWarnings(schema, at = 'fields', slotKind?, defaultReach?: 'admin' | 'owner')`: a field counts as owner-reach when `(d.reach ?? defaultReach) === 'owner'`; pass `defaultReach` down the recursion. Existing callers unchanged.
   - Export one predicate for the key test, `isTemplateSetting(key: string, decl?: Pick<FieldDecl, 'from'>): boolean` = `TEMPLATE_KEYS.includes(key) && !isConnectionSourced(decl)` (the exact test the file already applies twice, inline). Replace both inline uses with it — same behaviour. TSDoc: what it is, that core's settings cascade imports it (so the two never restate the rule), `@experimental`, `@ruling G7`. App core will import this name; do not name it anything else.
2. `sdk/src/genres.ts`: `genreWarnings(decl)` — sibling of `rulesetWarnings` (`rulesets.ts:1470`) in shape: takes a `GenreDecl` (or the props, `{ id, shape }`), returns `templateExposureWarnings(decl.shape?.fields, \`${id}.shape.fields\`, undefined, 'owner')`. TSDoc: a genre's `template` / `templates` / `variables` field reaches the owner by default, so it warns with or without an explicit reach; the field stays in the declaration (hashes do not move) and core shows it to administrators only. `@experimental`, `@ruling G7`.
3. `sdk/src/rulesetDocument.ts`: `rulesetDocumentWarnings(doc: unknown): string[]` beside `rulesetDocumentFindings` — `templateExposureWarnings(options.fields, \`${id}.options.fields\`)` (explicit `reach: 'owner'` only, no default reach); `[]` for a non-object. And in `rulesets.ts` `rulesetWarnings`, append the same lines from `decl.options?.fields` (same `at` prefix `${id}.options.fields`). Do not wire ruleset warnings into `declarationFindings` (a `DeclaredPackage` has no rulesets).
4. `sdk/src/declarations.ts` `declarationFindings`: `warnings` gains `genres.flatMap(genreWarnings)` (genre warnings only). Errors unchanged.
5. `sdk/src/index.ts` already re-exports `exposure.js`, `genres.js`, `rulesetDocument.js` with `export *`; confirm the three new names are exported, add nothing else.
6. CLI `cli/src/compiler.ts`:
   - ~1817–1829: today every `declared.warnings` line is `W_LAYOUT_DRAWS_OTHERWISE`. A line that is a template exposure (it contains the sentence fragment `templateExposureWarnings` writes: `exposes a context or variable template to the owner`) gets code `W_TEMPLATE_EXPOSED`, located at `genre(` when it starts with a genre id's `.shape.fields`, else as today, with fix: `templates are an administrator's (owner ruling G7): drop reach: 'owner' from the field — the exposure is ignored and the setting stays administrator-only`. Every other line keeps `W_LAYOUT_DRAWS_OTHERWISE` and its fix. Put the fragment in one `const` with a comment naming `templateExposureWarnings` as its source.
   - ~1413 (the `for (const doc of e.rulesets ?? [])` loop, next to `E_RULESET_DOCUMENT`): push each `rulesetDocumentWarnings(doc)` line once as a `warning` finding with code `W_TEMPLATE_EXPOSED` and the same fix. Look at how `add(...)` builds findings there; it may only make errors — if so push a `severity: 'warning'` finding the way the ~1817 block does.
7. Leave `conformance/src/index.ts` 2126–2135 alone. Leave `contracts/src/queries.ts`, `INTEGRATING.md` and `guides/` alone (another lane edits comments there; the supervisor writes the docs).

## Files owned (edit only these)

`sdk/src/exposure.ts`, `sdk/src/genres.ts`, `sdk/src/rulesetDocument.ts`, `sdk/src/rulesets.ts` (only `rulesetWarnings`), `sdk/src/declarations.ts` (only `declarationFindings`'s warnings line and an import), `sdk/src/index.ts` (only if an export is missing), `cli/src/compiler.ts` (the two places above), and tests: `sdk-tests/exposure.test.ts`, `sdk-tests/rulesetSections.test.ts`, `sdk-tests/rulesetDocument.test.ts`, `sdk-tests/rulesets.test.ts`, `sdk-tests/announce.test.ts`, `sdk-tests/manifestM0Decls.test.ts`.

## Files readable

Anything in either repo. Useful: `sdk/src/settings.ts` ~199 (default reach), `sdk/src/descriptors.ts` 2488–2506, `sdk/src/registrations.ts` 800–835, `sdk-tests/manifestM0Decls.test.ts` (how a CLI compile is tested: `compilePlugin`, `codes(build(...))`).

## Tests to add (node:test, `import { test } from 'node:test'`, like the files around them)

- `exposure.test.ts`: `templateExposureWarnings` with `defaultReach: 'owner'` warns on an unmarked `template` field and not on `reach: 'admin'`; `isTemplateSetting` true for `template`/`templates`/`variables`, false for `prompt` and for a `template` field whose `from` starts `connection.`.
- A genre with `shape.fields.template: { type: 'string', reach: 'owner' }` is accepted by `genre()` and `genreWarnings` returns exactly one line; one with an unmarked `template` field also one line; `reach: 'admin'` none. Put these in `exposure.test.ts` (or `announce.test.ts` if a genre fixture lives there) — and in `announce.test.ts`: `declarationFindings({ ns, genres: [that genre], ... }).warnings` carries that one line and `errors` is empty.
- `rulesetDocument.test.ts`: a document whose `options.fields.template` is `{ type: 'enum', of: ['a','b'], reach: 'owner' }` (or whatever a valid option field is — copy a valid one from the file) has no `rulesetDocumentFindings` and exactly one `rulesetDocumentWarnings` line. `rulesetSections.test.ts`: the same options are accepted by the sections check. `rulesets.test.ts`: `rulesetWarnings` includes that line.
- `manifestM0Decls.test.ts`: a package with such a genre compiles with a `W_TEMPLATE_EXPOSED` warning and no `W_LAYOUT_DRAWS_OTHERWISE` for it; a package with such a ruleset document gets one `W_TEMPLATE_EXPOSED`.

## How to run (one heavy command at a time across lanes: always through the shared lock)

From `/home/jody/github/serene-pub-sdk/sdk-tests`, per file:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock npx tsx --test exposure.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sdk-5-w1-<n>.log 2>&1`
then read the log. Run the six test files above. Typecheck the suite once at the end the same way: `flock … npx tsc --noEmit -p . > …sdk-5-w1-tsc.log 2>&1` in `sdk-tests`. Do not run `npm run sdk:build` or `npm run sdk:test` (the supervisor does).

## Rules (quoted; each has cost data or hours)

- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You do not build; the supervisor does.)
- Comments state the rule, never history (a ratchet refuses "no longer", "used to", "previously", "now" in comments). No other product's name in any file. It is a session, never a chat.
- NOMENCLATURE R3: qualify, never the bare noun. Use only the names given here (`isTemplateSetting`, `genreWarnings`, `rulesetDocumentWarnings`, `W_TEMPLATE_EXPOSED`); any other new exported name: stop and ask in your report.
- Additive only: no published SDK name removed or renamed, no signature narrowed.
- Do what the brief says at the size it says. Anything else you find goes under **Noticed, not done**.

## Stop and ask (in your report, and stop that part) when

A ★ or a behaviour choice not settled here; a new name not given here; a file outside **Files owned** must change; a test outside the files above fails because of your change.

## Done means

The six test files pass (report pass/fail counts per file), the `sdk-tests` typecheck is clean (or lists only errors that exist without your change — say how you know), and `npx prettier --check` passes on each file you touched (or say it failed before you touched it).

## Report (your final message)

Changed files with one line each; tests run with counts; the exact text of the CLI fix sentence; anything you could not do; **Noticed, not done**.
