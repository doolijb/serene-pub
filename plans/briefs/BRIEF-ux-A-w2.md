# BRIEF ux-A-w2 — toast titles, missing session, phone reload, session title — 2026-11-28

`lane-worker` under supervisor ux-A. Owner go 2026-11-28 ("Fix/improve all" on the UX review). Lane ux-B runs beside you on other files; another worker (ux-A-w1) edits `generationStatus.ts`, the Admin Overview page and `sockets/connections.ts` — not yours.

## Goal

### A. No toast title is an event name turned into words — `src/lib/client/components/Layout.svelte` (~405-480)
The catch-all `handleAnyEvent` (the only `onAny` listener) toasts every unhandled `*:error` with `humanizeErrorEvent(event)` as its title, which turns `scenes:scenedMessageIds:error` into "Scenes Scened Message Ids failed". `ERROR_TITLES` (~411-421) is a per-event patch list.
1. New module `src/lib/client/shell/errorToastTitle.ts` exporting:
   - `ERROR_TITLES` — moved verbatim from Layout (same entries, same comments; do NOT add entries);
   - `GENERIC_ERROR_TITLE = "That didn't work"` ★;
   - `errorToastTitle(event: string): string` → `ERROR_TITLES[event] ?? GENERIC_ERROR_TITLE`.
   Its top comment states the rule: a refusal's own sentence is the toast's description, under one plain title; an event gets a title of its own only from `ERROR_TITLES`; a title is never built from an event name.
2. In Layout: delete `humanizeErrorEvent` and the `ERROR_TITLES` constant; import `errorToastTitle` and use it in `notify.error({ title: errorToastTitle(event), … })`. Change nothing else in `handleAnyEvent` (description, source, `fromPoll` stay).

### B. Phone reload opens the page that was asked for — `Layout.svelte` restore effect (~2158-2192, `SHELL_STATE_KEY`)
Today a reload restores `openViews` and `activeView` at every width; at phone width an active view is a full-screen panel, so it covers the page in the address.
1. New module `src/lib/client/shell/shellRestore.ts` exporting `restoredShellState(raw: string | null, opts: { isKnownView: (key: string) => boolean; maxOpenViews: number; desktop: boolean }): { openViews: string[]; activeView: string | null }` holding exactly the current parse/filter/cap logic (bad JSON or missing → `{ openViews: [], activeView: null }`), plus the rule: **`activeView` is restored only when `desktop` is true**; below desktop width the tabs come back but none is active, so the page in the address shows. Comment states the rule.
2. Layout's restore effect calls it with `localStorage.getItem(SHELL_STATE_KEY)`, `isKnownView`, `MAX_OPEN_VIEWS`, and `desktop: desktop.matches` (`$lib/client/utils/breakpoint.svelte`, already imported), keeps its `try/catch`, and keeps computing `viewRecency = [...openViews].reverse()` itself. The save effect is unchanged. A view's own address (`/admin`, `/sessions`, …) still opens its view through the existing address effect (~1363-1420); do not touch that.

### C. A missing session asks for nothing that would toast — session page
When `sessions:get` answers `session: null` the page shows its not-found state (`data.sessionNotFound`, `+page.svelte` 136 and 929-938), but by then eight other session reads have already gone out and their refusals are toasted by Layout's catch-all ("Scenes List", "Scenes Scened Message Ids", "State Ledger", "State Proposals", "State Get", "Scenes Cues", "Attachments Readers", "Attachments List"). Rule to build: **these reads wait until the session has loaded** (`loadedSessionId`, `+page.svelte` 224 = `session?.id ?? null`, set only from a `sessions:get` that returned the session), so for a session that is not there they are never sent; for a session that is there they go out as soon as it loads and any refusal still toasts as before. The four call sites:
1. `+page.svelte` session-open effect (~846-879): remove `scenes.refreshScenes()` from it (keep its comment's substance with the new effect); add, after `scenes` is created, `$effect(() => { const id = loadedSessionId; if (id == null) return; untrack(() => scenes.refreshScenes()) })`. The other emits in that effect (`sessions:get`, `presetStatus`, `view`, `panelLayout:get`, `genreOf`, `actions`) stay where they are.
2. `+page.svelte` ~495: `$effect(() => openSessionState(sessionId ?? null))` → `$effect(() => openSessionState(loadedSessionId))`.
3. `+page.svelte` ~490: `createSceneCuesFlow(base)` → `createSceneCuesFlow({ ...base, sessionId: () => loadedSessionId ?? NaN })` (its effect already skips a non-finite id; `sceneCuesFlow.svelte.ts` itself is not edited).
4. `src/lib/client/components/sessionPage/composerFlow.svelte.ts` ~167-183: the tray's `sessionId` getter reads `d.loadedSessionId()` (null until loaded) instead of the route id, and the load effect returns early while `loadedSessionId` is null (`if (loadedSessionId == null) return; untrack(() => composerTray.load())`). The reconnect reload (`onConnect(() => composerTray.load())`) then also asks nothing for a session not loaded.
Comments state the rule at each site (one line each is enough).
5. Not-found state (`+page.svelte` 929-938): keep the icon, "Session not found" and the existing sentence; add one link styled as a button under them: `<a href="/sessions" class="btn preset-tonal">Go to Sessions</a>` ★ (`/sessions` is the Sessions view's own address; the shell opens the view where the reader is). Move the `opacity-60` from the wrapper onto the icon and the two texts so the button is not faded.

### D. Session page title — `+page.svelte` 920-927
Pattern "<page> — Serene Pub" (em dash with spaces; lane ux-B owns the pattern everywhere else). New pure helper `src/lib/client/components/sessionPage/sessionPageTitle.ts` exporting `sessionPageTitle(notFound: boolean, session: { name?: string | null } | null | undefined): string`:
- not found → `"Session not found — Serene Pub"` ★
- loaded → `"<name> — Serene Pub"` (name trimmed; empty → `"Untitled session — Serene Pub"` ★)
- still loading → `"Session — Serene Pub"` ★
The page's `<title>` uses it. Leave the `<meta name="description">` alone.

## Files owned (edit only these)
- `src/lib/client/components/Layout.svelte` (only items A and B)
- `src/routes/sessions/[id]/+page.svelte` (only items C and D)
- `src/lib/client/components/sessionPage/composerFlow.svelte.ts` (only C.4)
- New: `src/lib/client/shell/errorToastTitle.ts`, `src/lib/client/shell/shellRestore.ts`, `src/lib/client/components/sessionPage/sessionPageTitle.ts`
- New tests: `src/lib/client/shell/errorToastTitle.test.ts`, `src/lib/client/shell/shellRestore.test.ts`, `src/lib/client/components/sessionPage/sessionPageTitle.test.ts`, `src/lib/client/components/sessionPage/composerFlow.trayWaitsForSession.dom.test.svelte.ts`, `src/lib/client/components/sessionPage/notFoundAsksNothing.test.ts`

## Files readable
Anything. Patterns: `src/lib/client/components/sessionPage/composerFlow.personaless.dom.test.svelte.ts` with `composerFlow.host.test.svelte` (building a composer flow with a recording socket); `src/lib/client/components/sessionPage/castReadIsOwners.test.ts` and `src/lib/client/components/layoutHandledErrors.test.ts` (source-reading tests of the page and Layout).

## Out of scope (never build)
- Anything in `../serene-pub-sdk`. `sceneCuesFlow.svelte.ts`, `scenesFlow.svelte.ts`, `client/state/sessionState.svelte.ts`, `attachments/composerTray.svelte.ts` are not edited.
- New entries in `ERROR_TITLES` or `HANDLED_ERROR_EVENTS`; any change to which events toast; the phone session layout; page titles anywhere but the session page; Home, lists, sidebars (lane ux-B).
- New settings, socket events, stored keys, published names.

## Stop and ask when
CLAUDE.md §Decisions applies (anything a user sees beyond the ★ items above, any new name/setting/event, files outside the list), a ★ seems wrong, or an existing test fails for a reason you can't explain (in particular `streamedSessionReads.test.ts`, which checks the page's effects). A reference fixture (anything under `fixtures/`) failing: STOP and report.

## Done means — tests (run only these, in this exact form)
1. `errorToastTitle.test.ts`: each of the eight review events (`scenes:list:error`, `scenes:scenedMessageIds:error`, `state:ledger:error`, `state:proposals:error`, `state:get:error`, `scenes:cues:error`, `attachments:readers:error`, `attachments:list:error`) and an invented `characters:update:error` get `GENERIC_ERROR_TITLE`; no result contains "failed" or a word of the event name; each `ERROR_TITLES` entry keeps its title. Plus a source check that `Layout.svelte` no longer contains `humanizeErrorEvent` and calls `errorToastTitle(event)`.
2. `shellRestore.test.ts`: desktop restores the saved active view; not desktop → same `openViews`, `activeView: null`; unknown keys dropped; capped at `maxOpenViews`; `activeView` not among the kept keys → null; null / bad JSON / non-array → empty.
3. `sessionPageTitle.test.ts`: the three cases plus a blank name.
4. `composerFlow.trayWaitsForSession.dom.test.svelte.ts`: a flow built with `sessionId: () => 7, loadedSessionId: () => null` emits no `attachments:list` / `attachments:readers`; built with `loadedSessionId: () => 7` it emits both for session 7.
5. `notFoundAsksNothing.test.ts` (source check of `+page.svelte`): the effect that emits `sessions:get` does not call `refreshScenes`; `refreshScenes` is called from an effect that returns early on a null `loadedSessionId`; `openSessionState(loadedSessionId)`; `createSceneCuesFlow` is handed `loadedSessionId`; the not-found block links to `/sessions`. Name the rule in the test's top comment (a missing session asks for nothing whose refusal would toast).
6. Every existing test file beside code you changed: `src/lib/client/components/layoutHandledErrors.test.ts`, `src/lib/client/components/shell/shellLoading.dom.test.ts`, `src/lib/client/shell/railViews.test.ts`, `src/lib/client/components/modals/sceneRunSaidOnce.dom.test.ts`, `src/lib/client/components/sessionPage/composerFlow.personaless.dom.test.svelte.ts`, `src/lib/client/components/sessionPage/composerFlow.seatRef.test.svelte.ts`, `src/lib/client/components/sessionPage/streamedSessionReads.test.ts`, `src/lib/client/components/sessionPage/castReadIsOwners.test.ts`, `src/lib/client/components/sessionPage/chipReasonLanguage.test.ts`, `src/lib/client/components/sessionPage/narrateDraft.dom.test.ts`, `src/lib/shared/conformance/widgetMounts.test.ts`, `src/lib/client/state/sessionState.test.ts`.

Test command (only this form; never `-u`; never piped into `head`; another lane shares the lock, long waits are normal, never bypass it):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-A-w2-N.log 2>&1"` (N = 1, 2, 3… per run). Then read the log with the Read tool.
Also `npx prettier --check <each changed file>` (never `--write`). No tsc run needed (the supervisor runs it).

## Rules (binding, quoted from the canon)
- Standing ruling (sockets): "one domain context per event family (provided by both shells) is the only listener, and the only place that toasts; views register listeners for local state and never call `toaster`."
- STYLE-GUIDE §6.21: "Layout's `:error` catch-all speaks through `notify`, one source per event"; a toast is "one card: title, one sentence, no icon stack".
- STYLE-GUIDE §10 Writing: "Sentence case everywhere"; "A button says what happens"; "errors say what went wrong and what to do"; it is a **session**, never a chat.
- STYLE-GUIDE §5.1/5.3: below the shell's `lg` breakpoint (`desktop.matches` false) an open view fills the screen; desktop docks it.
- Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`. Wrap `localStorage` access in try/catch (already done in Layout; keep it).
- `socket.off(event)` with no handler removes every listener app-wide; always pass the handler. `$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`.
- An `$effect` that calls a store method must not read state that method writes (wrap the call in `untrack`, as the existing effects do).
- Comments state the rule, never history (a conformance test fails on "no longer", "used to").
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write`. Never `npm run build`, `npm run sdk:build`, vite dev or preview. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited.
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build.)

## Report
Write it to `plans/REPORT-ux-A-w2-2026-11-28.md` and also return it as your final message: changed files with file:line, every sentence a person can read marked ★, tests run with real pass/fail counts and log paths, prettier results, assumptions, Noticed-not-done.
