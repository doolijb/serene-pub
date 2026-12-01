# BRIEF nav-1e-w3 — Played order in the line navigator (client) (2026-11-20)

Worker brief from the nav-1e supervisor. App repo `/home/jody/github/serene-pub` only. Line numbers are stale: find symbols by name.

## Goal
In the line picker's full view (`LineNavigator`), opened from a session's edit form, a **Played order** toggle draws the session's **played dates** over the lines: numbered marks on the session's line at their dates, joined in played order by a thin path, with a list of the same played dates in words below the drawing. The read already exists (built by w1): `sessions:playedDates` `{ sessionId }` → `Sockets.Sessions.PlayedDates.Response` `{ sessionId, dates: PlayedDate[], total, undated, error? }`, `PlayedDate` = `{ n, date: { year, month, day }, count, firstMessageId, sceneName? }` (`src/lib/shared/lorebooks/playedOrder.ts`; read it). Nothing is written.

## Owner rulings (quote, do not reinterpret)
- 2026-11-18: "Mockups work. Run with it" — mockup D, **Played order**: the order a session actually played its story dates in, drawn over the lines (numbered stops; a jump back in time shows as a stop out of date order).
- Plan §7: "Played order opens inside the navigator when it is opened from a session."
- **NV1** (2026-11-20): "As planned: in the navigator from the session's edit form, with advanced controls on". (The picker is mounted only when the form is editable; nothing to add for this.)
- **NV2** (2026-11-20): "Draw every played date on the line the session reads now, with a sentence saying so".
- Words: the unit is a **played date** (never "stop" in code, names or copy: Stop is a run verb). **Played order** is not *play order* (`inPlayOrder`, scenes); do not reuse that name.
- Standing: deterministic, derived, nothing written; views never toast; absent, never disabled; a **session**, never a *chat*; the first line's name is **Main**; no sentence builds a possessive from a line name.

## Files owned (edit only these)
- `src/lib/shared/lorebooks/lineColumns.ts`, `src/lib/shared/lorebooks/lineColumns.test.ts`
- NEW `src/lib/client/lorebooks/navigator/PlayedOrderOverlay.svelte`
- `src/lib/client/lorebooks/navigator/LineNavigator.svelte`
- `src/lib/client/lorebooks/navigator/LineDrawing.svelte` — only to host the overlay (one optional prop, one `ViewportPortal`).
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte` — only: one optional prop `sessionId`, the read, and two props on the `<Navigator>` mount.
- `src/lib/client/components/sessionForms/SessionLorebookReading.svelte` — only: one optional prop `sessionId` passed to `LinePickerDialog`.
- `src/lib/client/components/sessionForms/EditSessionForm.svelte` — only: add `sessionId={editSessionId}` to the TWO `<SessionLorebookReading` mounts. Another lane is editing other parts of this file right now: use the Edit tool with a small unique anchor (e.g. the `lorebookId={ownReadingBookId}` line), never a rewrite, and touch nothing else. `StartSessionForm.svelte` passes none (the toggle is absent there).
- NEW `src/lib/client/lorebooks/navigator/playedOrder.dom.test.svelte.ts`

## Files readable
`navigator/lineDrawing.ts` (`cursorAt`, `ALONG_PX`, `DRAWING_COLUMN_PX`, `ROW_PX`, `RAIL_INSET`, `railAt` inside `lineDrawing`), `navigator/lineNavigator.dom.test.svelte.ts` (the harness: `clientWidth` stub for `wide`, `localStorage` stub, `DIRECTION_KEY`), `navigator/linePicker.dom.test.svelte.ts` (the dialog harness and emitted-event capture), `navigator/lineTree.ts` (line names; main is "Main"), `src/lib/client/sockets/interest.svelte` (`declareInterest`), STYLE-GUIDE §6.6 (the line navigator paragraph), `src/lib/client/components/panels/ListGroupLabel.svelte`.

## 1. `lineColumns` takes extra dates (cold review: "`lineColumns` takes the played dates as extra ticks while Played order is on")
Add an optional fifth parameter `extraDates?: readonly StoryDate[] | null`. Each extra date, reduced to its day (`dayOf`, as the file does), joins the axis as a tick; extra dates never place, extend, start, end or column a line, and never touch `undated`. With none, the output is deep-equal to today's. Add the rule to the file header's Rules list. Tests: an extra date beyond every line's end becomes the last tick and no line's `end` moves; an extra date between two ticks becomes a tick between them; duplicates of existing tick dates add nothing; no extras = deep-equal to the call without the argument; extras alone with every line undated give no placed line.

## 2. The data path
- `EditSessionForm.svelte` → `SessionLorebookReading` `sessionId?: number | null` (default null, doc: "The session whose form this is; the line picker asks for its played dates.") → `LinePickerDialog` `sessionId?: number | null` (default null).
- `LinePickerDialog`: a `played` state (`$state.raw<Sockets.Sessions.PlayedDates.Response | null>(null)`), asked like `lorebooks:lineSpans` is asked (the `$effect` with `declareInterest(interestKey("sessions:playedDates", id), …)`, matching `msg.sessionId === id`, then `socket.emit("sessions:playedDates", { sessionId: id })`, returning the release), but only while `open && drawing && !inWorkspace && timeline && sessionId != null` (the full view is the only place it shows). Reset to null when the effect re-runs. Pass to `<Navigator>`: `played={played && !played.error ? played : null}` and `playedLine={branchId}` (NV2: the line the session reads now: the committed `branchId` prop, never the draft being read).
- From the workspace (`opensFrom="workspace"`) nothing is asked and nothing is passed.

## 3. `LineNavigator`
- Props `played?: Sockets.Sessions.PlayedDates.Response | null` (default null) and `playedLine?: number | null` (default null).
- `showPlayed = $state(false)` (off by default, not remembered anywhere); `chosen = $state<number | null>(null)` (the chosen played date's `n`).
- The toggle is **present only** when `wide && played && played.dates.length > 0`; absent otherwise (never disabled). A button with visible text **Played order** and an icon (`Icons.Route`, `aria-hidden`), `aria-pressed={showPlayed}`, `min-h-11`, `preset-pressed` when on and `preset-tonal-surface` off, in the same row as the drawing-direction group, before it, with a `gap-2`.
- While on (`showing = present && showPlayed`): `model` is `lineColumns(…, showing ? played.dates.map((d) => d.date) : null)`; `LineDrawing` gets the overlay data; below the drawing (where **Undated** sits, before it) the list part of the overlay.

## 4. `PlayedOrderOverlay.svelte`
One component, prop `part: "drawing" | "list"`, plus `dates: PlayedDate[]`, `chosen: number | null`, `onchoose: (n: number) => void`; for `drawing`: `model: LineColumns`, `orientation`, `line: number | null`; for `list`: `calendar`, `lineName: string`, `total`, `undated`, `placed: boolean` (whether the session's line is placed in the model).
- Export from `<script module>` a pure `playedMarks(model, dates, line, orientation): { n: number; x: number; y: number }[]`: the line's column is `model.columns.find((c) => c.id === line)?.column` (none → `[]`); the along pixel is `cursorAt(model.axis, date)` (null → that date gets no mark); the point is the rail's, as `railAt` in `lineDrawing.ts` (vertical `{ x: column * DRAWING_COLUMN_PX + RAIL_INSET, y: along }`, horizontal `{ x: along, y: column * ROW_PX + RAIL_INSET }`). A played date on a date an earlier played date already holds is moved across the rail by `k * 22` px (k = how many earlier marks share that point): right in vertical, down in horizontal.
- `part="drawing"` (rendered by `LineDrawing` inside a `<ViewportPortal target="front">`, only when its new optional prop `played?: { dates; line; chosen; onchoose } | null` is set): an `<svg>` (overflow visible, `pointer-events: none`, `aria-hidden="true"`) with one `<polyline>` through the marks in `n` order, `fill: none`, stroke `var(--color-primary-500)`, width 1.5; then each mark a 20px round `<button type="button" tabindex="-1" aria-hidden="true">` centred on its point, its `n` in `text-meta font-mono`, classes `nodrag nopan pointer-events-auto`; the chosen mark `preset-filled-primary-500`, the others `bg-surface-50-950 border border-primary-500 text-primary-ink`; a click calls `onchoose(n)`. Theme tokens only; nothing hard-coded (no hex, no rgb). The marks are a picture: the list is the accessible way in.
- `part="list"`: a `<section aria-label="Played order">` with `ListGroupLabel label="Played order"`, then one muted `text-xs` sentence, then any notes, then an `<ol>` of rows. Words (all provisional, use exactly):
  - the sentence: *Every date this session played, in the order it played them, drawn on the line it reads now: ‹lineName›.* When `!placed`: *Every date this session played, in the order it played them. The line it reads now, ‹lineName›, has nothing dated, so they are listed here only.*
  - when `total > dates.length`: *The newest ‹dates.length› of ‹total› played dates.*
  - when `undated > 0`: *1 message has no story date and is left out.* / *‹k› messages have no story date and are left out.*
  - each row a `min-h-11` button (`hover:preset-tonal`, focus-visible outline as the Undated rows in `LineNavigator`), text `‹n› · ‹date› · ‹sceneName› · ‹count› message(s)` (`1 message`, `12 messages`; the scene part only when `sceneName` is set; the date by `formatDate(date, calendar)`), `aria-current="true"` on the chosen row (and `sidebar-row-active` styling as the Undated rows use for the selected one), click → `onchoose(n)`. When a mark is chosen, its row is scrolled into view (`el.scrollIntoView?.({ block: "nearest" })`, guarded: the test DOM may lack it).
- Choosing in either part sets the one `chosen` in `LineNavigator`, so both show it. Works in both directions.

## Tests — `playedOrder.dom.test.svelte.ts`
Copy the harness of `lineNavigator.dom.test.svelte.ts` (and of `linePicker.dom.test.svelte.ts` for the dialog case). Cases: the toggle is absent with `played` null (the workspace case), with `played.dates` empty, and when not wide; pressed: `aria-pressed="true"`, numbered marks (one per placed played date) and the list rows with their words, the sentence naming the line; choosing a list row sets `aria-current` on it and the chosen class on its mark; clicking a mark sets the row's `aria-current`; both directions render marks (vertical and horizontal, via `DIRECTION_KEY` or the direction buttons) and `playedMarks` places them by `x` in one direction and `y` in the other; a repeated date's second mark is offset by 22px; the cap and undated sentences; `LinePickerDialog`: with `sessionId` and the full view shown it emits `sessions:playedDates { sessionId }`, from the workspace (`opensFrom="workspace"`) or with no `sessionId` it emits nothing. If mounting the dialog's full view in the test DOM is not feasible, test the dialog's emit at the smallest level you can and say so.

## Stop and ask (in your report; stop that part)
A name not given here; a file outside Files owned; a change to `lineDrawing.ts`, `LineNode.svelte`, the spans read, or the server; if `ViewportPortal` cannot host clickable marks.

## Rules (quoted from the guide and CLAUDE.md)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` and no build at all in this task.)
- New files with Write; changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>` or heredoc appends, no python or scripted rewrites, no `prettier --write`). If Edit cannot do something, stop and report; do not reach for the shell. No git command that changes the index or working tree. No migration, no SDK change, no npm install. Never `kill -9`.
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`. `socket.off(event)` with no handler removes every listener app-wide; always pass the handler (prefer `declareInterest`'s release). Views never toast. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts` rejects "no longer", "used to", "previously", "now"). No other product's name.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1e-w3-<n>.log 2>&1"`
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in files you do not own are not yours: name them).

## Done means
Green: `src/lib/client/lorebooks src/lib/shared/lorebooks src/lib/client/components/sessionForms src/lib/shared/conformance`; tsc with no error in your files.

## Report (your final message, under 450 words)
Changed files with symbols; where the toggle and list sit; anything that differs from this brief and why; tests with log paths and counts; tsc result; assumptions; noticed and not done; any rule you broke.
