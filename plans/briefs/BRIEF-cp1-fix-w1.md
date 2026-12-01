# BRIEF cp1-fix-w1 — four test files whose expectations a ruled change or a fixture gap left behind — 2026-11-18

Worker of lane `cp1-fix` (supervisor reads your report). Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Make five test files green by fixing the TEST where the supervisor has already decided the product is right. Never loosen a test: every proof a test made stays, re-expressed where the code it counted changed shape.

## Files owned (the only files you may edit)

1. `src/lib/server/sockets/sessions.sendChannel.int.test.ts`
2. `src/lib/server/sessions/genreFieldDefaults.int.test.ts`
3. `src/lib/server/pipelines/runtime/host.sessionSettingsQuery.int.test.ts`
4. `src/lib/shared/lorebooks/lineColumns.test.ts`
5. `src/lib/server/pipelines/boot/bootstrap.queries.int.test.ts`

Files readable: anything. Out of scope: every product file. If you believe a product file is wrong, stop that item and say so in your report.

## The five changes (decided by the supervisor; evidence given)

### 1. `sessions.sendChannel.int.test.ts` — the fixture genre declares the Auto-advance switch

Three tests expect `firePrepared` to fire; it returns `{ fired: false, mode: 'off', reason: 'off' }`. Cause: the fixture genre `chariot.room:inlet/writing` is a bare inlet registry row whose `sessionShape` declares no fields. Ruled (owner, programme 2.3, 2026-11-18; tc-1e): **core supplies no default — a genre that does not declare the switch never auto-advances, and one that declares it with no extent fires nothing** (`src/lib/server/sessions/autoAdvance.ts` header and lines ~210–231; `autoAdvanceOf` in `src/lib/server/sessions/turnControlsMapping.ts` ~86). No shipped Writing Room genre exists; this is a made-up genre, so it declares the switch the way a real genre does.

Do: in the `sessionShape` of the inserted registry row, add `fields` with
- `autoAdvance: AUTO_ADVANCE_FIELD` — import it from `@serene-pub/core-catalog` (exported via `export * from './registry/genres.js'`; it is the boolean field every core genre places, default `true`);
- `autoAdvanceRuns`: the extent. The inlet path (`listSessionGenres` in `src/lib/server/pipelines/entities/sessionGenres.ts` ~264) carries only `sessionShape`, never a genre's `settings` pins, so declare it as a field the way Story does (`../serene-pub-sdk/core-catalog/src/registry/genres.ts` ~589): `{ type: "enum", label: { en: "Auto-advance runs" }, of: ["next", "round"], default: "next" }` (copy any further keys Story's declaration needs for the cascade to take the default; read `cascadeSessionFields` in `sessionGenres.ts` ~580 to confirm it reads `shape.fields[key].default`).
Then add one sentence to the file's header comment saying the fixture declares Auto-advance on with extent `next`, because core supplies no default (programme 2.3). Keep every assertion as it is.

### 2a. `genreFieldDefaults.int.test.ts` — the Lair's fields gain the two Auto-advance keys

Three tests (lines ~59, ~83, ~117) fail: received equals expected plus exactly `autoAdvance: true` and `autoAdvanceRuns: "next"`, nothing else moved (11 keys expected, 13 received, no removed key). Ruled: owner TC1, 2026-11-18 — every core genre declares the switch `autoAdvance` (on by default) and the Lair pins `autoAdvanceRuns: "next"`; `turnMode` is gone (TN4). Add those two keys to each of the three `expected` objects (the one at ~92 is inline). Run the file and confirm the received objects equal the new expectations exactly; if any other key differs, stop and report it.

### 2b. `host.sessionSettingsQuery.int.test.ts` — the mock must cover the run's genre catalogue

`is the same document as the own-host read` fails: the host's read lacks the `journal` channel. Cause (not a settings-shape change): lane p6-12 made the host read the genre through the run's catalogue (`src/lib/server/pipelines/runtime/runReads.ts` → `listSessionGenres`; `host.ts` ~2347 passes `genreOf: runReads.genre` into `resolveSessionSettings`), while this test's `vi.mock` of `sessionGenres` replaces only `getSessionGenre`. In production both reads give the same genre (`getSessionGenre` is `listSessionGenres(db).find(...)`, `sessionGenres.ts` ~321). Fix the fixture, not the assertion: make the mock's `listSessionGenres` return the real list plus the same `test:genre/voiced` genre object the `getSessionGenre` mock returns (define the object once and use it in both). Keep all five tests' assertions.

### 5. `lineColumns.test.ts` — the fork test gives main its dates

`draws a fork at its fork date, not at the start of its earlier points` (~249) reads `r.forks[0]` and gets `undefined`. Cause: the fixture passes no span for main (`id: null`) and no presents, so main is undated; `lineColumns` draws no undated line and so no fork from it (`src/lib/shared/lorebooks/lineColumns.ts` ~205–232 and ~367–376). The result is legitimately absent; the test means to prove the fork is drawn at its fork date. Give main dates in the fixture, as the next test does: add `{ id: null, points: [point(1), point(20)] }` to the spans. Keep every assertion. Confirm by reasoning or run: line 1 starts at 3, the fork is from main at 10, `f.along` equals the axis tick at 10 and exceeds `line.start`.

### 7. `bootstrap.queries.int.test.ts` — count the joined document read

`reads the registry index and the layout offers once, not per row` fails at `expect(edgeReads).toBe(loaded.length)`: 0 vs 70. Cause: lane p6-12 made `loadDocument` (`src/lib/server/pipelines/boot/store.ts` ~1033) ONE raw statement (`db.execute(sql\`SELECT row_to_json(v) … FROM pipeline_edges e WHERE e.spec_version_id = v.id …\`)`), so the drizzle-quoted `from "pipeline_edges"` never appears. Re-express the same proof against the joined statement: count the statements that are `loadDocument`'s joined read (match a fragment unique to it, e.g. `/FROM pipeline_edges e WHERE e\.spec_version_id = v\.id/`), and keep all three assertions on that count (≤ published specs; equal to the mock's `loaded.length`; one per distinct version id). First confirm the drizzle logger records `db.execute` statements (if it does not, stop and report — do not drop the assertion). Update the two comments whose arithmetic named the old per-load reads: the edge comment (one joined statement per load) and the node-reads comment ("plus one per document load (66)" — the joined read no longer matches that regex). Measure the real counts on this run (a temporary `console.log` you remove before finishing is fine) and write the measured numbers into the comments. Leave the `≤ 6.5 * published.length` bound as it is. The other test in the file stays untouched.

## Rules you must follow (quoted from the lane's rules)

- "exact-string edits only: no sed -i, no shell redirects into files, no scripted rewrites." Use the Edit tool.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`." and "Never `prettier --write`, never pipe prettier output into a file." Never `git checkout` / `restore` in either repo. If `--check` fails, report whether the lines you touched are the cause; do not reformat the file.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build. Never run `npm run build`: a browser walk runs against a built copy.)
- **One heavy command at a time, across lanes.** Every vitest run goes through the shared lock, exactly:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cp1-fix-w1-<n>.log 2>&1"`
  Always at least one path; never pipe vitest into `head`. Read the log with grep / tail.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name. It is a session, never a chat. Never `kill -9` anything.
- No new names beyond test-local constants. Do what this brief says at the size it says; anything else under Noticed, not done.

## Done means

All five files green in one locked run: the five paths above. Then `npx prettier --check` on the five files.

## Report (final message)

Per item: what you changed, the measured numbers for item 7, the test run (files / passed / failed), prettier result, anything you could not settle, any rule you broke.
