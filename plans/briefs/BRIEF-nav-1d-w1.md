# BRIEF nav-1d-w1 — `extendLine.ts` and the line picker's workspace use (with Extend) — 2026-11-20

Worker for lane nav-1d (supervisor writes the report). App repo `/home/jody/github/serene-pub`. Client only.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
`LinePickerDialog` (`src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`) is used today only by session forms. Give it a second use, the lorebook workspace, chosen by ONE new prop with a default so every session form behaves exactly as today. In the workspace use it lets any reader switch the workspace's line, and lets the lorebook's owner **Extend** a line. Add a pure module that decides what Extend does.

## Files owned (the only files you may edit or create)
- new `src/lib/client/lorebooks/navigator/extendLine.ts`
- new `src/lib/client/lorebooks/navigator/extendLine.test.ts`
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`

Another worker is editing `time/BranchChip.svelte` and `BookSettings.svelte` at the same time (they will mount the dialog with the new prop). Do not touch them, nor `lineDrawing.ts` / `lineDrawing.test.ts` (another task is finishing there), nor any other file. If you need another file changed, stop and say so in your report.

## Files readable
`LineNavigator.svelte`, `lineStands.ts`, `lineTree.ts`, `linePicker.dom.test.svelte.ts`, `lineNavigator.dom.test.svelte.ts` (all in `navigator/`); `src/lib/client/lorebooks/bookData.svelte.ts` (`getBookData`, `BookData`: `readOnly`, `timelineEnabled`, `rawRows`, `loaded`, `lorebookId`); `src/lib/client/lorebooks/DayOne.svelte` 40–90 (the `awaitReply` pattern to copy); `src/lib/client/utils/awaitReply.ts`; `src/lib/shared/lorebooks/storyDate.ts` (`compareDates`, `dayOnly`, `formatDate`, `StoryDate`, `StoryClock`, `StoryCalendar`); `src/lib/shared/entries/types.ts` (`HISTORY_TYPE_ID`); `src/lib/client/components/InlineError.svelte`; `src/lib/client/components/inputs/StoryDateField.svelte`; `src/lib/shared/sockets/types.ts` (`Sockets.Entries.Create`, `Sockets.Lorebooks.SetClock`).

## 1. `extendLine.ts` (pure, no Svelte)
```ts
export type ExtendKind = "forward" | "backward" | "none"
export interface ExtendResult { kind: ExtendKind; reason?: string }
export function extendLine(o: {
  /** The line being extended; null is main. */
  line: number | null
  /** The line's present (its stored clock, else its newest history day); null when it has none. */
  present: StoryDate | null
  /** Main's first dated point from the workspace's stored rows; null when unknown or nothing is dated. Ignored on a fork. */
  first: StoryDate | null
  calendar: StoryCalendar | null
  date: StoryDate
}): ExtendResult
export function extendWords(kind: "forward" | "backward", date: StoryDate, calendar: StoryCalendar | null): string
```
Every comparison is by day: `compareDates(dayOnly(a), dayOnly(b))` (hour and minute dropped on both sides). Rules, in this order:
1. `present` and the date is later than it → `forward`.
2. `line === null` (main), `first` known and the date is earlier than it → `backward`.
3. Otherwise `none`, with `reason` (dates spelled with `formatDate(d, calendar)`; copy is provisional, the supervisor lists it for the owner):
   - the date equals the present → `‹date› is already this line's present.`
   - `present` is null → `Nothing on this line is dated yet, so it has no end to extend.`
   - a fork (`line !== null`), date before the present → `A fork extends only forwards: pick a date after ‹present›.`
   - main, `first` known, date on or after `first` and before the present → `‹date› is already inside this line, between ‹first› and ‹present›.`
   - main, `first` null, date before the present → `Pick a date after ‹present›.`
`extendWords`: forward → `Moves the line's present to ‹date›; nothing is written.`; backward → `Starts an empty day at ‹date›.`

`extendLine.test.ts` (vitest, plain): one test per rule: forward on main and on a fork; backward on main; a fork before its present gives none (no backward on a fork, even before its fork date); a date equal to the present gives none (also when the present carries an hour and the date does not); a date inside main's span gives none, with a `first` earlier than anything a 200-point reply would hold (e.g. first Year 1, present Year 900, date Year 450); `first` null on main gives no backward; `present` null; the two `extendWords` sentences; a calendar-free spelling (`calendar: null`).

## 2. `LinePickerDialog.svelte`: the prop
- Add `opensFrom?: "session" | "workspace"` (default `"session"`). **Never** call it `role`: in this codebase the bare word *role* means authorization (NOMENCLATURE). Doc comment: where the dialog is opened from; the session forms leave it at `"session"`.
- With `"session"` (the default) nothing changes at all: same markup, copy, test ids, verbs and behaviour. The existing `linePicker.dom.test.svelte.ts` and `lineNavigator.dom.test.svelte.ts` must stay green unedited.

## 3. Workspace use (`opensFrom === "workspace"`)
Hosts pass `clock={null}` and never pass `readOnly` (a share recipient switches lines today, so every reader gets the verb below).
- Title: `Lines of this story`. Description (replaces the sentence at ~337): `The line is which version of the lorebook you are reading; Main is the original.`
- The **In use** row above the list (~451–460) shows the chip and the line's name only: no clock part ("Follows the line's present" is session wording).
- Reading side (`readingSide` snippet), in place of every session verb: the line's name, then
  - while the line being looked at is not the one in use: `Not read here yet. Press Read this line to read ‹line› in the workspace.` (same `data-testid="line-not-in-use"`);
  - "Forked from …", the person's own sessions, "Showing the latest …": as today;
  - with the timeline on: one muted sentence `The line's present is ‹date›.` (`data-testid="line-present"`), or, with no present and presents loaded, `Nothing on this line is dated yet, and no clock is set on it.`; nothing before presents arrive;
  - no **Follow the line's present**, no **Use this date**, no **Use this line**, no session `StoryDateField`, no `LineDateScrubber`;
  - a row: tonal **Cancel** (calls `onclose`) and either the tonal **In use** chip (the line looked at is the one in use) or a filled **Read this line** button (`min-h-11`) that calls `onpick({ branchId: reading, clock: null })` then `onclose()`. Nothing else is sent by it.
- The `<Navigator>` mount keeps passing `cursor`; in the workspace use `cursor` is the Extend date while it is valid (has a year, no problem), else `followed`.

## 4. Extend (workspace use only)
**Who sees it.** Read the lorebook context once at init, only in the workspace use: `let book: BookData | null = null; if (opensFrom === "workspace") { try { book = getBookData() } catch { book = null } }` with a comment that outside the workspace there is no context and so no Extend (do not import anything else from `bookData.svelte.ts`). Extend is shown only when ALL hold: `opensFrom === "workspace"`, `book` is not null, `!book.readOnly` (false means the reader owns it and it is not a provided lorebook: the workspace sets `readOnly` for a share, an administrator's read and a provided or primer lorebook), `book.timelineEnabled`, and the `timeline` prop. Otherwise the whole Extend block is **absent** (never disabled).
**Main's first dated point.** `first` = from `book.rawRows[HISTORY_TYPE_ID]`, the rows with `branchId == null` and a numeric `year`, the earliest by `compareDates` as `{ year, month, day }`; null when `!book.loaded(HISTORY_TYPE_ID)` or none. Pass it only for main; on a fork pass null.
**The block** (after the verbs row, in the reading side): a `<form>` (`data-testid="line-extend"`) holding `StoryDateField` (`parts="date"`, legend `Extend ‹line›`, its own `bind:value` / `bind:problem` state, mounted afresh on each open as the session field is with `{#key}`), then one line saying what will happen: `extendWords(kind, date, calendar)` for forward/backward, the `reason` for none, nothing while the date has no year or the field reports a problem (`aria-live="polite"`); then the filled **Extend** submit button (`min-h-11`), present only when the result is `forward` or `backward`.
**Forward** (submit with `kind === "forward"`): `socket.emit("lorebooks:setClock", { lorebookId, branchId: reading, clock: { year, month, day, hour: null, minute: null } })` — `branchId` is the line looked at (null for main; a missing `branchId` would move main's present). Nothing else is emitted. Its refusal is toasted by the shell's catch-all as today: no inline copy. Clear the Extend date afterwards.
**Backward** (`kind === "backward"`, only ever main): exactly one write, through `awaitReply` as `DayOne.svelte` does:
```ts
await awaitReply({
  socket,
  event: "entries:create",
  params: { entry: { typeId: HISTORY_TYPE_ID, lorebookId, branchId: null, year, month, day, content: "", keys: [] } as any },
  replyKey: interestKey("entries:create", lorebookId),
  errorEvent: "entries:create:error",
  fallbackError: "The day could not be started.",
  match: (data) => data.entry?.lorebookId === lorebookId && data.entry.typeId === HISTORY_TYPE_ID && (data.entry.branchId ?? null) === null && data.entry.year === year && (data.entry.month ?? null) === (month ?? null) && (data.entry.day ?? null) === (day ?? null)
})
```
No `sessionId`. `entries:create:error` is in Layout's `HANDLED_ERROR_EVENTS`, so nobody toasts it: on a rejection show `err.message` (the server's own sentence, or the timeout sentence) **inline under Extend** in `InlineError` (`data-testid="line-extend-refusal"`), never a toast, never `notify`/`toaster`. While it waits the button is not pressable twice (a `busy` flag; the button stays present). On success clear the date and the refusal. Clear the refusal when the line looked at changes or the dialog reopens.
Views never toast: do not import `toaster` or `notify` in the dialog.

## Rules (verbatim from the lane's contract)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You have no reason to build: no SDK change in this task.)
- New files with Write; changes to existing files with the Edit tool only: no `sed -i`, no `cat >>`, no heredoc appends, no python or scripted rewrites, no `prettier --write` (not even into a scratch file). No git command that changes the index or working tree. No migration, no SDK or server change, no build, no npm install.
- Comments state the rule, never history: the conformance ratchet rejects "no longer", "used to", "previously", "was once", "the first version", "deliberately not". It is a session, never a chat. No other product's name. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Absent, never disabled. Views never toast. `$state(new Set())` is not reactive: use `SvelteSet`. `socket.off(event)` always with its handler.
- Read line ranges, not whole large files. New names beyond the ones in this brief: stop and ask in your report.

## Tests (shared lock; paths first; never `-u`; never pipe into `head`)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/lorebooks/navigator/extendLine.test.ts src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts src/lib/client/lorebooks/navigator/lineNavigator.dom.test.svelte.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1d-w1-<n>.log 2>&1"
```
The lock is shared with other lanes; a run may wait. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (errors in `pipelines/routines`, `runTurn.ts` or `wiring.test.ts` belong to another lane; say so, don't fix). `npx svelte-check --threshold error` output for `LinePickerDialog.svelte` (or `npm run check`, then read only lines naming your files). `npx prettier --check` on your three files.

## Done
`extendLine.test.ts` green; the two existing navigator dom files green and unedited; tsc clean for your files; check 0 errors for the dialog. Report (in your final message, under 400 words): files changed; tests with counts and log paths; every sentence and label you added (as written); any rule you could not follow; anything you noticed and did not do.
