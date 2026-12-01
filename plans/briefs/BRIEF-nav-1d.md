# BRIEF nav-1d — line navigator in the lorebook workspace, and Extend — 2026-11-20

One supervisor, at most 2 workers. App repo. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, **all of** `plans/PLAN-line-navigator-2026-11-18.md` (§3, §4 line nav-1d, §5, §6; the cold review corrections and the NX1 paragraph rule), `plans/REPORT-nav-1a-2026-11-18.md`, `plans/REPORT-nav-1b-2026-11-18.md`, `plans/REPORT-nav-1c-2026-11-20.md` (what nav-1d needs), `docs/lorebook-time.md`, STYLE-GUIDE §6.6 (line navigator entry; long lists), NOMENCLATURE rows *line*, *line navigator*, *present*, *history day*. Return the full report in your final message.

## Rulings (owner; quote, do not reinterpret)
- 2026-11-18: "Mockups work. Run with it."
- NX1 (2026-11-18): "Forwards: move the line's present to the new date, writing nothing. Backwards: only on the main line, by starting an empty day at the earlier date".
- Plan, as approved: Extend is for the lorebook's **owner only**; **absent** on a provided lorebook; a fork has no backward tail.
- Standing: nobody writes a provided lorebook; writes respect the lorebook's timeline (dated lore with no date is refused at the write); story dates never default to 1-1-1; P2 (a module owns its writes: the navigator calls the existing events, it writes nothing itself); absent, never disabled; views never toast (the lorebook domain context toasts); sockets: a scoped event carries its scope key; plain-http browsers.

## This lane
Files: `src/lib/client/lorebooks/time/BranchChip.svelte`, `src/lib/client/lorebooks/BookSettings.svelte`, `src/lib/client/lorebooks/navigator/LinePickerDialog.svelte`, `LineNavigator.svelte` (only to host the Extend verb), new `navigator/extendLine.ts` + `extendLine.test.ts`, new `navigator/lineHosts.dom.test.svelte.ts`; `docs/lorebook-time.md`; `STYLE-GUIDE.md` §6.6 if a rule moves; `NOMENCLATURE.md` (+§25) for any new name. Anything else (a server file in particular): stop and report with the exact change needed.

1. **The line chip opens the navigator.** `BranchChip.svelte`'s flat list of lines (~215–236) is replaced by opening the picker dialog (the same `LinePickerDialog`, here in its workspace role: choosing a line switches the workspace to it, exactly what choosing in the flat list does today); **Fork**, **Rename**, **Delete**, **Compare** stay on the chip as they are. Find what the flat list's choice calls and call the same thing.
2. **Book settings gains *Open lines*:** one button that opens the same dialog. No new setting is stored.
3. **Extend** (in the dialog, workspace role only; never in a session form):
   - **Forwards:** on the chosen line, a date later than its present → `lorebooks:setClock` to that date; nothing else is written.
   - **Backwards:** on the **main line only**, a date earlier than its first dated point → one empty history day at that date through the **existing history-day writer** (find the event the workspace uses to start a day; call it; do not add a writer).
   - A fork shows no backward Extend. A lorebook with its timeline off shows no Extend. Not the owner, or a provided lorebook: Extend is **absent**.
   - `extendLine.ts` (pure): given the line, its present, its first point, the calendar and the chosen date → `{ kind: 'forward' | 'backward' | 'none', reason? }`; the component only calls the event the result names. Unit-tested for each rule, including a date equal to the present (none) and a date inside the line's span (none: that is choosing a date, not extending).
   - The verb's label is **Extend** (plan §5), with one sentence under it saying what will happen in words (★ propose both sentences: forwards "moves the line's present to ‹date›; nothing is written", backwards "starts an empty day at ‹date›").
4. **Cursor prop:** every `<Navigator>` mount passes `cursor` (nav-1c made it required).
5. **Docs:** `docs/lorebook-time.md` gains the workspace's navigator and Extend in plain words.

## Stop and report
1. If the server refuses either write for the workspace's owner in a way the client cannot know beforehand (then say which refusals exist and their sentences; the dialog shows the refusal sentence the domain context already toasts, never a raw error).
2. If there is no existing event that starts an empty history day at a chosen date.
3. If who "owns" a lorebook is not knowable on the client where the dialog mounts (say what is available: owner, share recipient, administrator, provided).
4. If the dialog's session role and workspace role cannot share the component without a prop that changes the session forms' behaviour.

## Tests
`extendLine.test.ts` (each rule). `lineHosts.dom.test.svelte.ts`: the chip opens the dialog and choosing a line switches the workspace line; Book settings' **Open lines** opens it; Extend present for the owner on main (both directions) and on a fork (forwards only); absent for a share recipient, on a provided lorebook, with the timeline off, and in a session form's dialog; forwards emits `lorebooks:setClock` with the lorebook id and date and nothing else; backwards emits the history-day event once. The existing navigator and picker dom tests stay green.

## Rules
New files with Write; changes to existing files with the Edit tool only (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree. No migration, no SDK change, no build, no npm install. Comments state the rule, never the history (the conformance ratchet rejects "no longer", "used to", "now"). No other product's name. Tests under the shared lock, paths first, never `-u`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > <log in that scratchpad> 2>&1"`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`; `npm run check` for the touched `.svelte` files.

## Done
`tsc` 0; green: `src/lib/client/lorebooks`, `src/lib/shared/lorebooks`, `src/lib/shared/conformance`. Report under 500 words: what each host does; the events Extend calls; how ownership is known; every label and sentence a person reads (★); what was removed from the chip; tests with log paths; assumptions; noticed and not done; what nav-1e needs.

## Cold review corrections (2026-11-20) — these rule over the text above

1. **Rename and Delete live inside the flat list's rows** (`BranchChip.svelte`: the list runs ~215–365; each row has its Rename input 239–257, Delete confirmation 258–303 and icon buttons 342–364; only Fork and Compare sit outside). Replacing the list must not lose them: the chip keeps **Rename ‹line›** and **Delete ‹line›** for the line being read, shaped as **Compare** is today, with the same inputs, confirmation and events as the row had; **absent on main** (as the row was). The dialog stays write-free apart from Extend. (★ lead's choice of place: list it.)
2. **The dialog gets a role, defaulted so session forms are untouched:** one prop on `LinePickerDialog`, `role: "session" | "workspace"` (default `"session"`; name it by NOMENCLATURE §24 if "role" collides with a canon word, and record it). Workspace role:
   - one verb for **every reader**, share recipients included (they switch lines today: `BranchChip` 69–70): ★ **Read this line**, which calls only the host's switch (what the flat list's `onSwitch(id)` does: `setBranch` through the `loreRoute` singleton, `LorebooksWorkspace.svelte` ~98, 2961–2966). No Follow / Use this date, no clock draft, no "this session" copy: workspace copy for the sentences at ~337, ~495, ~557 (★ propose each).
   - never map `bookReadOnly()` to the dialog's `readOnly`. Extend has its own condition: the lorebook context's `readOnly` is false (owner, not provided: `LorebooksWorkspace` 367–374) and `bookTimeline()` is on.
   - Stop 4 is reworded: a defaulted role prop is expected; a stop only if the session forms' behaviour or dom tests would change.
   - Hosts reach shared state through the existing singletons (`openBookTime`, `time/bookTime.svelte.ts` ~165; `loreRoute`): no new prop on `MomentBar.svelte` or `LorebooksWorkspace.svelte`. Book settings is never mounted for a shared lorebook and receives `isProvided`.
   - Test added: a share recipient switches lines through the dialog and sees no Extend.
3. **The backward write, named:** `entries:create` with `typeId: HISTORY_TYPE_ID, lorebookId, branchId: null, year, month, day, content: "", keys: []` (what `entries:iterateNext` inserts, `sockets/entries.ts` ~2280) and **no `sessionId`**. Send it through `awaitReply` with `errorEvent: "entries:create:error"` as `DayOne.svelte` 52–76 does: that error is in `HANDLED_ERROR_EVENTS` (`Layout.svelte` 247–251), so nobody toasts it, and the dialog shows the server's refusal sentence **inline under Extend** (never a toast, never a raw error). Forwards (`lorebooks:setClock`) is toasted by the shell's catch-all as today: no inline copy of it. Stop 1 and Stop 2 are settled by this; Stop 3 is settled by correction 2.
4. **Main's first dated point comes from the workspace's stored rows,** not from `lorebooks:lineSpans` (which keeps only each line's latest dates): `rawRows` in the lorebook context (`bookData.svelte.ts` ~76–77), rows with `branchId == null` and a year, compared with `compareDates` — the source `storyPresent` reads (`LorebooksWorkspace` 520–528). If the rows are not loaded where the dialog mounts, backward Extend is absent. `extendLine.ts` takes `first` as an argument; a test covers "a date inside main's span gives none" with more points than the spans reply holds.
5. **Forwards carries the line:** `lorebooks:setClock` with `lorebookId`, `branchId` = the chosen line (null for main), `clock` = the chosen date, and no other event. Assert it on a fork and on main (a missing `branchId` would move main's present).
