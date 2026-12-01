# BRIEF nav-1g-b-w2 — switching the Timeline on dates the lorebook's forks; the card says how many; docs and NOMENCLATURE — 2026-11-20

Worker for lane nav-1g-b (supervisor re-reads every diff). App repo `/home/jody/github/serene-pub` only. Report in your final message (under 600 words): changed files with line numbers, tests run with counts and log paths, anything you could not do, any rule you broke.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You never need `sdk:build` here: do not run it, and run no build.)

## Goal
Owner ruling 2026-11-20, NV8: "Switching the timeline on dates its forks in the same step, and the Timeline card says how many". A fork = a `lorebook_branches` row; "dateless" = `fork_year IS NULL`. Another worker (w1) is adding, in `src/lib/server/lorebooks/forkDatesPass.ts`:
```ts
export async function dateDatelessForks(tx: Db, lorebookId: number): Promise<{ dated: number; left: number }>
```
It takes the book's lock itself, dates every dateless fork of a book that keeps a timeline with the date of the newest thing it reads from its parent's line (reads unchanged), leaves a fork whose parent's line has nothing dated (`left`), and does nothing on a book with no timeline. You only CALL it. Do the socket wiring LAST; if the export is not there yet when you get to it, write the call anyway, run the other tests, and report the socket test as "waiting on w1".

## Files owned (edit only these; for the two shared files edit only your own lines and re-read the section right before each edit — other lanes edit them today)
- `src/lib/server/sockets/lorebooks.ts` — only the `lorebooks:update` handler's Timeline part (~1080–1215)
- `src/lib/shared/sockets/types.ts` — only `Sockets.Lorebooks.Update.Response` (~9093; find `namespace Update` under the server-side `namespace Lorebooks` ~8668)
- `src/lib/client/lorebooks/time/TimelineCard.svelte`
- `src/lib/client/lorebooks/time/timelineCard.dom.test.svelte.ts`
- `src/lib/server/sockets/lorebooks.timelineForks.int.test.ts` (new)
- `docs/lorebook-time.md` (shared): §"Setting the switch" (~43) and §"Forking" (~254–262)
- `NOMENCLATURE.md` (shared): the **line** row (~418), the **Timeline** row (~408), one new row, and one new §25 ledger line at the END of the file

## Out of scope
`forkDatesPass.ts`, `startup/index.ts` (w1's). `src/lib/server/plugins/providedBooks.ts` (the plugin's switch gets NO dating call: forks can sit on a provided lorebook and the lead decides; do not touch it). The navigator (`src/lib/client/lorebooks/navigator/**`), `BranchChip.svelte`, the SDK, `src/lib/client/components/sessionForms/**`, `sockets/sessions.shared.ts`, `sockets/sessions.messages.ts`. Any migration, any new socket event, any setting.

## Build
1. **Wire field** (★ name, 🚧): on `Sockets.Lorebooks.Update.Response` add
   ```ts
   /**
    * 🚧 The forks this save gave a fork date, when it switched the Timeline on (`dateDatelessForks`):
    * `dated` were given the date of the newest thing they read from the line they left; `left` have
    * nothing dated on that line yet and keep following it. Counts the lorebook's forks and those of the
    * session notes that follow its switch. Absent when both are 0 and on every other save.
    */
   forksDated?: { dated: number; left: number }
   ```
2. **Handler** (`lorebooksUpdateHandler`): inside the existing `db.transaction`, AFTER the update that makes the notes overlaying the book follow its switch, and only when `timelineFlipped && timelineEnabled === true`: call `dateDatelessForks(tx, row.id)`, then for each lorebook whose `overlay_of = row.id` (select their ids with `tx`) call it too; sum the counts and return them from the transaction. Use only `tx` inside the transaction (the outer `db` deadlocks PGlite). Import with `await import("$lib/server/lorebooks/forkDatesPass")` as the file's other lazy imports do. Put `forksDated` on `res` only when `dated + left > 0`. After commit, when `dated > 0`, also send the book's lines again exactly as `amendmentsForkHandler` does (`sockets/amendments.ts` ~2360: `await emitToUser("lorebooks:lines", () => bookLinesReply(id))`, `bookLinesReply` from `sockets/lorebookStoryTime.ts`). Switching off calls nothing. A comment states the rule.
3. **Card** (`TimelineCard.svelte`): `save(true)` keeps the reply of `awaitReply`; when it carries `forksDated`, show under the switch (in the card, never a toast; `$state`, cleared when the next save starts):
   - when `dated > 0`: ★ *‹n› lines were given the date they start.* — singular *1 line was given the date it starts.*
   - when `left > 0`: ★ *‹m› could not be dated: nothing on them is dated yet.* — singular *1 could not be dated: nothing on it is dated yet.*
   - nothing when both are 0 or absent. Mark each copy line `<!-- 🚧 -->` as the card does; a `data-lore-book-timeline-forks` attribute on the paragraph for the test. Style like the card's other help paragraphs (`text-surface-700-300 text-sm`). Update the component's header comment in one sentence.
4. **Dom test** (`timelineCard.dom.test.svelte.ts`, read how it fakes the socket reply): switching on with a reply `forksDated: { dated: 3, left: 0 }` shows the plural; `{ dated: 1, left: 1 }` shows both singulars; no field shows nothing.
5. **Socket test** (`lorebooks.timelineForks.int.test.ts`, copy the setup of `src/lib/server/sockets/lorebooks.timeline.int.test.ts`): a book with its timeline OFF, a dated row on main (e.g. a history entry `{ year: 9 }` or a dated entry amendment) and a dateless fork of main: switching on returns `forksDated: { dated: 1, left: 0 }` and the fork row now has `fork_year` 9; a book with nothing dated: `{ dated: 0, left: 1 }`, the row still dateless; switching OFF a book with a dateless fork returns no `forksDated` and changes no branch row; a save that does not send `timelineEnabled` returns no `forksDated`; notes overlaying the book (`overlayOf`) with a dateless fork of their own (insert it directly) are dated in the same save and counted.
6. **Docs** (`docs/lorebook-time.md`, user-facing, plain words):
   - §"Setting the switch": one sentence — switching on gives each line with no fork date the date it starts, and the card says how many (quote the two sentences), and that a line with nothing dated on the line it left keeps following it.
   - §"Forking": replace the bullet *A line with no fork date that already exists keeps following…* with one short paragraph "Lines made before every line had a date": at the update, and whenever the timeline is switched on, each such line is given the date of the newest thing it could already see on the line it left (that line's present included); it reads exactly what it read before, on that day; afterwards changes on the line it left dated later stop reaching it, as for any fork. Two things begin that day, by the rules for any dated line: deleting it moves the clocks of sessions on it that are later than its date back to that date, and the delete confirmation warns about Memories later than its date; **Move down the tree** refuses its own entries that began after that date. A line with nothing dated on the line it left keeps no date and keeps following it (*from ‹parent›, still following it*). Undated lorebooks are never changed. Keep the existing sentence about who owns history for a dateless fork as it is.
7. **NOMENCLATURE** (read §1 Governing rules and §24 Naming something new first; mark new names 🚧 ★):
   - The **line** row: the sentence "so a dateless fork exists only on an undated lorebook or from before the rule" becomes: a dateless fork on a dated lorebook is dated by the one-time boot pass and when its lorebook's Timeline is switched on (`dateDatelessForks`), unless nothing on the line it left is dated.
   - A new §8 row next to **line**: **fork dates pass** 🚧 ★ · `dateDatelessForks` · `plannedForkDates` · `dateDatelessForksAtBoot` · boot marker `fork-dates` · `Sockets.Lorebooks.Update.Response.forksDated`. Charter (P6): **Purpose** a fork on a dated lorebook always has a fork date (NV6/NV7/NV8, owner 2026-11-20). **Owns** writing `fork_year/month/day` on forks that have none, on a lorebook that keeps a timeline, once at boot and in the same transaction as switching the Timeline on; the date is the one `forkAtNowOf` gives a fork of the parent's line at now (`forkDateFor`'s rule), never earlier than an entry of that line whose fields carry a date; reads are identical on the day. **Does not own** new forks (`forkDateFor`, the fork socket and `ensureSessionLine`), setting a fork date by hand (none exists), the plugin's switch (`providedBooks.ts`: no dating call), undated lorebooks. ⚠ Not the `timeline-switch` pass. UI copy ★ the two card sentences.
   - The **Timeline** row: one clause — switching it on through `lorebooks:update` dates the book's dateless forks (and the following notes') in the same save; the reply's `forksDated`; the card's two sentences.
   - §25: one new line at the very end, in the style of the lines above it: `- **2026-11-20 (lane nav-1g-b — forks with no date on a dated lorebook; owner NV6, NV7, NV8; no migration; boot pass `fork-dates`; 🚧 ★ names and copy provisional).** *new* …` listing every new name and the two sentences; "No retired word."

## Rules (quoted from CLAUDE.md, STYLE-GUIDE and the lane brief)
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- "Sockets: one domain context per event family … is the only listener, and the only place that toasts; views register listeners for local state and never call `toaster`." The card shows its sentence in place; no toast, no new event.
- "Absent, never disabled." No raw id or raw error to a person.
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` is not reactive — not needed here.
- NOMENCLATURE: "Before introducing any name … read §1 and §24 … When you add or rename a term, record it in §25 Change ledger in the same change." "Mark anything impermanent per R6 — ⏳ transitional or 🚧 provisional." "It is a session, never a chat."
- Comments state the rule, never history (the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now").
- Edit tool only for existing files (no `sed -i`, `cat >>`, scripted rewrites, `prettier --write`). No git command that changes index or tree (`git add/commit/checkout/restore/stash` are banned). Never `kill -9`.
- An int test that opens a DB needs `vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })`. Never pipe vitest into `head`.

## Tests (the only way to run them)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1g-b-w2-<n>.log 2>&1"` (paths first, never `-u`; logs only in that scratchpad). Run from `/home/jody/github/serene-pub`.
Done means green: `src/lib/server/sockets/lorebooks.timelineForks.int.test.ts`, `src/lib/server/sockets/lorebooks.timeline.int.test.ts`, `src/lib/server/sockets/lorebooks.timelineB.int.test.ts`, `src/lib/client/lorebooks/time/timelineCard.dom.test.svelte.ts`, `src/lib/shared/conformance`. Do not run `tsc` (the supervisor does).

## Stop and ask (in your report, and stop that part) when
a name not given here is needed in a non-test file, a migration or a new event seems needed, a file outside Files owned must change, or a test outside your files fails because of your change.
