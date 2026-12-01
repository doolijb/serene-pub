# BRIEF walk5-fix-w3 — Write as popover, the updateSetting race, the Lorebook card, Add prompt — 2026-11-19

**Exact-string edits ONLY: no `sed -i`, no `cat >>`, no Python or other scripted rewrites, no `prettier --write`. Use the Edit tool for every change.**

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane runs NO `sdk:build`, NO `npm run build`, NO SDK edits — `../serene-pub-sdk` is read-only for you — and no migration.)

Also: never `git checkout` / `restore` / `stash`; read-only git only (`git diff`, `git show HEAD:<path>`). Never `kill -9`. Comments state the rule, never history (no "no longer", "used to", "previously", "now" — a ratchet test fails on them). It is a session, never a chat. Views never toast. Inside `db.transaction(async (tx) => …)` use only `tx`. An int test that opens a DB inside an `it` needs a 60 s timeout. No new user-visible words; no new socket event or payload shape.

## Goal

Four defects a browser walk found (app root `/home/jody/github/serene-pub`). For each: find the cause, say whether it is a **regression** of the last two days' uncommitted work or **older** (compare `git diff HEAD -- <file>` with `git show HEAD:<file>`), fix at the cause, add a failing-before test where testable without a browser.

### Item 6 — the Write as popover is opaque
Walk: the composer's persona switch ("Write as" with the seats) opens a popover whose background is transparent: rows paint over the banner and the composer placeholder. The markup is in the SDK (`../serene-pub-sdk/core-catalog/components/shared/messages/SessionComposer.svelte` ~1050–1085, an `sp-popover` whose body is `[data-widget-part~="messages.composer-persona-menu"]`) — **read only**. Its styling is the app's: `src/lib/client/styles/widgets.css` ~1622–1650. The rule there gives radius, min-width and padding but no background or shadow, though its comment calls it "a `card`". The nearest sibling, the composer's More panel `[data-widget-part~="messages.composer-panes"]` (~1684–1693), has `background-color: light-dark(var(--color-surface-100), var(--color-surface-900))` and the shadow. Required: the same surface, border, shadow and z-order as the app's other popovers in that composer — reuse the More panel's declarations (copy the same declarations; check whether the More panel has a border; check z-order comes from `sp-popover`'s portal and say so). Also check the option rows (`composer.persona-option`) have a hover/current treatment readable on that surface; if they have none, report it, don't invent one. Check `git show HEAD:src/lib/client/styles/widgets.css` for whether the background ever existed (regression or older). No test needed for CSS; say how you checked.

### Item 7 — a write to a row never overtakes the write that makes it visible
Walk: in a session's settings, a pick on the Auto-advance extent row about 80 ms after switching Auto-advance on is refused ("That is not a setting this session offers you here. Nothing was saved."); at 353 ms it is kept. Cause: `sessions:updateSetting` handlers (`src/lib/server/sockets/sessionSettings.ts`, `sessionsUpdateSettingHandler`) run concurrently; the second call's `updateSetting` reads the form before the first has stored the switch, and the extent row is `showIfUnmet` there, so it is refused. Required, on the server: `updateSetting` calls **for one session** run one after another in arrival order; no new socket shape. Look first for an existing per-session lane that already orders session writes (grep the server for per-session promise chains; known module-local ones: `withSessionActionsChain` in `src/lib/server/sessions/actionsPush.ts` ~44–68, a chain in `sockets/utils/userPush.ts` ~56) — reuse a general one if it exists and fits; otherwise add a module-local chain in `sessionSettings.ts` following the `withSessionActionsChain` pattern (a `Map<number, Promise<unknown>>`, `prior.catch(() => {}).then(fn)`, deleted when it is the last link). The **whole** handler body (from the import through the reply) runs inside the link, and the link is taken synchronously when the handler is entered. A failure in one link never fails the next.
Int test in `src/lib/server/sessions/settingsForm.int.test.ts` (it has a "the sockets" describe ~953 calling `sessionsUpdateSettingHandler.handler(...)` directly, and an Auto-advance describe ~2015 with `autoAdvance` / `autoAdvanceRuns` helpers): two calls started back to back **without awaiting the first** (switch Auto-advance on, then set the extent row) both land: no `error` on either reply and both values stored. It must fail before the fix (run it once before your change and record the failure).

### Item 15 — the session detail's Lorebook card shows no name
`src/lib/client/components/sessionForms/SessionViewPanel.svelte` ~591–610 draws the card with `lorebookName` = `(session as any)?.lorebook?.name ?? null` (~311), whose comment says `sessions:get` joins no lorebook row. But the server adds `sessionData.lorebookName` to both session payloads for every reader (`src/lib/server/sockets/sessions.shared.ts` ~1012–1030, `withSessionExtras`): the book's name, or `SESSION_NOTES_LABEL` (`$lib/shared/lorebooks/sessionNotes`) when the book has no name — session notes have no name and are never listed as a lorebook (standing rulings). Verify which payload SessionViewPanel receives and that it carries `lorebookName`; then read the name from there (keep the `.lorebook?.name` fallback only if some caller passes that shape) and correct the comment. Say which case the walk saw (a session reading its own notes, or a named book) as far as code tells. Check `shareBookName` (~329) for the same mistake and report it; change it only if it is the same one-line field mistake. Dom test (there is `sessionViewPanel.applied.dom.test.svelte.ts` beside it as a pattern): a session with `lorebookName: "Riverlands"` shows it; one with the notes label shows that label.

### Item 16 — Add prompt › Save and continue editing
Walk: Admin › Prompts › **Add prompt**, **Save and continue editing**: toast "Added Walk Prompt One", then the unsaved-changes dialog ("You have unsaved changes / If you go on, they are lost…", Stay / Discard), the save row shows "Unsaved changes", the URL stays `/admin/prompts/new`, Name emptied, Start from kept. Discard goes to `/admin/prompts/65`. The edit page shows no such message. Required: after the save it lands on the new prompt's edit page with a clean baseline and no dialog. Files: `src/lib/client/admin/sections/prompts/NewPage.svelte` (changed by the last lanes), `promptsAdmin.ts`, `IdPage.svelte` (read). STYLE-GUIDE §6.14 rule (~1894): *"In the Admin view a section registers `adminUnsavedEdits(() => dirty)`; while it is dirty, another section, Back and browser Back, closing the view, … each ask through `AdminUnsavedChangesModal` … While nothing is unsaved … none of them [ask]."* Likely cause: on the save answer the page navigates to the new id while its `adminUnsavedEdits` still reports dirty (the baseline is not moved to the saved draft, or the draft is reset before the navigation so it differs from the baseline). Compare with how the other admin New pages (e.g. `src/lib/client/admin/sections/rulesets/NewPage.svelte`, `session-presets/NewPage.svelte`) do Save and continue. Test: extend `idPageSave.dom.test.svelte.ts` or add the Add-page case beside it: after the save answer, the router goes to the new id's edit page and no unsaved-changes confirmation is asked.

## Files owned
- `src/lib/client/styles/widgets.css` (item 6: the persona menu rule only)
- `src/lib/server/sockets/sessionSettings.ts`, `src/lib/server/sessions/settingsForm.int.test.ts` (item 7)
- `src/lib/client/components/sessionForms/SessionViewPanel.svelte` and a dom test beside it (item 15)
- `src/lib/client/admin/sections/prompts/NewPage.svelte`, `promptsAdmin.ts`, `idPageSave.dom.test.svelte.ts` or a new `newPageSave.dom.test.svelte.ts` there (item 16)
- `docs/sessions.md` / `STYLE-GUIDE.md`: only a sentence a fix makes untrue; quote it.

## Files readable
Anything. Do not edit anything else; if a fix needs another file, stop that item and report.

## Tests (only under the shared lock, one run at a time)
```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk5-fix-w3-<n>.log 2>&1"
```
Always at least one path; never pipe vitest into `head`. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your files).

**Done means:** green under the lock: every test touched or added, `src/lib/server/sessions/settingsForm.int.test.ts`, `src/lib/server/sessions/autoAdvance.int.test.ts`, `src/lib/server/sockets/autoAdvanceManual.int.test.ts`, `src/lib/client/components/sessionForms/sessionSettingsForm.dom.test.ts`, `src/lib/client/components/sessionForms` (the folder), `src/lib/client/admin/sections/prompts`; `tsc` shows no error in your files; `npx prettier --check` per touched file reported (do not fix formatting you did not cause).

## Report (your final message, under 500 words)
Per item: cause (file:line), regression or older (evidence), change (files), test (name, failed before / passes now), or why left. Every edit listed by file. Tests run with counts. Anything noticed and not done. Any rule you broke.
