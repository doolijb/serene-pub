# BRIEF pg-4a-w1 — the engine decision module and its pages (new files only) — 2026-11-20

Worker of lane **pg-4a** (supervisor: lane-supervisor). Serene Pub app repo `/home/jody/github/serene-pub` only. You write four NEW files. You touch no existing file.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You never need `sdk:build` here: do not run it.)

## Goal
The app's PGlite engine runs Postgres 16. Before the engine is ever upgraded (a later lane), the boot must be able to decide, synchronously and without writing anything, what to do with a data folder whose database was made by a different Postgres major, or whose `meta.json` records an engine conversion. You build the pure decision module and the pages it leads to. A later worker wires them into `db/index.ts`, `startup`, `hooks.server.ts` — not you.

## Files owned (create with the Write tool; these four only)
- `src/lib/server/db/engineConversion/state.ts`
- `src/lib/server/db/engineConversion/state.test.ts`
- `src/lib/server/db/engineConversion/page.ts`
- `src/lib/server/db/engineConversion/page.test.ts`

## Files readable
`src/lib/server/db/index.ts` (lines 1–110, 334–390: where these are used later), `src/lib/server/db/unopenablePage.ts` (reuse `renderRecoveryDocument`, `escapeHtml`; do not copy its stylesheet), `src/lib/server/db/unopenablePage.test.ts` (test style), `src/lib/server/db/errors.ts` (`isDatabaseUnopenableError` 106–114 is the pattern for the type guard; `describeDatabaseUnopenable` 207–234 is the pattern for the console text; `TROUBLESHOOTING_URL` 42), `src/lib/server/db/engineConversion/run.ts` 17–25 (`EngineConversionStage`).

## Hard rules (verbatim from the lane's rules)
- New files with Write; **never** edit an existing file. No `sed -i`, no `cat >>`, no `cat > file <<EOF`, no python/node scripted rewrites of any file, no `prettier --write`. If you need to fix your own new file, use the Edit tool. (Workers broke this in every lane today; the supervisor diffs every line.)
- No git command that changes the index or working tree (`git add/commit/checkout/restore/stash`).
- Never open, copy, read or write `~/.local/share/SerenePub/` or anything under `/home/jody/Serene Pub/`. Tests use only temp folders they create (`fs.mkdtempSync(path.join(os.tmpdir(), "sp-engine-"))`) and remove them in `afterAll`.
- `state.ts` must not import `$lib/server/db` (the `db` module), any PGlite package, or anything that opens a database. Allowed imports: `node:fs`, `node:path`, and `import type` from `./run`. `page.ts` imports only `../unopenablePage`, `../errors` (for `TROUBLESHOOTING_URL` if you use it) and `import type` from `./state`.
- Comments state the rule, never history (a ratchet test fails on "no longer", "used to", "previously", "now" in comments). It is a session, never a chat. No other product's name.
- Browser rules do not apply (server code).

## What to build — `state.ts` (names are given; do not invent others that are exported)

```ts
/** The Postgres major of the engine this build opens databases with. The engine swap changes it together with the engine; `state.test.ts` proves it against a database the engine creates. */
export const RUNNING_ENGINE_MAJOR = 16

/** The one environment switch (dev only) that lets a development server act on a data folder made by another engine. */
export const DEV_ENGINE_CONVERSION_ENV = "SERENE_PUB_DEV_ENGINE_CONVERSION"

/** True only when the switch is exactly "1". Read from the passed env (default process.env). */
export function devEngineConversionAllowed(env: NodeJS.ProcessEnv = process.env): boolean

/** `meta.json` `engineConversion`, as the boot lane will write it (plan §6). Read here, never written here. All fields optional: a hand-damaged record must not throw. */
export interface EngineConversionRecord {
	id?: string; from?: number; to?: number
	stage?: EngineConversionStage | "swap" | "done"
	startedAt?: string; sourceBytes?: number; keptAs?: string; archive?: string; finishedAt?: string
	failure?: EngineConversionFailureRecord | null
}
/** A stopped conversion. `appVersion` is the app version that failed (null where the build has none, as under vitest). */
export interface EngineConversionFailureRecord { stage: string; reason: string; appVersion: string | null; at?: string }

export interface EngineBootFacts {
	dataDir: string
	dbPath: string
	/** Trimmed contents of `<dbPath>/PG_VERSION`; null when the database folder or that file is missing or unreadable. */
	pgVersion: string | null
	/** `meta.json` `engineConversion` when it is an object; null when meta.json, the field, or valid JSON is missing. */
	record: EngineConversionRecord | null
}

/** Read-only: `fs.readFileSync` only. Never creates, writes, renames or deletes anything; never throws. */
export function readEngineBootFacts(paths: { dataDir: string; dbPath: string; metaPath: string }): EngineBootFacts

/** Why the boot will not open the folder. */
export type EngineBootCause =
	| { what: "engine"; found: string; running: number } // PG_VERSION differs from the running engine
	| { what: "unfinished"; stage: string } // meta.json records a conversion that did not finish

/** What the app serves instead of opening the database. */
export type EngineBootState =
	| { kind: "latched"; cause: EngineBootCause; dataDir: string; dbPath: string } // dev, no switch: nothing touched
	| { kind: "refused"; cause: EngineBootCause; dataDir: string; dbPath: string } // this build cannot act on it
	| { kind: "failed"; stage: string; reason: string; dataDir: string; dbPath: string } // a recorded failure, same app version

/** A conversion is unfinished when the record has a `stage` other than "done" and no `failure`. Export it. */
export function unfinishedStage(record: EngineConversionRecord | null): string | null

/**
 * Row 0, the dev latch (owner ruling PG9: "Dev never converts by itself: in dev, an old-engine folder shows a page saying so, and converts only with an explicit switch").
 * Returns null unless `dev && !allowed`. Then, in order:
 *   1. unfinishedStage(record) !== null → latched, cause unfinished (the open question PG10 is read as: the page shows and nothing resumes);
 *   2. pgVersion !== null && pgVersion !== String(RUNNING_ENGINE_MAJOR) → latched, cause engine (found = pgVersion as read, running = RUNNING_ENGINE_MAJOR);
 *   3. else null.
 * A recorded `failure` does not latch (row 2 of the post-lock table shows it).
 */
export function decideEngineLatch(facts: EngineBootFacts, opts: { dev: boolean; allowed: boolean }): EngineBootState | null

export type EngineBootDecision =
	| { row: "open" } // today's path
	| { row: "failed"; state: EngineBootState } // kind "failed"
	| { row: "convert"; cause: EngineBootCause } // the conversion seam (filled by a later lane)

/**
 * The rows after the database lock is held, in this order:
 *   1. unfinishedStage(record) !== null → convert, cause unfinished;
 *   2. record.failure present (an object with string `stage` and `reason`) AND failure.appVersion === opts.appVersion (both may be null; null === null counts as the same version) → failed (stage, reason from the record);
 *      a failure with a DIFFERENT appVersion is history: fall through;
 *   3. pgVersion !== null && pgVersion !== String(RUNNING_ENGINE_MAJOR) → convert, cause engine;
 *   4. else open (a missing PG_VERSION, a missing database folder, or the running major).
 */
export function decideEngineAfterLock(facts: EngineBootFacts, opts: { appVersion: string | null }): EngineBootDecision

/** The named error `dbReady` rejects with when the boot serves an EngineBootState. `name = "EngineBootRefusal"`, `readonly state: EngineBootState`, message = the page's headline sentence for that state (import nothing from page.ts: write a short plain message such as "The database was not opened: <kind>"). */
export class EngineBootRefusal extends Error

/** Type guard in the style of `isDatabaseUnopenableError`: `instanceof Error`, `name === "EngineBootRefusal"`, and `state` an object with a string `kind`. (Not `instanceof EngineBootRefusal` alone: a Vite SSR reload can load two copies of this module.) */
export function isEngineBootRefusal(value: unknown): value is EngineBootRefusal
```
Each exported thing gets a short doc comment that says what it is and what it is not (no history).

## What to build — `page.ts` (the copy below is ★ provisional: the owner may change it. Use it word for word.)

```ts
/** The page a LOCAL peer gets for each state (the caller sends everyone else `renderUnavailablePage()`). Built with `renderRecoveryDocument` (status 503) and `escapeHtml` on every interpolated value. */
export function renderEngineBootPage(state: EngineBootState): Response
/** The console text the boot logs once, in the shape of `describeDatabaseUnopenable` (lines prefixed "[db] " then indented with 5 spaces). Same sentences as the page, plain text. */
export function describeEngineBootState(state: EngineBootState): string
/** The troubleshooting anchor the pages and the console name. */
export const ENGINE_TROUBLESHOOTING_DOC = "docs/troubleshooting.md#the-database-engine-doesnt-match"
```

Every page has a "Where things are" section: `<h2>Where things are</h2><dl><dt>Data folder</dt><dd><code>{dataDir}</code></dd><dt>Database</dt><dd><code>{dbPath}</code></dd></dl>`, and ends with `<p class="muted">More in <code>{ENGINE_TROUBLESHOOTING_DOC}</code>.</p>`. Use the `calm` paragraph class for the "Nothing has been changed" line, exactly like `unopenablePage.ts` does. `{switch}` below is `<code>SERENE_PUB_DEV_ENGINE_CONVERSION=1</code>` built from `DEV_ENGINE_CONVERSION_ENV`.

**A. latched, cause engine** — title "Serene Pub — this data folder needs converting"
- h1: "This data folder was made by a different database engine."
- calm: "**Nothing has been changed.** A development server never converts a data folder by itself, so this one has not been opened, locked or written to."
- p: "The database here reports Postgres {found}; this build runs Postgres {running}."
- Where things are
- h2 "What to do next"; p: "To let this development server convert it, stop the server and start it again with {switch} set."; p: "Or point it at another data folder, such as a copy of this one, with <code>SERENE_PUB_DATA_DIR</code>."
- muted: "This page appears only on a development server."
- the troubleshooting line

**B. latched, cause unfinished** — title "Serene Pub — a database conversion did not finish"
- h1: "A database engine conversion in this data folder did not finish."
- calm: "**Nothing has been changed.** A development server never resumes a conversion by itself, so this folder has not been opened, locked or written to."
- p: "It stopped at the <strong>{stage}</strong> step."
- Where things are; "What to do next": p: "To let this development server deal with it, stop the server and start it again with {switch} set."; the same SERENE_PUB_DATA_DIR line; the muted dev line; the troubleshooting line.

**C. refused, cause engine** — title "Serene Pub — this version cannot open this database"
- h1: "This version of Serene Pub cannot open this database."
- calm: "**Nothing has been changed.** Serene Pub has not opened, converted or written to the database."
- p: "The database here reports Postgres {found}; this build runs Postgres {running} and cannot convert from that version."
- Where things are; "What to do next": p: "Start the version of Serene Pub that last used this data folder, or point this one at another data folder with <code>SERENE_PUB_DATA_DIR</code>."; the troubleshooting line.

**D. refused, cause unfinished** — title "Serene Pub — a database conversion did not finish"
- h1: "This version of Serene Pub cannot finish a database conversion."
- calm: as C.
- p: "A database engine conversion in this data folder stopped at the <strong>{stage}</strong> step."
- Where things are; "What to do next": as C; the troubleshooting line.

**E. failed** — title "Serene Pub — the database conversion stopped"
- h1: "The database engine conversion stopped."
- calm: "**Nothing was changed; your database is exactly as it was.**"
- p: "The conversion stopped at the <strong>{stage}</strong> step: {reason}."
- p: "Serene Pub does not try again by itself."
- Where things are; the troubleshooting line.
(No button: the **Try again** action belongs to the later lane that can convert.)

Console (`describeEngineBootState`): line 1 "[db] " + the h1; a blank line; the calm sentence (plain); a blank line; the facts sentence (found/running, or stage, or stage+reason); `     Data folder:       {dataDir}` and `     Database:          {dbPath}`; a blank line; the "What to do next" sentence(s) for A–D (with `SERENE_PUB_DEV_ENGINE_CONVERSION=1` as plain text); `     More:              {ENGINE_TROUBLESHOOTING_DOC}`.

## Tests
`state.test.ts` (it is a `.test.ts` that opens a database in a temp folder once; give that test a 60 s timeout):
- `RUNNING_ENGINE_MAJOR` is true of this build: `new PGlite(<tmp>/db)` from `@electric-sql/pglite`, `await waitReady`, `close()`, then `<tmp>/db/PG_VERSION` trimmed equals `String(RUNNING_ENGINE_MAJOR)`.
- `readEngineBootFacts`: missing folder → `pgVersion` null; `PG_VERSION` "15\n" → "15"; meta.json absent / invalid JSON / no field / field present → record null/null/null/object; and it writes nothing: hash (sha256) every file under the temp data folder plus the sorted listing before and after; equal.
- `devEngineConversionAllowed`: "1" true; undefined, "", "0", "true" false.
- `decideEngineLatch`: dev false → null; dev + allowed → null; dev, not allowed: PG_VERSION "15" → latched engine (found "15", running 16); "18" → latched engine; "16" → null; missing → null; record `{ stage: "copy" }` → latched unfinished "copy"; record `{ stage: "swap" }` with PG_VERSION missing → latched unfinished "swap"; record `{ stage: "done" }` + "16" → null; record with a `failure` and stage "copy" → not unfinished (null for "16").
- `decideEngineAfterLock`: every row in the order above, including: failure with `appVersion: null` and opts null → failed; failure with "0.6.0" vs opts "0.6.1" → falls through (to convert for "15", to open for "16"); unfinished beats a failure-free mismatch; "16" → open; missing → open.
- `isEngineBootRefusal`: true for a constructed refusal; false for a plain Error, for an Error renamed "EngineBootRefusal" without `state`, for null.

`page.test.ts` (no database): for each of A–E: status 503, `content-type` html, `cache-control: no-store`, the h1 sentence present, paths present and HTML-escaped (use a dataDir containing `<b>&"'` and assert the raw string is absent and the escaped one present), A/B contain `SERENE_PUB_DEV_ENGINE_CONVERSION=1`, C/D/E do not; E contains the reason and no `<button`; no `<script` in any. `describeEngineBootState` for A contains the switch and both paths; for E the stage and reason.

## Done means
Run, under the shared lock and memory scope, exactly:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/server/db/engineConversion/state.test.ts src/lib/server/db/engineConversion/page.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4a-w1-1.log 2>&1"`
(never pipe vitest into `head`). Then `npx prettier --check` on your four files. Then `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . 2>&1 | grep -E "engineConversion/(state|page)"` must print nothing (errors in other files are not yours: name them).

## Stop and ask (in your report, and stop that part) when
a name not given here must be exported, a file outside the four must change, or the copy above cannot be used as written.

## Report
Return in your final message (under 400 words): the four files, test counts with the log path, prettier and tsc results, any deviation from this brief and why, Noticed-not-done.
