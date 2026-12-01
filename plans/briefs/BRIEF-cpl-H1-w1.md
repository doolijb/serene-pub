# BRIEF cpl-H1-w1 — reference test: today's play rules per core genre (test only) — 2026-11-20

Supervisor: cpl-H1. Report: your final message (the supervisor reads it). Read `plans/briefs/BRIEF-cpl-H1-design.md` for context only — you build none of it.

## Goal
Before anyone changes how core reads play rules, pin TODAY's behaviour per core genre in ONE new integration test. It must pass now, against today's code, and is meant to stay green unchanged after the lane. So call only these public functions (their signatures will not change): `sessionKeepsEveryTurn` (`src/lib/server/sessions/settings.ts`), `turnDeleteVerdict` / `turnDeleteRefusedThrough` / `TURN_DELETE_REFUSALS` (`src/lib/server/messages/verbs.ts`), `handEditJudge` (`src/lib/server/state/handEdits.ts`), `webToolsAllowed` (`src/lib/server/pipelines/runtime/tools/webTools.ts`), `writeToolsAllowed` (`.../tools/writeTools.ts`). Never assert on a literal genre-field key read inside those modules; you may WRITE stored `sessions.genre_fields` values by their keys (that is stored data and does not change).

Cases (one `describe` per core genre where it applies: Story `core:genre/story`, Chat `core:genre/chat`, Guide `core:genre/guide`, Lair `core:genre/lair`, Dungeon Crawler — find its id constant in `@serene-pub/core-catalog`):
1. **Keep every turn.** `sessionKeepsEveryTurn`: Dungeon Crawler → `true` by default, `false` when the session stores `keepEveryTurn: false`; every other core genre → `undefined`. For the Dungeon Crawler, one `turnDeleteVerdict` on the latest turn's row by the owner: refused with `TURN_DELETE_REFUSALS.keepEveryTurn` when on, not that refusal when off. Borrow the fixture from an existing test that already builds a crawler turn (search `turnDeleteVerdict` in `src/lib/server/**/*.test.ts`). If building a turn is out of reach in reasonable time, pin `sessionKeepsEveryTurn` alone and say so.
2. **Sheet latitude and item moves.** Through `handEditJudge` (read what it returns first): Dungeon Crawler — a player's `set` on their own and on another's value at each stored `playerSheetLatitude` (`as-ruled`, `no-edits`, `all-own`, `all-any`), one item move side (`take-from`/`put-on`) at the default `playerItemMoves` (`own-items`), and the owner pinned at `all-any`; whether players see the sheet / item-move settings (the `exposed` flags if the judge returns them). Story and Lair — owner pinned `all-any`, player `as-ruled`, item moves `follow-sheet`, not exposed. Chat/Guide — skip if they have no sheet to edit; say so. Borrow fixtures from `src/lib/server/state/handEdits.int.test.ts`, `handEdits.cardOwner.int.test.ts`, `sockets/sessions.dungeonCrawler*.int.test.ts`.
3. **Tools.** With the session's stored `tools: ["web", "lorebook-write", "image"]`: Chat → `webToolsAllowed` true and `writeToolsAllowed` contains the write tools for `lorebook-write` and `image`; Story and Guide (same stored value) → web false, no write tools from kinds. Chat with stored `tools: []` → web false.

## Files owned
- NEW `src/lib/server/sessions/provisoReference.int.test.ts` (only this file).

## Files readable
Anything under `src/` and `../serene-pub-sdk/` (read only).

## Out of scope
Any change to non-test code, to other tests, or to the SDK. Fixing a failure you find in today's code: report it instead.

## Rules (quoted from the lane's rules; obey every one)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not run `sdk:build` at all in this task.)
- Never `prettier --write`, never `git checkout` / `restore`. Never `kill -9`. Edit files with the Edit/Write tools only — never `cat >>`, `sed -i`, heredoc redirects or scripts that write source files.
- Inside `db.transaction(async (tx) => …)` use only `tx`. An int test that opens a DB inside an `it` needs a 60 s timeout.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). It is a session, never a chat.
- Run tests ONLY under the shared lock, from `/home/jody/github/serene-pub`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/server/sessions/provisoReference.int.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-H1-w1-<n>.log 2>&1"`
  then read the log with the Read tool.

## Stop and ask when
A case needs a change outside the owned file, a name not given here, or today's behaviour differs from what this brief states (record what IS true in the test, and say so in the report — the reference pins reality, not this brief).

## Done means
`src/lib/server/sessions/provisoReference.int.test.ts` green under the lock; `npx prettier --check` on it clean. Report: the cases pinned, any case skipped and why, any place reality differed from this brief, the log path and counts.
