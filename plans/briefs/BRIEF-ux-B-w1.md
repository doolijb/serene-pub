# BRIEF ux-B-w1 — Sessions filter for personas, Home gutter, page titles — 2026-11-28

`lane-worker` under supervisor ux-B. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (three items; all wording below is fixed by the supervisor, use it exactly)

### 1. A character filter matches player seats too
Home's character card sets `panelsCtx.digest.sessionCharacterId` and opens Sessions. The filter in `src/lib/client/components/sidebars/SessionsSidebar.svelte` (the `filteredSessions` derived, ~line 658-665) checks only `session.sessionCharacters`. A persona is a character (same id space; `sessions:list` sends `sessionPersonas[].persona.id`). Make the character filter match a session when that character sits in a character seat **or** a player seat (`sessionPersonas`).
- Add a pure exported function to `src/lib/client/components/sidebars/sessionSearch.ts`, e.g. `sessionSeatsCharacter(session: SessionSearchable, characterId: number): boolean` (character seat or player seat, any seat row, same as today's test which ignores `removedAt`). Its doc comment states the rule (no history words).
- Use it in the `searchByCharacterId` branch of `filteredSessions`. Leave the `searchByPersonaId` branch as it is. No server change.
- Test: add cases to `src/lib/client/components/sidebars/sessionSearch.test.ts`: found by a character seat; found by a player seat (the persona case); not found when the id is in neither.

### 2. Home keeps a side gutter at every width
`src/routes/+page.svelte`: the dashboard wrapper `<div class="@container/home flex w-full flex-col gap-8">` (~line 1761) sits inside the page wrapper `class="flex flex-1 flex-col items-center justify-center gap-4 px-2 py-8 md:px-0"` (~line 1735). With a sidebar docked, `<main>` is narrower than its 1120px cap, so `md:px-0` leaves Home flush against the right edge (buttons and the second character card look cut). Fix on the **dashboard wrapper only** (the outer wrapper also holds onboarding, which another lane owns: do not touch it or anything in the wizard): add `px-2 md:px-4` to the dashboard div so Home has a 16px gutter at every width (8px from the outer wrapper below `md` + 8px; 16px at `md` and up). Keep `@container/home`. Add a short comment above it stating the rule (Home's 16px side gutter does not depend on whether a sidebar is docked).
- Test: a unit test `src/routes/homeLayout.test.ts` that reads `src/routes/+page.svelte` as text (`readFileSync`, see `src/lib/client/components/headerFurl.dom.test.ts` or `src/lib/client/components/layoutHandledErrors.test.ts` for the pattern) and asserts: the dashboard wrapper carries `@container/home` together with `px-2 md:px-4`; and the Home grids use only `/home:` container variants (no `sm:`/`md:`/`lg:` viewport variant on any element between the `{#if dataReady && setupComplete}` block's start and its `{/if}` … if that is too fiddly, assert the three known grids at ~1837/1946/2010/2061 use `@min-[…]/home:`). Keep it simple and robust.

### 3. Page titles: page first, "<page> — Serene Pub"
The separator is an em dash with spaces (` — `), as `src/routes/sessions/+page.svelte` already does (`Sessions — Serene Pub`).
- **Home** (`src/routes/+page.svelte` line ~1727, `<title>Serene Pub - Get started</title>`): `{dataReady && !setupComplete ? "Get started" : "Home"} — Serene Pub`. Change nothing else in that `<svelte:head>`.
- **Admin** (`src/routes/admin/+page.svelte` and `src/routes/admin/[...rest]/+page.svelte`, both now `Admin — Serene Pub`): the title names the section on screen: `<Section> — Admin — Serene Pub`, where `<Section>` is the nav label (`ADMIN_NAV` in `src/lib/client/shell/adminNav.ts`) of the row the current admin path belongs to, found with `sectionHrefFor(adminRouter.path, hrefs)` from `src/lib/client/admin/adminRoutes.ts`. `adminRouter` (`src/lib/client/admin/adminRouter.svelte.ts`) holds the path as `$state`, so the title follows section changes made inside Admin (they are shallow routes: the kit page does not change, so `page.url` would be stale — read `adminRouter.path`). `/admin` → `Overview — Admin — Serene Pub`; `/admin/pipelines/events/3` → `Events — Admin — Serene Pub`; a path no row claims → `Admin — Serene Pub`. Use the full `ADMIN_NAV` (not the accounts-filtered list). Write the lookup inline in each of the two route pages (a few lines each; do **not** add a new shared helper or module for two call sites). Keep the existing HTML comments.
- **Admin change forms with their own title**: `src/lib/client/admin/sections/rulesets/IdPage.svelte:785` (`{title} · Admin · Serene Pub`) and `src/lib/client/admin/sections/session-genres/IdPage.svelte:735` (`{detail?.genre?.name ?? "Genre"} · Admin · Serene Pub`): change only the separators to ` — ` (e.g. `{title} — Admin — Serene Pub`). Touch nothing else in those files.
- **Docs** (`src/routes/docs/+page.svelte` and `src/routes/docs/[...slug]/+page.svelte`, both now `Documentation — Serene Pub`): the page being read is `helpRouter.slug` (`src/lib/client/shell/helpRouter.svelte.ts`, `$state`; again shallow routing, so read the router, not `page`). Title: `<Doc title> — Documentation — Serene Pub` with `getDocMeta(slug)?.title` from `$lib/shared/utils/docsIndex`; the index or an unknown slug → `Documentation — Serene Pub`. Inline in each of the two route pages, no new helper.
- Do **not** edit `src/routes/sessions/[id]/+page.svelte` (another lane owns it) or `Layout.svelte`.
- Tests (dom, `*.dom.test.svelte.ts` pattern, happy-dom; Svelte sets `document.title` from `<svelte:head><title>`):
  - `src/routes/admin/adminTitle.dom.test.svelte.ts`: mount `src/routes/admin/[...rest]/+page.svelte`; `vi.mock("$app/navigation", …)` and `vi.mock("$app/state", …)` as `src/lib/client/admin/adminRouter.test.ts` does (that test mocks navigation only; add `$app/state` with `page: { state: {}, url: new URL("http://x/admin"), data: {} }` if the import needs it). `adminRouter.adopt("/admin/prompts")` → `document.title === "Prompts — Admin — Serene Pub"`; then `adopt("/admin/pipelines/events/3")` + flushSync → `"Events — Admin — Serene Pub"`; `adopt("/admin/nowhere")` → `"Admin — Serene Pub"`. Also mount `src/routes/admin/+page.svelte` with `adopt("/admin")` → `"Overview — Admin — Serene Pub"`.
  - `src/routes/docs/docsTitle.dom.test.svelte.ts`: `vi.mock("$lib/shared/utils/docsIndex", …)` with a `getDocMeta` returning `{ title: "Sessions" }` for `"sessions"` and undefined otherwise (plus whatever else the imports need, e.g. `isDocsPath` lives in `shell/jump.svelte` — mock only what is required). `helpRouter.adopt("/docs/sessions")` → `"Sessions — Documentation — Serene Pub"`; `adopt("/docs")` → `"Documentation — Serene Pub"`.
  - Home's title: assert in `src/routes/homeLayout.test.ts` (item 2) that the source's title is `{dataReady && !setupComplete ? "Get started" : "Home"} — Serene Pub` and that no `Serene Pub - ` remains in the file.

## Files owned (edit only these)
- `src/lib/client/components/sidebars/sessionSearch.ts`, `src/lib/client/components/sidebars/sessionSearch.test.ts`
- `src/lib/client/components/sidebars/SessionsSidebar.svelte` (the `searchByCharacterId` filter branch and its import only)
- `src/routes/+page.svelte` (the `<title>` line and the dashboard wrapper's class + comment only)
- `src/routes/admin/+page.svelte`, `src/routes/admin/[...rest]/+page.svelte`
- `src/routes/docs/+page.svelte`, `src/routes/docs/[...slug]/+page.svelte`
- `src/lib/client/admin/sections/rulesets/IdPage.svelte`, `src/lib/client/admin/sections/session-genres/IdPage.svelte` (the `<title>` line only)
- New: `src/routes/homeLayout.test.ts`, `src/routes/admin/adminTitle.dom.test.svelte.ts`, `src/routes/docs/docsTitle.dom.test.svelte.ts`

## Files readable
Anything in the repo. Especially `src/lib/client/admin/adminRoutes.ts`, `src/lib/client/shell/adminNav.ts`, `src/lib/client/admin/adminRouter.svelte.ts`, `src/lib/client/shell/helpRouter.svelte.ts`, `src/lib/shared/utils/docsIndex.ts`.

## Out of scope
Onboarding (the wizard in `+page.svelte`), the session page, `Layout.svelte`, anything under `src/lib/server/`, STYLE-GUIDE.md and docs (the supervisor edits those), any other title.

## Rules (binding, quoted from the project rules)
- "Never edit `src/routes/sessions/[id]/+page.svelte`, `src/lib/client/components/Layout.svelte`, anything under `src/lib/server/`" (lane ux-A owns them).
- STYLE-GUIDE §5.3: "Never a viewport variant (`sm:`, `md:`, `lg:`) inside a view … Viewport variants are for the shell and for pages in main, and even there `@container/home`-style named containers are preferred." (Home is a page in main; its grids already read `@container/home`. The gutter is padding on the page, not a column decision.)
- "Comments state the rule, never history (a conformance test fails on "no longer", "used to")."
- "It is a **session**, never a *chat*."
- No new setting, table, migration, socket event or published name. No new abstraction for two call sites.
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`."
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler."
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write` (use `npx prettier --check <file>`). Never `npm run build`, `npm run sdk:build`, vite dev or preview. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build.)
- Tests only in this form, never `-u`, never piped into `head` (another lane shares the lock; long waits are normal; never bypass it):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-B-w1-N.log 2>&1"`
  then read the log with the Read tool.
- A reference fixture (anything under `fixtures/`) is never edited.

## Stop and ask when
A rule above blocks the fix, a test outside your files fails because of your change, a new name/setting seems needed, or the code does not match this brief's description. Report instead of guessing.

## Done means
Green: `src/lib/client/components/sidebars/sessionSearch.test.ts`, `src/routes/homeLayout.test.ts`, `src/routes/admin/adminTitle.dom.test.svelte.ts`, `src/routes/docs/docsTitle.dom.test.svelte.ts`, plus the existing `src/lib/client/admin/adminRouter.test.ts` and `src/lib/client/admin/adminRoutes.test.ts`. `npx prettier --check` on every file you changed (report results; fix only your own lines).

## Report
Your final message: changed files with line numbers, each user-readable string you added, tests run with pass/fail counts and log paths, anything not done and why, Noticed-not-done.
