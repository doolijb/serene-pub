# BRIEF pg-4a-w3 — the launcher health for the engine states, and a test of the hooks gate — 2026-11-20

Worker of lane **pg-4a**. Serene Pub app repo `/home/jody/github/serene-pub` only.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You never run `sdk:build` here.)

## Hard rules (verbatim from the lane's rules)
- Existing files with the **Edit tool only**: no `sed -i`, no `cat >>`, no heredoc rewrites, no python/node scripted rewrites, no `prettier --write`. New files with Write.
- No git command that changes the index or working tree.
- You do **not** edit `src/hooks.server.ts`, `src/lib/server/db/index.ts` or `src/lib/server/startup/index.ts`. You only import `src/hooks.server.ts` in a test, with its heavy dependencies mocked.
- Never open, copy, read or write `~/.local/share/SerenePub/` or `/home/jody/Serene Pub/`; never signal any process.
- Comments state the rule, never history (ratchet: no "no longer", "used to", "previously", "now"). It is a session, never a chat.

## Context (read first)
- `src/lib/server/db/engineConversion/state.ts` (`EngineBootState`: kinds `latched` · `refused` · `failed`) and `page.ts` (`renderEngineBootPage`).
- `src/lib/server/startup/index.ts` ~715–730: `DatabaseState` = `{ ok: true } | { ok: false; error: DatabaseUnopenableError } | { ok: false; engine: EngineBootState }`.
- `src/hooks.server.ts` 156–221: after `await appReady`, a not-ok state answers every route: a non-local peer gets `renderUnavailablePage()` (the bare 503, body exactly `"Service Unavailable\n"`); a local peer gets `renderEngineBootPage(state.engine)` for an engine state on **every** path including `/recovery`, else the existing unopenable/recovery handling.
- `launcher/internal/update/gate.go` ~103–160: the launcher's update gate treats only the health state `"ready"` as healthy; `"recovery"` and `"failed"` end the gate unhealthy and the launcher rolls the update back.
- Owner ruling **PG8** (2026-11-19), verbatim: "Stay on the new version showing the failure page until someone presses Try again". So a conversion that stopped must report `"ready"`; a refused engine, the dev latch and an unopenable database stay `"recovery"`.

## Edit 1 — `src/lib/server/launcher/controlRoutes.ts`
- `type StartupModule` (~155): `getDatabaseState: () => { ok: boolean; engine?: { kind: string } }`.
- `healthStateOf` (~181–189): replace `if (!startup.getDatabaseState().ok) return "recovery"` with
  ```ts
  	const database = startup.getDatabaseState()
  	if (!database.ok) return database.engine?.kind === "failed" ? "ready" : "recovery"
  ```
  (prettier-shape it), and extend the doc comment above `healthStateOf` with: a database conversion that stopped answers `ready` (owner ruling PG8, quoted verbatim), because the launcher's gate counts only `ready` as up and rolls anything else back; the pub stays on the new version, on the failure page; a refused engine and the dev latch answer `recovery`, as an unopenable database does.

## Edit 2 — `src/lib/server/launcher/controlRoutes.test.ts`
Read it whole. Give the `mod()` helper (~203) an optional `state` (the object `getDatabaseState` returns, defaulting to `{ ok: dbOk }`) without changing existing callers. Add one test, "each database state's health", that settles `appReady` and pins: `{ ok: true }` → `ready`; `{ ok: false }` (the unopenable shape) → `recovery`; `{ ok: false, engine: { kind: "failed" } }` → `ready`; `{ ok: false, engine: { kind: "refused" } }` → `recovery`; `{ ok: false, engine: { kind: "latched" } }` → `recovery`; and `{ ok: false, engine: { kind: "failed" } }` while `appReady` is still pending → `starting`.

## New test — `src/hooks.server.engineGate.test.ts` (Write)
A unit test of the gate through the real `handle` (there is no hooks test yet). Mock, with `vi.mock` at the top (hoisted state with `vi.hoisted`):
- `"$lib/server/config/bootstrapEnv"` → `{}`;
- `"$lib/shared/constants/version"` → `{ appVersion: "0.0.0-test", appVersionDisplay: "0.0.0-test" }` (the real one reads a Vite define absent under vitest);
- `"$lib/server/startup"` → `{ appReady: Promise.resolve(), getDatabaseState: () => hoisted.state }`;
- anything else the import of `src/hooks.server.ts` drags in that fails under vitest: mock the narrowest module and say which in your report. Do not mock `$lib/server/db/recoveryAccess`, `$lib/server/db/unopenablePage` or `$lib/server/db/engineConversion/page`: those are under test.
Delete `process.env.ADDRESS_HEADER` in `beforeEach` (restore after). Build events as `{ url: new URL("http://localhost" + path), request: new Request("http://localhost" + path), getClientAddress: () => address, platform: undefined, locals: {}, cookies: …only if needed }` cast to the handle's event type; `resolve` a `vi.fn(async () => new Response("app"))`. Local address `"127.0.0.1"`, remote `"203.0.113.5"`. (If `isRecoveryRequestAllowed` in `src/lib/server/db/recoveryAccess.ts` needs another event shape to see the address, follow what it reads.)
Use a state `dataDir` of `"/home/ada/SerenePubData/data"` and `dbPath` `"/home/ada/SerenePubData/data/serene-pub.db"`.
Cases:
1. latched (cause engine, found "15", running 16), local, `/` → status 503, body contains "This data folder was made by a different database engine.", "SERENE_PUB_DEV_ENGINE_CONVERSION=1" and the dbPath; `resolve` not called; `X-Frame-Options: DENY` set.
2. the same, local, `/recovery` → the engine page (same h1), `resolve` not called.
3. refused (cause engine), local → contains "This version of Serene Pub cannot open this database."
4. failed (stage "export", reason "the export process was killed"), local → contains "The database engine conversion stopped." and the reason, and no `<button`.
5. each of the three engine states, remote → status 503, body exactly `"Service Unavailable\n"`, `content-type` text/plain; the body contains no `/home/ada`, no "Postgres", no stack.
6. the unopenable shape unchanged: `{ ok: false, error: new DatabaseUnopenableError({...}) }` (construct it as `src/lib/server/db/unopenablePage.test.ts` 18–29 does), local, `/` → contains "the database could not be opened" (case-insensitive) and does not contain "database engine"; remote → the bare 503.
7. `{ ok: true }`, local, `/` → `resolve` called once.

## Done means
Under the shared lock (never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/launcher src/hooks.server.engineGate.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4a-w3-1.log 2>&1"`
If vitest does not pick up `src/hooks.server.engineGate.test.ts` (check the project `include` globs in `vitest.config.ts`), report it and propose the nearest included path instead; do not edit `vitest.config.ts`.
Then `npx prettier --check` on your three files and `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4a-w3-tsc.log 2>&1`: errors in your files fixed; others named, not fixed.

## Stop and ask (in your report, and stop that part) when
a file outside these three must change, or the hooks import cannot be made to load without mocking a module under test.

## Report
Final message, under 400 words: files, test counts and log paths, the mocks you needed and why, prettier, tsc, deviations, Noticed-not-done.
