# BRIEF nav-1d-w3 — the hosts' dom test: line chip, Book settings, Extend — 2026-11-20

Worker for lane nav-1d (supervisor writes the report). App repo `/home/jody/github/serene-pub`. Client only. Test only.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
One new dom test file proving the lane's behaviour. The components are built; you write the test, you do not change them. If a test fails because a component misbehaves against the rules below, do not change the component and do not mark the test `fails` or `skip`: leave it failing and report the failure with the exact assertion and what the component did.

## Files owned
- new `src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts` (Write it; afterwards change it only with the Edit tool)

Nothing else. Read freely.

## What is built (read these first)
- `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`: prop `opensFrom?: "session" | "workspace"` (default `"session"`). Workspace use: title *Lines of this story*; reading side has **Cancel** and **Read this line** (calls `onpick({ branchId, clock: null })` then `onclose()`), or the **In use** chip when the line looked at is the one in use; an Extend form `data-testid="line-extend"` (a `StoryDateField` with `parts="date"`, a sentence `#line-extend-hint`, the **Extend** submit button only when the date extends, a refusal `data-testid="line-extend-refusal"`). Extend shows only when `opensFrom === "workspace"`, a lorebook context exists (`getBookData()`), its `readOnly` is false, its `timelineEnabled` is true and the `timeline` prop is true. Main's first dated point comes from the context's `rawRows[HISTORY_TYPE_ID]` (rows with `branchId == null` and a numeric `year`; only when `loaded(HISTORY_TYPE_ID)`). Forward: `lorebooks:setClock` `{ lorebookId, branchId, clock: { year, month, day, hour: null, minute: null } }`. Backward (main only): `awaitReply` on `entries:create` with `entry: { typeId: HISTORY_TYPE_ID, lorebookId, branchId: null, year, month, day, content: "", keys: [] }`, reply key `interestKey("entries:create", lorebookId)`, error event `entries:create:error`; a rejection's message shows inline.
- `navigator/extendLine.ts`: the rules and the sentences (`extendWords`, the `reason`s).
- `src/lib/client/lorebooks/time/BranchChip.svelte`: the popover holds **Open lines** (`data-lore-open-lines`), which opens the dialog in its workspace use; choosing calls `onSwitch(branchId ?? undefined)`. For the line being read when it is a branch, and the reader not read-only: **Rename ‹name›**, **Delete ‹name›**. The trigger carries `data-lore-branch`.
- `src/lib/client/lorebooks/BookSettings.svelte`: a card `data-book-settings-lines` with an **Open lines** button; the dialog mounts while open; choosing calls `loreRoute.navigate({ type: "setBranch", branch })` (`loreRoute` from `src/lib/client/lorebooks/loreRoute.svelte.ts`).
- Lorebook context for tests: `bookDataContext(staticBookData(() => ({ … })))` from `src/lib/client/lorebooks/bookData.svelte.ts`, passed as `mount(C, { target, props, context })`. `staticBookData`'s `readOnly` is `bookAccess !== "owner"`; for a **provided** lorebook (owner access but `readOnly` true, which is what the workspace gives a live provided lorebook) wrap it, e.g. `Object.create(data, { readOnly: { get: () => true } })`.
- The workspace's story time singleton: `openBookTime` from `src/lib/client/lorebooks/time/bookTime.svelte.ts` (`open`, `applyLines`, `apply`); reset it per test (`open(null)` then `open(BOOK)`).
- Copy the socket and interest mocks, `settle`, `button`, `row`, `field`, `type`, `press` helpers from `navigator/linePicker.dom.test.svelte.ts` (lines 1–200). Both `$lib/client/sockets/loadSockets.client` and `$lib/client/sockets/typedSocket` must be mocked; mock `$lib/client/utils/notify` and `$lib/client/utils/toaster` with spies (BranchChip imports `notify`). `BookSettings` needs the mocks `bookSettingsAdvanced.dom.test.svelte.ts` uses (incl. `awaitReply` — but do NOT mock `awaitReply` for the Extend tests: they need the real one, so mount `BookSettings` tests without mocking it module-wide if possible, or keep `BookSettings` tests in a way that does not break; if the two needs conflict, say so and choose the smaller workaround, e.g. `vi.doMock` scoped, or let the real `awaitReply` run against the mocked `declareInterest`).
- Popover (Skeleton/zag) in happy-dom: open it by clicking the `[data-lore-branch]` trigger and settling; its content renders in a portal under `document.body`.

## Data
Lines: main, `A` (id 1, forked from main at Year 3), `B` (id 2, forked from A at Year 5). Presents: main Year 6 Mo 1 D 2 (9:30), A Year 7, B none. Stored history rows (`rawRows[HISTORY_TYPE_ID]`): main rows at Year 2 and Year 5 (`branchId: null`), a fork row at Year 1 with `branchId: 1` (must not count as main's first). No calendar (`calendar: null`), so dates spell plainly — read the exact spelling from `formatDate` rather than guessing.

## Tests (each a `test`)
Hosts:
1. The chip: clicking **Open lines** opens the dialog (its title *Lines of this story* is in the document); choosing line A and pressing **Read this line** calls `onSwitch(1)`; choosing main from a fork calls `onSwitch(undefined)`.
2. The chip keeps **Rename A** and **Delete A** when A is read by the owner; neither on main; neither for a share recipient. Rename A → the input and the check button emit `amendments:renameBranch` `{ lorebookId, id: 1, name }`; Delete A → the confirmation's **Delete A** emits `amendments:deleteBranch` `{ lorebookId, id: 1 }` and calls `onSwitch(undefined)`.
3. A share recipient (`bookAccess: "shared"`) opens the dialog from the chip, switches to A through **Read this line** (`onSwitch(1)`), and sees no `[data-testid="line-extend"]`.
4. Book settings: **Open lines** opens the dialog; choosing A and **Read this line** calls `loreRoute.navigate` with `{ type: "setBranch", branch: 1 }` (spy on the singleton's method).
Extend (mount `LinePickerDialog` with `opensFrom: "workspace"`, `time: openBookTime`, `timeline: true`, `clock: null`, inside the context; or through the chip, your choice):
5. Owner on main: Extend present. A date later than main's present (Year 8) shows *Moves the line's present to …; nothing is written.* and **Extend**; pressing it emits exactly one event after the press, `lorebooks:setClock` with `{ lorebookId: BOOK, branchId: null, clock: { year: 8, month: null, day: null, hour: null, minute: null } }` (clear the emitted list right before pressing; ignore nothing).
6. Owner on main, backward: Year 1 shows *Starts an empty day at …* and **Extend**; pressing emits `entries:create` exactly once with `entry` `{ typeId: HISTORY_TYPE_ID, lorebookId: BOOK, branchId: null, year: 1, … content: "", keys: [] }` and no `sessionId`; firing the `entries:create:error` listener with `{ error: "Year 1 is not in this lorebook's calendar." }` shows that sentence in `[data-testid="line-extend-refusal"]`, and neither `toaster` nor `notify` was called.
7. Owner on main, inside the span: Year 3 (after main's first, Year 2, before its present) shows the *already inside this line* reason and no **Extend** button — with main's first taken from the stored rows, not from the spans reply (send a spans reply whose main points start at Year 5).
8. Owner on fork A: forwards (Year 9) emits `lorebooks:setClock` with `branchId: 1`; a date before A's present (Year 2, earlier even than main's first) shows the fork reason and no **Extend** (no backward on a fork).
9. Absent: share recipient; provided lorebook (owner access, `readOnly` true); timeline off (`timelineEnabled: false`); the session use (`opensFrom` omitted, owner context): no `[data-testid="line-extend"]` in each.
10. The session use is untouched: with `opensFrom` omitted the title is *Pick a line and date* and **Use this date** is present, **Read this line** absent.

## Rules (verbatim from the lane's contract)
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (No build in this task.)
- New file with Write; later changes to it with the Edit tool only: no `sed -i`, no `cat >>`, no heredoc appends, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree. No npm install.
- Comments state the rule, never history (no "no longer", "used to", "previously", "was once"). It is a session, never a chat.
- ⚠ Never hand a DOM node to `expect` (a failing assert on a happy-dom element has OOM-killed the editor): assert booleans and strings only.

## Run (shared lock; paths first; never `-u`; never pipe into `head`)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/lorebooks/navigator/lineHosts.dom.test.svelte.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/nav-1d-w3-<n>.log 2>&1"
```
The lock is shared; a run may wait. Then `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (read only lines naming your file) and `npx prettier --check` on it.

## Done
All ten green, or a failing one reported with its assertion and what the component did. Report (final message, under 400 words): the file; counts and log path; any test that needed a workaround and why; anything noticed in the components (not fixed).
