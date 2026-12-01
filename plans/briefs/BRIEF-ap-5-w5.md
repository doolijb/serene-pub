# BRIEF ap-5-w5 — the notes' own dated rows follow the copied history entries — 2026-11-20

Supervisor: lane ap-5 (`plans/briefs/BRIEF-ap-5.md`). App repo only: `/home/jody/github/serene-pub`. Paths below are under `src/lib/server/`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (why)
`lorebooks/copyNamedRows.ts` (built, read it whole first) copies the rows of a provided lorebook P that a session S names into S's notes N, and points everything S and N hold at the copies, before a plugin update deletes those rows (owner ruling AP8, 2026-11-18: "Before deleting, copy each row a session points at into that session's notes"). Its `namesOf` already counts every `history_entry_id` on N's own rows as a reference, but no step re-points these: N's own `entry_amendments` (not held; held ones are done by `repointHeldAmendments`), N's `character_versions` (`lorebook_id = N`), and the template `attribute_values` / `attribute_configs` (no `session_id`) owned by N's own members, places and the notes book itself. The lane brief says every `history_entry_id` in N's rows is re-pointed to the copy. After the delete, the foreign key would set them null (un-dating the row); the update's "nothing left" check would instead keep the doomed history entry and list it as a problem. Fix it in `copyNamedRows.ts`.

## Files owned
- `lorebooks/copyNamedRows.ts`
- `lorebooks/copyNamedRows.int.test.ts`

## Do
1. One local step in `copyNamedRows.ts` (beside `repointSceneCasts`), run after the copy and the merge's steps (e.g. right after `repointSceneCasts`): for N's rows that existed before the copy (`c.preCopy` holds the ids of N's entries, members, scenes, links, suggestions, world values and configs; read further ids before the copy if you need them, e.g. N's amendments and versions), set `history_entry_id` through `c.maps.entries`, keeping an id the map lacks. Tables: `entry_amendments` with `lorebook_id = N` and `base` null; `character_versions` with `lorebook_id = N` (rows the copy itself inserted already point at copies — only touch rows whose `history_entry_id` is a key of `maps.entries`, which covers both safely); `attribute_values` and `attribute_configs` with `session_id` null whose owner is N's book (`lorebook`, N), one of N's members (`cast_member`) or one of N's entries (`location`). `rewriteOwnRows` (in `foldInParent.ts`) already does N's entries, links, members and scenes; don't repeat those. The character-versions write goes through an UPDATE of that one column (the versions module's single INSERT rule is about inserts; check `characters/versions.ts` for an update helper and use it if one exists for this column).
2. If `closeSubset` would not already pull a doomed history entry that one of these N rows names into the subset, make it (these rows are N's, so `namesOf` with the session already hits them; confirm by reading the REFS for each of the four tables, and say what you found).
3. Add one `it` to `copyNamedRows.int.test.ts` (60 s timeout, its own world, the file's existing helpers): N holds a dated amendment on its own entry, a dated version on its own member, and a dated template stat value on its own member, each dated by a doomed P history entry; after `copyNamedRows` and `deleteDoomed`, each names the copy of that history entry (not null), `namesOf(tx, P, doomed)` is empty, and `reads` is the same before and after.

## Out of scope
Every other file. Anything else: **Noticed, not done**.

## Rules (verbatim from the lane; each has cost data or hours)
- Edit tool only (exact string replacements). No scripted rewrites (no sed -i, python, node scripts, `cat >>`), no `prettier --write`, never pipe prettier output into a file. Check format with `npx prettier --check <file>`.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)
- No git command that changes the index or the tree. No build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx`. The module never imports `$lib/server/db`; every statement runs on `t` / `c.t`.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now". It is a session, never a chat.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w5-<n>.log 2>&1"`
- Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-w5-tsc.log 2>&1`.

## Done means
`lorebooks/copyNamedRows.int.test.ts` green whole (the ten existing cases and yours); `tsc` 0 errors in your files.

## Report (your final message, under 300 words)
What the step does; what you found in item 2; tests with log paths and counts; tsc; Noticed, not done; any rule you broke.
