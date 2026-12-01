# BRIEF spk-1-w5 — tests only: retention, cull, clear and re-speak with a line spoken as several files (2026-11-24)

Supervisor: spk-1. Context (read §1 and §3 of `plans/briefs/BRIEF-spk-1-design.md`): a spoken line is now several `core:audio` parts on its message, one per file, each file a `files` row with `meta.spoken: true`, named in order by `metadata.spoken.assetIds`. Retention (`media/spokenRetention.ts` `sweepSpokenAudio`), the derived cull (`media/cull.ts`, `media:cullDerived`), the per-session summary and clear (`media:spokenSummary`, `media:clearSpoken`) work per spoken FILE and were not changed. You pin, with tests, that they treat a several-file line correctly. You change NO source file.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Files owned
- `/home/jody/github/serene-pub/src/lib/server/sockets/mediaSpoken.int.test.ts` — add ONE `describe("a line spoken as several files", …)`; edit **with the Edit tool only** (never `sed -i`, `python`, a shell redirect or heredoc into the file, never `prettier --write`). Three earlier workers of this lane broke this rule; don't.

## Cases (reuse the file's own helpers: `wipe`, `spoken`, `mk`, `exists`, `sock`, the sessions `sessA`/`sessB`)
Build a message in `sessA` (insert a `session_messages` row the way other int tests do — find the helper the codebase uses, e.g. in `src/lib/server/pipelines/runtime/attachAudio.int.test.ts` or `src/lib/server/messages/store.ts` `appendParts`) carrying three `core:audio` parts for three spoken files (in ordinal order) plus one `core:audio` part for a person's voice note (a file with `meta: null`), and `metadata.spoken` with `assetIds` naming the three spoken files.
1. `media:spokenSummary` for `sessA` counts the three spoken files (and not the voice note).
2. `media:clearSpoken` for `sessA` deletes the three spoken files and leaves the voice note's file; the message's four parts are still there (clear deletes files only).
3. `sweepSpokenAudio` with N days removes all three files of a line older than N days (set their `createdAt`), leaves the voice note.
4. `cullableDerived(owner).spokenFileIds` lists the three; `media:cullDerived` removes them and not the voice note.
5. After case 2 or 3 (files gone, parts left), `replaceSpokenAudio` from `src/lib/server/pipelines/runtime/host.helpers.ts` (exported) on that message with `keep = []` returns `swapped: 3` (the three dead parts), `orphans: []` (their files are already gone), and leaves the voice note's part.

## Rules you must keep (quoted)
- "Inside `db.transaction(async (tx) => …)` use only `tx`." · An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Assert on primitives (ids, counts, booleans, arrays of them).
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). It is a session, never a chat. No other product's name.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never `git checkout` / `restore` / `add`. Never `npm run sdk:build`. Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not build.)

## Out of scope
Any source change. If a case fails because the code is wrong, stop and report the failure with its output; do not fix it.

## Commands
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/sockets/mediaSpoken.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-w5-<n>.log 2>&1"` from `/home/jody/github/serene-pub` — never `-u`, never pipe vitest into `head`. Type check: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in your file only).

## Report (your final message)
The cases added (names), the test run's counts, anything that failed and why, Noticed, not done.
