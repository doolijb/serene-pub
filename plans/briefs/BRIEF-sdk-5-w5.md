# BRIEF sdk-5-w5 — PR3 admin pages: the Pipeline picker on a prompt — 2026-11-18

Worker for lane `sdk-5` (the supervisor reads your report: return it as your final message, do not write a report file). Repository: `/home/jody/github/serene-pub` (the app). Server work is done (below); do not edit server files, the SDK, or any file outside **Files owned**. Another lane (`core-4`) edits server files elsewhere at the same time.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner rulings: **PR3** (2026-11-18) "Add both: a pipeline choice on a prompt for administrators, and a manifest field for plugins". **P1** (2026-11-17) "Prompts should always be listed under a specific. Offer all for that node/pipeline to any user that owns a session. Only show disabled/hidden prompts to admins for use." **AP1** (2026-11-17) "…Admins have limited management and can't mutate or delete them, only disable them or remove the plugin. To mutate, the admin/user clones it first".

What the server gives you (built):
- `pipelines:library` → `Sockets.Pipelines.Library.Response`: each `LibraryPipeline` has `specId: number`, `label`, `promptPools`, `genres`; each `LibraryPrompt` has `createdForSpecId: number | null`, `origin?: string` (the label of the pipeline it is filed under), `isImmutable`, `poolId`.
- `pipelines:libraryUpdatePrompt` accepts `createdForSpecId?: number | null` (absent = unchanged, null = clear). `pipelines:libraryClonePrompt` accepts `createdForSpecId?: number | null`. Both refuse a pipeline with no step using the prompt's pool, with a sentence, on the `:error` event the pages already listen to. An immutable (shipped: core's or a plugin's) row refuses any change.
- `promptsAdmin.ts` `pipelinesFitting(prompt, pipelines)` already returns the pipelines whose steps use the prompt's pool.

Build:
1. `src/lib/client/admin/sections/prompts/promptsAdmin.ts`: a pure helper `pipelineChoices(prompt, pipelines)` returning `SelectOption[]` (`$lib/client/components/inputs/Select.svelte`'s type): first **No pipeline** (value `""`, hint `Only administrators can use it.`), then each of `pipelinesFitting(prompt, pipelines)` as `{ value: String(p.specId), label: p.label, hint: <its genres' names joined with ", ">` (no hint when it has none) }`. If `prompt.createdForSpecId` is set and not among them (a pipeline this list does not show), add it too as `{ value: String(id), label: prompt.origin ?? "A pipeline not listed here" }` so the current value is never lost. Test it in `promptsAdmin.test.ts` (No pipeline first; only fitting pipelines; the hint; the kept current value).
2. `IdPage.svelte` (the change form):
   - An owned prompt (`!readOnly`): in the **Identity** fieldset, a field labelled **Pipeline**, help `Offered to session owners on this pipeline's steps; other pipelines stop offering it.`, a `Select` (the same component and the same `AdminField` + `describedBy` pattern the Add page uses for **Start from**) over `pipelineChoices(row, view.pipelines)`. The draft gains the choice (`""` ↔ null); `UnsavedEdits` sees it; Save sends `createdForSpecId` (number or null) with name and fields. A refusal mentioning the pipeline lands on that field's error (like `nameError` does for a name), anything else in `formErrors`.
   - A shipped prompt (`readOnly`): the same **Pipeline** label as a read-only `AdminField` showing `row.origin ?? "No pipeline"`, help `Filed by where it came from. Duplicate it to file a copy under another pipeline.` (no control).
   - The **Origin** field shows `Built-in` or `Custom` only (drop ` · written in …`; the Pipeline field says it). Keep the grid tidy at narrow widths (the fieldset uses a container-query grid; with four fields use `@min-[36rem]/content:grid-cols-2` or keep three columns and move Pipeline to its own row — your call, say which).
3. `NewPage.svelte` (the add form): keep the response's `pipelines` beside `prompts`; once **Start from** is picked, a **Pipeline** field (same label, same help sentence, same `pipelineChoices(source, pipelines)`), default **No pipeline**; the clone sends `createdForSpecId` when one is chosen. Reset the choice to No pipeline when the source changes to another pool. A refusal shows like the existing errors.
4. No toasts beyond the `notify.success` the pages already call; views never call `toaster` directly. No new socket listener: use the `useInterest` / `requestWithInterest` calls already on the pages.

## Files owned (edit only these)

`src/lib/client/admin/sections/prompts/IdPage.svelte`, `src/lib/client/admin/sections/prompts/NewPage.svelte`, `src/lib/client/admin/sections/prompts/promptsAdmin.ts`, `src/lib/client/admin/sections/prompts/promptsAdmin.test.ts`.

## Files readable

Anything. `src/lib/client/components/inputs/Select.svelte` (props: `options`, `value`, `placeholder`, `invalid`, `describedBy`, `label`, `labelHidden`), `src/lib/client/components/admin/AdminField.svelte`, `src/lib/client/forms/unsavedEdits.svelte.ts`, `src/lib/shared/sockets/types.ts` (`namespace Library`, `LibraryPromptWrite`), `STYLE-GUIDE.md` §6.11 Admin pages and §10 Writing.

## Style rules (quoted from STYLE-GUIDE)

- §6.11: every admin object page is `AdminChangeForm` + `AdminFieldset` + `AdminField`; "A read-only value is shown as words, never as a disabled tick." Built-in rows are read-only; Duplicate makes an editable copy.
- §10: "Labels are nouns, hints are sentences… errors say what went wrong and what to do." "Help is one sentence." Sentence case everywhere.
- Owner (pickers): a picker says what the choice decides and gives each row its reason/consequence, and keeps the chosen value visible.
- It is a session, never a chat. Members never see model plumbing (this page is administrators only already).
- Svelte 5 runes; `$state(new Set())`/`new Map()` is not reactive on mutation — use `SvelteSet`/`SvelteMap`. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- `socket.off(event)` with no handler removes every listener app-wide — never call it bare (you should not need it).

## How to run (one heavy command at a time across lanes: always through the shared lock)

From `/home/jody/github/serene-pub`:
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 src/lib/client/admin/sections/prompts/promptsAdmin.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sdk-5-w5-<n>.log 2>&1"` (never pipe vitest into `head`). Then check the two pages: `flock … bash -c "npx svelte-check --threshold error --workspace . 2>&1 | grep -A3 'admin/sections/prompts' > …/sdk-5-w5-check.log"` (or the closest form `npm run check` accepts; report only errors in your files).

## Rules (quoted; each has cost data or hours)

- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."* Never `prettier --write`. Never `git checkout` / `restore`.
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You do not build.)
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name.
- The only new name: `pipelineChoices`. The only copy: the strings quoted above. Anything else a user would read: stop and ask in your report.
- Do what the brief says at the size it says. Anything else goes under **Noticed, not done**.

## Stop and ask (in your report, and stop that part) when

A behaviour or copy choice not settled here; a new name not given here; a file outside **Files owned** must change.

## Done means

`promptsAdmin.test.ts` passes (count); svelte-check shows no error in the four files; `npx prettier --check` passes on each file you touched (or say it failed before you touched it and how you know).

## Report (your final message)

Changed files with one line each; the layout choice in item 2; tests run with counts; **Noticed, not done**.
