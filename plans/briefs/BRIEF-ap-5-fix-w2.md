# BRIEF ap-5-fix-w2 — the update's keep rule, narrowed, and its log (`providedBooks.ts`) — 2026-11-20

Supervisor: lane ap-5-fix. App repo `/home/jody/github/serene-pub`. No migration, no SDK change, no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build` here.)

## Goal
`removeWhatTheFileDropped` (`src/lib/server/plugins/providedBooks.ts` ~1555–1809) removes the entries and cast members of a plugin's lorebook P that its file no longer ships, after copying each one a session names into that session's notes. Its "kept because play uses it" rule is too wide: a session on a fork keeps nearly every removed row it used instead of having it copied. Narrow it, log what a person must be able to find, and test it through a real update.

Rulings (owner 2026-11-18): AP6 "Remove both: the lorebook becomes exactly what the source ships"; AP8 "Before deleting, copy each row a session points at into that session's notes". Standing: branches, presences and scenes captured from play are never deleted or replaced by an update.

## Files owned (the only files you may edit)
- `src/lib/server/plugins/providedBooks.ts`
- `src/lib/server/plugins/providedBooksMirror.int.test.ts`
- `src/lib/server/plugins/providedBooks.int.test.ts` (only if a case there breaks because of this rule; list each edit)

## Files readable
`src/lib/server/lorebooks/copyNamedRows.ts` (another worker is changing it now — see "API" below), `src/lib/server/utils/lorebookEntries.ts` (`withEverythingFiledUnder` ~848: it follows `anchor_entry_id` across every lorebook), `src/lib/server/sockets/amendments.ts` ~2780–2840 (`amendmentsPlaceHandler`, the one writer of `cast_presences`), `src/lib/server/plugins/providedMarks.ts` ~165 (`primerRowEditProblem`), `src/lib/server/db/schema.ts` (`castPresences` ~9728), `drizzle/meta/0176_snapshot.json` (FKs: `history_entry_id` on `entry_amendments`, `character_versions`, `cast_amendments`, `attribute_values`, `attribute_configs` is ON DELETE SET NULL; `entry_id`, `cast_member_id`, `lorebook_binding_id` cascade).

## API of `copyNamedRows.ts` you code against (being built by worker w1)
- `namesOf(t, lorebookId, rows, sessionId?, opts?: { lines?: boolean })`: default = every reference **outside** P (today's list, plus `widget_settings`, `session_imprints`, `session_changes`). With `{ lines: true }` it also returns rows **inside P on a forked session's line** (an entry amendment, character version, cast amendment, template stat value or config on a removed row) — these go by cascade with the row, so they are not "left" once the copy is made.
- `sessionsNaming(t, lorebookId, rows)`: includes the line hits.
- `copyNamedRows`: copies the line hits too (the subset copy carries amendments and versions on the session's line, fork cut included, onto the notes' main).

## The changes in `removeWhatTheFileDropped`
1. **The doomed set is P's rows only.** `withEverythingFiledUnder` crosses lorebooks, so an entry in a session's notes filed under a removed entry lands in `closed` and then in `doomed.entries` (and would be deleted at the end). After computing `closed` (both places), keep only ids whose `lorebook_id = P` before filling `doomed.entries`. (A notes entry filed under a removed entry is named through `lorebook_entries.anchor_entry_id`, copied, and re-pointed by the copy.)
2. **The keep arms (~1632–1725) become exactly:**
   - a captured scene, or a scene on a line, dated by a removed entry (as is);
   - a cast line of such a scene naming a removed member (as is);
   - a presence on a line (as is), with a comment stating why main is not checked — item 2: `cast_presences` carries no source session or message column; its one writer is `amendmentsPlaceHandler` (a person's placement), refused on a live provided lorebook by `primerRowEditProblem`, so no presence on P's main is captured from play; one there is the file's or a person's and goes with its member (AP6). Verify this claim yourself before writing it; if any other writer of `cast_presences` on P's main exists, stop and report;
   - a play-written child entry **in P**: add `eq(E.lorebookId, P)` to the arm at ~1719 (an entry on a line, or one with a source message, filed under a removed entry);
   - a tie on a line (as is), with a one-line comment stating the rule: the copy carries no links, so a tie on a line keeps both ends until the owner rules (★);
   - **new, ★:** a row on a line whose own subject stays, dated by a removed history entry: an `entry_amendments` row of P (`branch_id` set, `entry_id` not removed), a `character_versions` or `cast_amendments` row of P (`branch_id` set, member not removed), a template `attribute_values` / `attribute_configs` row (`session_id IS NULL`, `branch_id` set) whose owner is P itself (`lorebook`), a member of P not removed, or an entry of P not removed — its `history_entry_id`, when removed, is kept. Run this arm last, after the arms above are applied (so "removed" means what is still doomed). Comment: the copy cannot date a row that stays in P, and the delete would set its date to null; kept until the owner rules (★).
   - **Remove** the "entry amendment on a line", "character version on a line" and "template stat value or config on a line" arms (~1680–1717). A session whose line holds such a row on a removed row is a naming session now (`sessionsNaming` with lines), so it gets the copy and the row is deleted.
3. **The copies and the checks.** The catch path's `namesOf(tx, P, live(), sessionId)` passes `{ lines: true }` (a session whose copy failed keeps every row it names, its line's included). The final "nothing left" check `namesOf(tx, P, live())` stays default (outside P only). In the catch, the problem's reason is `the copy into a session's notes failed` with no raw error text; the raw error goes only to the log: `console.warn(`[plugins] '<pluginId>' provided book <slug>: the copy into session <id>'s notes failed:`, e)` (`markedBook(book.extraJson, book.uuid)` gives `plugin` and `slug`).
4. **Log each problem line.** In `upgrade` (~2140), instead of `report.problems.push(...d.problems)`, push each line and `console.warn` it the way `sayWarnings` (~948) logs: `[plugins] '<pluginId>' provided book <line>` (each line already starts with `<slug>: `).
5. **Comments.** Rewrite `removeWhatTheFileDropped`'s doc comment (~1539–1554) and the module header's sentence (~33–36) to state exactly the narrowed rule: what is copied (every row a session names, outside P or on its line), what is kept and why (the arms above), what is left (an entry play wrote on main), and that each kept row is a problem line, in the report and the server log. Comments state the rule, never history (no "no longer", "used to", "previously", "now").

## Tests (`providedBooksMirror.int.test.ts`, through a real update — the file's own helpers: `world`, `file`, `resync`, `resyncReport`, `reads`, `newMemberOf`, `membersIn`, `amendmentsIn`, `place`, …)
Add, in the "a plugin update removes …" describe:
1. A session on a **fork** (`world({ …, onNight: true })`) with, on `w.night`, an entry amendment for a removed entry, a character version and a cast amendment for a removed member, and a template stat value on that member — and no other reference to them: after the update the removed rows are gone from P, the notes hold copies, the session reads the same text and values (the member's description, the entry's content, the stat value) from its notes, `report.removed.kept` is 0, nothing in `problems`.
2. An entry in the session's notes (`w.notes`) filed under a removed entry (`anchor_entry_id`): after the update it is filed under the copy, the removed row is deleted, nothing kept.
3. A tie (`narrative_relationships`, `branch_id` = the fork) between a removed member and a shipped entry: that member is kept and listed (`problems` has one line, the exact text), and `console.warn` (`vi.spyOn`) was called once with `[plugins] '<pluginId>' provided book <that line>`.
4. A session naming a removed member only through `widget_settings.values.pickMembers` (`["seated-member:<id>"]`), and one only through a `session_changes` row whose payload has `speaker: "seated-member:<id>"`: each copied into its notes, the member deleted from P, nothing kept. (No `session_tags` case: that table holds only a tag id, it cannot name a member.)
5. A presence on P's **main** for a removed member: removed with it, nothing kept.
6. The ★ arm: an entry amendment on the fork for a **shipped** entry, dated by a removed history entry: the history entry is kept and listed; the amendment keeps its date.
Earlier cases stay green **unedited**, except where this brief changes the rule; list each edit with its reason. Run `providedBooks.int.test.ts` whole too.

Cases 1 and 4 depend on w1's part of `copyNamedRows.ts`. If they fail only because the line hits or the new references are missing there, say so and stop on them; the supervisor re-runs after both land.

## Rules (quoted from the lane's rules)
- Edit tool only for existing files: no `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`; no git that changes the index or the tree; no build, no npm install, no migration.
- Inside `db.transaction(async (tx) => …)` use only `tx` (this function runs on the upgrade's `tx`; the per-session copy on its savepoint `sp`).
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`).
- It is a session, never a chat. No other product's name in any file. Views never toast (not touched here).
- No new exported name, setting, column or reason sentence other than `the copy into a session's notes failed`; if you need one, stop and report. Keep the existing problem-line shape `<slug>: kept <entry|cast member> '<name>' (#<id>): <why>`.
- Another lane (rg-1e) is live in session settings and routines files: stay in your files. A failing test outside your area: re-run it alone once, report it, don't fix it.
- Tests under the shared lock, paths first, never `-u`, never pipe vitest into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/plugins/providedBooksMirror.int.test.ts src/lib/server/plugins/providedBooks.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ap-5-fix-w2-<n>.log 2>&1"`
  An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — w1 edits `copyNamedRows.ts` meanwhile; report errors in your files only, and any in theirs as seen.

## Stop and ask (in your report; stop that part) when
the presence claim does not hold; a new name, sentence or setting is needed; a file outside yours must change; anything here reads two ways.

## Done means
Both test files green apart from w1-dependent cases (named), `tsc` clean in your files. Report (your final message): each keep arm with file:line, the catch and log changes with file:line, tests with counts and log paths, every earlier case edited and why, anything not done, any rule broken.
