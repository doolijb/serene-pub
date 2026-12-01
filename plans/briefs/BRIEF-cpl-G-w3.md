# BRIEF cpl-G-w3 — core reads the table channel from the declaration (Build 6) — 2026-11-21

Supervisor: cpl-G. Return your report as your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do NOT run `sdk:build` or `sdk:test`: the SDK is already built.)

Also: never `git checkout` / `restore` in either repo; edit only with the Edit/Write tools (never sed/python rewrites, never `prettier --write`); never `kill -9`. Another lane edits the app at the same time: if an Edit fails because a file changed, re-read and edit again. Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). It is a session, never a chat.

## Goal

`src/lib/server/sessions/tableLine.ts` hardcodes the table channel's slug (`const TABLE = "table"`, ~20; used ~41 and ~61). The SDK (built) now exports `tableChannelOf(shape: unknown): string | undefined` from `@serene-pub/sdk`: the slug of the channel declared `table: true` with `voice: 'none'`; ⏳ else an unmarked `table` folio with voice `none`; undefined when none, when two are marked, or when the marked one is voiced. Core reads the table from the declaration.

## Files owned

- `/home/jody/github/serene-pub/src/lib/server/sessions/tableLine.ts` — the slug only: the gate and the channel written.
- new `/home/jody/github/serene-pub/src/lib/server/sessions/tableLine.int.test.ts`

## Files readable

`src/lib/server/channels/visibility.int.test.ts` lines 1–110 (the pattern: `vi.mock("$lib/server/db", …createTestDb…)` and `vi.mock("$lib/server/pipelines/entities/sessionGenres", …)` returning a fixture genre with a mutable `SHAPE`; `forgetLaneShapes()` from `channels/lanes` after changing the shape), `src/lib/server/scenes/sceneSummaryReference.int.test.ts` ~715–730 (a `sayOnTable` call), `src/lib/server/channels/storyChannels.ts` (`sharedStoryChannelsOf`), `/home/jody/github/serene-pub-sdk/sdk/src/descriptors.ts` (`tableChannelOf`, `TABLE_CHANNEL_DECL`).

## Build

1. `tableLine.ts`: delete the `TABLE` constant; `const table = tableChannelOf(shape)` (static import from `@serene-pub/sdk`); `if (!table) return null`; write `channel: table`. Update the header comment and the doc to say the table channel is the one the genre's shape declares (`table: true`, read with `tableChannelOf`) — rule only. Change nothing else (the anchor query, the 200-character cut, the broadcast stay as they are). Callers (`sockets/state.ts`, `sessions/goalsReached.ts`) are not touched; the signature does not change.
2. `tableLine.int.test.ts` (PGlite integration, fixture genre `test:genre/table-line`, `io` passed as `null`, a session owned by a test user, one `main` message to anchor to). Cases:
   - declared: `SHAPE = { channels: [TABLE_CHANNEL_DECL] }` (import from `@serene-pub/sdk`) → `sayOnTable(db, null, sid, "A potion changes hands.")` returns a row; that row's `channel` is `table`, `content` the text, `metadata.anchorMessageId` the `main` message's id.
   - undeclared: `SHAPE = { channels: [] }` → returns null and writes no row.
   - a differently slugged table: `SHAPE = { channels: [{ slug: "dice", role: "folio", voice: "none", table: true }] }` → the row's channel is `dice`.
   - an unmarked `table` folio with voice `none` (⏳ older bundles) → written on `table`.
   - an unmarked `table` channel that is a conversation → null.
   Use `vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 })`. Remove the test's data dir in `afterAll` (as the fixture file does).

## Out of scope

Everything else; `goalsReached.ts` (another lane's); the SDK.

## Stop and ask (in your report, and stop that part) when

A name not given here is needed, a file outside Files owned must change, or the fixture approach cannot reach `sayOnTable`'s genre read.

## Tests (under the shared lock, memory-capped; never pipe vitest into `head`)

```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cplG-w3-<n>.log 2>&1"
```

The lock may be held for minutes by another heavy run: wait, never bypass it. Done: `src/lib/server/sessions/tableLine.int.test.ts src/lib/server/scenes/sceneSummaryReference.int.test.ts src/lib/server/sockets/sessions.dungeonCrawlerFixTurn.int.test.ts` green; `npx prettier --check` on both files (report; the staged `tableLine.ts` may already be unformatted — say whether your lines are the cause).

## Report (final message)

Each change with file:line; tests with pass/fail counts and log names; anything noticed and not done.
