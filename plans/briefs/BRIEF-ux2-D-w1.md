# BRIEF ux2-D-w1 — session form gates, character wizard, preset cost line — 2026-11-29

Worker for lane ux2-D (supervisor writes this; you type). Repo: `/home/jody/github/serene-pub`. Always use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (three items; every sentence below is decided — type it exactly)

### A. Edit session asks for `users:list` only when the viewer may read it
Server gate (`src/lib/server/sockets/users.ts:643-644`): `users:list` refuses anyone who is not `socket.user.isAdmin`, and refuses when accounts are off. A member who owns a session opens its Settings and the always-mounted `UserSelectModal` asks `users:list` on mount → refusal → error toast.

In `src/lib/client/components/sessionForms/EditSessionForm.svelte`:
1. The `{#if editSessionId && session && !isGuest && systemSettingsCtx?.settings?.isAccountsEnabled}` block around `<UserSelectModal …>` (~line 3975) also requires `userCtx.user?.isAdmin` (`userCtx` is already in the component, ~line 1018).
2. The **Add guests** button in the Guests card (`{#if !isGuest}` … `onclick={() => (showGuestModal = true)}`, ~line 3220) gets the same admin condition, so no member sees a button that opens nothing. The Guests card and its list stay as they are.
3. Rewrite the HTML comment above the modal so it states the rule (it currently claims the modal is already absent for non-admins, which is false): the modal asks `users:list` on mount; the server answers it only for an administrator with accounts on; so it, and the button that opens it, are mounted only then. Comments state the rule, not history.
4. No new request, no other change. Do NOT switch the modal's `source`.

Test: `src/lib/client/components/sessionForms/editSessionGuestView.dom.test.svelte.ts` has `test("a guest's form never asks users:list; the owner's does")` with the viewer's `userCtx` at `isAdmin: false` (line ~94). Make the fixture's admin flag settable per open, and pin three cases: a guest never asks; a member who owns the session never asks and sees no **Add guests**; an administrator who owns it asks. Check `editSessionSeatGroups.dom.test.svelte.ts` (~line 552 delivers `users:list`) still passes; adjust only its fixture if it needs an admin viewer.

### B. Character wizard to house style; Description optional (wizard and full form)
Files: `src/lib/client/components/modals/CharacterCreatorModal.svelte`, `src/lib/client/components/modals/CharacterCreatorSteps.svelte` (the wizard's step panes; part of the wizard), `src/lib/client/components/characterForms/CharacterForm.svelte`, `docs/characters.md`.

Rules that bind (quoted from STYLE-GUIDE.md §10 Writing):
> - Sentence case everywhere: "Show advanced controls", "Browse the library", "Pick a character".
> - One name per thing, across the whole flow: the thing you open is a session, never a chat;
And CLAUDE.md: "It is a **session**, never a *chat*". The server does not need a description (`src/lib/server/db/schema.ts:2399` is `text NOT NULL`, and an empty string is already what imports write).

Wizard (`CharacterCreatorModal.svelte`):
- `noun` becomes lower case ("persona" / "character"). Header `<h2>`: `Create {noun}` → `Write a {noun}` (reads "Write a character" / "Write a persona", matching the menu item that opens it).
- Last step's button: `Create {noun}` → `Create {noun}` with the lower-case noun ("Create character" / "Create persona").
- Description becomes optional: in `ALL_STEPS` the Description step gets `canSkip: true`; the zod schema's `description` becomes `z.string().optional()` (drop the `min(1, "Description is required")`); remove the step-3 branch in `validateCurrentStep` and the `validationErrors.description` jump in `handleSave`. Name stays required. Keep everything else (persona slicing, crop, create payload) as is.

Steps (`CharacterCreatorSteps.svelte`) — exact copy:
- Remove the eye badge (`<span … title="This field will be visible in prompts" …><Icons.ScanEye …/></span>`) from **all four** labels in the wizard (Name, Nickname, Description, Personality). Reason (put it in your report, not in a comment): every wizard field reaches the model, so the badge distinguishes nothing, and dropping it from only Name and Nickname would wrongly imply the other two do not.
- `Nickname (Optional)` → `Nickname (optional)`; `Personality (Optional)` → `Personality (optional)`.
- `Example & Guidelines` → `Example and guidelines`.
- `If provided, the nickname will be used in conversations and prompts instead of the full name.` → `If provided, the nickname will be used in sessions and prompts instead of the full name.`
- Avatar step: keep the dropzone's `hint="PNG, JPG or GIF"`; the paragraph `Supported formats: JPG, PNG, GIF. The image will be resized automatically to fit the interface.` → `It is resized automatically to fit.`
- Avatar tip: `A good avatar helps bring your character to life and makes conversations more engaging. You can always change it later.` → `A good avatar helps bring your character to life and makes sessions more engaging. You can always change it later.`
- Description intro: `Write a description that captures your character's appearance, background, and key traits. This is essential for the AI to understand your character.` → `Write a description that captures your character's appearance, background and role. It is optional, but it is most of what the AI knows about your character.`
- `Description*` → `Description (optional)`; drop the textarea's `aria-required="true"`; keep `aria-invalid`/error markup harmless or remove it if nothing can set the error any more (your call; say which).
- Description example (it must agree with its own "Avoid: Personality traits" advice): → `"Dr. John Watson is a former army doctor in his late 30s with short blonde hair and kind blue eyes. He shares a flat on Baker Street with a brilliant but eccentric detective. Having served in Afghanistan, he brings medical expertise to their cases."`
- Personality help: `This helps the AI understand how your character should behave and respond in conversations.` → `This helps the AI understand how your character should behave and respond in sessions.`
- First-message list item: `Ends with an engaging question to continue conversation` → `Ends with an engaging question that keeps the scene going`.
- Nothing else in the copy changes. If the Icons import becomes unused in a file, keep or drop it as the file still needs.

Full form (`CharacterForm.svelte`):
- `.superRefine` (~line 173-181): drop the `description` issue ("Description is required"); keep the creator-notes language check exactly.
- The description `ProseField` (~line 1443) loses `required`. Check what `required` drew (a star? `aria-required`?) and that nothing else marks Description required (label, `aria-required`). Update the comment near line 961 ("…description stays required") to state the current rule.
- No other change.

Docs (`docs/characters.md`):
- Line 33: `Only the name and description are required; skip the rest and fill them in later.` → `Only the name is required; skip the rest and fill them in later.`
- Line 112: `Only **Name** and **Description** are required.` → `Only **Name** is required.` (rest of the line unchanged).

Tests: extend `src/lib/client/components/modals/CharacterCreatorModal.ssr.test.ts` (it renders `CharacterCreatorSteps` with `currentStep`): pin the new words on step 0 (no `This field will be visible in prompts`, `Example and guidelines`, `in sessions and prompts`), step 2 (`Description (optional)`, no `aria-required`, the example no longer says `loyal`), and the modal's header for character and persona if the ssr render can reach it. If any existing CharacterForm test covers the required-description error, update it; if none does, add a small pin only if an existing test file already mounts the form's validation (do not build a new heavy harness).

### C. Session settings: the opening sentence; the preset cost line for administrators only
1. `EditSessionForm.svelte` (~line 3374-3379), the Settings tab's first `<p>`: `The story, what your lines are called and the tags wait for Save. Everything marked “Applies at once” — the genre's settings, each pipeline's and the routines — changes the session as you set it.` → `The story, what your lines are called and the tags wait for Save. Everything marked “Applies at once” — the genre's settings and the routines — changes the session as you set it.` (keep the curly quotes and the line wrapping style).
2. `src/lib/client/components/sessionForms/SessionPresetControl.svelte`: the `{cost(p)}` line under each preset name shows only to an administrator. Read the viewer the way `StartSessionForm.svelte:137-138` does: `const userCtx = getContext<UserCtx | undefined>("userCtx")`, `const isAdmin = $derived(!!userCtx?.user?.isAdmin)`. Members still see the name and the preset's `title={p.description}`. No new prop.
3. Test: add `src/lib/client/components/sessionForms/sessionPresetControl.dom.test.svelte.ts` (copy the mount pattern of a nearby small `.dom.test.svelte.ts` in the same folder, e.g. one that mounts a single component with a context Map) pinning: two presets with `callsPerTurn` 1 and 2 → an admin sees `1 call per turn` / `2 calls per turn`, a member sees neither, both see both names. Mock `$lib/client/sockets/interest.svelte` as other tests do.

## Files owned (edit only these)
- `src/lib/client/components/sessionForms/EditSessionForm.svelte`
- `src/lib/client/components/sessionForms/SessionPresetControl.svelte`
- `src/lib/client/components/sessionForms/editSessionGuestView.dom.test.svelte.ts`, `editSessionSeatGroups.dom.test.svelte.ts` (fixture only, if needed), new `sessionPresetControl.dom.test.svelte.ts`
- `src/lib/client/components/modals/CharacterCreatorModal.svelte`, `CharacterCreatorSteps.svelte`, `CharacterCreatorModal.ssr.test.ts`
- `src/lib/client/components/characterForms/CharacterForm.svelte` and an existing test beside it only if it pins the old required error
- `docs/characters.md`

## Files readable
Anything. Notably `src/lib/client/components/modals/UserSelectModal.svelte`, `src/lib/server/sockets/users.ts`, `StartSessionForm.svelte`, `STYLE-GUIDE.md` §10.

## Out of scope
- Turning the wizard into a docked form. Any empty-state sentence. The passphrase rules. `StartSessionForm.svelte`'s own cost line (noticed, not this item). Anything under `src/lib/client/components/sessionPage/**`, SDK files, `widgets.css`, `STYLE-GUIDE.md`, `NOMENCLATURE.md`, any other doc.
- No new name, setting, prop, socket event, migration. Views never call `toaster`.

## Stop and ask when
A change needs a file outside the list; a sentence other than the ones above would have to change; making Description optional turns out to break an import, export or prompt path that assumed text (stop and report the path).

## Rules
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (In this lane: never `sdk:build`, `npm run build` or vite at all.)
- Never `git checkout`/`restore`, never `prettier --write`, never `kill -9`, never `pkill -f`. Never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- `socket.off(event)` always with its handler; `$state(new Set())` is not reactive (use `SvelteSet`). Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Tests only as (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into `head`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-D-w1-N.log 2>&1"` (N = 1, 2, … per run), then read the log.
- Typecheck once at the end, same lock and scope: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` into `…/scratchpad/ux2-D-w1-tsc.log`; report only errors in your files (another lane edits `sessionPage/**` and SDK widgets at the same time).
- Match the file's existing formatting (tabs, prettier style); `npx prettier --check` each touched file and report the result (a file that already failed before you is not yours to fix).

## Done means
The tests named above green; tsc clean in your files; prettier check reported.

## Report
Your final message: changed files; for each item what it became; every sentence a person can read that changed, old → new; tests run with results and log paths; anything you could not do; Noticed, not done.
