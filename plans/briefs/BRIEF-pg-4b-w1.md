# BRIEF pg-4b-w1 — every app-side open of the engine takes options (on today's engine)

Read `plans/briefs/BRIEF-pg-4b-common.md` first; every rule in it binds you. Worker id: `w1`.

## Goal
Today the app's engine is `@electric-sql/pglite` 0.2.17 (Postgres 16). After this lane it will be 0.5.15 (Postgres 18), and **every** open of that engine outside tests must pass the start options built by `engine18OpenOptions()` (`src/lib/server/db/engineConversion/engines.ts`). The supervisor flips the engine later. Your step comes first and changes **no behaviour**: make each app-side open able to carry an options object, and pass an empty one for now, so the flip becomes a one-argument change at each site. The tree must typecheck and the listed tests pass on today's engine when you finish.

Sites:
1. `src/lib/server/db/index.ts`
   - `openDatabaseHandle(path)` (~445) uses `drizzle(path, { schema })` — the path form. Change it to construct the client and hand it to Drizzle: `drizzle({ client: new PGlite(path, options), schema })` (drizzle-orm 0.45.3 accepts `{ client }`: `node_modules/drizzle-orm/pglite/driver.js` ~59–72). Give `openDatabaseHandle` a second parameter for the open options (type: the engine's `PGliteOptions`), defaulting to `{}`; import `PGlite` (and the options type) from `@electric-sql/pglite`.
   - `reopenDatabase()` (~978) calls `guarded(drizzle(dbConfig.dbPath, { schema }))` directly: make it call `openDatabaseHandle(dbConfig.dbPath)`.
   - `export let db = …` (~488–492) keeps its type: `ReturnType<typeof openDatabaseHandle>` must still describe `db`, and `engineStubDatabase` still returns that type. The `building || overlappingBootPass` case still opens `"memory://"` through `openDatabaseHandle`.
   - After your change no `drizzle(` call in this file is given a path string.
   - **Before EVERY edit to this file:** run `pgrep -af "vite dev|build/index.js"` and check each hit's cwd (`readlink /proc/<pid>/cwd`); a hit whose cwd is in `/home/jody/github/serene-pub` → stop and report "blocked on a dev server". The owner's app under `/home/jody/Serene Pub/` is expected and is never touched.
2. `src/lib/server/db/recovery.ts` — the restore child `extractAndVerify` (~1191–1245): its `-e` script calls `PGlite.create({ dataDir: target, loadDataDir: … })`. Make the child read one more argv entry, a JSON string of open options, and spread it into the create call (`PGlite.create({ ...openOptions, dataDir: target, loadDataDir: … })`; keep `dataDir`/`loadDataDir` last so options can never override them). The parent passes `JSON.stringify({})` for now. Name the child-side variable `openOptions`. Change nothing else in this file.
3. `scripts/db-recover.entry.ts` — `--backup` opens `new PGlite(paths.dbPath)` (~193). Make it `new PGlite(paths.dbPath, {})` through a small local constant or inline object so the flip can replace it with `engine18OpenOptions()`; nothing else.

Keep comments rule-stating (no history words). Do not touch the engine version, `package.json`, `engines.ts`, or any test except to fix a type error your change causes (say which).

## Files owned
`src/lib/server/db/index.ts`, `src/lib/server/db/recovery.ts`, `scripts/db-recover.entry.ts`.

## Files readable
Anything in the repo; `node_modules/drizzle-orm/pglite/driver.js`, `node_modules/@electric-sql/pglite/dist/*.d.ts`.

## Out of scope
The engine flip, `engine18OpenOptions` calls, the boot conversion, guard tests, the start-up decision rows, pages, any other file.

## Stop and ask when
A file outside Files owned must change; `db`'s exported type would change for importers (tsc errors outside your files); a behaviour change is unavoidable.

## Done means
- `tsc` 0 (command in the common brief; report the count line).
- Under the lock: `src/lib/server/db/unopenable.int.test.ts src/lib/server/db/unopenableBoot.int.test.ts src/lib/server/db/engineConversionBoot.int.test.ts src/lib/server/db/recovery.int.test.ts src/lib/server/db/backup.int.test.ts src/lib/server/attic/restorePath.int.test.ts src/lib/server/startup/recovery.int.test.ts src/lib/server/startup/recoveryRestart.int.test.ts src/lib/server/startup/bootMarkers.int.test.ts` all green (exact counts in the report).
- `npx prettier --check` on your three files (report; do not `--write`).

## Report
Your final message, in the common brief's Report shape.
