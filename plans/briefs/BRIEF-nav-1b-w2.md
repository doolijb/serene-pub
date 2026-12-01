# BRIEF nav-1b-w2 — `lorebooks:lineSpans`: the caps bound the query; docs/sessions.md — 2026-11-18

Worker id: `nav-1b-w2`. Supervisor: lane nav-1b. App repo `/home/jody/github/serene-pub` only. Two fixes from the scope review of lane nav-1a.

## Files owned (the only files you may edit)
- `src/lib/server/sockets/lorebookStoryTime.ts` — **only** `bookLineSpansReply` (~198–391) and the constants/helpers right above it (~193–197). Nothing else in the file.
- `src/lib/server/sockets/lorebookStoryTime.lineSpans.int.test.ts`
- `docs/sessions.md` — only the sentences named in Fix B.

## Files readable
`src/lib/server/state/lineSql.ts` (`historyDateColumns`), `src/lib/server/db/schema.ts` (read only: `lorebookEntries`, `entryAmendments`, `characterVersions`, `lorebookBindings`), `src/lib/shared/lorebooks/storyDate.ts` (`compareDates` ~90: an absent month or day is 0 and sorts BEFORE a present one), other `*.int.test.ts` in `src/lib/server/sockets/` for how int tests open a DB.

## Fix A — the caps bound the QUERY, not only the reply
Today `bookLineSpansReply` runs three unlimited selects (every dated history entry ~247, every unheld amendment ~275, every cast version ~308) and caps in JS afterwards (~219, ~376). Do it in SQL, in one query (or one per source if you must, but each bounded):
- the three sources as one `union all` of `(branch_id, year, month, day, rank, id, <what the label needs>)` with today's filters exactly (history: this lorebook, `HISTORY_TYPE_ID`, dated by `historyDateColumns`; amendments: this lorebook, `base is null`, `year is not null`, title from a left join on the entry; versions: this lorebook, `cast_member_id is not null`, `year is not null`, the member's name from a left join on `lorebook_bindings`); ranks history 0, amendment 1, version 2 (`POINT_KIND_RANK`);
- **one row per (branch, distinct date)**: the first by rank then id (e.g. `distinct on (branch_id, year, month, day) … order by …, rank, id`);
- `count(*) over (partition by branch_id)` for `pointCount` (every distinct date, before any cap);
- `row_number() over (partition by branch_id order by year desc, month desc nulls last, day desc nulls last) <= perLine` — that ordering matches `compareDates` (latest first: absent parts sort before present ones ascending, so they come last descending);
- `perLine` stays `min(LINE_SPAN_POINTS_PER_LINE, floor(LINE_SPAN_POINTS_PER_REPLY / lines.length))`, passed into the query, so the whole-reply cap is applied in the query too; rows for a branch not among the book's lines are ignored as today.
- Labels and the result are **byte-identical to today**: history `title || "History entry"`; amendment `` `Amendment to “${entryTitle || `entry ${entryId}`}”` ``; version `` `Amendment to ${memberName || "a cast member"}` ``; points oldest first (sort the capped rows with `compareDates` in JS, fine); kind and label from the chosen row. The timeline-off branch (no points) and the sessions part stay as they are.
- Use `sql` template fragments with drizzle column/table references (as the file does), parameters bound, never string-concatenated values. Keep the doc comment above the function true (rule, never history).
- **Test** (add to the int test): a lorebook with many more dated rows than the caps (e.g. 3 lines × 400 distinct dates across the three sources, plus duplicate rows on some dates) returns at most the caps **from the database**: count the rows the query returns (e.g. spy on / wrap the db select, or assert through an exported helper that returns the raw rows) — say in your report how you proved it; and the existing small-lorebook cases stay green with the same results (do not weaken any existing assertion).

## Fix B — `docs/sessions.md` still describes the old selects
Keep every other sentence of those sections.
- ~69: replace the sentence "**Change** opens the lorebook's **Line** and **Story clock** to start somewhere else." with: "**Change** opens the lorebook's **Pick a line and date** picker: choose a line in the tree, then follow its present or type your own date."
- The **Line** / **Story clock** bullets (~428 in "From the top", and ~570–571 under "Where the session reads its lorebook") → the settings say the **Line** and the **Story clock** in words, with one button, **Pick a line and date** (**Pick a line** when the lorebook has no timeline), which opens the line picker; choose a line, then **Follow the line's present**, or type a date (or slide to one of the line's dated points) and press **Use this date**; with no timeline press **Use this line**; nothing changes until one of these is pressed, and **Cancel** closes without changing anything; a form you can only read has no button. At ~428 keep its existing advanced-controls sentence. Write it as the file's prose, not as these notes.
- ~577: "Under the clock, **Step by** …" → "In the picker, **Step by** …".

## Done means
`src/lib/server/sockets/lorebookStoryTime.lineSpans.int.test.ts` green under the lock (int tests that open a DB need a 60 s timeout under load); `tsc` shows no error in the server file or the test; `npx prettier --check` clean on both `.ts` files. Report which statements the read now runs and the row count your cap test saw.
## Rules you work under (quoted from the lane's guides; all apply)

- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- **Prettier, both halves:** never `prettier --write` (on any file), and never pipe or copy prettier's output into a file (no `npx prettier file > x`, no copying a formatted scratch file over a source file). Only `npx prettier --check <file>`; fix what it reports by hand with exact-string edits.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` nor `npm run build` at all.)
- Never `git checkout` / `restore` in either repo. Never `kill -9` anything. Other lanes have uncommitted work everywhere: build on it, never revert it.
- **Edits:** new files with Write; every change to an existing file is an exact-string Edit. Never rewrite an existing file wholesale. Edit ONLY the files listed under Files owned; anything else you think must change goes in your report.
- **Every vitest run goes through the shared lock**, one at a time, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/<your-id>-<n>.log 2>&1"`
  then read the log. Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (other lanes' errors may show; report only yours, by file).
- Comments state the rule, never history (a ratchet test fails on "no longer", "used to", "previously", "now" as history). No other product's name in any repo file. It is a **session**, never a *chat*. Views never toast. **Absent, never disabled**: a control that does not apply is not rendered; no `disabled` attribute on anything you add. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())`/`new Map()` are not reactive: use `SvelteSet`/`SvelteMap`. `socket.off(event)` always with its handler.
- **Words:** the drawing's unit is a **drawing column**; never the word "lane" in code, comments, test names or copy. Never introduce a name, UI string or setting not given in this brief; if you need one, stop that part and say so in your report.
- In a DOM test, never hand a DOM node to `expect` (a failing assert on a happy-dom element has OOM-killed the editor): assert on booleans and strings.
- Project style: tabs, no semicolons, double quotes (check with `npx prettier --check`).
- Report (your final message): changed files with `git diff --stat`-style counts, tests run with pass/fail counts, every UI string you added, anything you could not do, any rule you broke.
