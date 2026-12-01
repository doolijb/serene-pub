# BRIEF pgn-3-w2 — the pub's owner slug: the client half and docs — 2026-11-19

Worker brief (lane pgn-3, supervisor reads your report). Repository `/home/jody/github/serene-pub`; absolute paths only.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

The server half is built and green (do not change it): the pub's **owner slug** is one stored setting (`system_settings.owner_slug`, migration 0175). Your half: every form that asks for an owner slug asks only while the setting is unset (prefilled with the server's suggestion), shows it read-only once set and sends nothing; Admin › General shows and changes it; the client's own copies of the owner-slug check go in favour of the one shared validator; docs say so.

## Owner rulings (quote, never reinterpret)
- PGN2 (2026-11-19): "One setting under Admin, General: the pub's owner slug. Asked the first time something is copied, stored, then used by every form". Its description: "Matches "picks once". Forms stop asking and show it read-only. Changing it later affects only new items; existing ids stay. One new column."
- PGN3 (2026-11-19): "Ids only: a copy never sits under a plugin's owner slug. Display names may still mention where it came from".
- Members never see this (every form here is already admin-only).

## What the server gives you (read the code; do not edit it)
- `src/lib/shared/ownerSlug.ts`: `OWNER_SLUG`, `ownerSlugProblem(owner): string | null` — pure; these sentences: empty `An owner slug is needed — every id you make lives under it.` · `'core' is Serene Pub's own name — choose an owner name of your own.` · `The owner name takes lowercase letters and digits, joined by single dots or hyphens.` · `'authored' is reserved for authored components — choose another owner name.`
- Server-only refusals reaching a form: plugin `'<x>' is an installed plugin's name — <a genre|a ruleset|a pipeline|a composite step|a variable layout|anything> made here needs an owner name no plugin uses.` and stored-slug `This pub's owner slug is '<slug>': everything made here is named under it. Reopen this form to use it.`
- Event `systemSettings:getOwnerSlug` (admin only) → `{ ownerSlug: string | null; suggested: string | null }` (`suggested` only while unset: the one owner slug rows a person made already use, else null). Event `systemSettings:updateOwnerSlug` `{ ownerSlug }` → `{ success, ownerSlug }`, refusal `{ error }` on `systemSettings:updateOwnerSlug:error`; after success the server emits `systemSettings:getOwnerSlug` to the user. Both are typed in `typedSocket.ts` and listed in `interest.ts`.
- Every create path takes the owner from the setting when the client sends none; a client-sent **different** one on a set pub is refused with the stored-slug sentence. The sent field is optional on: `sessionGenres:create`, `rulesets:create`, `pipelines:fork`, variable layout `reference.ownerSlug` (create/update), `pipelines:stampVariableTemplateReference`, `pipelines:moveLeftoversIntoTemplate`. A composite still sends its full id `<owner>:composite/<name>`.

## Files owned
- `src/lib/shared/ownerSlug.ts` (add one pure function, item 1) and `src/lib/shared/ownerSlug.test.ts`
- NEW `src/lib/client/admin/ownerSlug.svelte.ts` (item 2)
- NEW `src/lib/client/components/admin/pub/OwnerSlugCard.svelte`; `src/lib/client/admin/sections/general/Page.svelte`
- `src/lib/client/admin/sections/session-genres/NewPage.svelte`, `.../session-genres/genreAuthoring.dom.test.svelte.ts`
- `src/lib/client/admin/sections/rulesets/NewPage.svelte`, `.../rulesets/rulesetAdmin.dom.test.svelte.ts`
- `src/lib/client/components/pipelines/workspace/canvas/CanvasPanel.svelte`, `CanvasDrawer.svelte`, `draft.svelte.ts`
- `src/lib/client/admin/sections/variable-layouts/VariableLayoutForm.svelte`, `variableLayoutWords.ts`, `variableLayoutWords.test.ts`, `variableLayoutForm.dom.test.svelte.ts`
- `src/lib/client/admin/sections/session-presets/PresetVariableLayouts.svelte`
- `src/lib/client/components/pipelines/StepVariableLayouts.svelte`, `leftoverPicks.svelte.ts`, `stepVariableLayouts.dom.test.ts`
- any other client test that asserts a client sentence that goes (name it)
- docs: `docs/genres.md` (~79), `docs/rulesets.md` (~141), `docs/pipelines.md` (~164 fork, ~172 composite), `docs/context-templates.md` (~230 layout reference), `docs/system-settings.md` (the General section: a short **Owner slug** paragraph)
- `STYLE-GUIDE.md` §6.11 (~1614–1619): one sentence (item 8)

Not yours: every server file, `types.ts`, `typedSocket.ts`, `interest.ts`, NOMENCLATURE (the supervisor writes it), the SDK.

## Build

1. **Route refusals by one rule.** Add to `src/lib/shared/ownerSlug.ts` a pure `export function isOwnerSlugSentence(text: string): boolean` — true for the four `ownerSlugProblem` sentences (whatever slug they quote), the plugin template and the stored-slug sentence; false for everything else (name, label, "already a …" refusals). Test it in `ownerSlug.test.ts` against the real outputs of `ownerSlugProblem` and the two server templates (build them in the test from the exact strings above). Every form that routes a server refusal to its owner field uses it instead of its own regex (`session-genres/NewPage.svelte:83`, `rulesets/NewPage.svelte:107`, `CanvasPanel.svelte:287`).

2. **One client read.** `src/lib/client/admin/ownerSlug.svelte.ts` exporting `useOwnerSlug()` — requests `systemSettings:getOwnerSlug` on mount through the interest context the caller already uses (look at how these forms call `interest.requestWithInterest`; `systemSettings:` is not a restricted family), listens for later pushes of the same event, and returns reactive `{ ownerSlug: string | null; suggested: string | null; loaded: boolean }` plus a `reload()`. Release listeners on unmount; `socket.off` always with its handler. No toast (views never toast). Every form below uses it.

3. **The two states on every create form** (★ provisional wording — use these exact strings):
   - **Unset** (`ownerSlug === null`): the owner slug field as today, its value prefilled from `suggested` once (never overwriting what the person typed), with this help (one sentence): **`Asked once and stored for the whole pub: every id made here is named under it.`** Client check: `ownerSlugProblem`. Sends the typed slug.
   - **Set**: no input. A line of text in its place (absent, never disabled — not a disabled input): **`Made under this pub's owner slug, <slug> — change it in Admin › General.`** with `<slug>` in `font-mono` and "Admin › General" a link to `/admin/general` through the admin router (look at how other admin pages link, e.g. `adminGoto` / `adminHref`). Give it `data-owner-slug-line`. Sends **no** owner slug. Previews of the id (`owner:genre/name`, `owner:spec/name`, …) use the stored slug.
   - While `loaded` is false, the save stays as it is today (the server decides); do not flash the field and then the line — render neither until loaded.
   - A stored-slug refusal (`This pub's owner slug is …`) also calls `reload()` so the form flips to the line.
   Forms: **genre copy** `session-genres/NewPage.svelte` (field `genre-new-owner`; delete its own core/shape sentences at ~108–114, use `ownerSlugProblem`); **pipeline fork** dialog `CanvasPanel.svelte` (~245–300, 480–510; delete the client core sentence ~260; `draft.svelte.ts` `fork()` sends `ownerSlug` only when given; its own `OWNER_SLUG` copy (~328) goes — import from `$lib/shared/ownerSlug` wherever it was imported); **variable layout form** `VariableLayoutForm.svelte` on a create, or on an edit of a row with **no** reference (a row that has a reference keeps showing its own owner, unchanged; the setting is never shown there); its `Referenced as …` preview uses the effective owner; **Give it a reference** in `PresetVariableLayouts.svelte` (~297–320, ~530–545; in the set state the owner input is absent and the button stamps with no owner; the line sentence sits above the button); **StepVariableLayouts** (the owner field appears only after the server's `needs-owner-slug` refusal, which now only happens while unset: add the help sentence, prefill from `suggested`, use `ownerSlugProblem`); **composite step** row in `CanvasDrawer.svelte` (~189–193, 538–552): CanvasPanel passes the pub's owner slug (`useOwnerSlug`) instead of `ownerOf(slug)` (~464); while set, the id preview `<slug>:composite/<name>` is the row's read-only line (★ say so in the report); while unset the row gets a small **Owner slug** input (placeholder `acme.lab`, prefilled from `suggested`, `title` = the help sentence) and builds the id from it; the **Save as step…** button no longer depends on the open pipeline's owner (drop the `!ownerSlug || ownerSlug === "core"` condition and its title; keep `busy`).
   Delete `ownerSlugProblem` and `lastOwnerSlug` from `variableLayoutWords.ts` (their callers use the shared validator and `suggested`); update `variableLayoutWords.test.ts`.

4. **The ruleset form's id field is split** (★ provisional layout; `rulesets/NewPage.svelte` ~40–180, ~250–270). Today one **Id** field holds `owner:ruleset/name@1`. Make it:
   - unset: **Owner slug** field (new id `ruleset-new-owner`, the unset state of item 3) and **Ruleset name** field (keep the input id `ruleset-new-id`; follows `slugOf(label) || "new-ruleset"` until typed over, as the id does today; help **`Part of the ruleset's id, made from the label until you type over it. It stays.`** ★), then a mono preview line `<owner>:ruleset/<name>@1` under both (as the genre form shows `owner:genre/name`);
   - set: the read-only line of item 3, the **Ruleset name** field, the preview line.
   `RULESET_ID`, `pubOwner()` and the id sentences at ~141–150 go; the name's client sentence becomes the server's existing one: `The ruleset name takes lowercase letters and digits, joined by single hyphens.` Server refusals: `isOwnerSlugSentence` → the owner field when shown, else the form errors; `/ruleset name|already a ruleset/i` → the name field; the rest as today. Describe both states in words in your report (no screenshots).

5. **Admin › General** — `OwnerSlugCard.svelte` (a **`SettingCard`**, `settingsTabs/SettingCard.svelte`, `layout="field"`; model it on an existing card with a text field and its own Save, e.g. `CharaVaultCard.svelte` / `LanguageCard.svelte`), placed in `general/Page.svelte` after `LoreWriteModeCard`. Title **`Owner slug`**; help (one sentence) ★ **`Every id made on this pub starts with it: genres, rulesets, pipelines, composite steps and variable layouts.`**; a text input (`font-mono`, placeholder `acme.lab`, value = stored slug, or `suggested` while unset) and **Save** (sends `systemSettings:updateOwnerSlug`; a refusal is one `role="alert"` line under the field, never a toast); the line under the control ★ **`Changing it names new items only; existing ids stay as they are.`**, and while unset instead ★ **`Not set yet — the first thing you copy or make here asks for it.`** Client check `ownerSlugProblem` before sending. Report unsaved edits through the page's existing `adminUnsavedEdits` pattern if the card buffers typing (as `CharaVaultCard` does with `bind:hasUnsavedChanges`).

6. **Dom tests** (follow each file's existing harness; heavy happy-dom: keep assertions simple, never assert on a whole element dump):
   - genre form, ruleset form, variable layout form, step variable layouts: set pub → the `data-owner-slug-line` renders with the slug, no owner input, and the emitted params carry no `ownerSlug`; unset pub with `suggested: "acme"` → the field is prefilled `acme`; unset with `suggested: null` → empty.
   - Each of those forms: every validator sentence (the four, the plugin template, the stored-slug sentence) arriving as a server refusal lands on the owner field (or form errors when the line is shown), and a name refusal does not.
   - the ruleset form's two states (owner field + name, line + name) and the preview line.
   - `OwnerSlugCard`: if `src/lib/client/components/admin/pub/switchPositioned.dom.test.ts` shows a usable harness, one test: unset with a suggestion → prefilled and the "Not set yet" line; Save emits `systemSettings:updateOwnerSlug`. Otherwise say why not.

7. **Docs** — rewrite only the sentences that tell the administrator to type or pick an owner slug: it is asked the first time something is copied or made, stored for the whole pub, shown read-only afterwards, changed in **Admin › General** (new items only; existing ids stay); a copy never takes a plugin's owner slug. `docs/system-settings.md` General: a short **Owner slug** paragraph saying the same and that members never see it. Docs are user-facing prose (sentence case, pub never instance, session never chat).

8. **STYLE-GUIDE §6.11** (after "under an owner slug." ~1619): one sentence ★: *An owner slug field is asked only while the pub has none (prefilled when the pub's own items already use exactly one); once set, every create form shows it as a line of words linking to Admin › General, never as a disabled field.*

## Rules quoted for this work
- STYLE-GUIDE §6.11: "A read-only value is shown as words, never as a disabled tick." · Absent, never disabled.
- STYLE-GUIDE §10: sentence case everywhere; a button says what happens; one name per thing (a **pub**, never an instance or server; a session, never a chat); labels are nouns, hints are sentences; errors say what went wrong and what to do; **help is one sentence**.
- STYLE-GUIDE §6.4 setting cards: "the setting's name as the title (15px medium), **one sentence** of help (13px muted…), then the control. **The title is the control's label**: a field label … that would repeat it is kept for a screen reader only (`labelHidden`, `sr-only`), never drawn twice. The control sits **beside** the words — a 280px column (`layout="field"`) … A line under the control only when it says something new".
- Sockets: views register listeners for local state and never call `toaster`; `socket.off(event)` with no handler removes every listener app-wide — always pass the handler.
- Svelte 5 runes: `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`. In an effect-called method, untrack reads of state the method writes.
- Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" — a ratchet test fails). No other product's name in any file.

## Test commands (shared lock, paths first, never `-u`, never pipe into `head`; one run at a time)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pgn-3-w2-<n>.log 2>&1"`
Green at the end: `src/lib/client/admin/sections src/lib/client/components/pipelines src/lib/client/components/admin src/lib/shared/ownerSlug.test.ts src/lib/shared/conformance`. Report any red with its first error; another lane is editing `session-genres/IdPage.svelte`, `genreReadiness.ts` and `session-presets/*` at the same time — a red there not caused by you is reported, not fixed.
Then `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` → 0, and `npm run check` (svelte-check; run it under the same `flock … systemd-run … -p MemoryMax=10G` wrapper, output to `pgn-3-w2-check.log`): no new error in a file you touched (compare against the error list for those files before your edits if unsure).

## Rules
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no python or scripted rewrites, no `prettier --write`. Never pipe prettier output into a file.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This task runs no `sdk:build`, no `npm run build`, no npm install, no `vite dev`, no `db:generate`; never touch `build/`; a browser walk runs on port 5235 — signal no process you did not start; never `kill -9`.)
- No git command that changes the index or working tree, in either repo.
- Stop and report (do not improvise) when: a server file must change; a name not given in this brief is needed (module-private helpers are fine — list them); a user-visible sentence not given here is needed (write it, mark it ★ in the report with its exact text).

## Report (final message; no report file)
Files changed/created; every user-visible sentence you added or changed (exact text, ★ where provisional); the client sentences that went (file:line); the ruleset form's two states in words; every exported name added/removed; tests run with pass/fail counts and log paths; tsc and check results; assumptions; Noticed, not done.
