# BRIEF nav-1a-w1 — the read `lorebooks:lineSpans`, its registries, its int test — 2026-11-18

Worker of lane `nav-1a` (supervisor wrote this). App repo only: `/home/jody/github/serene-pub`. Use absolute paths.

## Goal
Add one socket read, `lorebooks:lineSpans` `{ lorebookId }`, beside `lorebooks:lines` in `src/lib/server/sockets/lorebookStoryTime.ts`: for each line of the lorebook (main first, `id` null, then branches by id — the order `bookLinesReply` uses), its **dated points** and the **asker's own sessions** that read it. The line picker dialog (another worker) asks for it when it opens. Nothing else.

The types are ALREADY written by the supervisor in `src/lib/shared/sockets/types.ts` (`Sockets.Lorebooks.LineSpans`, right after `namespace Lines`). Read them; do not change them. If they cannot work, stop and say why in your report.

## Files owned (edit only these, exact-string edits only — other lanes have uncommitted work in some of them)
- `src/lib/server/sockets/lorebookStoryTime.ts` — add the reply builder + handler + register it in `registerLorebookStoryTimeHandlers`. Touch nothing else in the file (no edits to `setClock`, no re-send anywhere).
- `src/lib/shared/sockets/interest.ts` — add `["lorebooks:lineSpans", (payload) => payload?.lorebookId]` to `SCOPED_EVENTS` right after the `lorebooks:lines` entry (~line 274, with a one-line comment in the style of its neighbours), and `"lorebooks:lineSpans"` to `GATED_EVENTS` beside `"lorebooks:lines"` (~line 1025; keep the list's order).
- `src/lib/client/sockets/typedSocket.ts` — add `"lorebooks:lineSpans"` and `"lorebooks:lineSpans:error"` to the event map right after the `lorebooks:lines` pair (~4094), same shape as that pair.
- NEW `src/lib/server/sockets/lorebookStoryTime.lineSpans.int.test.ts`.
Never touch `src/lib/shared/sockets/types.ts`, `scopedReplies.test.ts`, `gatedEvents.test.ts` or any other file. If a test outside your file fails because of the new event (e.g. `src/lib/shared/sockets/scopedReplies.test.ts`'s coverage check wants `"lorebooks:lineSpans": ["lorebookId"]` in `SCOPE_PATHS`), do NOT edit it: report the exact line it needs.

## The read — rules
- **Gate:** `assertReadableBook(db, socket.user!.id, params.lorebookId, { isAdmin: !!socket.user?.isAdmin })`, wrapped in `refusable("lorebooks:lineSpans", …, "The book's lines could not be read.")` exactly as `lorebookLinesHandler` is. That gate already answers: owner, share recipient, administrator, a live provided lorebook's reader may read; a session's notes (`lorebooks.session_id` set) only for that session's owner — no share or admin exception; a stranger and a session guest are refused with `LOREBOOK_NOT_FOUND`. Do not write a gate of your own.
- **Reply:** `{ lorebookId, lines: Line[] }` with `lorebookId` top-level (the scope key: an event in `SCOPED_EVENTS` must carry its scope key in the payload, or `emitToUser` silently sends nothing). `emitToUser("lorebooks:lineSpans", res)` and return `res`, like `lorebookLinesHandler`.
- **Lines:** every line of the book (main + every `lorebook_branches` row of it, by id), including lines with no points.
- **Points** = one per distinct date (year, month, day; partial dates are different dates, as `compareDates` treats them) among the line's OWN rows (`branch_id` = the line's id; `IS NULL` for main), from three sources, mirroring `datedRowsOf` (`src/lib/server/state/storyTime.ts` ~673) but with `branch_id` selected:
  1. history entries: `lorebook_entries` of this book with `typeId = HISTORY_TYPE_ID` (`$lib/shared/entries/types`). Their date lives in the JSON `fields`: read it IN SQL with `historyDateColumns(schema.lorebookEntries.fields)` from `src/lib/server/state/lineSql.ts` (~104) — **never select `fields`** itself. Select `title`. Undated (null year) rows are not points.
  2. entry amendments: `entry_amendments` of this book with `base IS NULL` and `year IS NOT NULL` (a held amendment is a session's own). Label words: `Amendment to “‹entry title›”` (entry title joined in SQL; fall back to `entry ‹id›` as `datedRowsOf` does).
  3. cast versions: `character_versions` of this book with `cast_member_id IS NOT NULL` and `year IS NOT NULL`. Label: `Amendment to ‹cast member name›` (fallback `a cast member`), as `datedRowsOf` words it.
  For a date with several rows: `kind` is the first present of history → amendment → version; `label` is that kind's row with the lowest id (history label = its title, or `History entry` when untitled). Select only the columns you need; never load rows to filter in JS what SQL can filter.
- **Sorted** oldest first with `compareDates` (`$lib/shared/lorebooks/storyDate`). `pointCount` = the number of distinct dates before any cap.
- **Cap (whole reply, not only per line):** export two constants from the file, `LINE_SPAN_POINTS_PER_LINE = 200` and `LINE_SPAN_POINTS_PER_REPLY = 1000`. Each line keeps its **latest** `min(LINE_SPAN_POINTS_PER_LINE, Math.floor(LINE_SPAN_POINTS_PER_REPLY / lines.length))` points (still sent oldest first), so the reply never holds more than 1000 points whatever the number of lines.
- **Timeline off** (`timelineOfBook(db, lorebookId)` from `$lib/server/lorebooks/timeline` is false): every line's `points` is `[]` and `pointCount` 0; lines and sessions still come.
- **Sessions:** only the asker's own (`sessions.user_id = asker`), each `{ id, name }` (`name` null when unset), grouped by `sessions.lorebook_branch_id` onto the matching line (null = main), ordered by `updatedAt` desc like the `readBy` query in `src/lib/server/sockets/lorebooks.ts` ~429–452 (archived sessions included there, so here too). Sessions whose `lorebook_id` is this book; and when this book is a session's notes (`lorebooks.session_id` set), that session too if the asker owns it and its `lorebook_id` is null (it reads its own notes). A `lorebook_branch_id` that is not a line of this book is dropped.
- Comment style: a short doc comment saying the rule (who may read, what it holds, the cap, timeline off). Comments state the rule, never history — the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" (as in "is now"). No other product's name. It is a session, never a chat.
- Inside `db.transaction(async (tx) => …)` use only `tx` (you should not need a transaction).

## The int test (`lorebookStoryTime.lineSpans.int.test.ts`)
Model it on `src/lib/server/sockets/lorebookLines.int.test.ts` (PGlite test db via `vi.mock("$lib/server/db", …createTestDb)`, a `recorder()`, `asUser`). For guests and notes, copy the setup style of `src/lib/server/sockets/sessions.notesGuestAccess.int.test.ts` (a `session_guests` row; a notes book has `lorebooks.session_id`); for shares and provided books, find an existing fixture (`src/lib/server/sockets/lorebooks.readerAccess.int.test.ts`, `src/lib/server/plugins/providedBooksPubWide.int.test.ts`). Make the temp dir `serene-pub-vitest-linespans-` and remove it in `afterAll`. Every `test(…)` that opens or writes the DB gets a `60_000` timeout; `beforeAll` too. No DOM node is ever passed to `expect`.
Cases, one `test` each (names in words):
1. The owner reads: main first then branches; points per line from all three sources on the right line (a history entry on a branch is that branch's, not main's); one point per distinct date; `kind`/`label` precedence; oldest first; `pointCount`; the reply carries `lorebookId`; `SCOPED_EVENTS.has("lorebooks:lineSpans")`, `scopeOfPayload("lorebooks:lineSpans", res) === String(lorebookId)`, and `isGatedEvent("lorebooks:lineSpans")` (check the exported name in `interest.ts`); the only emit is `lorebooks:lineSpans`.
2. A share recipient reads; an administrator reads.
3. A stranger is refused and a session guest is refused (`LOREBOOK_NOT_FOUND`, the emit is `lorebooks:lineSpans:error`, no reply data leaks).
4. A session's notes: the session's owner reads (and their session is listed on its line); an administrator is refused.
5. A live provided lorebook's reader may read.
6. Own sessions only: another user's session on the same book and line is absent; the asker's two sessions on two lines land on their lines.
7. The whole-reply cap: e.g. 6 lines with 250 dated rows each → each line holds `Math.floor(1000/6)` = 166 points, the latest ones, sent oldest first, `pointCount` 250, total ≤ 1000; and a single line with 250 rows holds 200. (Insert rows in bulk with one `insert(...).values([...])`.)
8. Timeline off: points `[]`, `pointCount` 0, sessions still listed. (Find how existing tests switch a book's timeline off: `src/lib/server/sockets/lorebookStoryTime.timelineOff.int.test.ts`.)

## Tests you run (and only these)
Every vitest run goes through the shared lock, from the app root:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1a-w1-<n>.log 2>&1"`
(always at least one path; never pipe vitest into `head`; read the log with the Read tool or `tail`).
Paths: your new int test, `src/lib/server/sockets/lorebookLines.int.test.ts`, `src/lib/shared/sockets/gatedEvents.test.ts`, `src/lib/shared/sockets/scopedReplies.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts`.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (another worker is adding client files at the same time; report errors in files that are not yours, don't fix them).
`npx prettier --check <your files>` (report, don't `--write`).

## Rules (verbatim from the lane's contract)
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — you need no `sdk:build`: never run it in this lane.
- Never `kill -9` anything. No migration, no schema change, no SDK change.
- Stop and ask (in your report, and stop that part) when: a name not given here is needed, a file outside your list must change, or a rule here cannot be kept.

## Report (your final message, under 300 words)
`git diff --stat` of exactly your files (plus the new test file), what you built in one line each, tests run with pass/fail counts, any failing test outside your files with the exact line it needs, open questions, Noticed-not-done.
