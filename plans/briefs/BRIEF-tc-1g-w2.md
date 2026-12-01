# BRIEF tc-1g-w2 — the owner's turn controls, client half and the Turn line — 2026-11-19

Worker of lane tc-1g (supervisor reads `plans/briefs/BRIEF-tc-1g.md`; you do not need it). App repo `/home/jody/github/serene-pub`, SDK `/home/jody/github/serene-pub-sdk`. Return your full report in your final message (you cannot save report files in `plans/`). Worker 1 is editing the server half at the same time (`src/lib/server/**`); never edit its files.

- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'.

## Editing rules (each has cost hours here)
- **Edit tool only.** No `sed -i`, no `cat >>` / shell redirects into repo files, no python or scripted rewrites, no `prettier --write`, no rewriting a whole existing file. New test files may be created with Write.
- No git command that changes the index or working tree in either repo (no add, checkout, restore, stash, commit). Both trees hold much uncommitted work from other lanes: leave it.
- Tests only under the shared lock, paths first, never `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1g-w2-<n>.log 2>&1"`
  Never pipe vitest into `head`. SDK: after editing SDK components run, from the **app root**, under the same lock and only if `pgrep -af "vite dev|node build/index.js"` shows no serene-pub server: `npm run sdk:build` then `npm run sdk:test` (four standing failures are known; list any other). Heavy SDK DOM tests: always inside that capped scope. No `npm run build`.
- Never `kill -9`. No migration, no new setting, no new event or socket event.
- Comments state the rule, never history: no "no longer", "used to", "previously", "now". It is a **session**, never a chat. No raw id ever reaches a person. Views never toast. Absent, never disabled (a control a person cannot use is not drawn, not greyed). Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` / `new Map()` is not reactive — `SvelteSet` / `SvelteMap`. `socket.off(event)` always with its handler.
- A new name (prop, widget part, exported function): list it in your report; the supervisor records it in NOMENCLATURE §25. Do not edit NOMENCLATURE, docs or STYLE-GUIDE.
- Anything you find that is not in this brief: **Noticed, not done** in the report. If something below cannot be built as written, stop that item and say exactly why; never reinterpret.

## Already in place
`src/lib/shared/sockets/types.ts` (supervisor): `SettingsForm.Address` gains `| { kind: "turnOrderOption" }`; `SettingsForm.Field` gains `group?: string` (the declared `FieldDecl.group`); `Sessions.TurnOrder.Push` gains `standstill?: "no-turn-order" | "no-auto-advance" | "no-extent" | null` — **absent** (every ordinary push) = keep the last value; **present** (`null` or a value; only on the frame the server sends the session's owner) = replace it; `SessionAdmin.PresetEditor.Setting` gains `showIf?: { field: string; equals: unknown }`. SDK `sdk/src/sessionDossier.ts`: `turn.standstill?: 'no-turn-order' | 'no-auto-advance' | 'no-extent'` (dist already built). The server (worker 1) will send: a `turnOrderOption` field (control `enum`, members `{ key, label }`, label **Turn order**, in the genre group, `group` = "Turns" in core genres, just before Auto-advance, only when the session has two or more options); `group` on every genre field that declares one; the standstill only to the owner; `showIf` on preset-editor settings and Auto-advance in the new shape (boolean + extent).

## Files you own
- `src/lib/client/components/sessionForms/SessionSettingsForm.svelte`, `SessionSettingField.svelte`, `sessionSettingsForm.ts`, `sessionSettingsForm.test.ts`, `sessionSettingsForm.dom.test.ts`
- `src/lib/client/components/sessionForms/EditSessionForm.svelte` — only the comment above `<PipelineCards` (~3591)
- `src/lib/client/components/sessionForms/PipelineCards.svelte` — only the not-offered fallback (~110)
- `src/lib/client/components/sessionPage/turnFlow.svelte.ts` (the `sessions:turnOrder` handler ~456, its reset), `src/lib/client/components/sessionPage/sessionPageProjections.ts` (`turn:` ~1320), `src/routes/document-view/sessions/[id]/+page.svelte` (its `handleTurnOrder` ~303 and where it says who is next)
- SDK: `core-catalog/components/shared/messages/TurnLine.svelte` (~418–430), `NextCharacterBlock.svelte`, the default widget stylesheet rule for a new part if one is needed (find where `turn-line.skip` / `messages.turn-line-skip` is styled), and the SDK test that covers the Turn line sentences (`sdk-tests/coreTurnOrder.test.ts` ~246 and/or `sdk-tests/coreConversationComponent.test.ts`)
- `src/lib/client/admin/sections/session-presets/IdPage.svelte` (settings section; ~414–470, ~985–991, ~1518–1525 — re-check), `presetsAdmin.ts` / `presetsAdmin.test.ts` if the logic belongs there
- `src/lib/server/sockets/sessions.guestEditSession.int.test.ts` — only if its count assertion is about turn order (tc-1e reported "cards = 0 since tc-1d removed swaps"); read it and leave it if it already passes and pins nothing about turn order.

## Tasks

### 1. Group headings inside the genre's card (SessionSettingsForm.svelte, sessionSettingsForm.ts)
Fields carry `group`. In the genre group, draw the front fields that have no `group` first, as today; then each group in order of first appearance, under its name as a **14px medium section heading** (`text-sm font-medium`, an `h4`, STYLE-GUIDE §3.3: "A section inside a card is a 14px medium Sans heading. A field label is 12px quiet. That is three levels"). The Advanced fold (`splitAdvanced`) stays one fold, last, as today. Keep `drawnFields` (showIf) applied before grouping, so a hidden extent never leaves an empty heading: a heading whose fields are all hidden is not drawn. Put the grouping in a pure function in `sessionSettingsForm.ts` (e.g. `groupedFields`) with a unit test. Pipeline and routine groups are untouched. No group name is invented.

### 2. The Turn order control (client)
It is an ordinary `enum` field with address kind `turnOrderOption`; make sure `SessionSettingField` draws it like any enum, writes through `sessions:updateSetting` with its address, offers Reset/the provenance line the way enums do, and that nothing that switches on `address.kind` (drawnFields, `fieldDomId`, isPromptRow, speech split, keys) mishandles the new kind. It is not gated by Show advanced controls (the form is not). Dom test: with a form holding the field, it draws under the "Turns" heading before Auto-advance, choosing an option emits `sessions:updateSetting` with `{ kind: "turnOrderOption" }`; with no such field nothing turn-order is drawn.

### 3. PipelineCards and its mount (item 5)
- `EditSessionForm.svelte` ~3591: the comment says the turn order's strategy is first among the swap pickers; that is false. State what the cards are: every node the session's pipelines expose to it, as a swap picker (no turn-order claim). Do not change `PipelineCards`' gate or remove it.
- `PipelineCards.svelte` ~110: the stored choice that is not offered shows `A step that is no longer offered`, never `${s} (no longer offered)` or any id.

### 4. The Turn line says why nothing starts (item 7, client + SDK)
Sentences (build as written; the last two are provisional):
- `no-turn-order`: `This genre sets no turn order. Pick who speaks, or press Continue.`
- `no-auto-advance`: `This genre sets no Auto-advance, so nothing starts by itself. Press Continue.`
- `no-extent`: `Auto-advance is on, but this genre does not say how far it runs, so nothing starts by itself. Press Continue.`
Placement (correction, quoted: "with no head (no turn order) it replaces the waiting sentence; with a head (the two Auto-advance cases) it is a second, muted sentence after the existing one"):
- `no-turn-order` replaces the text of the waiting branch (`Waiting for a message — or pick who speaks next`) when that branch draws; the Pick button stays. It draws nothing when a head is drawn.
- `no-auto-advance` / `no-extent` draw as a second, muted `<p>` after the head line when a head is drawn (after the `turn-line-skip` line if any, before `turn-line-after`), with a widget part named in the existing pattern (e.g. `messages.turn-line-standstill turn-line.standstill`) and the default stylesheet giving it the muted look `turn-line.skip` has. They draw nothing extra without a head.
- The component keeps **no owner check of its own**: the server sends the value only to the owner; the page passes it through.
Plumbing: `NextCharacterBlock` takes a new optional prop (`standstill`); `TurnLine.svelte` passes `dossier.turn.standstill`. App: `turnFlow.svelte.ts` keeps a `standstill` state — set it when the push has the property (`"standstill" in msg`: value, or cleared on `null`), keep it when absent, clear it on the session switch/reset with the order — and exposes it; `sessionPageProjections.ts` adds `...(standstill ? { standstill } : {})` to `turn`. The document view's `handleTurnOrder` carries the property the same way; if that page draws a who-is-next / waiting sentence, draw the same sentence there by the same placement rule; if it draws none, carry it only and say so.
Tests: an SDK test drawing each sentence in its case and the plain case unchanged; an app test (projection or handler) that an absent property keeps the last value and `null` clears it.

### 5. Preset editor, client half (item 8)
- `IdPage.svelte` honours `showIf` the same way the session form does: the row is drawn only while the values as drawn (this preset's draft value, else the genre's, else the declared default) meet the declaration, through the SDK's `isVisible` (`import { isVisible } from "@serene-pub/sdk"`, the same rule `drawnFields` uses); do not write a second rule. Hidden rows keep whatever the draft holds.
- Auto-advance shows as the server sends it (a boolean switch and the extent); remove any client mapping or raw display of the old strings `off` / `next` / `round` if there is one.
- Save sends the settings map as today; the server keeps an unchanged old-shape Auto-advance byte-identical (worker 1). Do not add a turn-order control here.
- Test (dom or pure): the extent row is hidden when the switch is off and shown when on.

## Run, under the lock
`src/lib/client/components/sessionForms`, `src/lib/client/components/sessionPage` (the files you touched and their tests), `src/lib/client/admin/sections/session-presets`, `src/lib/shared/conformance`; `sdk:build` + `sdk:test` after the SDK edits; `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` and `npm run check` (both under the lock; report errors in your files; errors in `src/lib/server/**` are worker 1's).

## Report (final message)
Changed files (both repos); per task what you built; every new name (props, parts, functions); test files, counts and log paths; `sdk:test` result; assumptions; Noticed, not done; any rule you broke.
