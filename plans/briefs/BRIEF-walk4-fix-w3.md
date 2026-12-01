# BRIEF walk4-fix-w3 — Auto-advance moves together (walk 4 item 11) + two tests to the new date-field rule — 2026-11-18

Worker of supervisor lane `walk4-fix`. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs no `sdk:build` and no `npm run build` at all.)

## Goal
Part A — item 11 of `plans/REPORT-walk-4-2026-11-18.md` §D: "Auto-advance: on/off control; Auto-advance runs shows only while on. Label and row update 0.2–2.7 s after the click; quick clicks leave them out of step until they catch up." Rule (from the lane brief): **the control shows the pending value at once, the dependent row follows the same value, and a refused or failed save returns both to the stored value (the domain context toasts, never the view). Quick clicks settle on the last click.**

Part B — the shared date field now draws Hour and Minute only while a month is chosen (walk item 8, done by another worker in `StoryDateField.svelte`; "Hour (and Minute) are absent while 'No month' is chosen, as Day already is"). Two dom tests still encode the old behaviour and fail; bring their *setup* to the new rule without weakening what they assert.

## Files owned (the only files you may edit)
- `src/lib/client/components/sessionForms/SessionSettingsForm.svelte`, `src/lib/client/components/sessionForms/SessionSettingField.svelte`
- `src/lib/client/components/sessionForms/sessionSettingsForm.ts` (pure helpers already live there) and a test beside it (`sessionSettingsForm.test.ts`, create or extend), `src/lib/client/components/sessionForms/sessionSettingsForm.dom.test.ts`
- Part B only: `src/lib/client/lorebooks/navigator/linePicker.dom.test.svelte.ts` (tests "a point row sets the draft date and keeps hour and minute" and "arrows snap to points…"), `src/lib/client/components/sessionForms/sessionLorebookReadingTimeline.dom.test.svelte.ts` (~line 140).

## Out of scope (never built here)
Another lane edits `src/lib/server/db/` — never touch it. No server edits, no SDK edits, no change to socket types. No new setting, flag, event, socket field or user-visible name; **no new copy**. Never edit `StoryDateField.svelte` or any non-test navigator file.

## Rules quoted
- "Absent, never disabled." "Views never toast." "Sockets: one domain context per event family … is the only listener, and the only place that toasts; views register listeners for local state and never call `toaster`." The form's own rule (its header comment): "Every control applies at once (`sessions:updateSetting`), settled on its own reply by request id; a refusal is said under the field, never a toast." Keep saying a refusal under the field; add no toast.
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "It is a session, never a chat."
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." "Untrack reads in effect-called store methods." "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- The form is "drawn as it arrives, never declared twice": never build a `Field` on the client.
- Exact-string edits only (the Edit tool). Never `sed -i`, never a scripted rewrite (no python/node rewriting files), never `prettier --write`; never pipe prettier output into a file. Never `git checkout` / `restore` / `stash`. Never `kill -9`.

## Part A — what the supervisor found (verify)
- `SessionSettingsForm.svelte` `write()` sends `sessions:updateSetting` with a request id and, on its reply, replaces `form` with `reply.form`. The standing `sessions:settingsForm` interest also replaces `form` on every push. With quick clicks, an earlier reply (or push) can land after a later click and redraw the older state. Nothing shows the clicked value until a reply lands.
- `SessionSettingField.svelte`'s boolean control is `checked={field.value === true}` with `disabled={busy}` and the "On"/"Off" words read `field.value`, so the words wait for the server and clicks while busy are dropped.
- The dependent row (**Auto-advance runs**, key `autoAdvanceRuns`, declared with `showIf: { field: 'autoAdvance', equals: true }`) is decided by the **server**: `src/lib/server/sessions/settingsForm.ts` ~292 leaves a field whose `showIf` is not met out of the form ("so it cannot be written while hidden"). The client therefore never holds the row's `Field` while Auto-advance is stored off.

## Part A — build
1. A pending value per field id (a `SvelteMap`), set on the click and drawn at once: the field is drawn with the pending value in place of `field.value` (the words "On"/"Off" follow it). Put the overlay and the "is this reply the latest for its field" decision in pure helpers in `sessionSettingsForm.ts`, unit-tested.
2. Last click wins: remember the latest request id per field; a reply that is not the latest for its field never redraws the form and never clears the pending value; the latest reply settles it — success: clear the pending value, take `reply.form`; refusal or failure: clear the pending value (the stored value shows again) and say the refusal under the field as today. A `sessions:settingsForm` push while a field is pending keeps that field's pending value drawn.
3. The boolean is not disabled while its write is in flight (so quick clicks register). Leave other controls' `busy` handling as it is unless the same defect applies — report, don't widen.
4. The dependent row: **hide** at once when the pending value fails a row's `showIf` (the decl is available on the client through the `genreFieldDecls` prop — `EditSessionForm` passes `modeFieldDecls`; check it carries `autoAdvanceRuns` with `showIf`; the SDK's pure `isVisible(decl, values)` from `@serene-pub/sdk` is what the server uses — use it if it imports cleanly in client code, else a tiny pure equivalent in `sessionSettingsForm.ts`). **Showing** a row that the server left out of the form cannot follow the click without the server sending hidden rows — that needs a socket-shape change, which is out of scope: do not build it; say in your report exactly what the server would have to send (supervisor raises it as a ★).
5. Tests: unit tests for the helpers (overlay; stale reply ignored; latest refusal reverts); extend `sessionSettingsForm.dom.test.ts` if it can drive a boolean field and its replies (click on → "On" at once; two quick clicks with replies arriving out of order → settles on the last click; refusal → back to stored and the refusal is under the field).

## Part B — build
Run the two files first and read the failures. Give the tests' setup a month wherever they type or expect an Hour (or Minute), so they assert what they asserted before under the new rule. Do not delete assertions. If a test's point is exactly "Hour is drawn with No month", rewrite that one expectation to the new rule (Hour absent with No month) and say so.

## Stop and ask (in your report; stop that part) when
A new name, setting, flag, event, socket field or copy is needed; a file outside **Files owned** must change; an item has two reasonable readings.

## Tests — Done means
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report the count; list errors in files you didn't touch). Vitest **only** under the shared lock, one run at a time, always with paths, never piped into `head`:

```
cd /home/jody/github/serene-pub && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk4-fix-w3-<n>.log 2>&1"
```
Green required: every file you touch or add; `src/lib/client/components/sessionForms/` (whole folder); `src/lib/client/lorebooks/navigator/`; `src/lib/server/sockets/autoAdvanceManual.int.test.ts`; `src/lib/server/sessions/autoAdvance.int.test.ts`. `npx prettier --check` each file you edited (report whether it was clean before your edit if it warns).

## Report (your final message)
Part A: causes (file:line), what changed, tests added (did they fail before?), and the exact server change a "show at once" would need. Part B: what each test needed. Then tests with pass/fail counts and log paths; tsc count; **Noticed, not done**; any rule you broke. Under 500 words.
