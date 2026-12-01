# BRIEF tq-2-w1 — plugin turn order options: the server code — 2026-11-19

Worker of lane tq-2 (supervisor reads your report and your diff). App repo `/home/jody/github/serene-pub`. Server code only; tests come from another worker after you, so write none beyond what the brief names.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` at all in this task.)

## Rulings you implement (owner, 2026-11-19; do not reinterpret)
- TQ1 "Build it: a plugin can add a turn order option to a genre it names".
- TQ4 "Install, warn the administrator, and offer the option once that genre arrives".
- TQ5 "Clear the choice at uninstall: the session is simply on the default".
- TQ8 (a disabled plugin) "Same as uninstall: clear the choice" — at the moment the disable takes effect; with the plugin subsystem off (`pluginsEnabled()` false, "sandbox off") that is the next boot's re-projection, in the same pass that drops the option. Re-enabling or reinstalling restores no choice.
- "Rule priority core > genre > preset > config": a plugin option is an offer; it is never default and never changes a default.
- P2: `sessions.turn_order_option` has ONE writer, `setTurnOrderOption` (`src/lib/server/sessions/settings.ts` 417). Never write the column any other way.

## Files you may edit (nothing else)
1. `src/lib/server/plugins/turnOrderOptions.ts` — **new** (Write).
2. `src/lib/server/plugins/install.ts` — the install gate and `cullPluginProjection` only.
3. `src/lib/server/sockets/plugins.ts` — the `pluginsInstall` and `pluginsUninstall` handlers only.
4. `src/lib/server/pipelines/registrations/project.ts` — `projectRegistrations` and `projectPluginPresets` only.
5. `src/lib/server/sockets/sessionSettings.ts` — export `inSessionWriteOrder`; extract the tell-the-owner function (below). No behaviour change for `sessions:updateSetting`.

Any other file must change → stop and say which and why in your report. No migration, no setting, no socket event, no SDK change, no `sdk:build`.

## Edit rules
New files with Write; changes to existing files with the Edit tool only — no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`. No git command that changes the index or working tree (no add, checkout, restore, stash, commit). Many other lanes' uncommitted changes are in these files: touch only the lines you need. Inside `db.transaction(async (tx) => …)` use only `tx`. Comments state the rule, never the history (a conformance test fails on "no longer", "used to", "previously", "now" as history). No other product's name in any file. It is a *session*, never a *chat*.

## What exists (read these; line numbers approximate)
- SDK (built, do not edit): `turnOrderOptionFindings(options, { ns, pipelines, genres, knownGenre })` → `{ errors, warnings }` and `storedTurnOrderOption(o)` → `{ genre: string, option: RegistrationDecl }`, both exported from `@serene-pub/sdk` (`../serene-pub-sdk/sdk/src/declarations.ts` 143–277). `pipelines` is a `Map<specId, SpecDocument>`. The manifest stores `turnOrderOptions: [{ genre: <id>, option }]`; `option.key` is the registration key (`turn-order-asked→<ns>:<spec name>`, never colliding with a core genre's keys).
- `installPluginPackage` (`install.ts` ~706): gates in order, each `throw new Error(\`'${pluginId}' cannot install: ${problems.join("; ")}\`)` before anything is written; `warnings: string[]` collects the administrator's sentences. `pkg.documents` holds the package's SpecDocuments.
- `cullPluginProjection` (`install.ts` ~639): deletes what an install projected, called by uninstall **before** the plugin row goes.
- `projectRegistrations` (`project.ts` 81): boot's re-sync; also re-run after every plugin sync (`syncPluginPresets` → it, `boot/registrySync.ts` ~1197). It runs at boot **before** plugin genres and pub genres are registered in the SDK genre registry (startup step "pipelines" precedes "plugins"), and again in the plugins step when the subsystem is on.
- `replaceRows(db, scope, rows, origins)` (`registrations/write.ts` 61): makes the rows of `origins` at `scope` exactly `rows`; unchanged rows are not rewritten; invalidates the resolver cache when anything changed. `rowOfDecl(decl, scope, origin)` (`registrations/rows.ts` 195). Genre scope: `{ kind: "genre", genreId }`.
- `pluginsUninstall` (`sockets/plugins.ts` ~806), `pluginsInstall` (~499, the wire door: its manifest carries no pipeline documents).
- `sessions:updateSetting` → `updateOneSetting` (`sessionSettings.ts` 67–136): after the write, emits `session-updated` (`changed: [changes]`, cause), pushes `sessions:settingsForm` to the asker, calls `sendOwnerTurnStandstill(io, sessionId)` for genreFields/registrations/turnOrderOption, and `pushSessionToParticipants` for genreFields/rigour.
- `pushToUser(userId, event, data)` (`sockets/utils/userPush.ts` 140) — every socket of a user; a no-op when no socket server is installed. `pluginPushIo()` (`sockets/plugins.ts` 955) — the Socket.IO server once any socket has connected, else undefined.
- A socket event in `SCOPED_EVENTS` must carry its scope key (`sessionId`) in the payload or `emitToUser` silently sends nothing; `sessions:settingsForm` responses already carry `sessionId`. Views never toast; nothing here toasts.

## Build

### A. `sessionSettings.ts` — share the tell-the-owner path (extract, do not copy)
- `export` the existing `inSessionWriteOrder` unchanged.
- Extract from `updateOneSetting` one exported function, **`tellSettingChanged`**, holding exactly what follows the write today, in the same order and with the same best-effort try/catch and log lines: the `session-updated` emit, computing the form, handing it to a callback, the standstill restatement, the participants push. Signature:
  ```ts
  export async function tellSettingChanged(o: {
    db: Db; io: unknown; sessionId: number;
    userId: number;                 // the event's user (the asker; for a system change, the session's owner)
    changes: "genreFields" | "registrations" | "rigour" | "turnOrderOption";
    cause: { kind: "settings"; userId: number } | { kind: "system" };
    viewer: { userId: number; isAdmin: boolean };
    pushForm: (form: FormResponse) => void
  }): Promise<FormResponse>
  ```
  (Use the existing `EventCause` type instead of the inline union if one is importable; say which.) `updateOneSetting` keeps `noteInteraction` (an owner's interaction; a system change is not one) and calls `tellSettingChanged({ …, cause: { kind: "settings", userId }, pushForm: (f) => emitToUser("sessions:settingsForm", f) })`, then replies with the returned form. Behaviour of `sessions:updateSetting` must be byte-for-byte the same.

### B. `plugins/turnOrderOptions.ts` (new) — module doc comment states purpose, what it owns (the install judgement of `turnOrderOptions`, the genre-scope rows of origin `package:<id>` on Turn order asked, clearing a session's choice of a withdrawn plugin option through `setTurnOrderOption`) and what it does not (the session column's write: `setTurnOrderOption`; the picker's words: `sessions/settingsForm.ts`; the genre's own options: the genre's defaults). Exports exactly these names:
1. `pluginTurnOrderOptionsOf(manifest: unknown): StoredTurnOrderOption[]` — `manifest.turnOrderOptions` through `storedTurnOrderOption`, skipping entries that are not objects; `[]` when absent.
2. `installedGenreIds(db: Db, plugins?: Array<{ manifest: unknown }>): Promise<Set<string>>` — the genres an option may be offered in: every id in the SDK genre registry (`genres()`, after `ensureCoreGenres()` from `registrations/genreDefaults`) **plus** every genre id declared in any installed plugin row's `manifest.genres` (enabled or not: genres follow installation). Reads the plugin rows (non-core, `notCoreRow()` from `plugins/frameHost`) only when `plugins` is not given. This makes the answer the same at boot whichever startup step registered which genre.
3. `turnOrderOptionInstallFindings(db: Db, manifest: unknown, documents: readonly { id: string }[]): Promise<{ errors: string[]; warnings: string[] }>` — `turnOrderOptionFindings(pluginTurnOrderOptionsOf(manifest), { ns: manifest.slug, pipelines: new Map(documents by id), genres: Set(manifest.genres ids), knownGenre: (id) => genres().some((g) => g.id === id) })` after `ensureCoreGenres()`; **plus**, in `warnings`, one sentence per option whose genre is not in `installedGenreIds(db)` (TQ4), exactly (★ provisional copy, keep it verbatim):
   `"‹Plugin›" offers the turn order "‹label›" for the genre "‹genre›", which is not installed; it will be offered once that genre is.`
   where ‹Plugin› is `i18nText(manifest.name) || manifest.slug`, ‹label› is `i18nText(option.label)`, ‹genre› the genre's id (an absent genre has no name here). Returns `{ errors: [], warnings: [] }` with no statement when the manifest declares no options.
4. `projectPluginTurnOrderOptions(db: Db, o: { plugins: Array<{ id: number; pluginId: string; enabled: boolean; manifest: unknown }>; genres: Set<string> }): Promise<{ changed: boolean; cleared: number[] }>` — the projection step:
   - Read once: every registrations row with `scope_kind = 'genre'` and `origin` starting `package:` (one statement; genre-scope rows of that origin are only these options).
   - For each **enabled** plugin and each genre its options name **that is in `o.genres`**: `replaceRows(db, { kind: "genre", genreId }, options.map((opt) => rowOfDecl(opt.option, scope, origin)), [origin])`, `origin = \`package:${pluginId}\``. Force `isDefault: false` on the row (an option never marks a default, whatever the manifest says).
   - A named genre **not** in `o.genres`: add nothing and **leave any existing rows of that plugin on it alone** (never drop a row only because the genre is unknown this pass — the boot's first pass runs before plugin genres register; dropping would rewrite rows every boot).
   - An enabled plugin's existing rows on a genre its manifest no longer names: `replaceRows(…, [], [origin])` (drop), **no** clear of sessions (an update that drops an option is not ruled; report it).
   - A plugin that is **disabled**, or an origin with **no plugin row**: its existing rows' keys are cleared from sessions first (`clearPluginTurnOrderChoices(db, keys, io)`, io = `pluginPushIo()` read through a dynamic import of `$lib/server/sockets/plugins` **only when there is a session to clear**), then its rows are dropped (`replaceRows(…, [], [origin])` per genre). Clear before drop, so a crash in between is finished by the next pass.
   - A pub where no row exists and no plugin declares options issues exactly the one read above and nothing else. A second pass over unchanged data writes nothing (`changed: false`, `cleared: []`).
5. `pluginTurnOrderOptionKeys(db: Db, pluginId: string): Promise<string[]>` — the union of the plugin row's manifest option keys and the keys of genre-scope rows of origin `package:<pluginId>`; deduplicated.
6. `clearPluginTurnOrderChoices(db: Db, keys: readonly string[], io: unknown): Promise<number[]>` — `[]` with no statement for no keys. Select sessions whose `turn_order_option` is in `keys` (id and owner `user_id`). For each, inside `inSessionWriteOrder(sessionId, …)` (dynamic import from `$lib/server/sockets/sessionSettings`): re-read the session's `turn_order_option`; if it is no longer one of `keys`, skip (the owner changed it meanwhile); else `setTurnOrderOption(db, sessionId, null)`; then, **only when `io` is truthy** (a live server; at boot nobody is connected and no run may start mid-boot), read the owner's `is_admin` and call `tellSettingChanged({ db, io, sessionId, userId: owner, changes: "turnOrderOption", cause: { kind: "system" }, viewer: { userId: owner, isAdmin }, pushForm: (form) => pushToUser(owner, "sessions:settingsForm", form) })`. Returns the ids whose column was cleared. Never throws for one session: log a warning and go on.

### C. `install.ts`
- In `installPluginPackage`, straight after the swap gate (~786): `const tq = await turnOrderOptionInstallFindings(db, pkg.manifest, pkg.documents)`; `errors` → `throw new Error(\`'${pluginId}' cannot install: ${tq.errors.join("; ")}\`)`; keep `tq.warnings` and push them into `warnings` (beside the genre warnings at the end is fine; say where).
- `cullPluginProjection`: also delete every registrations row with `scope_kind = 'genre'` and `origin = 'package:<pluginId>'`, then call `invalidateRegistrations()` (from `registrations/resolve`) if any went. Say in the doc comment why it is here (uninstall with the subsystem off runs no projection until the next boot). Add the count to the returned object as `turnOrderOptions: number`.

### D. `sockets/plugins.ts`
- `pluginsInstall` (wire door), beside the swap gate: `turnOrderOptionInstallFindings(db, params.manifest, [])` — the wire carries no pipeline documents, so an option there is refused in the SDK's words; `errors` → same `emitToUser("error", { error: msg }); throw new Error(msg)` pattern with `This package cannot install: …`; warnings → `console.warn(\`[plugins] '${params.pluginId}' ${line}\`)` like the genre warnings in that handler.
- `pluginsUninstall`: **before** `cullPluginProjection`, `const keys = await pluginTurnOrderOptionKeys(db, params.pluginId)`; straight **after** `removePlugin(db, params.pluginId)`, `await clearPluginTurnOrderChoices(db, keys, socket.io)` (after the cull, so the form each owner is pushed no longer lists the option). Nothing else in the handler changes.
- `pluginsSetEnabled`: **no change** — a disable with the subsystem on reaches `projectRegistrations` through `syncManager` → `syncDeclarations` → `syncPluginPresets`; with it off, the next boot's projection does the clear.

### E. `project.ts`
- In `projectRegistrations`, after the genre-defaults loop and before core's presets: read the non-core plugin rows **once** (`db.select().from(schema.plugins).where(notCoreRow())`, as `projectPluginPresets` does today), pass them to both `projectPluginTurnOrderOptions(db, { plugins, genres: await installedGenreIds(db, plugins) })` and `projectPluginPresets` (change its signature to take the rows instead of reading them; no other change to it). Wrap the new step in try/catch with a `console.warn` like the others ("never throws for one bad declaration").
- Add `turnOrderOptions: { changed: boolean; cleared: number[] }` to `RegistrationProjectionReport` (initialised `{ changed: false, cleared: [] }`).
- Update the module's header bullet list with one bullet for the new step (the rule, not the history).

## Check before you report
- `git diff -- <each file you touched>`: only your hunks; no reformatting of other lines.
- Typecheck under the shared lock (one heavy command at a time across lanes):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-2-w1-tsc.log 2>&1"` → 0 errors (errors in files you did not touch: list them, do not fix).
- Tests under the same lock, paths first, never `-u`, never piped into `head`:
  `flock …/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/pipelines/registrations src/lib/server/sockets/sessionSettings src/lib/server/sockets/plugins.int.test.ts src/lib/server/pipelines/boot/pluginPresets.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-2-w1-tests.log 2>&1"`
  (Use the full lock path.) Report pass/fail counts and any failure with its reason. Logs only in that scratchpad, never in the repo.
- Never start, stop, signal or rebuild any server (a browser walk runs on port 5251; the owner's app runs from `/home/jody/Serene Pub/`). No `npm` scripts, no build. Never `kill -9`.

## Stop and ask (in your report; stop that part) when
a name not given here is needed; a file outside the list must change; a migration seems needed; something cannot be built as written (say exactly why, do not reinterpret).

## Report (your final message)
Changed files; each exported name with its signature; where the warnings go; tsc and test counts with log paths; anything you could not build and why; anything you noticed and did not do.
