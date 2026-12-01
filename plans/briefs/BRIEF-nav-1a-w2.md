# BRIEF nav-1a-w2 — the line tree helper, LineList, LineDateScrubber, LinePickerDialog — 2026-11-18

Worker of lane `nav-1a` (supervisor wrote this). App repo only: `/home/jody/github/serene-pub`. Use absolute paths. SvelteKit 5, Svelte 5 runes, TypeScript, Tailwind 4, Skeleton 5 (`@skeletonlabs/skeleton-svelte`).

## Goal
A person picks the line their session reads, and its date, from a real tree of the lorebook's lines in a dialog. You build the dialog and its parts; another worker (w3, after you) swaps it into `SessionLorebookReading.svelte`. Today's control is `src/lib/client/components/sessionForms/SessionLorebookReading.svelte` — read it whole first: **everything it does must still be possible inside your dialog** (below, "Today's behaviours"). Do NOT edit it.

## Files owned (create these; edit nothing else)
Under `src/lib/client/lorebooks/navigator/` (new folder):
- `lineTree.ts` (pure, no Svelte) + `lineTree.test.ts`
- `LineList.svelte`
- `LineDateScrubber.svelte`
- `LinePickerDialog.svelte`
- `linePicker.dom.test.svelte.ts` (you write the dialog-level cases; w3 adds host-level cases later)

Read, never edit: `SessionLorebookReading.svelte`, `src/lib/client/lorebooks/time/bookTime.svelte.ts` (`BookTime`: `branches`, `presents`, `calendar`, `start`, `lineName`, `lineOf`), `src/lib/client/components/inputs/StoryDateField.svelte` and `src/lib/shared/lorebooks/storyDateField.ts` (`NEEDS_YEAR_SENTENCE`), `src/lib/shared/lorebooks/storyDate.ts` (`compareDates`, `formatDate`, `readStoryCalendar`, `advanceStoryTime`, `STORY_TIME_UNITS`), `src/lib/shared/lorebooks/lineReading.ts` (`lineOf`, `rowReadsOnLine`), `src/lib/client/components/inputs/Select.svelte`, `src/lib/client/components/panels/PanelFilterInput.svelte`, the types `Sockets.Lorebooks.LineSpans` in `src/lib/shared/sockets/types.ts` (just after `namespace Lines`; written by the supervisor — do not change), reference dialogs `src/lib/client/lorebooks/time/MoveDownTheTreeDialog.svelte` (+ its dom test, for mocking and Portal in happy-dom), `src/lib/client/components/pipelines/PromptWordingDialog.svelte` (the read-then-pick dialog pattern), and the existing test `src/lib/client/components/sessionForms/sessionLorebookReadingTimeline.dom.test.svelte.ts` (how sockets and `declareInterest` are mocked).
Skeleton reference, those sections only: `sed -n 15177,15797p /home/jody/github/serene-pub/AI-TEMP/skeleton-llms-svelte.txt` (Tree View) and `sed -n 8328,8621p` (Dialog).

The event `lorebooks:lineSpans` is being added to the socket maps by worker w1 at the same time (`typedSocket.ts`, `interest.ts`). Until it lands `tsc` may complain about the event name in your emit/interest; that's expected — re-run `tsc` at the end.

## 1. `lineTree.ts` (pure)
- `lineTreeOf({ branches, presents, spans })` where `branches: readonly Sockets.Amendments.Branch[]` (BookTime's), `presents: Sockets.Lorebooks.BookStoryTime["presents"] | null`, `spans: Sockets.Lorebooks.LineSpans.Response | null` → the root node (main). A line node: `{ type: "line", value: "line:main" | "line:<id>", branchId: number | null, name (main is "Main"), parentId: number | null, depth, forkDate: StoryDate | null, present: StoryClock | null, sessions, points (own, from spans; [] when absent), pointCount, children }`. A point node: `{ type: "point", value: "point:<main|id>:<y>-<m or _>-<d or _>", branchId, date, kind, label }`.
- A line's children are its own dated points and its forks **merged in date order** (`compareDates`); at an equal date the point comes before the fork; forks with no fork date come after every dated child, by id. A branch whose parent is missing, or which is in a cycle, hangs under main. Deterministic: same input in any order, same tree.
- `chainValuesTo(root, branchId)` → the values of the lines from main down to that line (inclusive): what starts expanded ("only the chain to the chosen line starts open").
- `pointsAsRead(root, branches, branchId)` → the dates the scrubber snaps to on that line **as it is read**: its own points plus each ancestor's points that read on it (`rowReadsOnLine({ branchId: owner }, lineOf(branchId, branches), date)`), one per distinct date, oldest first.
- `filterLineTree(root, query)` → `{ root: LineTreeNode | null, matched, total }`: lines whose name contains the trimmed query (case-insensitive) plus their ancestors for context; `matched` / `total` count lines (not points). Empty query → the whole tree, `matched === total`.
- `lineTree.test.ts`: determinism under shuffled input; merge order (point vs fork, equal dates, undated forks last); orphan and cycle under main; `chainValuesTo`; `pointsAsRead` (a branch forked at Year 3 sees main's Year 2 point, not main's Year 5; a grandchild takes the earlier cut); `filterLineTree` counts.

## 2. `LineList.svelte` — Skeleton Tree View
Props: `root`, `selected: string | null` (the value being read), `inUse: number | null` (the committed line's id; main = null) , `expanded: string[]` (initial), `calendar` (a `StoryCalendar | null` for spelling), `timeline: boolean`, `onselect(node)`.
- `createTreeViewCollection` with `nodeToValue` / `nodeToString` (the line's name; a point's spelled date + label) so Skeleton's arrow keys, Home / End and type-to-find work; `selectionMode` single, controlled `selectedValue` from `selected`; `defaultExpandedValue` from `expanded`; `onSelectionChange` → `onselect(node)` (Enter and click pick).
- One row per line, `min-h-11` (44px), indented by fork depth (the tree's nesting), with a thin left colour rail (decide: cycle non-signal tokens by depth — `surface-400-600` for main, then `secondary-500`, `tertiary-500` alternating; never `primary`, `warning`, `success` or `error`, which are action and signal colours). The line's name; under it one muted 12px line: with the timeline on, `present ‹date›` for a line with a present, else `forked ‹date›` for a dated fork; nothing else. For each own session: `Your session ‹name› reads this line` (`Untitled session` when the name is null, as `BookReadBy.svelte` does). The line in use carries a tonal **In use** chip.
- A point row: `‹spelled date› · ‹label›`. With `timeline` false there are no points and no dates anywhere.
- Selected treatment is `.sidebar-row-active` (STYLE-GUIDE §2.4).
- Never an interactive inside an interactive: the chip and sentences are text, not buttons.

## 3. `LineDateScrubber.svelte`
Props: `points: StoryDate[]` (oldest first), `value: StoryClock | null` ($bindable — the draft), `calendar`, `disabled?: boolean`, `ontouch?: () => void` (called on any move).
- A `role="slider"` div (`tabindex="0"`, `aria-label="Dates on this line"`, `aria-valuemin={1}`, `aria-valuemax={points.length}`, `aria-valuenow` = 1-based index of the latest point at or before `value` (1 when before the first or `value` is null), `aria-valuetext` = `formatDate(value, calendar)` or `No date` when null). Keys: ArrowRight / ArrowUp → the first point strictly after `value`; ArrowLeft / ArrowDown → the last point strictly before; Home → first; End → last. A snap replaces year, month and day and **keeps the draft's hour and minute**. A click on the track snaps to the nearest dot. Dots evenly spaced (no date-scaled layout: that belongs to another lane). Absent when `points` is empty.
- Then today's stepping row, unchanged in words and arithmetic (copy it from `SessionLorebookReading.svelte` 166–195 and 281–321): **Step by** number input (`min="1"`), the app `Select` labelled **Unit** over `STORY_TIME_UNITS` (Minutes · Hours · Days · Months · Years), **Back** and **Forward** buttons; `advanceStoryTime`; its problem in a `role="alert"` line. Back / Forward do nothing while `value` is null (as today).

## 4. `LinePickerDialog.svelte`
Props (w3 mounts exactly this):
```ts
open: boolean
lorebookId: number
time: BookTime            // already listened by the host: lines, presents, calendar, start
timeline: boolean
readOnly?: boolean        // verbs absent
branchId: number | null   // what the session reads now (committed)
clock: StoryClock | null  // committed; null = follows the line's present
onpick: (choice: { branchId: number | null; clock: StoryClock | null }) => void
onclose: () => void
finalFocus?: () => HTMLElement | null   // passed to Dialog's finalFocusEl
```
- Skeleton `Dialog` in a `Portal` (STYLE-GUIDE §6.6, quoted below), `z-50` backdrop/positioner as `MoveDownTheTreeDialog`. Header: `Dialog.Title` **Pick a line and date** (timeline on) / **Pick a line** (off); `Dialog.Description` reusing today's words: *The line is which version of the lorebook this session reads; Main is the original.* plus, timeline on, *The story clock is the in-story date.*; an X `Dialog.CloseTrigger` with `aria-label="Close"`. Escape / X close without a change (`onclose`).
- While open: `declareInterest(interestKey("lorebooks:lineSpans", lorebookId), apply)` (from `$lib/client/sockets/interest.svelte` and `$lib/shared/sockets/interest`) then `socket.emit("lorebooks:lineSpans", { lorebookId })` with `useTypedSocket` from `$lib/client/sockets/loadSockets.client` (as `SessionLorebookReading` does); release on close. Ignore a reply for another book. Until it arrives, the tree is built from `time.branches` alone.
- Body in its own `@container` (never a viewport variant): the list side and the reading side **side by side when the dialog's box is wide (`@min-[40rem]:`), stacked when not**. List side: the find row — `PanelFilterInput` (`placeholder="lines"`, `count` = all lines, `singular="line"`) and, while a filter is in force, a muted *‹N› of ‹M›*; **above the list, the chosen value**: a tonal **In use** chip, the committed line's name and, timeline on, ` · ‹spelled clock›` or ` · Follows the line's present`; then `LineList` (filtered tree, everything expanded while filtering).
- Reading side, for the line being read (starts as the committed line):
  - its name (`h3`, semibold); for a branch one muted sentence: *Forked from ‹parent name› at ‹date›.* (timeline on and dated) else *Forked from ‹parent name›.*; each own session *Your session ‹name› reads this line.*; when `pointCount > points.length`, *Showing the latest ‹n› of ‹m› dates.*
  - **Timeline on, not readOnly:**
    - **Follow** as its own choice: the sentence of today's control (*Stands at ‹date›, the line's present. It moves as the lorebook does.* or *Nothing on this line is dated yet, and no clock is set on it.*, `data-testid="session-story-clock-followed"`), then a tonal button **Follow the line's present** — or, when the session already follows this same line, a tonal **In use** chip and no button. Pressing it: `onpick({ branchId: line, clock: null })`, then `onclose()`.
    - The session's own clock: `<fieldset data-testid="session-story-clock">` holding `StoryDateField` (`bind:value` = the draft, `bind:problem`, `calendar`, `legend="Where this session's story stands"`, `parts="clock"`, `describedBy="session-story-clock-hint"`), the hint `<p id="session-story-clock-hint" aria-live="polite">` (*Stands at ‹date›. Moving it never moves the lorebook's present.* while the draft stands and nothing was refused; the press sentence below otherwise; empty when neither), then `LineDateScrubber` over `pointsAsRead(...)` for the line being read. Then a filled primary **Use this date**: with no problem and a draft, `onpick({ branchId: line, clock: { year, month ?? null, day ?? null, hour ?? null, minute ?? null } })` and `onclose()`; with a problem or no draft it picks nothing and says the sentence in the hint line (the field's `problem`, else `NEEDS_YEAR_SENTENCE`). Never a disabled button.
  - **Timeline on, readOnly:** the Follow sentence only. No button, no field, no scrubber.
  - **Timeline off:** the line alone — no clock, no Follow, no dates. Not readOnly: a filled **Use this line** (`onpick({ branchId: line, clock })` with the committed `clock` untouched, then `onclose()`), or the **In use** chip when it is the committed line. readOnly: nothing.
- **Picking in the list** (Enter or click) never commits: a line row makes it the line being read; a point row makes its line the line being read AND sets the draft's year / month / day to the point's date, keeping the draft's hour and minute.
- **The draft clock (today's seeding rule, `SessionLorebookReading.svelte` 150–164):** on open it is the committed `clock` when there is one; otherwise it starts from the followed present of the line being read (`time.presents`: `main`, or `branches[].present` by `branchId`), else `time.start?.date`, else **null with the field empty** (never Year 1). Copy every part, hour and minute included. While the committed `clock` is null and the person has not touched the draft (typed, stepped, slid, picked a point), changing the line being read re-seeds it the same way. Clearing the year never moves anything to Follow: the own-clock fieldset stays, the draft keeps its last value (the field never clears a host's value), and **Use this date** then says the sentence.
- Copy is sentence case; no new strings beyond the ones in this brief. It is a session, never a chat. Views never toast. Absent, never disabled.

## Today's behaviours that must hold (the hard requirement)
Follow is its own state (`clock = null`); hour and minute are kept; stepping by Minutes / Hours / Days / Months / Years with Back / Forward; the first own clock starts from the followed present, else the lorebook's start date, else empty fields; clearing the year never flips to Follow; timeline off = the line alone; verbs by `readOnly`, never by access to the lorebook. If any of these cannot be kept, stop and say which and why.

## STYLE-GUIDE rules (quoted)
- §6.6: "Dialogs are Skeleton `Dialog` in a `Portal` at `z-50`. Nothing in the app renders its own `fixed inset-0` backdrop." "A dialog's header is its `Dialog.Title` (heading font, 18px semibold), a muted 14px `Dialog.Description` under it …, and an `X` `Dialog.CloseTrigger` (a small icon button, `aria-label="Close"`) at the top right." "A dialog that lets you read each choice before picking … splits in two: the choices on one side …, the one being read on the other, side by side when the dialog's own box is wide (`@container`, never a viewport variant) and stacked when it is not. … the row in use carries a tonal **In use** chip and no **Use**. … Read-only, the rows still open and nothing offers **Use**." "A dialog that picks from a long list … carries the view toolbar's find row …: the filter box (§6.2) … and the chips row ending in _N of M_. The chosen value sits **above** the list, never only inside it, so filtering or scrolling never hides what is chosen. … Rows inside a fixed-height list are `shrink-0`, or the column squeezes them into one another."
- §2.3/2.4: gold (`primary`) is for the next action only, one filled primary per region; selected row `.sidebar-row-active` with `aria-current`; secondary button `preset-tonal-surface`; signal colours (`warning`, `success`, `error`) are never decoration.
- §9: every interactive element is a real `button`/input with an accessible name; never an interactive inside an interactive; focus visible; targets 44px on touch.
- §10: sentence case; a button says what happens; labels are nouns, hints are sentences.

## Code rules
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`. In an `$effect`-called method, `untrack` reads of state it writes. No `crypto.randomUUID`, no `navigator.clipboard`. `socket.off(event)` always with the handler. Comments state the rule, never history (no "no longer", "used to", "previously", "now" as in "is now"); mark the new UI copy `🚧` in a comment once per component (provisional).

## Tests
`linePicker.dom.test.svelte.ts` (happy-dom; mock as `sessionLorebookReadingTimeline.dom.test.svelte.ts` does; build a `BookTime` with `open(7)`, `applyLines(...)`, `apply(...)`). **No DOM node is ever handed to `expect`: compare booleans and strings only** (a failing assert on a happy-dom element has OOM-killed the editor). Cases, at least one `test` each: arrow keys move through rows; Home / End; the find row narrows and shows *N of M*; Enter picks a row (it becomes the line being read; nothing is committed); a point row sets the draft date and keeps hour and minute; the slider's arrows snap to points and `aria-valuetext` spells the date; **Follow the line's present** calls `onpick` with `clock: null`; **Use this date** writes the full clock with hour and minute; the first own clock is seeded from the followed present, else from `start.date` with cause `today`, else the field is empty; clearing the year keeps the own fieldset and **Use this date** picks nothing and says *A date needs a year.*; with `timeline` false there is no `session-story-clock`, no Follow, no dates, the title reads **Pick a line**, and **Use this line** keeps the committed clock; with `readOnly` there is no **Use this date**, **Follow the line's present** or **Use this line**; a stepped Back / Forward by Hours moves the draft.

Run every vitest through the shared lock, from the app root:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1a-w2-<n>.log 2>&1"`
(always at least one path; never pipe vitest into `head`). Paths: your two test files and `src/lib/shared/conformance/commentHistory.test.ts`. Typecheck `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` and `NODE_OPTIONS=--max-old-space-size=10240 npm run check` (0 errors in your files; report others, don't fix). `npx prettier --check <your files>`.

## Rules (verbatim from the lane's contract)
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* — you need no `sdk:build`: never run it.
- Never `kill -9` anything. No new socket event, setting, migration or SDK change. Stop and ask (in your report, and stop that part) when a name or string not given here is needed, a file outside your list must change, or a rule here cannot be kept.

## Report (your final message, under 350 words)
`git status --short src/lib/client/lorebooks/navigator/` and confirmation you edited nothing else; the final `LinePickerDialog` props; every UI string you wrote; how each of today's behaviours is kept (one line each); tests with pass counts; tsc / check results; decisions you made; Noticed-not-done.
