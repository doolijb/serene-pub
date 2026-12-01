# BRIEF tq-1-w2 — the genre starter template, its scaffold test, and the words (INTEGRATING, NOMENCLATURE) — 2026-11-19

Worker of lane tq-1 (supervisor writes this). Report back in your final message; do not write report files.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
1. The genre a modder scaffolds (`serene-pub scaffold plugin --genre`) declares the Auto-advance field, says how far it runs, and registers one turn order option marked default — so a freshly scaffolded genre builds with no Auto-advance warning and with a turn order (proposal in `/home/jody/github/serene-pub/plans/REPORT-tc-1h-2026-11-19.md`, "Template line": `fields: { autoAdvance: AUTO_ADVANCE_FIELD }` in `shape`, `defaults: { settings: { autoAdvanceRuns: 'next' } }`, and `register(coreEvents.turnOrderAsked, roundRobinTurnOrder(genre, { id }), { label: 'Round robin', when, default: true })` through `withGenreDefaults`).
2. Document the new SDK declaration `turnOrderOptions` and the two Auto-advance warnings (built by worker w1 at the same time) in `INTEGRATING.md`, and record the new names in the app's `NOMENCLATURE.md` §25.
3. Keep one app test honest about the new install warning.

**Do not run `sdk:build`, `sdk:test` or any test.** Worker w1 is changing SDK sources and building at the same time; the supervisor runs the builds and tests after you both finish. Edit, re-read your diffs, report.

## Files owned (edit only these)
- `/home/jody/github/serene-pub-sdk/cli/templates/plugin/genre/src/genre.ts.tmpl`
- `/home/jody/github/serene-pub-sdk/cli/templates/plugin/base/src/index.ts.tmpl` (only the `{{#genre}}` parts that import and list the turn order pipeline)
- `/home/jody/github/serene-pub-sdk/cli/src/scaffoldPlugin.ts` (one value in `scaffoldValues`)
- `/home/jody/github/serene-pub-sdk/sdk-tests/scaffoldPlugin.test.ts`
- `/home/jody/github/serene-pub-sdk/INTEGRATING.md` — §1e, §1i, §6 only
- `/home/jody/github/serene-pub/NOMENCLATURE.md` — §25 only (one table row)
- `/home/jody/github/serene-pub/src/lib/server/plugins/exportPackage.int.test.ts` — the one assertion named below

## Files readable
`core-catalog/src/genres/chat/turnOrder.ts` (the causes list pattern), `core-catalog/src/registry/genres.ts` (`AUTO_ADVANCE_FIELD`, how core's genres pin `settings: { autoAdvanceRuns: "next" }`), `core-catalog/src/factories/turnOrder.ts` (`roundRobinTurnOrder`), `cli/templates/plugin/genre/src/specs/*.tmpl`, `cli/templates/plugin/base/package.json.tmpl` (it already depends on `@serene-pub/core-catalog`; no change needed there — confirm), `/home/jody/github/serene-pub/plans/briefs/BRIEF-tq-1-w1.md` (the exact names and rules w1 builds; your docs describe exactly those).

## Build

### 1. Template
- `scaffoldPlugin.ts` `scaffoldValues`: add `turnOrderSpecId: \`${opts.slug}:spec/turn-order\`` beside the other spec ids.
- `genre.ts.tmpl`: import `AUTO_ADVANCE_FIELD` and `roundRobinTurnOrder` from `@serene-pub/core-catalog`, and `coreEvents`, `eventIdOf`, `register`, `withGenreDefaults` from `@serene-pub/sdk` (keep `genre`, `sessionEvents`, `type GenreDecl`). Declare the genre as a local `const` with `fields: { autoAdvance: AUTO_ADVANCE_FIELD }` in its `shape`; export `TURN_ORDER_SPEC_ID = '{{turnOrderSpecId}}'` and `turnOrder = roundRobinTurnOrder(<the local genre>, { id: TURN_ORDER_SPEC_ID })`; export `{{genreVar}}: GenreDecl = withGenreDefaults(<the local genre>, { registrations: [register(coreEvents.turnOrderAsked, turnOrder, { label: 'Round robin', when: { on: 'event.asked', in: CAUSES }, default: true })], settings: { autoAdvanceRuns: 'next' } })`, where `CAUSES` is chat's nine causes (`sessionEvents.… .map(eventIdOf)`, see `core-catalog/src/genres/chat/turnOrder.ts`). Each new block gets a short doc comment in the template's voice, with a `✎ CHANGE:` line where an author would change it (the label, the causes, how far Auto-advance runs). Say what Auto-advance does in one line and that a genre without the field never auto-advances and is warned at build.
- `index.ts.tmpl`: inside `{{#genre}}`, import `turnOrder` beside `{{genreVar}}` from `./genre.js`, and list it in `pipelines` after `respond` (the registration's pipeline must be one the package ships).
- `scaffoldPlugin.test.ts`: the two exact pipeline lists in "what the built manifest carries" gain the turn order document (`demo.whole_spec_turn-order.json` in the `pipelines` folder list; `dist/plugin/pipelines/demo.zipped_spec_turn-order.json` in the zip entry list), in sorted position. Add one test in the `105 · scaffold plugin writes a package the packager accepts` describe: scaffold `--genre`, `compileScaffolded`, assert no finding with code `W_AUTO_ADVANCE`, that `r.ok`, and that the manifest's genre (`r.manifest!.genres[0]`) has `defaults.registrations` with exactly one registration whose `trigger` is `{ family: 'event', event: 'core:event/turn-order-asked@1' }`, `default: true`, and whose `pipeline` (`demo.<name>:spec/turn-order`) is among `r.manifest!.pipelines` ids. Do not loosen any existing assertion.

### 2. INTEGRATING.md (SDK repo; by section, never rewrite neighbours)
Comments and docs state the rule, never the history (no "no longer", "used to", "previously", "now").
- **§1e**, after the paragraph block that begins `🚧 **Options on Turn order asked**` and its builders paragraph (before `**\`event\` in \`when\`.**`), add a paragraph `🚧 **A plugin's option on a genre it names** (TQ1, TQ2, TQ4, owner 2026-11-19; the instance's half is lane tq-2, so this paragraph is the contract until it lands).` covering: `ExtensionDecl.turnOrderOptions: { genre: GenreDecl | string; option: RegistrationDecl }[]`, the option made with `register(coreEvents.turnOrderAsked, pipeline, { label })` (no new builder); stored in the manifest as `turnOrderOptions: [{ genre: <id>, option }]`; the rules `turnOrderOptionFindings` refuses at build (inside `declarationFindings`, so `defineExtension` and the CLI) and the install door re-runs over the stored form: registers on Turn order asked; marks no `default` (the genre's own default stays its default); has a label (the owner reads it; no id is shown); runs a pipeline the package ships, whose lock (if it names a genre) names this one; never the package's own genre (that is the genre's defaults); a step that uses a connection is core's `core:oracle/turn-advise` only (R53); no duplicate; an unknown `core:` genre is refused; another package's genre that is not installed is accepted with no finding and is not a requirement. What the host does (🚧 until tq-2): one `registrations` row per option at genre scope, origin `package:<pluginId>`, never default; a named genre not installed: the install succeeds, the administrator is warned, and the option is offered once that genre arrives; uninstall sets each session's `sessions.turn_order_option` that holds one of the plugin's options to null, so the session runs the genre's default; the Turn order list shows a plugin's options under its display name. Conformance C42; `sdk-tests/turnOrderOptions.test.ts`. Keep it to one paragraph of the density of its neighbours, plus at most one short `ts` example like the plan's.
- **§1e**, in the auto-advance bullet, after "…and the owner is told that too", add one clause: the package build and the install door warn the author, never refuse (`autoAdvanceWarnings`, carried by `genreWarnings`; the CLI's `W_AUTO_ADVANCE`).
- **§1i**, in the **Layers** bullet (or as one short 🚧 sub-bullet after it): a plugin's turn order options (`ExtensionDecl.turnOrderOptions`, §1e) are genre-scope rows of origin `package:<pluginId>` on a genre the plugin names, judged by the one door (`registrationFindings`) inside `turnOrderOptionFindings`.
- **§6**, inside the existing note `### \`TURN_MODE_FIELD\` and the \`turnMode\` field; …` (after its code block): a short paragraph **What a build and an install say.** — `genreWarnings` (through `autoAdvanceWarnings`) warns, never refuses, for a genre with no `autoAdvance` field and for one that declares it and states no extent; the CLI prints each as `W_AUTO_ADVANCE`; the app's install report carries them. Quote the two sentences as w1 writes them (copy from BRIEF-tq-1-w1.md §3, without the `genre '<id>': ` prefix), as a blockquote each.

### 3. NOMENCLATURE.md §25 (app repo)
Append ONE row to the end of the §25 table (the last `| … | … | … |` row before the blank line and `## 26. Shell`), columns `| Was | Is | Why/where |`:
`| _(none)_ | 🚧 SDK **\`turnOrderOptions\`** on \`ExtensionDecl\` (the manifest's \`turnOrderOptions\`, \`DeclaredPackage.turnOrderOptions\`, conformance \`ShippedCatalogue.turnOrderOptions\`): a plugin's **turn order option** on a genre it names; \`TurnOrderOptionDecl\`, \`StoredTurnOrderOption\`, \`storedTurnOrderOption\`, \`turnOrderOptionFindings\`; \`autoAdvanceWarnings\` (the TA1 warnings, through \`genreWarnings\`); CLI finding code \`W_AUTO_ADVANCE\`; conformance **C42**; scaffold value \`turnOrderSpecId\` | lane tq-1; owner TQ1, TQ2 "the field is \`turnOrderOptions\`", TQ4, TA1 (2026-11-19); no migration; INTEGRATING §1e |`
Use the Edit tool with a unique anchor (the current last row's full text). Other lanes edit this file too: re-read the exact end of §25 immediately before your Edit.

### 4. App test
`exportPackage.int.test.ts` ~line 244–247: the filter `res.warnings.filter((w: string) => !/ships no sandbox bundle/.test(w))` also drops the Auto-advance warning (`/declares no Auto-advance/`): the fixture's genre `demo.unified:genre/tally` declares no `autoAdvance` field, and the install now warns about it (TA1: warned, never refused). Update the comment above it in one line. Nothing else in that file.

## Rules (quoted; they apply to you)
- New files with Write; changes to existing files with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. No git command that changes the index or working tree in either repo.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no build in this brief.)
- Never `git checkout` / `restore` / `stash` in `/home/jody/github/serene-pub-sdk`: most of it is uncommitted.
- Comments state the rule, never the history. No other product's name in any file. It is a session, never a chat.
- New names: only those this brief gives. If you need another, stop that part and say so.
- Do what this brief says at its size. Anything else goes under **Noticed, not done**.

## Done means
- The edits above, each re-read with `git -C <repo> diff -- <file>` (read-only) before you report.
- Report (final message, under 300 words): files changed with a one-line summary each; any deviation and why; Noticed, not done.
