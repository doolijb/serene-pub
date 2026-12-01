# BRIEF scn-1-w2 — Scenario field follows the genre's declaration: accessible edit page + preset editor — 2026-11-20

Supervisor: lane scn-1. App repo `/home/jody/github/serene-pub`. Use absolute paths. Line numbers are approximate: find symbols by name.

## Goal
A genre declares whether sessions have a Scenario (`shape.scenario === true`). Chat, Story and the Lair declare one; Dungeon Crawler and the Guide declare none. Owner rulings, quoted: "a genre that declares none has no Scenario field and no *Add a scenario*." and "A session that already holds scenario text keeps showing it, whatever its genre declares."

The pure rule already exists — use it, do not change it:
`src/lib/client/components/sessionForms/scenarioField.ts` → `offersScenario(shape, heldText)`.
- `shape === undefined` = the genres have **not loaded yet** → absent unless held text (no flash).
- `shape === null` = genres loaded, this genre not among them (switched-off plugin) → offered (every-capability fallback).
- a shape → offered when `shape.scenario === true`.
- non-empty `heldText.trim()` → always offered.

## Build
1. **Accessible session edit page** — `src/routes/document-view/sessions/[id]/edit/+page.svelte`.
   - It already loads `genres` through `requestWithInterest("sessions:genres", …)` (~261) and finds the session's genre (`fieldDecls` ~60). The Scenario field (`<label for="a11y-session-scenario">` ~651) renders only under `offersScenario(<shape>, <stored text>)`: `<shape>` is `undefined` until the `sessions:genres` response has arrived (add a local `$state(false)` loaded flag set in that callback), then the session's genre shape or `null` when not found; `<stored text>` is the text as loaded (set where `scenario = c.scenario || ""` is assigned ~250, a separate local `$state("")`), never the live binding, so clearing the box does not remove it.
   - Do NOT touch `src/routes/document-view/sessions/new/+page.svelte`: it sends no genre, so the server creates Story, which declares a scenario.
2. **Session preset editor** — `src/lib/client/admin/sections/session-presets/IdPage.svelte`.
   - The "Scenario" default (`<span class="font-medium">Scenario</span>` ~2263, bound to `defScenario`) is absent when the preset's genre declares none and the preset holds none. `Sockets.SessionAdmin.GenreRow` (`sessionGenres:list`) carries no shape: read the shape through the existing `sessions:genres` request (`Sockets.Sessions.Genres.Response["genres"]`, rows keyed by `genreId`, each with `shape`) alongside the existing `sessionGenres:list` call (~661), using the page's existing `interest.requestWithInterest` pattern and releasing it with the others. **No new request, no new payload field.** If `sessions:genres` cannot be used here (e.g. it refuses admins or omits genres the page needs), stop and report rather than adding anything.
   - `<shape>`: `undefined` until that response arrives; then the shape of the row whose `genreId` equals the preset's genre (`row?.genreId`), or `null` when not found. `<held text>`: the preset's stored scenario as loaded (where `defScenario = typeof d.scenario === "string" ? d.scenario : ""` ~170; keep a separate loaded copy so clearing the box does not remove it).
   - Saving is unchanged: an absent field means `defScenario` stays `""` and `out.scenario` is not written (~187).
3. **Tests.** Add a dom test for each if a harness exists to copy: the preset editor has `src/lib/client/admin/sections/session-presets/presetVariableLayouts.dom.test.svelte.ts` (renders `IdPage`); the accessible pages have `src/routes/document-view/sessions/guestParticipants.dom.test.svelte.ts`. New files: `src/lib/client/admin/sections/session-presets/presetScenario.dom.test.svelte.ts` and `src/routes/document-view/sessions/editScenario.dom.test.svelte.ts`. Cases: genre `scenario: false` + no stored text → no Scenario field; genre `scenario: true` → field; genre `scenario: false` + stored text → field, still present after clearing. If a harness does not reach the page reasonably (more than ~150 lines of new mocking), skip that file and say so.

## Files owned (edit only these)
`src/routes/document-view/sessions/[id]/edit/+page.svelte`, `src/lib/client/admin/sections/session-presets/IdPage.svelte`, the two new test files named above. Read anything. Any other file needs changing: stop and say so in your report.

## Out of scope
`scenarioField.ts`, `StartSessionForm.svelte`, `EditSessionForm.svelte` (another worker), the `new` page, any server code, docs, the Author's note widget. No new socket request, payload field, setting or user-visible copy.

## Rules (quoted from CLAUDE.md / the lane's common rules)
- "Views never toast." "Absent, never disabled."
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "It is a session, never a chat."
- "Members never see or touch model plumbing."
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler."
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Edit tool only for existing files (Write only for new test files). No git command that changes the index or tree.
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not run `sdk:build` at all in this task.)
- Never `prettier --write`. Never `kill -9`. Never pipe vitest into `head`.

## Tests (only under the shared lock, paths first, never `-u`)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/scn-1-w2-<n>.log 2>&1"`

## Done means
Green by path: your new test files, `presetVariableLayouts.dom.test.svelte.ts`, `guestParticipants.dom.test.svelte.ts`. `npx prettier --check` on each changed file (report; do not fix formatting you did not introduce). Do not run tsc (the supervisor does).

## Report
Return in your final message (under 400 words): each change with file:line, whether `sessions:genres` worked in the preset editor, tests with log paths and pass/fail counts, anything that stopped you, Noticed-not-done.
