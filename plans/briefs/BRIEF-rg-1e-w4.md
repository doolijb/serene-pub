# BRIEF rg-1e-w4 — the session's settings, drawn: the routine group row and Keep running — 2026-11-20

Worker of lane rg-1e (supervisor checks your diff). App repo `/home/jody/github/serene-pub` only. Client only. No SDK change, no migration, no build.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no `sdk:build`.)

## Goal
`SessionSettingsForm` draws what the server now sends in the Routines group: a **declared routine group** as one row holding its routines, and **Keep running while nobody is playing** when it is sent. A routine in no group (a group of one) is drawn **exactly as today**.

## The wire you draw (already built, `src/lib/shared/sockets/types.ts`, `Sockets.Sessions.SettingsForm`, read it ~5965–6085)
- `Group.routineGroups?: RoutineGroup[]` — `{ key, label, cadence: { id, name, options }, run: "sequential" | "parallel", fields: Field[] }`; its `fields` have `address: { kind: "routineGroup", groupKey, field }` with `field` one of `cadence` (When it runs, the owner's), `cadence.<option>`, `allowStacking`, `idleTimeoutMinutes`, `maxRunsInRow`, `run` (Run its routines) — all but `cadence` are sent to administrators only.
- `Routine.group?: string` — the routine runs in that declared routine group and carries its **mode field only**. A routine whose `group` names no entry of `routineGroups` (every routine of that group is Off) is drawn as a plain routine row.
- The Routines `Group.fields` may hold `{ kind: "idleRun", field: "on" }` (boolean, "Keep running while nobody is playing") and `{ kind: "idleRun", field: "minutes" }` (integer, "For at most (minutes)"); absent when the session has no routine on the real clock.
- Labels and descriptions come from the server; draw them, never rewrite them.

## Files owned (edit only these)
- `src/lib/client/components/sessionForms/SessionSettingsForm.svelte`
- `src/lib/client/components/sessionForms/SessionRoutineRow.svelte`
- new `src/lib/client/components/sessionForms/SessionRoutineGroupRow.svelte`
- `src/lib/client/components/sessionForms/sessionSettingsForm.ts`
- `src/lib/client/components/sessionForms/sessionSettingsForm.test.ts` (additions)
- new `src/lib/client/components/sessionForms/sessionRoutineGroups.dom.test.ts`

Readable: `sessionSettingsForm.dom.test.ts` (its socket fake and fixtures — copy them), `SessionSettingField.svelte`, `$lib/shared/routines/cadenceWords`, `STYLE-GUIDE.md` §6.5 (segmented control), §6.17 (pipeline settings, the paragraph "The session's derived settings"), §9 (a11y), §10 (writing).

## Rules you must follow (quoted)
- Brief item 1: "Where a session's routines are listed, a declared group shows as one row (new `SessionRoutineGroupRow.svelte`) holding its routines; the group row carries what belongs to the group — cadence, **Allow stacking**, the run limit …, and **Run its routines** … Each routine keeps its own On/Off … mode … Inside a declared group a routine offers no stacking and no limits. **A group of one (an ungrouped routine) renders exactly as today** — pinned by an unchanged dom test." → `sessionSettingsForm.dom.test.ts` must pass **unchanged** (do not edit it).
- STYLE-GUIDE §6.17: "A routine is one inset row: its name 14px medium, its purpose 13px muted, _When it runs: …_ 12px muted (the member's words, never _cadence_ or _cron_), a status line only when it says something (_Waiting to run_, _Paused: …_), and its mode as a segmented control (§6.5) … An administrator's extra fields fold under one `<details>` summarised _Cadence · ‹name› · N settings_. … a refusal is one `role="alert"` line under the field, never a toast." "Nesting stops there: a fourth level is a card boundary, never a smaller font (§3.3)."
- STYLE-GUIDE §10: "Labels are nouns, hints are sentences"; "Help is one sentence."; sentence case. NOMENCLATURE: never the bare word *group* in anything a person reads (retired, §23) — say *routine group*, or avoid the noun.
- Views never toast. Absent, never disabled (a control not sent is not drawn; never draw a disabled stand-in). Touch targets: `min-h-11 pointer-fine:min-h-0` as the existing rows do. Members never see model plumbing (the server decides; the client never hides a row the server sent, STYLE-GUIDE §6.17 "The client never hides a row the server sent" — the one exception below is the dependent row's show/hide by the drawn value, as Auto-advance's extent does).
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`. `socket.off(event)` always with its handler. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Changes to existing files with the **Edit tool only** (no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`). New files with Write. No git command that changes the index or working tree.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" as history). No other product's name. It is a session, never a chat.

## What to build
1. **`sessionSettingsForm.ts`** (pure helpers, unit-tested):
   - `routineItemsOf(group)` → `Array<{ kind: "routine"; routine } | { kind: "group"; group: RoutineGroup; routines: Routine[] }>`: walks `group.routines` in order; the first routine whose `group` names an entry of `group.routineGroups` emits that group with all its routines in list order; later ones are skipped; a routine whose `group` names no entry is a plain item.
   - `groupCadenceChoiceFieldOf(g)` (the `cadence` field) and `groupAdminFieldsOf(g)` (every other field of the routine group, in the server's order).
   - `keepRunningFieldsOf(group)` → `{ on?: Field; minutes?: Field }`.
2. **`SessionRoutineRow.svelte`**: one optional prop `inGroup?: boolean` (default false). When true it draws no _When it runs_ line (its routine group's row says it). Nothing else changes; with the prop absent the markup is identical to today.
3. **`SessionRoutineGroupRow.svelte`** (new; props: `group: RoutineGroup`, `routines: Routine[]`, `viewer`, `statusOf: (key) => status | undefined`, `busy`, `refusal`, `onwrite`, `drawn: (r: Routine) => Routine`): a `role="group"` container labelled by its heading, drawn as a bordered box (`rounded-base border border-surface-200-800 p-3`, so the routine insets inside it keep their contrast); heading `h4` = `group.label` (14px medium); one 12px muted line _These routines come due together and count as one._ (★); _When it runs: ‹cadenceWords(group.cadence)›_ (+ the jump ceiling words, as the routine row does); one status line when any of its routines' status is `paused` (that sentence, once, warning tone as the routine row); the `cadence` field (owner) via `SessionSettingField`; for an administrator, the other fields under one `<details>` summarised _How they run · ‹group.cadence.name› · N settings_ (★; 1 → "1 setting"); then its routines, each a `SessionRoutineRow` with `inGroup`.
4. **`SessionSettingsForm.svelte`** routines branch: draw `routineItemsOf(g)` — a plain item exactly as today, a group item as `SessionRoutineGroupRow` (pass `drawnRoutine` so a mode just chosen shows at once). After the rows, when `keepRunningFieldsOf(g).on` is present, draw it with the existing `fieldRow`, and the `minutes` field only while the **drawn** `on` value (`withPending`) is true — shown or hidden at once on the click, before any reply. A write to a `routineGroup` or `idleRun` address re-asks `sessions:routines` as a routine's write does (~145).

## Tests
- New `sessionRoutineGroups.dom.test.ts` (copy the socket fake and mount pattern of `sessionSettingsForm.dom.test.ts`; fixtures shaped like the wire above, a two-routine group plus one ungrouped routine):
  1. The routine group draws one row: its label, the together line, _When it runs_, its two routines with their mode tracks; the routines inside draw no _When it runs_ line, no Allow stacking, no limits, no _Cadence_ fold; the ungrouped routine draws as before.
  2. An administrator sees the _How they run_ fold with **Run its routines** (_One after another_ / _Side by side_, each with its description) and **Allow stacking**; an owner sees no fold; the owner's _When it runs_ choice on the routine group shows where it is sent.
  3. Choosing _Side by side_ emits `sessions:updateSetting` with `{ kind: "routineGroup", groupKey, field: "run" }` and `value: "parallel"`; a refusal reply is one `role="alert"` line under the field.
  4. A routine whose `group` names no `routineGroups` entry draws as a plain row.
  5. Keep running: absent when not sent; the switch drawn when sent; the minutes row absent while off and drawn at once after the click (before any reply); a write emits the `idleRun` address.
- `sessionSettingsForm.test.ts`: `routineItemsOf`, `groupAdminFieldsOf`, `keepRunningFieldsOf`.
- `sessionSettingsForm.dom.test.ts`: run it unchanged; it must pass.

Run (paths first, never `-u`, never pipe into `head`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/components/sessionForms --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1e-w4-<n>.log 2>&1"`
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — errors in server files another worker owns (`registrations/*`, `presetEditor.ts`, `sessionAdmin.ts`) may appear while it works; report them, do not touch them. `npm run check` is not yours (the lead runs it).

## Stop and ask (in your report, stop that part) when
A name or a sentence a person reads not given here is needed (propose it, mark ★); a file outside Files owned must change; `sessionSettingsForm.dom.test.ts` would need a change.

## Report (return as your final message)
Changed files; tests run with counts and log paths; tsc output; every label and sentence a person reads that you added (★); any rule you broke; Noticed, not done.
