# BRIEF tq-3-w2 — the Turn order list's groups, client half — 2026-11-19

Worker of lane tq-3 (supervisor: lane-supervisor tq-3). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save report files in `plans/`).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
A session's **Turn order** control (an `enum` field of the session's settings form, drawn by `src/lib/client/components/sessionForms/SessionSettingField.svelte` ~148–156 through `src/lib/client/components/inputs/Select.svelte`) lists its options in groups. Owner rulings (2026-11-19, quoted): a plugin's option reads in "A separate group in the list headed by the plugin's name"; "Add another list group for local custom ones"; that last group's heading is "Made on this pub". Standing: no raw id reaches a person; absent, never disabled (a group with no options is not drawn).

The server (another worker) sends, per enum member, optional `group` (the heading text) and `groupKey` (keeps two groups with the same heading apart — two plugins may share a display name; absent, the heading is the group; never shown). The type is already in `src/lib/shared/sockets/types.ts` ~5995 (`Field.members: { key; label; description?; group?; groupKey? }[]`); do not edit it. Members of one group arrive contiguous, in the order to draw; the genre's own options come first with no `group`.

## Build
1. `Select.svelte`: `SelectOption` gains optional `groupKey?: string` — doc comment: what keeps two groups that share a heading apart; absent, the heading is the group; never drawn. The grouping in `renderGroups` (~184–201) buckets by `groupKey ?? group ?? ""` and labels each bucket with its options' `group`. Everything else in Select unchanged (a flat list when no option has a `group`; the ungrouped bucket draws without a heading; keyboard order = rendered order). Keep the existing `{#each renderGroups as group (group.key)}` keyed on the bucket key.
2. `SessionSettingField.svelte`: the enum `Select`'s options pass `group` and `groupKey` through when present (`{ value: m.key, label: m.label, ...(m.group ? { group: m.group } : {}), ...(m.groupKey ? { groupKey: m.groupKey } : {}) }` or equivalent). Nothing else changes: description, "From the genre's defaults." line, Reset, the write (`onwrite(v)` with the member's key).
3. Accessibility: the grouped list's keyboard and screen-reader behaviour is the Select's own. Check, in a test, that each drawn group is `role="group"` with an accessible name that resolves to its heading (`aria-labelledby` pointing at an element whose text is the heading). If Skeleton's `Combobox.ItemGroup` does not give it, stop and report (do not hand-roll ARIA without saying so). Skeleton reference, by section only: `grep -n "^# Combobox" AI-TEMP/skeleton-llms-svelte.txt`, then `sed -n` that section.
4. Tests (new files, written with Write):
   - `src/lib/client/components/inputs/selectGroups.dom.test.svelte.ts` (look at `src/lib/client/sessionLayout/widgetSettingsPanel.dom.test.ts` ~89–102 for opening a Select in happy-dom: click `button[aria-label="Show <label> options"]`, settle, read `[role="option"]` from `document`): no `group` on any option → no `role="group"` and no heading; two groups with the same `group` text and different `groupKey` → two `role="group"` elements, each named by its heading; options ungrouped first with no heading; an option's click writes its value.
   - `src/lib/client/components/sessionForms/sessionSettingsTurnOrder.dom.test.svelte.ts`: render `SessionSettingField` with a Turn order field (`control: "enum"`, `address: { kind: "turnOrderOption" }`, five genre options with no group, one option `group: "Turn Tricks", groupKey: "plugin-1"`, one `group: "Made on this pub"`): the headings "Turn Tricks" and "Made on this pub" are drawn in that order after the five; with only the five genre options there is no heading at all; no text in the document contains a plugin id or `groupKey` value (use a plugin-like id such as `demo.tricks` only in places the server would never send, i.e. assert `document.body.textContent` has no `plugin-1` and no `:`-bearing id); choosing the grouped option calls `onwrite` with exactly its key; a group with no options is not drawn (no member carries it → no heading).
   Follow the setup of an existing `*.dom.test.svelte.ts` in `sessionForms/` (e.g. `editSessionGenreFields.dom.test.svelte.ts`) for mount/flush; unmount after each test.

## Files owned (edit only these)
- `src/lib/client/components/inputs/Select.svelte`
- `src/lib/client/components/sessionForms/SessionSettingField.svelte`
- new `src/lib/client/components/inputs/selectGroups.dom.test.svelte.ts`
- new `src/lib/client/components/sessionForms/sessionSettingsTurnOrder.dom.test.svelte.ts`

## Files readable
Anything. Never edit: `src/lib/shared/sockets/types.ts`, any server file, any doc, `NOMENCLATURE.md`, `STYLE-GUIDE.md`.

## Rules (quoted from the lane's rules; each has cost hours or data)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no heredoc appends, no scripted rewrites, no `prettier --write`. The supervisor checks your diff line by line.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (No `sdk:build` is allowed in this lane.)
- No git command that changes the index or working tree in either repo; other lanes' uncommitted work is in the tree: leave it. No npm install, no app build. Never start, stop or signal any process.
- Views never toast (never import or call `toaster`). Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` / `new Map()` is not reactive on mutation (use `SvelteSet` / `SvelteMap`; a plain Map rebuilt inside a `$derived` is fine, as Select already does).
- Comments state the rule, never the history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` counts "no longer", "used to", "previously", "now". No other product's name in any file. It is a session, never a chat.
- New name in this brief: `SelectOption.groupKey` (given). Any other name you add, list in your report. No option, flag or hook nobody asked for.
- Tests only under the shared lock, paths first, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tq-3-w2-<n>.log 2>&1"`
  The lock is shared with other lanes: wait for it, never bypass it. A failing `assert` on a happy-dom element has OOM-killed VS Code: keep assertions on strings and counts, not on elements.

## Stop and ask (in your report, and stop that part) when
A file outside Files owned must change; a name or any visible words not given here are needed; Skeleton's group markup lacks an accessible name.

## Done means
Green, with counts and log paths: your two new test files; `src/lib/client/components/inputs`; `src/lib/client/components/sessionForms`; `src/lib/shared/conformance`.

## Report (final message, under 250 words)
Changed files; the grouping rule as built; the group's accessible name as observed (the markup); tests run with counts and log paths; assumptions; noticed and not done; any rule you broke.
