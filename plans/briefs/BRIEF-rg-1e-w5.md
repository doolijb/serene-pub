# BRIEF rg-1e-w5 — the admin preset page: routine groups in "What this preset runs" — 2026-11-20

Worker of lane rg-1e (supervisor checks your diff). App repo `/home/jody/github/serene-pub` only. Client only. No SDK change, no migration, no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

## Goal
On **Admin › Presets › one preset** (`IdPage.svelte`), the Routines of "What this preset runs" show each effective **routine group** as one block holding its routines. An administrator editing a preset (not a shipped one) can change a routine group's cadence options, **Allow stacking**, run limit (system clock only) and **Run its routines**, reorder the routines inside it, and place a routine into a routine group or take it out. Everything stays a draft behind the page's Save, sent whole. With no routine group anywhere, the page draws **exactly as today**.

## The wire (built; read `src/lib/shared/sockets/types.ts` ~4344–4566)
- `PresetRegistrations` (the draft `changes`) has `groups?` (the preset's own declarations `{ key, cadence: { id, options }, label?, when?, allowStacking?, caps?, run? }`) and `changeGroups?` (`{ key, cadence?, …the same fields }`, changes to a routine group the genre declares); `register` / `change` entries may carry `group` (the routine group's key).
- `PresetEditor.Response.groups` (effective, with `origin` "genre" | "preset" | …) and `defaultGroups` (the genre's alone); `PresetEditor.Registration.group`.
- The server (`sessionPresets:update`) writes the preset's routine groups only when the saved `registrations` object has a `groups` or `changeGroups` property; with one, it replaces them whole. It refuses at the door in a sentence (said in the page's existing error list).

## Files owned (edit only these)
- `src/lib/client/admin/sections/session-presets/presetChanges.ts`
- `src/lib/client/admin/sections/session-presets/presetChanges.test.ts` (additions)
- `src/lib/client/admin/sections/session-presets/IdPage.svelte`

Readable: SDK `effectiveRoutineGroups` (`@serene-pub/sdk`; it is pure and already importable in the client as `effectiveRegistrations` is in `presetChanges.ts`), `src/lib/client/components/sessionForms/SessionRoutineGroupRow.svelte` (the session form's routine group row — match its words and its radios for Run its routines), `$lib/shared/routines/cadenceWords`, `STYLE-GUIDE.md` §6.11 (admin pages), §6.14 (unsaved changes), §9, §10.

## Rules you must follow (quoted)
- Owner RGN2 (2026-11-20), "All three as built": a preset's group with a genre's key replaces it whole (to alter one setting a preset uses a change); a preset may change a group's cadence, limits and order; a placed routine keeps its id; **a group cannot be removed by a preset**, its routines can be switched off. → no "remove routine group" control for the genre's routine groups.
- Brief item 1: "Inside a declared group a routine offers no stacking and no limits." Its own mode, condition and Drop stay.
- RGN4: the run limit (Idle cron timeout, Most cron runs in a row) only for a routine group on the system clock (`catalogue.cadences` entry `clock === "system"`).
- RGN5: "two routines that both change state belong in a group that runs one after another" — the Side by side description says so (copy the server's sentence, below).
- Not built here: declaring a new routine group from this page (no one asked; list it under Noticed). Shipped presets stay read-only (`readonly`): the block shows its values in words, no controls.
- STYLE-GUIDE §10: labels are nouns, help is one sentence, sentence case. Never the bare word *group* in anything a person reads (retired word) — *routine group*.
- Absent, never disabled. Views never toast. Touch targets as the page's existing controls. `$state(new Set())` / `new Map()` are not reactive on mutation (`SvelteSet` / `SvelteMap`).
- Changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). No git command that changes the index or working tree.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" as history). No other product's name. It is a session, never a chat.

## What to build
1. **`presetChanges.ts`** (pure, unit-tested):
   - `tidy` keeps non-empty `groups` and `changeGroups`. `forSave` always sends both keys (`groups: […]`, `changeGroups: […]`, empty arrays included), so a save states the preset's routine groups whole.
   - `ChangeField` adds `"group"`; `placeInGroup(changes, key, groupKey | undefined)` sets or clears it through `setField`.
   - `effectiveGroupsOf(defaultGroups, changes)` → the SDK's `effectiveRoutineGroups(defaultGroups, changes)` with each marked `standing`: `"genre"` (untouched), `"changed"` (a genre routine group this preset changes or declares again), `"preset"` (declared here only).
   - `setGroupField(changes, key, field: "allowStacking" | "caps" | "run", value | undefined)`: on the preset's own `groups` entry when it has one, else on a `changeGroups` entry for that key (created, and removed when it says nothing besides `key`).
   - `setGroupCadenceOptions(changes, effectiveGroup, options)`: own declaration → its `cadence.options`; else a `changeGroups` entry with `cadence: { id: <the group's cadence id>, options }`.
   - `orderMembers(changes, keysInOrder)`: each routine's `order` set to `10 × its index` through `setField`.
2. **`IdPage.svelte`**, Routines of "What this preset runs":
   - Read `editor.defaultGroups`; derive effective routine groups from the draft with `effectiveGroupsOf`. A routine whose effective `group` names an effective routine group is drawn inside that group's block (members in `order`, then key), at the first member's position; other routines as today.
   - **The block** (bordered, `rounded-base border border-surface-200-800 p-3`, `data-routine-group={key}`): its label (or key), the line _These routines come due together and count as one._, _When it runs: ‹cadenceWords›_, a standing chip with the page's `STANDING` words; unless `readonly`: the cadence's options (as a routine's are drawn), **Allow stacking**, the two limits only on the system clock (labels as a routine's: _Idle cron timeout (minutes)_, _Most cron runs in a row_), and **Run its routines** as two radios: _One after another_ — "Each routine finishes, or waits for review, before the next one starts."; _Side by side_ — "All start at once, which is faster only where the model server takes more than one call at a time; what they write lands in the listed order, but two routines that both change state belong one after another."
   - **A routine inside a block**: its existing row, minus Allow stacking, the limits and its cadence options; plus **Move up** / **Move down** buttons (only where there is a neighbour; accessible names _Move ‹pipeline name› up_ / _down_) calling `orderMembers`.
   - **Placing**: where at least one effective routine group exists, each routine row (inside a block or not) has a **Routine group** `Select` — _None_, then each routine group's label — calling `placeInGroup`. Where none exists, nothing is added to the rows.
   - Read-only (shipped): the block's values in words (Allow stacking, the limits, One after another / Side by side), no controls.

## Tests
- `presetChanges.test.ts`: `tidy` / `forSave` keep and send groups; `placeInGroup`; `effectiveGroupsOf` standing; `setGroupField` on an own declaration vs a genre routine group (and the change entry removed when empty); `setGroupCadenceOptions` both ways; `orderMembers`.
- A dom test only if `IdPage.svelte` mounts with the pattern of `registrationPicker.dom.test.ts` / `presetVariableLayouts.dom.test.svelte.ts` at reasonable cost; if not, say so in the report — do not build heavy scaffolding.
Run (paths first, never `-u`, never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/admin/sections/session-presets --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1e-w5-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (paste its output). It does not check `.svelte`; also run `npx svelte-check --threshold error --workspace . 2>&1 | grep -A3 "session-presets/IdPage"` under the same `flock … systemd-run …` wrapper writing to a log, and report what it says about `IdPage.svelte` only.

## Stop and ask (in your report, stop that part) when
A sentence a person reads not given here is needed (propose it, ★); a file outside Files owned must change; the page cannot keep "exactly as today" with no routine group.

## Report (return as your final message)
Changed files; tests run with counts and log paths; tsc / svelte-check output for your files; every label and sentence a person reads that you added (★); any rule you broke; Noticed, not done.
