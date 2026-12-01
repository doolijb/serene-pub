# BRIEF walk4-fix2-w2 — session settings: a dependent row appears at once; controls stay usable while saving — 2026-11-18

Worker for lane `walk4-fix2` (supervisor reads your report). Repo: `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` at all, no SDK edits, and no `npm run build`.)

## Part A — a dependent row appears at once (item 2)

**Cause.** `src/lib/server/sessions/settingsForm.ts` `genreGroup` (~line 292–293) does `if (!isVisible(s.decl, shown)) continue`, so a genre field whose `showIf` is unmet is not sent. "Auto-advance runs" (`autoAdvanceRuns`, `showIf: { field: "autoAdvance", equals: true }`) therefore cannot appear on the client until the switch's save round-trips. (Hiding at once already works: `drawnFields` in `src/lib/client/components/sessionForms/sessionSettingsForm.ts` evaluates `isVisible` from `@serene-pub/sdk` over the pending values.)

**Lead's ruling (build exactly this):**
1. The server sends such a row, marked. The mark is an optional field on `Sockets.Sessions.SettingsForm.Field` (`src/lib/shared/sockets/types.ts` ~line 5974–6006): name it **`showIfUnmet?: true`**, doc comment: the field's declared `showIf` is not met by the values as stored; the client draws it only while the values as drawn meet it; a write to it is refused. (The supervisor records the name in NOMENCLATURE; you don't touch NOMENCLATURE.md.)
2. Order in the server loop: the reach/role check (`if (!viewer.isAdmin && !ownerVisible) continue`) runs **before** the `showIf` test, so a row hidden for any other reason (reach, plumbing) is still never sent — members see only what they saw before. Only a `showIf` miss becomes `showIfUnmet: true` instead of `continue`.
3. A `showIfUnmet` row is **never registered in `located`** (no write closure, no `check`), and nothing else derived from `located` changes (e.g. `narratorLine` checks `located.has(...)`; it must behave exactly as before).
4. `updateSetting` refuses a write to it through the **existing** refusal path and wording: today a write to an address not in `located` and not shown-read-only falls through to `"That is not a setting this session offers you here. Nothing was saved."` Make sure a `showIfUnmet` row takes that path (the `shown && !shown.editable` branch must not catch it with a different sentence). No new copy.
5. Client: one shared pure evaluator — `isVisible` from `@serene-pub/sdk`, already used by both. Do not write a second one. `drawnFields` decides with the declaration when it has one (`isVisible(decl, values)` over the values as drawn, pending included); with no declaration it falls back to the server's mark (`!f.showIfUnmet`). Every place the client draws a genre field must follow this: check `splitSpeechFields` / `SpeechSettingsBlock` (the Read aloud block takes genre fields out of the genre group before `drawnFields` runs) so a `showIfUnmet` speech row is not drawn there either. State what you did.
6. Server consumers of the form other than the client: `src/lib/server/sessions/stepSettings.ts` (`formFields`, pipeline fields only) and `src/lib/server/sockets/pipelines.ts` ~390 (pipeline fields only). Confirm by reading that a genre `showIfUnmet` row cannot change their output; report.

**Race to report, not fix:** a click on the newly shown row while the switch's write is still in flight may reach the server before the switch is stored and be refused (the row then shows its refusal and returns to stored). Say in your report whether socket handlers for `sessions:updateSetting` are serialised per socket (read `src/lib/server/sockets/sessionSettings.ts`); do not add serialisation.

**Tests (each must fail on today's code where it is new behaviour):**
- Server form builder (`src/lib/server/sessions/settingsForm.int.test.ts`, the describe "Auto-advance is a switch, and Story's extent shows only while it is on" ~line 2016): with the switch off, `runs` is present with `showIfUnmet: true` (rewrite the existing `toBeUndefined()` expectations for the off case to this rule — say which you rewrote); with it on, no `showIfUnmet`. A Chat session still has no extent field at all (not declared). Add: a member (owner, non-admin) never receives an admin-reach row marked `showIfUnmet` (a row hidden by reach stays absent) — use whatever existing fixture shows an admin-reach genre field if there is one; if none exists, say so instead of inventing a genre.
- The refusal: `updateSetting` on `autoAdvanceRuns` while the switch is stored off throws `SettingRefusal` with exactly the existing sentence, and stores nothing.
- Client evaluator (`src/lib/client/components/sessionForms/sessionSettingsForm.test.ts`): `drawnFields` shows a `showIfUnmet` row when pending values meet its decl's `showIf`; hides it when they don't; with no decl, follows `showIfUnmet`.
- Dom (`sessionSettingsForm.dom.test.ts`, describe "a switch and the row that depends on it" ~line 585): the form with the switch off now carries the runs row marked `showIfUnmet: true` (update `formWith(false)` to the new wire shape); add "the click shows the dependent row at once, before any reply" (switch off → click → runs row present, no reply dispatched). Keep the existing four tests passing (adjust only the fixture shape).
- Grep for other tests asserting the extent is absent while off (`grep -rn "autoAdvanceRuns" src --include=*.test.ts`), e.g. `src/lib/server/sockets/sessions.sendChannel.int.test.ts`, `src/lib/server/sessions/genreFieldDefaults.int.test.ts`; update only what the new rule changes and say so.

## Part B — controls stay usable while saving (item 7)

**Rule (from walk4-fix item 11, applied to every control of the settings form):** a control stays usable while a save is in flight; the last change per field wins (only the latest request id settles a field: `isLatestWrite` in `SessionSettingsForm.svelte`'s `write`); a refusal returns that field to its stored value (the `pending` entry is dropped, so the drawn value goes back to the stored one).

**Cause.** `SessionSettingField.svelte` puts `disabled={busy}` on the enum `Select`, number, string, text, list fieldset, list textarea, `SchemaForm`, and the **Reset** button (~lines 154, 172, 185, 198, 205, 244, 256, 283); `SessionRoutineRow.svelte` disables the mode buttons (~126, 150) and returns early from the click while busy (~58); `SpeechSettingsBlock.svelte` disables its controls (~152, 191, 219, 269, 321). The switch was already fixed (walk4-fix).

**Change.** Remove the busy-disable from every control that can follow the rule safely, and the early return in `SessionRoutineRow`. For each control type, check that a refusal really returns the DOM control to the stored value: an uncontrolled `value={…}` input only resets when the expression's value changes, which it does because the pending value stood in for the stored one while the write was in flight — verify per type, don't assume. `SchemaForm` with `bind:values={schemaValues}` and the `PromptWordingDialog`'s `canPick` (`SessionSettingsForm.svelte` ~270) need a careful look: if a type cannot follow the rule safely (a push from the server would clobber typing, a refusal would leave the DOM showing the refused value, a bound object would be written twice), **leave that type disabled while busy and report which and why**. Keep `busy` as a prop if something still reads it (an `aria-busy` is fine; no new visible copy). Read-only fields stay as they are (§6.17: a read-only value is text and its reason, never a disabled control).

**Tests.** Dom: for at least the enum and the number control (and the routine mode buttons), while a write is in flight the control is not disabled; a second change sends a second write; replies out of order settle on the last; a refusal returns the control's drawn value to the stored one. Extend `sessionSettingsForm.dom.test.ts` (or the routine row's own dom test if one exists) following the existing helpers (`writes()`, `client.dispatch`, `settle`).

## Files owned
- `src/lib/server/sessions/settingsForm.ts`
- `src/lib/shared/sockets/types.ts` — only the `SettingsForm.Field` interface addition
- `src/lib/client/components/sessionForms/sessionSettingsForm.ts`, `SessionSettingsForm.svelte`, `SessionSettingField.svelte`, `SessionRoutineRow.svelte`, `SpeechSettingsBlock.svelte`, `speechSettingsBlock.ts`
- tests: `src/lib/server/sessions/settingsForm.int.test.ts`, `src/lib/client/components/sessionForms/sessionSettingsForm.test.ts`, `sessionSettingsForm.dom.test.ts`, and any existing test the new rule changes (name it), plus a routine-row / speech-block dom test if needed.

Anything else must change → stop that part and report.

## Rules quoted for you
- Exact-string edits only (the Edit tool). **Never `sed -i`, never a Python or scripted rewrite of a file** (a worker did this last lane; it is a rule break even when the tests pass), never `prettier --write`, never pipe prettier output into a file.
- Never `git checkout` / `restore` / `stash`. Never `kill -9`. Stay out of `src/lib/server/db/`. No migration.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Views never toast; a refusal is said under the field (existing). No new user-visible name, setting or copy.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now").
- `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`. Untrack reads of state an effect-called method writes.
- `socket.off(event)` with no handler removes every listener app-wide; always pass the handler.
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- It is a session, never a chat.
- An int test that opens a DB inside an `it` needs a 60 s timeout under load.
- ⚠ A failing `assert` on a happy-dom element has OOM-killed VS Code: assert on booleans/strings/counts, never an element in a diff.
- Tests only under the shared lock, from the app root, always with at least one path, never piped into `head`:
  `cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-fix2-w2-<n>.log 2>&1"` then read the log.
- Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`

## Done means
`tsc` 0. Green under the lock: `src/lib/client/components/sessionForms`, `src/lib/server/sessions/settingsForm.int.test.ts`, `src/lib/server/sessions/autoAdvance.int.test.ts`, `src/lib/server/sessions/sessionSettings*.int.test.ts`, `src/lib/server/sessions/stepSettings.int.test.ts`, every other test you touched. Report: per part cause/change/test (and which new tests failed before), the control types left disabled and why, the race answer, files changed, any rule you broke.
