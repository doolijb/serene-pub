# BRIEF scn-1-w1 — Scenario field follows the genre's declaration: Start form + Session settings — 2026-11-20

Supervisor: lane scn-1. App repo `/home/jody/github/serene-pub`. Use absolute paths. Line numbers are approximate: find symbols by name.

## Goal
A genre declares whether sessions have a Scenario (`shape.scenario === true`). Chat, Story and the Lair declare one; Dungeon Crawler and the Guide declare none. Owner rulings, quoted: "a genre that declares none has no Scenario field and no *Add a scenario*." and "A session that already holds scenario text keeps showing it, whatever its genre declares."

The pure rule already exists — use it, do not change it:
`src/lib/client/components/sessionForms/scenarioField.ts` → `offersScenario(shape, heldText)`.
- `shape === undefined` = the genres have **not loaded yet** → absent unless held text (no flash).
- `shape === null` = genres loaded, this genre not among them (switched-off plugin) → offered (the existing every-capability fallback).
- a shape → offered when `shape.scenario === true`.
- non-empty `heldText.trim()` → always offered.

## Build
1. **Start form** — `src/lib/client/components/sessionForms/StartSessionForm.svelte`.
   - The Scenario section (`<!-- ── 5. Scenario` ~3779, `{#if flow.mode !== "branch" && showScenarioCard}`) additionally requires `offersScenario(<shape>, flow.fields.scenario)`. `<shape>` is `flow.shape` (`createSession.svelte.ts` ~726, `shape = $derived(this.genre?.shape ?? null)`), except pass `undefined` while the flow's genres have not loaded, if the flow can be in that state with `showScenarioCard` true (check `rawGenres` / `genres` in `createSession.svelte.ts`; if `showScenarioCard` already implies loaded genres, pass `flow.shape` and say so in your report).
   - Text typed or preset-filled survives a genre switch and keeps the field (that falls out of using `flow.fields.scenario` as held text; do not clear the text on a genre switch).
   - Rewrite the doc comment on `scenarioOpen` (~1344, "The Scenario box, revealed rather than standing. Every genre's session row has a scenario column and every one of them takes it…") so it states the rule: offered when the genre declares a scenario or the start already holds text; revealed by *Add a scenario* rather than standing; once opened it stays open while offered. Comments state the rule, never history.
   - Dom test (new file `src/lib/client/components/sessionForms/startSessionScenario.dom.test.svelte.ts`, modelled on an existing `startSession*.dom.test.svelte.ts` that feeds `sessions:genres`): (a) a genre declaring `scenario: false` (Dungeon Crawler-like): no Scenario field and no "Add a scenario"; (b) a genre declaring `scenario: true` (Chat-like): "Add a scenario" present; (c) the `scenario: false` genre with preset-filled scenario text: the field shows with the text.
2. **Session settings** — `src/lib/client/components/sessionForms/EditSessionForm.svelte`.
   - The Scenario block inside the "The story" card (~3371–3393, `<label for="scenario">`) renders only under `offersScenario(<shape>, <stored text>)`:
     - `<shape>`: `modeShape` (~392) is `null` both before `sessions:genres` arrives and when the genre is unknown. Add a local `genresLoaded` `$state(false)` set to `true` where `modesList = msg.genres || []` is assigned (~2330), and pass `genresLoaded ? modeShape : undefined`.
     - `<stored text>`: judged on the session's stored text **at load**, so clearing the box mid-edit does not remove it. Add a local `$state("")` holding the loaded text, set where `scenario = session.scenario || ""` is assigned (~2204); do not use the live `scenario` binding as held text.
   - If the "The story" card (`<h3 …>The story</h3>` ~3368, closing `</section>` ~3565) would then render nothing else, the whole card is absent — read every `{#if}` inside it and derive one boolean; absent, never disabled, never an empty card. If the card always has other content (e.g. the lorebook field) in practice, still derive the boolean from the real conditions.
   - Dom test: add cases to `src/lib/client/components/sessionForms/editSessionGenreFields.dom.test.svelte.ts` (it already renders `EditSessionForm` and feeds `sessions:genres`): (a) genre with `scenario: false`, stored scenario empty → no `#scenario` textarea; (b) genre with `scenario: true` → textarea present; (c) genre with `scenario: false`, stored scenario "At the gate." → textarea present, and after clearing its value it is still present; (d) before `sessions:genres` is delivered, a session with no stored scenario shows no textarea. Keep existing cases green.

## Files owned (edit only these)
`StartSessionForm.svelte`, `EditSessionForm.svelte`, new `startSessionScenario.dom.test.svelte.ts`, `editSessionGenreFields.dom.test.svelte.ts` — all under `src/lib/client/components/sessionForms/`. Read anything. Any other file needs changing: stop and say so in your report.

## Out of scope
`scenarioField.ts` (done), `SessionViewPanel.svelte` (shows held text only: unchanged), the Author's note widget, any server code, the preset editor, the routes pages, docs. No new socket request, payload field, setting or user-visible name/copy beyond the comment rewrite.

## Rules (quoted from CLAUDE.md / the lane's common rules)
- "Views never toast." "Absent, never disabled."
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "It is a session, never a chat."
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`."
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler."
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Edit tool only for existing files (Write only for the new test file). No git command that changes the index or tree.
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not run `sdk:build` at all in this task.)
- Never `prettier --write`. Never `kill -9`. Never pipe vitest into `head`.

## Tests (only under the shared lock, paths first, never `-u`)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/scn-1-w1-<n>.log 2>&1"`

## Done means
Green by path: `scenarioField.test.ts`, `startSessionScenario.dom.test.svelte.ts`, `editSessionGenreFields.dom.test.svelte.ts`, `startSessionModes.dom.test.svelte.ts`. `npx prettier --check` on each changed file (report result; do not fix formatting you did not introduce). Do not run tsc (the supervisor does).

## Report
Return in your final message (under 400 words): each change with file:line, the state question answered for the Start form, tests with log paths and pass/fail counts, anything that stopped you, Noticed-not-done.
