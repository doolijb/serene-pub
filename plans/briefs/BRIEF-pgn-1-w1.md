# BRIEF pgn-1-w1 — one set of registrations for a genre copied on this pub (server) — 2026-11-19

Worker brief. Supervisor: lane pgn-1. App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save files in `plans/`).

## Goal

A genre made on this pub ("pub genre", `src/lib/server/pipelines/entities/pubGenres.ts`) has exactly one set of registrations: rows of origin `pub` at genre scope, written when it is made. Today a running app doubles them, and a create-only copy does not reply. Fix creation, stop the doubling, heal existing pubs once at boot, and add the fork's owner refusal.

### What the supervisor established (a probe on the real boot entries; do not re-investigate)

- A real boot does NOT double: `bootstrapPipelines` projects (`registrations/project.ts` `projectRegistrations`) before any pub genre is in the SDK registry, and `bootstrapPlugins` (`plugins/index.ts`) runs `syncPluginPresets` → `projectRegistrations` at line ~240 **before** `registerPubGenres` at ~326.
- The doubling path: **any plugin install, uninstall, enable or disable in the running app** (`sockets/plugins.ts` `syncDeclarations` → `syncPluginPresets` → `projectRegistrations`) after `registerPubGenres` has run. `registerPubGenre` (pubGenres.ts ~105–124) spreads the source's declaration, `defaults` included, so `genreDefaultsFor(pubGenreId)` returns the **source's** declared registrations and `project.ts` ~109–119 writes them at the pub genre's scope as origin `genre` (30 rows for a Story copy: 10 turn orders, two defaults, reply twice). The bootstrap projection never visits a pub genre, so those rows survive every restart. `projectLockedGenre` (project.ts ~226, called from `boot/store.ts` ~348 on a publish of a document with `input.genre`) does the same for a lock-era copy.
- A copy made with scope `create` gets 2 `pub` rows (its create + core's save) and nothing else: without a plugin change it never replies; with one it replies through the `genre` rows.
- No administrator path adds, deletes or drops a registering row at genre scope (writers checked: `project.ts`, `createPubGenre`, `plugins/turnOrderOptions.ts` (origin `package:*`), `genreValues.ts` and `turnControlsPass.ts` (non-registering `admin:` change rows), `leftoverPicks.ts` via `setGenreValue`). An administrator's removals live at preset or session scope as `dropped` rows. So at genre scope "deleted" never happens; "missing" means "never written".

## Owner rulings (quote, do not reinterpret)

- PGN1 (2026-11-19): "The copy's own pipelines are the truth; anything not copied keeps using the source's pipeline".
- Owner's note on it: "Copies of external plugin items should never take the source name."
- "Rule priority core > genre > preset > config" (2026-11-19).
- 0.6 is in users' hands: existing data is carried by a boot pass, and a second boot changes nothing.

## Build (decisions already made by the supervisor — follow them; ask in your report if one cannot work)

### 1. Creation (`createPubGenre`, pubGenres.ts ~462–492)
- Every registration the source genre has at genre scope becomes exactly one `pub` row on the new genre: on the **copy** of its pipeline where that pipeline was copied (action trigger identity remapped as today), on the **source's** pipeline where it was not. Default mark, order, `when`, label and values carried as `genreRegistrations` returns them (as today).
- **Except** a plugin's rows on the source genre: a registration whose registering row at the source's genre scope has origin `package:<id>` (a plugin's turn order option) is not the genre's and is not copied. `genreRegistrations` drops row origin, so read the source's rows (`rowsAt(db, { kind: "genre", genreId: from })` from `registrations/write.ts`) and filter by key.
- Put the derivation in ONE module-level helper used by both creation and the heal (e.g. the source's registrations minus `package:` keys, and the remap of one registration through a source-slug → copy-slug map). Core's default save keeps one row (it is an uncopied source registration).
- Replace the comment at ~462–470 so it states the rule as it is now (no history words).
- Do **not** change `insertDefaultPreset` (preset bindings / includedActions) — out of scope.

### 2. The rule's one home, and the projection writes nothing of origin `genre` for a pub genre
- Export from pubGenres.ts `isPubGenre(genreId: string): boolean` — the in-process registry of pub genres (`pubHeld.has(genreId)`): a genre made on this pub is registered there by `createPubGenre` and `registerPubGenres`. Zero statements. Document it as the one place that says a genre is pub-made for the projection.
- `project.ts`: in `projectRegistrations`'s genre loop, a genre for which `isPubGenre` is true is skipped entirely (no `replaceRows`, no report entry, nothing in `defaultsByGenre`). `projectLockedGenre` returns at once for one. Import pubGenres dynamically inside the functions (project.ts already uses dynamic imports; avoid a static cycle through `boot/store.ts`). Update project.ts's header bullet for the genre's defaults to say a pub genre's registrations are its `pub` rows and the projection writes none. **Keep every other line of project.ts as it is** (the plugin turn order options code and the clears at the end belong to another lane).
- `genreDefaults.ts` and `boot/store.ts` are NOT changed.

### 3. The heal, once, at boot — inside `registerPubGenres` (pubGenres.ts ~746)
`registerPubGenres` is called at boot from `plugins/index.ts` (outside the plugin gate), after plugin genres are registered. After it has registered the genres (keep the registration code and its refusal lines exactly as they are), it settles their registrations once:
- **Gate:** only when at least one pub genre was found (`byGenre.size > 0`) — a pub with no pub genre must issue **no extra statement**. Then read the boot markers (`readBootMarkers` / `writeBootMarker` from `src/lib/server/startup/bootMarkers.ts`); skip the heal when the key **`pub-genre-registrations`** is present. Write that key only after every genre settled without throwing. (Name it in a constant.)
- **Per genre, sources first** (the same `visit` order), each in its own `db.transaction(async (tx) => …)` using **only `tx`** inside. A genre whose source is unknown (`sources.get(id)` null) is left untouched and named in a log line.
  1. Rows at the genre's scope (`rowsAt(tx, …)`).
  2. Which source pipelines it copied: specs whose slug starts with `<owner>:spec/<name>-` (owner and name from the genre id, as `createPubGenre` builds copies, pubGenres.ts ~376–386) and that have **any** version whose `derived_from_spec_version_id` points at a version of the source pipeline. One query. (`derived_from` is set on the first version only; a later edit's version has none — so read all versions.) This gives source slug → copy slug.
  3. The source's registrations through the shared helper of item 1 (minus `package:` keys).
  4. Write, as `pub` rows (`rowOfDecl(…, scope, "pub")`), each source registration whose pipeline was **not** copied and whose key no `pub` row at the genre already holds. Never write a row on a copied pipeline (a missing one stays missing). **Never update or delete an existing `pub` row.**
  5. Map each `genre`-origin registering row's key to the new genre's key: the same key when a `pub` row now holds it (uncopied pipeline); otherwise the remapped key on the copy (`registrationKeyOf(remapped trigger, copy slug)`) when a `pub` row holds that; otherwise none.
  6. Delete every row of origin `genre` at the genre's scope.
  7. `invalidateRegistrations()` (from `registrations/resolve.ts`) after the row writes, then sessions of the genre (`sessions.genre_id`) whose `turn_order_option` is a removed key: `setTurnOrderOption(tx, sessionId, mappedKey ?? null)` (`src/lib/server/sessions/settings.ts` ~417, the one writer; dynamic import). A refusal from it: clear with `null` instead and count it.
  8. Session-scope registration rows of those sessions whose key is a removed key with a mapped key, and that are **not** registering rows (`triggerFamily` null: a change or a drop): move them to the mapped key (`update … set key`) unless the session already has a row under it. Everything else stays as inert rows; count them.
  9. Count, never touch: genre-scope `admin:<removed key>` change rows at the genre (`genreChangeKey`, rows.ts ~325) and preset-scope rows of the genre's presets keyed on a removed key.
- Log one `console.log` line per genre that changed (`[genres] '<id>': N duplicate registrations removed, M written from '<source>', S sessions moved, …`). The returned refusal list stays as it is.
- Comments state the rule, never the history.

### 4. The fork's owner refusal (item 6)
- Export from pubGenres.ts one function `pluginOwnerSlugRefusal(db: Db, owner: string, made: string): Promise<string | null>` returning `'${owner}' is an installed plugin's name — a ${made} made here needs an owner name no plugin uses.` when `owner` is any `plugins.plugin_id` (the existing `pluginIds`), else null. `createPubGenre` (~326–329) uses it with `"genre"` (same sentence as today).
- `src/lib/server/sockets/pipelineDrafts.ts` `pipelinesFork` (~521): after the existing grammar / `core` check, refuse with `pluginOwnerSlugRefusal(db, ownerSlug, "pipeline")` (dynamic import of pubGenres). Change nothing else in that file. `rulesets/pubRulesets.ts` is not yours: do not touch it.

## Tests (new file `src/lib/server/pipelines/entities/pubGenres.registrations.int.test.ts`, plus one test in `src/lib/server/sockets/pipelineDrafts.int.test.ts`)

Harness: copy the shape of the supervisor's probe `src/lib/server/pipelines/entities/pgn1Probe.int.test.ts` (read it; do not edit or delete it — the supervisor deletes it): `vi.mock("$lib/server/db", … testDbModule(await createTestDb()))`, `SP_PLUGINS_ENABLED=1`, a data dir from `mkdtemp(join(tmpdir(), "serene-pub-vitest-pgn1-"))` released with `releaseDataDir` in `afterAll`, `shutdownPlugins()` in `afterAll`. **A restart** = `withdrawPubGenre(id)` for each pub genre (a fresh process holds none), then `bootstrapPipelines(db)` then `bootstrapPlugins(db)` — the two functions the server's startup tasks call, in that order. 60 s+ timeouts on anything that boots.

Cover, with exact assertions:
1. Copy Story (`core:genre/story`) with scope `all`: after create and after two restarts — exactly one registration per (trigger, pipeline), all origin `pub`, five rows on `core:event/turn-order-asked@1` with one `is_default`; a session of it: `effectiveRegistrations` has exactly one `core:event/message-respond@1` registration (on the copy); `registrationFindings` clean if that helper is reachable (find it; if not, say so).
2. Scope `create`: one `session-created` row (the copy); reply, answer form, five turn orders, routines and actions each once, on Story's pipelines, origin `pub`; one default. Effective set of a session has one message-respond, on `core:spec/story-respond`.
3. **The doubling path is closed:** with both genres registered, install the plugin fixture in the running app (`pluginsInstallLocal.handler` with `src/lib/server/plugins/fixtures/unified-plugin`, as the probe does) and call `projectRegistrations` and `projectLockedGenre(db, <pub genre id>)` directly: no row of origin `genre` on either pub genre.
4. **Heal, both scopes:** build today's state by hand on two further copies (insert, with `rowOfDecl(d, { kind: "genre", genreId }, "genre")`, every registration `genreDefaultsFor("core:genre/story", await lockedSpecRows(db))` returns — what the old projection wrote; for the create-only copy also delete its `pub` rows on uncopied pipelines to reach a never-projected create-only copy, as a third case) and clear the marker (`UPDATE system_settings SET boot_markers = boot_markers - 'pub-genre-registrations' WHERE id = 1`). Restart: each genre's rows (key, origin, spec, trigger, default) equal a fresh copy's of the same scope (compare to a fresh copy made in the test, keys rewritten for the genre name, or to the rows snapshotted right after its own create). The marker is written. Restart again: a full row snapshot of the `registrations` and `sessions` tables is identical, and a statement profile (`src/lib/server/utils/statementProfile.ts`, see how `plugins/pluginTurnOrderOptions.int.test.ts` ~600–625 uses `startStatementProfile` and sites) of `registerPubGenres` shows no insert/update/delete.
5. An administrator's edit survives: before the heal, an `admin:<pub key>` value change row at the genre and a session drop row on a `pub` key, and a preset-scope drop row; after the heal all three unchanged and the dropped registration is still out of the session's effective set. A `pub` row deleted after the heal does not come back on the next restart.
6. Sessions: on the doubled scope-`all` copy, a session whose `turn_order_option` is the removed key `turn-order-asked→story-turn-order-random`'s key lands on the copy's corresponding option; a session holding a removed key with no counterpart (insert a `genre` row for a pipeline the copy did not copy and has no `pub` row for — e.g. on a non-turn-order uncopied trigger — or explain what you used) ends on `null` (the default). A session change row (values) on a removed key moves to the mapped key.
7. Core and plugin genres: with the fixture plugin installed, a snapshot of every genre-scope row not on a pub genre (id, key, origin, spec, default, values) is identical before and after the heal restart.
8. Cost: on a fresh pub with no pub genre, a statement profile of `projectRegistrations` has no site in `pipelines/entities/pubGenres.ts`, and of `registerPubGenres` exactly the statements it issued before your change (measure it; state the number in a comment and in your report).
9. `pipelineDrafts.int.test.ts`: a fork whose owner slug is an installed plugin's id is refused with the sentence (insert a minimal `plugins` row if no plugin is installed there; read the schema for its required columns).

Update `pubGenres.int.test.ts` only if an existing assertion there contradicts item 1 (say which and why).

Run only these files, under the lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pgn-1-w1-<n>.log 2>&1"`
Files: `src/lib/server/pipelines/entities/pubGenres.registrations.int.test.ts src/lib/server/pipelines/entities/pubGenres.int.test.ts src/lib/server/sockets/pipelineDrafts.int.test.ts src/lib/server/pipelines/registrations/project.timelineDefault.int.test.ts src/lib/server/plugins/pluginTurnOrderOptions.int.test.ts src/lib/server/sessions/settingsForm.turnOrderGroups.int.test.ts` (the last three cover project.ts and a pub genre's turn order list). One heavy run at a time: the lock serialises you with other lanes.

## Files owned (the only files you may edit or create)
- `src/lib/server/pipelines/entities/pubGenres.ts`
- `src/lib/server/pipelines/registrations/project.ts` (items 2 only)
- `src/lib/server/sockets/pipelineDrafts.ts` (item 4 only)
- `src/lib/server/pipelines/entities/pubGenres.registrations.int.test.ts` (new)
- `src/lib/server/pipelines/entities/pubGenres.int.test.ts` (only as said above)
- `src/lib/server/sockets/pipelineDrafts.int.test.ts` (one test)

## Files readable
Anything. Especially: `registrations/{write,rows,resolve,genreDefaults}.ts`, `startup/bootMarkers.ts`, `sessions/settings.ts`, `plugins/index.ts`, `sockets/plugins.ts`, `utils/testDb.ts`, `utils/statementProfile.ts`, the probe test, `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pgn-1-probe-out.txt` (its output).

## Out of scope (never built)
`insertDefaultPreset`; preset rows; `genreDefaults.ts`; `boot/store.ts`; `plugins/index.ts`; `bootstrap.ts`; `pubRulesets.ts`; NOMENCLATURE, docs, the client (another worker); any SDK file; any migration.

## Stop and ask (in your report, and stop that part) when
A name not given here is needed; a migration is needed; a file outside Files owned must change; the heal cannot be done as described; an existing test contradicts the rulings.

## Rules (quoted from the lane's rules; each has cost data or hours)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree (no add, checkout, restore, stash, commit). Much staged work from other lanes is in the tree: leave it.
- No app build, no npm, no `sdk:build`; never start, stop or signal any server (a browser walk runs on port 5252; the owner's installed app runs from `/home/jody/Serene Pub/`). Never `kill -9`.
- Migrations are generated only, never hand-written; none is expected. Never seed a row at a hardcoded id.
- Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently (`db/transactionGuard.ts` throws in tests).
- `$state(new Set())` is not reactive (client only; not your files).
- Comments state the rule, never history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` counts phrases such as "no longer", "used to", "previously", "now". No other product's name in any file. It is a session, never a chat.
- Never pipe vitest into `head`. Logs go in the scratchpad directory above, never in the repo.

## Report (final message)
Changed files; for each build item what you did and where (file:line); test files run with pass/fail counts and log paths; the measured statement numbers; anything you could not do and why; any assumption; Noticed, not done.
