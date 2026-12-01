# BRIEF pl-1-w2 — a plugin genre's install count, its pinned Auto-advance extent, and its settings card names — 2026-11-19

Worker of lane pl-1 (supervisor: pl-1). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save report files in `plans/`).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all.)

## Goal

The causes are established by the supervisor; you type the fixes and their tests. The real built package is `/home/jody/github/serene-pub-plugin-writing-room` (its `dist/plugin/manifest.json` and `dist/plugin/pipelines/*.json`; read-only, change nothing in it).

### A. A plugin genre's pinned Auto-advance extent is lost

**Cause.** A genre's pinned settings live on its create pipeline's row: the `genre` block of the create document (SDK `builder.ts` spec option `genre.settings`: "the host resolves the settings cascade off the create spec's row, never from the running registry"). `listSessionGenres` reads `r.genre.settings` (`src/lib/server/pipelines/entities/sessionGenres.ts:241-245`) into `SessionGenre.settings`, which `genreLayerValues(genreId, pins)` (`src/lib/server/sessions/exposure.ts:101-109`) takes as the genre layer's pins; `genreLayerValues` also reads the registry's `defaults.settings`, but not a decl's top-level `settings`. Core's create specs copy the pin onto the row (`core-catalog/src/genres/chat/create.ts:33`: `settings: chatGenre.settings`). Writing Room's manifest declares `genres[0].settings = { autoAdvanceRuns: "next" }`, but its create document's `genre` block carries only `name, family, description, shape, events, envoys` — no `settings`. Install (`src/lib/server/plugins/install.ts`) supplies a genre block from the manifest only when the document has **none** (`isCreate && !doc.genre`, ~line 457), and `genreBlockFor` (~line 187) copies only those same six keys. So the row has no pin, the cascade has no `autoAdvanceRuns`, `autoAdvanceOf` reads `runs: null`, and the session stands still with "no-extent".

**Fix (install.ts only).**
1. `genreBlockFor` copies `settings` too (add it to its key list).
2. When a create document already has a `genre` block but that block has no `settings`, and the manifest's declaration for that genre has `settings`, the saved document's block gets the manifest's `settings` (never over a `settings` the document states itself). Keep it one small, clear step beside the existing one; update the doc comments above `genreBlockFor` and in the file header's **genres** bullet so they state the rule (the manifest supplies a declaration piece the document does not state; the document's own statement wins).

### B. The install result says "0 genres"

**Cause.** The result's `genres` is `report.genresDeclared` (`src/lib/server/sockets/plugins.ts:1015`), which `install.ts` fills only when install **supplied** the whole block (~line 462). A package whose create document states its own block (Writing Room does) counts 0 though its genre lands.

**Fix.** Rename the report field `genresDeclared` to `genres` in `PluginProjectionReport` (install.ts ~line 117 and the initialiser ~line 387), documented as "Genre ids whose create pipeline this install published, with its declaration on it", and push the genre id **after** the create document's `saveDocument` succeeds, whenever the saved document carries a `genre` block (supplied, filled or its own). `plugins.ts:1015` returns `report.genres`. Nothing else reads `genresDeclared` (checked). The result's wording does not change.

### C. Slugs as settings card names

**Cause.** A plugin's pipelines carry no display name in the package (no `name` / `i18n.name` on any document, none in `manifest.pipelines`), so install stores the id's last segment as `pipeline_specs.name` (`install.ts:172` `specDisplayName`). The settings form uses that name bare: card headings `text(input.regs[0]?.label) || at.name` (`src/lib/server/sessions/settingsForm.ts:1146`), prompt pickers `… || at.name` then `${callName} prompt` (~1078), and the `names` map (~1468-1474) the Turn order option labels read (~324).

**Fix (settingsForm.ts only, the heading fallback).** One non-exported helper beside `humanize` (~line 141): given a spec's stored name and its slug, when the name equals the slug's last `/` segment (the name install falls back to), return `humanize(name)` ("answer-form" → "Answer form", "add-to-bible" → "Add to bible"); otherwise the name unchanged. Use it at those three places only (the card heading, the prompt-picker call name, the values put into `names`). `specName` fields and everything else stay as they are. No new query.

### Test — one new int test over the real package

New file `src/lib/server/plugins/pluginWritingRoom.int.test.ts`. Install the real built package the way `src/lib/server/plugins/pluginVariables.int.test.ts` installs Twenty Questions (data dir under `os.tmpdir()` named `serene-pub-vitest-plugin-writing-room-…`, `SP_PLUGINS_ENABLED=1`, `bootstrapPipelines`, then `installPluginPackage`); mock `$lib/server/db` the way `src/lib/server/sessions/turnStandstill.int.test.ts` does if a reader uses the module `db` (`turnStandstillOf` does). Make the plugin's genre known to the registries the way the real path does (find it: `syncPluginGenres` / `syncDeclarations`; say which you used). Assert:
1. the install report's `genres` is `["showcase.writing-room:genre/writing-room"]`;
2. `getSessionGenre(db, <that id>).settings` has `autoAdvanceRuns: "next"`;
3. a session of that genre (insert it as `turnStandstill.int.test.ts` does): `resolveSessionSettings(db, id).fields` reads Auto-advance on with `autoAdvanceRuns` `"next"` (through `autoAdvanceOf` from `sessions/turnControlsMapping`), and `turnStandstillOf(id)` is `null`;
4. a pub genre copied from it (`createPubGenre`, `src/lib/server/pipelines/entities/pubGenres.ts:448`) keeps `settings.autoAdvanceRuns === "next"`, and a session of the copy resolves the same;
5. `settingsForm(db, sessionId, adminViewer)`: no group heading and no field label equals a bare slug segment of the package's pipelines (`respond`, `answer-form`, `add-to-bible`, …); the answer form's card reads "Answer form" if that pipeline draws a card (assert what the form actually draws; say so).
Give hooks 180 s and each `it` 60 s.

Also run and keep green `src/lib/server/sockets/plugins.installLocal.int.test.ts` (it asserts `res.genres`).

## Files owned (the only files you may edit or create)

- `src/lib/server/plugins/install.ts`
- `src/lib/server/sockets/plugins.ts` (line ~1015 only)
- `src/lib/server/sessions/settingsForm.ts` (the helper and its three uses only)
- new: `src/lib/server/plugins/pluginWritingRoom.int.test.ts`
- an existing test only where it pins the exact behaviour you changed (say which and why).

## Files readable

Anything in the app repo, the SDK repo (`/home/jody/github/serene-pub-sdk`) and the plugin folders — all read-only except the files above.

## Out of scope (never build)

`exposure.ts`, `sessionGenres.ts`, `autoAdvance.ts`, `turnOrderPush.ts`; the read-only sentence; the uninstall dialog; any pipeline display name stored at install (`specDisplayName` stays as it is); `i18n.name` support; other genre block keys (`members`, `uses`, `tasks`, `playerLabel`); NOMENCLATURE.md and docs (the supervisor writes those). Anything else you notice goes under **Noticed, not done**.

## Rules (quoted from the lane's rules; each has cost hours or data)

- New files with Write; changes to existing files with the Edit tool only. **No `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`.** The supervisor diffs every file you touch.
- No git command that changes the index or working tree (no add, checkout, restore, stash, commit). Read-only `git diff`, `git log`, `git show` are fine. Much staged work from other lanes is in the tree: leave it.
- No dev server, no `node build/index.js`, no app build, no npm install, no `sdk:build`, no migration. The owner's installed app under `/home/jody/Serene Pub/` is never started, stopped or signalled. Never `kill -9`.
- Inside `db.transaction(async (tx) => …)` use only `tx`. Never seed a row at a hardcoded id.
- Comments state the rule, never the history: a conformance ratchet (`src/lib/shared/conformance/commentHistory.test.ts`) counts phrases such as "no longer", "used to", "previously", "now". No other product's name in any file. It is a session, never a chat. No raw id and no raw error in anything a session's owner reads.
- No new exported name, setting, event or sentence beyond the `genres` report field named above. If one seems needed, stop that part and say so.
- Statement counts: the Chat and Story statement baselines must not move (C adds no query; A and B touch install only).
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pl-1-w2-<n>.log 2>&1"`
- Standing red, leave alone: `src/lib/server/plugins/pluginVariables.int.test.ts`, `src/lib/server/plugins/pluginDefaultConfigName.int.test.ts`, `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.
- Typecheck before you report: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`.

## Done means

Green: the new test; `src/lib/server/plugins` (except the two standing red files); `src/lib/server/sockets/plugins.installLocal.int.test.ts`; `src/lib/server/sessions` (settingsForm and turn tests included). `tsc` reports no error in a file you touched. `npx prettier --check` on each touched file (report, don't rewrite).

## Report (final message, under 450 words)

Per part A/B/C: what changed (file:line); the test's assertions and what the form actually draws for Writing Room; how the genre was made known in the test; tests run with pass/fail counts and log paths; tsc count; every file touched; any rule you broke; Noticed, not done.
