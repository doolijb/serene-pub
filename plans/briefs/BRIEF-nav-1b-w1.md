# BRIEF nav-1b-w1 — `lineColumns`: the line navigator's pure date-placed model — 2026-11-18

Worker id: `nav-1b-w1`. Supervisor: lane nav-1b. App repo `/home/jody/github/serene-pub` only.

## Goal
A pure module (no DOM, no Svelte, no I/O) that places a lorebook's lines on a date axis in **drawing columns**, for the line navigator's drawing (vertical and, later, horizontal: the output is abstract `along` + `column`, never pixels).

## Files owned (the only files you may edit)
- `src/lib/shared/lorebooks/lineColumns.ts` (new)
- `src/lib/shared/lorebooks/lineColumns.test.ts` (new)

## Files readable
`src/lib/shared/lorebooks/storyDate.ts` (`compareDates` ~90, `dateValue` ~138, `formatDate` ~206, types `StoryDate`, `StoryClock`, `StoryCalendar`), `src/lib/shared/lorebooks/lineReading.ts` (`LineBranch` ~63, `forkDateOf` ~127, `earlierCut` ~140, `lineOf` ~274: `lineOf(id, branches).steps[1].cut` is the earliest fork cut along a branch's chain), `src/lib/client/lorebooks/navigator/lineTree.ts` (`parentsOf` ~68: the parent rule this module must match — a branch whose parent is missing, or that sits in a cycle of parents, hangs under main), `src/lib/shared/sockets/types.ts` ~8597–8625 (`BookStoryTime.presents`) and ~8665–8692 (`LineSpans`), `src/lib/shared/lorebooks/storySpan.test.ts` (test style).

## The contract (exact; another worker is coding against these types now)
```ts
import type { LineBranch } from "./lineReading"
import type { StoryCalendar, StoryClock, StoryDate } from "./storyDate"

export type PointKind = "history" | "amendment" | "version"
/** One dated point as the read sends it. */
export interface ColumnPointIn { year: number; month: number | null; day: number | null; kind: PointKind; label: string }
/** One line's points as `lorebooks:lineSpans` sends them (null id is main). */
export interface ColumnSpanIn { id: number | null; points: readonly ColumnPointIn[] }
export interface ColumnPresentsIn {
	main: StoryClock | null
	branches: readonly { branchId: number; present: StoryClock | null }[]
}

export interface AxisTick { date: StoryDate; along: number; label: string }
export interface DrawnPoint { date: StoryDate; along: number; kind: PointKind; label: string }
export interface DrawnLine {
	/** Null is main. */
	id: number | null
	/** The line it hangs under (main is null); for main itself also null. */
	parentId: number | null
	/** Fork depth: main 0. */
	depth: number
	column: number
	start: number
	end: number
	startDate: StoryDate
	endDate: StoryDate
	present: { date: StoryDate; along: number } | null
	/** The line's own points, oldest first. */
	points: DrawnPoint[]
}
export interface DrawnFork {
	/** The nearest positioned line up the chain the fork leaves from (null is main). */
	fromId: number | null
	childId: number
	fromColumn: number
	toColumn: number
	/** The child's start. */
	along: number
	date: StoryDate
}
export interface LineColumns {
	/** Placement order (see Column rule). */
	columns: DrawnLine[]
	axis: AxisTick[]
	forks: DrawnFork[]
	/** Lines with nothing dated, main first then by id. */
	undated: (number | null)[]
	/** 1 + the highest column used (0 when nothing is placed). */
	columnCount: number
}
export const MIN_GAP: number // 1
export const MAX_GAP: number // 8
export function lineColumns(
	lines: readonly LineBranch[],          // the branches; main is implicit and always exists
	spans: readonly ColumnSpanIn[] | null,
	presents: ColumnPresentsIn | null,
	calendar: StoryCalendar | null
): LineColumns
```
Callers pass `time.branches` (wire `Branch` fits `LineBranch`), `spans?.lines ?? null`, `time.presents`, the read calendar.

## Rules (from the lane's plan, "Cold review corrections" 3 and 4 — these rule)
1. **Dates are days.** A present is a `StoryClock`: use its `{ year, month, day }` only (a day without a month drops the day, as `forkDateOf` does). Order is always `compareDates`; `dateValue` is used ONLY to measure a gap, never to sort or to test equality.
2. **Span.** A branch's start is the cut `lineOf(id, lines).steps[1].cut` gives (the earliest cut along its chain; may be null). Main has no cut. A line's span runs from the **earliest** to the **latest** of {start (if any), present (if any), its own points}. So a present before the fork date, or a child forked before its parent's first date, can never give an end before a start.
3. **Undated.** A line with none of those dates gets no position: it is in `undated`, never in `columns`, never given a placeholder date.
4. **Axis.** Every distinct date among the positioned lines' starts, presents and points, sorted with `compareDates`, one tick per distinct date (equality by `compareDates(...) === 0`). `along` of the first is 0; each next is the previous + `gap`, where `gap = clamp(log2(1 + (dateValue(next) − dateValue(prev))), MIN_GAP, MAX_GAP)` (a day apart ≈ 1, a week ≈ 3, a month or more → the maximum). Label: `formatDate(date, calendar)`. Every `along` in the output (starts, ends, presents, points, forks) is the axis tick's `along` for that date.
5. **Parent.** As `lineTree.ts` `parentsOf`: `forkedFromBranchId` when that branch exists and is not in a cycle, else main (null). Depth follows the same parents. A fork's `fromId` is the nearest **positioned** line up that parent chain (main when main is positioned); if no line up the chain is positioned, the child has no fork record.
6. **Column rule.** Main, when positioned, takes column 0 and nothing else ever takes column 0 (a positioned branch takes ≥ 1 even when main is undated). The others are placed in order of start date (`compareDates`), then id; a line is placed only after its positioned ancestor (`fromId` line) is placed: repeatedly take the first unplaced line in that order whose anchor is placed (or has no positioned anchor). Each takes the **lowest column greater than its anchor's column** (0 when it has no positioned anchor) that is **free**: no occupant's span overlaps its span, where spans that only touch (one ends on the date the other starts) do not overlap. `columns` lists lines in this placement order.
7. **Deterministic.** The same lines, spans, points and presents in any order give a deep-equal result: every sort has a total key (points: date, then kind history < amendment < version, then label; duplicates of one date on one line collapse to the first by that key). No measuring, no randomness, no `Date.now`.
8. **No dot merging here** (it belongs to the view, at the drawn scale).
9. File comment states what the module is and its rules (rule, never history). The word is **drawing column**; never "lane" anywhere.

## Tests — `lineColumns.test.ts`, each a named case
- determinism under shuffled input (shuffle lines, spans, each span's points, presents' branches with a seeded shuffle; deep-equal results);
- no two overlapping spans share a column (check every pair in a ~20-line fixture and in the 60-line one);
- a child sits beyond its parent (child column > anchor column, at every depth);
- a child forked before its parent's first date (child starts at its own fork date, before the parent's start; column still beyond the parent's; `start <= end`);
- a present before the fork date (span runs present → cut; `start <= end`; `startDate` is the present);
- equal dates (two lines touching: one ends on the date the next starts → the next may reuse the column; two lines starting the same date on the same parent → ordered by id; equal dates produce one axis tick);
- a line with nothing dated lands in `undated` (not in `columns`, no tick added for it; a dated child of an undated parent anchors to the nearest positioned ancestor);
- main undated with a dated fork: column 0 stays empty, the fork takes ≥ 1 and has no fork record if nothing up its chain is positioned;
- 60 lines (a deep and wide random-but-seeded tree): runs, every invariant holds, finishes well under a second;
- the gap clamp (a day apart → `MIN_GAP`; ten years apart → `MAX_GAP`; a week between them; partial dates "Year 2" vs "Year 2, Mo. 5");
- a missing parent and a cycle of parents hang under main.

## Done means
`lineColumns.test.ts` green under the lock (`npx vitest run --maxWorkers=3 src/lib/shared/lorebooks/lineColumns.test.ts`); `tsc` shows no error in your two files; `npx prettier --check` clean on both.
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
