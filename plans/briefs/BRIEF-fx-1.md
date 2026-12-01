# BRIEF fx-1 — do scene-long and rest-long effects ever end? Confirm by test — 2026-11-26

One `lane-worker`. A CHECK with a test, not a fix. Edit-tool edits only; never `git` anything but `diff`/`status`; never `npm run build`, `npm run sdk:build`, vite; never read or write `~/.local/share/SerenePub`; never `prettier --write`; never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited (read only; note its `dist` is what the app loads and may be older than its `src`: if they differ on a point you rely on, say so).

## Why
The programme file records (2026-11-23): "pr-9 ships with timed effects as in pr-8 (to list in the pr-9 notes: turn-counted effects count character replies; scene-long and rest-long effects appear never to end, not yet confirmed by a test)." The rulesets overhaul is pr-10 (owner, 2026-11-23), so pr-9 only needs the TRUTH, written down and pinned by a test, for its release notes.

## Starting points (verify; line numbers drift)
- `src/lib/server/rulesets/engine.ts` ~2320: `const UNTIMED_EXPIRY = new Set(["never", "rest", "scene-end"])`, and everything that reads it; where a piece's `duration` (`units`: 'round','minute','hour','day','turn','scene','until-removed'; `expiry`: 'turn-start','turn-end','rest','scene-end','elapsed','never') is turned into an end.
- SDK: `sdk/src/repertoires.ts` ~139–210 (duration units, expiries, mechanic events incl. `rest`), `sdk/src/jsonSchema.ts` ~586.
- Where effects on a character are stored, counted down, and removed (search the rulesets engine and its callers for the removal path; find what a **scene closing** — automatic scene closing and *End scene here* — and a **rest** do to them, if anything).
- The shipped rulesets and the Dungeon Crawler / Lair genres: which shipped pieces actually declare a `scene`, `rest` or `scene-end` duration (list them; if none do, say so: then the gap is reachable only by an authored ruleset).

## Do
1. **Answer, with file:line, for each duration shape** (`units: 'turn'` with each expiry; `units: 'scene'`; `expiry: 'scene-end'`; `expiry: 'rest'`; `'until-removed'` / `'never'`; the clock units 'round','minute','hour','day'): what ends the effect, when, and what counts as one step (confirm or correct "turn-counted effects count character replies": whose replies, do a person's own messages count, do narrator turns, swipes, regenerations, Back/Forward).
2. **A test file** (new, beside the engine's existing tests, named by the neighbours' pattern) that pins today's behaviour for each shape: apply an effect, drive the events that should end it (turns; a scene close through the real scene-closing path if a test can reach it at reasonable cost, otherwise the function it calls; a rest event), and assert what happens. Where an effect that reads as temporary never ends, the test asserts exactly that (it is today's behaviour) with the title saying so plainly, e.g. "a scene-long effect is still there after the scene closes (known limit, pr-9)". Do NOT use `it.fails`: these tests record the truth and pass.
3. **Do not fix anything.** If an effect can be removed by hand (a UI or socket path), say where: that is the workaround the notes will name.
4. **Draft the pr-9 notes sentences** (★, plain words for a person running a game, no code names): what timed effects do and do not do in pr-9, and the workaround.

## Files owned
The one new test file. Nothing else.

## Checks (FOREGROUND; wait; report real output)
- Tests only in this form, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <your test file> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/fx-1-N.log 2>&1"`
  (another task shares the lock: waiting many minutes for it is normal; never bypass it.)
- `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/fx-1-tsc.log 2>&1` (another worker is editing `src/lib/server/db/`, `src/lib/server/startup/index.ts` and tests there: errors only in those files are not yours; say so).

## Report (final message; you cannot write report files)
The table (duration shape → what ends it → file:line → test name); which shipped pieces use the shapes that never end; the workaround; the ★ notes sentences; test summary and log paths; what was not examined.
