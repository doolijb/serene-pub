# BRIEF nav-1g-a-w3 — the chip's fork form, docs and vocabulary — 2026-11-20

Worker for lane nav-1g-a (supervisor reviews every diff). App repo `/home/jody/github/serene-pub` only. Line numbers are approximate: find every symbol by name. Other lanes edit nearby files today: re-read a file right before each Edit.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build` nor any build.)

## Goal
Owner ruling (2026-11-20): "Forks on a dated lorebook should always have a start date, and enforce safety". A parallel worker (w1) is making the server refuse a dateless fork on a dated lorebook (`amendments:fork` → `:error` *This lorebook keeps a timeline, so a new line needs the date it starts. Choose a date and fork again.*) and adding to the `lorebooks:storyTime` reply one optional field (it may not be in `src/lib/shared/sockets/types.ts` yet when you start; write against this shape):
```ts
/** 🚧 ★ name. Where a fork made at now from each line starts (`forkDateFor`): the later of the line's present and the latest dated row it reads. `null` when the lorebook keeps no timeline or nothing on the line is dated: the person chooses the date. */
forkAtNow?: { main: StoryClock | null; branches: { branchId: number; date: StoryClock | null }[] }
```
Your part: the chip's fork form, the docs, and NOMENCLATURE.

## Files owned (Edit tool only for existing files; never `sed -i`, `cat >>`, scripts, `prettier --write`)
- `src/lib/client/lorebooks/time/BranchChip.svelte` — two lanes changed it today (`linesOpen` bindable; Delete follows to the surviving parent): read it as it stands and keep both.
- `src/lib/client/lorebooks/time/bookTime.svelte.ts` — store `forkAtNow` like `presents` (state, reset in `open`, set in `apply` when present).
- NEW `src/lib/client/lorebooks/time/branchChipFork.dom.test.svelte.ts` (copy the mounting/socket-mock setup of `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts`; do not edit that file).
- `docs/lorebook-time.md` (Branches / Forking, ~242–300, and "Which line a session reads"), `docs/sessions.md` (where a branched session's line is described: ~26, ~489).
- `NOMENCLATURE.md`: the rows *lorebook branch* (~397) and *line* (~417) and any row that says a fork made at now stores no date; one new 🚧 row or a clause in the *line* row for the new names; one §25 ledger entry. Re-read right before editing (other lanes edit this file).

## Files readable
`src/lib/client/components/inputs/StoryDateField.svelte` (the one story date field: `value` / `problem` bindable, `calendar`, `legend`), `src/lib/client/lorebooks/time/moment.ts`, `../bookData.svelte` (`bookTimeline`), `src/lib/client/lorebooks/LorebooksWorkspace.svelte` (it is the one listener of the `lorebooks:storyTime` family and fills `openBookTime`), `STYLE-GUIDE.md` (component patterns, copy rules), `NOMENCLATURE.md` §1 and §24.

## Build — the chip (`BranchChip.svelte`)
On a **dated** lorebook (`timeline.value === true`):
- The fork button always reads **Fork ‹line› at ‹date›**, the date chosen in this order: (1) the moment being read (`forkDate` / `momentLabel(moment)`, as today); (2) else the line's `openBookTime.forkAtNow` entry (main when `branchId` is null, else the branch's), spelled with `formatDate`; (3) else no date known: the button reads **Fork ‹line› at a date…** (★ copy) and the form shows `StoryDateField` (`legend="Fork date"` ★, `calendar={openBookTime.calendar}`) for the person to fill.
- When the person opens the form (presses the fork button) and no moment is being read, emit one read `socket.emit("lorebooks:storyTime", { lorebookId })` so the date shown is the server's current one (the workspace's listener applies the reply to `openBookTime`; the chip registers no listener for it and never toasts).
- The bare **Fork ‹line›** button and the paragraph *…with no fork date, so it keeps following…* are absent (not disabled) on a dated lorebook.
- Form paragraph (★ copy): case (1) as today; case (2) `It leaves ‹line› at ‹date›, where ‹line› stands now. Everything ‹line› holds up to that date stays shared.`; case (3) `This lorebook keeps a timeline, so the new line needs the date it leaves ‹line›. Everything ‹line› holds up to that date stays shared.`
- **Fork it** needs a name and a date (case 3: a typed date with no `problem`); it sends that date as `forkYear/forkMonth/forkDay` (month and day null when not given). Absent-vs-disabled: keep the existing `disabled={!newName.trim()}` pattern, extended with the date.
- Update the component's header comment (the paragraph "Forking at NOW stores no date at all…") to the rule: on a dated lorebook a new fork always has a date; with no timeline a fork stores no date and keeps following its parent. Comments state the rule, never history (no "now", "no longer", "used to", "previously" in a comment).
On an **undated** lorebook (`timeline.value !== true`): the form is exactly today's.
`forkedAt()` words stay: *from ‹parent›, still following it* for any line with no fork date (undated books and forks made before this rule); *from ‹parent› at ‹date›* otherwise.
`Popover.Content` is not `aria-modal`, so `StoryDateField`'s Select list mounts in the body as designed; check that picking a month neither closes the popover nor loses the date (if it does, report it; do not change `Select.svelte` or `StoryDateField.svelte`).

## Build — docs and vocabulary
- `docs/lorebook-time.md`: rewrite "Fork at now stores no date…" to the rule: on a lorebook that keeps a timeline a new line always starts at a date: the moment you read, else where the line stands now (the later of its present and the latest dated change it reads), else a date you choose in the form; the server refuses a fork without one (quote the sentence). With no timeline a fork stores no date and keeps following the line it left. Lines with no fork date that already exist keep working as before (say how they read, without "used to"). Also the branched-session rule: at its first lorebook write a branch session's line forks at the date the session reads (its own clock, else its line's clock), else where the line stands now; when nothing is dated yet the write is refused and nothing forks — the owner reads *‹session› can't start its own line: this lorebook keeps a timeline and the story has no date yet. Set the Story clock in the session's settings, then try again.* (with advanced controls off: *…Turn on Show advanced controls, set the Story clock in the session's settings, then try again.*), anyone else *‹session› can't start its own line: the story has no date yet. Ask ‹owner› to set its Story clock.*
- `docs/sessions.md` ~26 and ~489: one clause each pointing to that rule (link the lorebook-time section).
- NOMENCLATURE: in the rows named above say that on a dated lorebook every new fork has a fork date (`forkDateFor`, `state/storyTime.ts`: the moment read, else the later of the line's present and the latest dated row it reads, else the person chooses; refused without one), and a dateless fork exists only on an undated lorebook or from before the rule. New names, all 🚧 ★ (owner to rule): `forkDateFor` · `ForkDate` · `sessionForkDateFor` · `forkAtNowOf` · `BookStoryTime.forkAtNow` · `sessionLineRefusal` · `sessionLineSentence` · `NEW_LINE_NEEDS_DATE_SENTENCE`; UI copy ★: **Fork ‹line› at a date…**, *Fork date*. §25: one entry dated 2026-11-20, lane nav-1g-a, owner NV6, no migration, no SDK change, listing those names. Follow the format of the newest §25 entries.

## Tests (paths first, never `-u`; under the shared lock)
NEW `branchChipFork.dom.test.svelte.ts`: dated book — (1) reading a moment: button and emit carry the moment; (2) at now with `forkAtNow` for the line: button reads **Fork ‹line› at ‹date›** and the emit carries that date; (3) no date known: **Fork ‹line› at a date…**, Fork it disabled until a name and a date; picking a month in the date field keeps the popover open and sets the date; the emit carries the typed date; the dateless paragraph and the bare **Fork ‹line›** are absent in all three. Undated book: bare **Fork ‹line›** and the dateless paragraph present, emit with null date. Opening the form at now emits one `lorebooks:storyTime`.
Command (one run at a time, from the app root):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1g-a-w3-<n>.log 2>&1"`
Then run `src/lib/client/lorebooks/time` and `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts` and `src/lib/shared/conformance`. Typecheck at the end: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (if `forkAtNow` is not yet in types.ts when you finish, say so; errors in files you did not touch are not yours: name them).

## Rules
Views never toast and register listeners only for local state (the chip's existing `useInterest("amendments:fork:error")` stays as is). Absent, never disabled, for things that don't apply. No `crypto.randomUUID`, no `navigator.clipboard`. It is a session, never a chat. No new socket event. Never touch `src/lib/client/lorebooks/navigator/**` (another live lane). Never `git add/commit/checkout/restore/stash`; never a build.

## Out of scope
Server code; existing dateless forks (another lane); the compile modal.

## Stop and ask (in your report, and stop that part) when
A name not given here is needed, a file outside Files owned must change, or a test can only pass by weakening it.

## Done means
Green: the new dom test, `src/lib/client/lorebooks/time`, `lineHosts.dom.test.svelte.ts`, `src/lib/shared/conformance`; tsc clean for your files. Report in your final message (no report file): changed files with file:line, each ★ copy as built, test commands with log paths and totals, assumptions, noticed-not-done.
