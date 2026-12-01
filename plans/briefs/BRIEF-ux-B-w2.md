# BRIEF ux-B-w2 — New session starts, Characters cards, Docs release notes — 2026-11-28

`lane-worker` under supervisor ux-B. Repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal (three items; all wording below is fixed by the supervisor, use it exactly)

### 5. New session form: a start that cannot apply is disabled, with its reason; the genre star says what it does
`src/lib/client/components/sessionForms/CreationModePicker.svelte` draws the four creation modes as `role="radio"` buttons. **Branch** and **Next chapter** follow one of the person's own sessions of the chosen genre (`followableSessions(sessions, { genreId, mode })` in `creationModes.ts`).
- When `followableSessions` for that mode is empty, its row is a disabled radio (`disabled` on the button, plus `aria-disabled="true"`), drawn muted (`opacity-60` or the muted text stop; no hover background), and under the mode's line it says why, in a `text-xs` muted line inside the button: **Branch** → `You have no ${genreName} sessions to branch yet.`; **Next chapter** → `You have no ${genreName} sessions to follow yet.` (the same words the follow section already uses). No start is removed: all four rows stay listed. **New session** and **New world** are never disabled by this.
- A disabled row that is already the selected mode (a genre's proposal can preselect it) stays `aria-checked="true"` and shows the same reason; the existing follow section and Start's blocker line keep working as today. Do not change `createSession.svelte.ts`.
- Compute the candidate counts once per mode in a `$derived` (e.g. a record keyed by mode), not inside the `{#each}` body repeatedly.
- **The genre star** in `src/lib/client/components/sessionForms/StartSessionForm.svelte` (~line 2036-2058, the `starGenre` button; it already has `aria-pressed`): make the accessible name constant and the title say what it does:
  - `aria-label={`Make ${g.name} your usual start`}` in both states (the pressed state is carried by `aria-pressed`);
  - `title={starred ? `${g.name} is your usual start: it is chosen for you each time. Press to unstar.` : `Make ${g.name} your usual start: it is chosen for you next time.`}`
  - Change nothing else in StartSessionForm (the preset star stays as it is).
- Tests in `src/lib/client/components/sessionForms/startSessionModes.dom.test.svelte.ts` (extend its `render` helper with an option for the `sessions` prop, default unchanged):
  - with `sessions: []`: Branch and Next chapter rows are `disabled`, carry `aria-disabled="true"`, and their text contains the two reasons for the genre `Troupe`; New session and New world are not disabled;
  - with a session of another genre only: still disabled (sessions are per genre);
  - with the existing `SESSIONS`: neither is disabled (existing tests keep passing unchanged);
  - the genre star: `aria-label` is `Make Troupe your usual start` before and after pressing; `title` matches the two strings above.

### 6. Characters cards: the reach line wraps; the Card chip says what it marks
`src/lib/client/components/listItems/CharacterRowItem.svelte`. The chip text `Card` comes from `chipsOf` (`sidebars/characterRowsView.ts`): it marks a row that has a **character card**; a cast member with no card has no chip and lives only in its lorebook (STYLE-GUIDE §6.4 "A Characters row").
- **Card layout** (the `{:else}` branch, ~line 288-303): the reach line (`{reach}`, e.g. "In Session with Nell Haverly's notes") is a meta-line fact, and STYLE-GUIDE §6.4 says facts "are never cut". Replace its `truncate` so it wraps: the row becomes `flex flex-wrap items-center gap-x-1.5 gap-y-0.5`, the reach span `min-w-0 break-words` (no truncate, no clamp), the chip `shrink-0`.
- **The Card chip's title**, in both layouts, only when the drawn chip is the Card chip (`row.hasCard`; i.e. `chips.first === "Card"` from a card row — tags are never titled this way): `title="Has a character card. One without a card exists only in its lorebook."`. `Badge` passes `title` through (`...rest`).
- Tests in `src/lib/client/components/listItems/characterRowItem.dom.test.ts`: the Card badge has that title in list and card layouts; a card-less row's first tag chip has no such title; in card layout the reach line's element has no `truncate` class and a long session name is in the DOM whole.

### 7. Docs sidebar: release notes in one collapsed group, newest first
The Help view's index (`src/lib/client/components/sidebars/HelpSidebar.svelte`, snippet `pageIndex`, ~line 535-600) draws the compiler's nav groups (`docsManifest.nav`). The groups come from `GUIDE_ORDER` in `scripts/build-docs.js` (~line 186-250); `src/lib/generated/docs/` is generated and gitignored: never edit it.
- **Generator**: in `GUIDE_ORDER`, take the four `release-notes/…` slugs out of **Reference and help** and add a sixth order group after it: `{ group: "Release notes", pages: ["release-notes/0.6.0-pr-7", "release-notes/0.6.0-pr-6", "release-notes/0.6.0-pr-3", "release-notes/0.6.0-pr-1"] }` (newest first). Add a one-line comment saying the group lists newest first and that Help shows it folded.
- **Sidebar**: a nav group whose pages all have slugs under `release-notes/` is drawn **folded by default**: its heading is an `h3` holding a `<button type="button" aria-expanded aria-controls=…>` that uses `ListGroupLabel`'s look (`text-surface-600-400 flex min-w-0 items-baseline gap-2 px-3 pt-4 pb-1 text-xs`, full width, left-aligned, a 14px `ChevronRight` before the label that turns 90° when open, `motion-reduce:transition-none`), with the label and the page count as the trailing muted `text-meta` text (e.g. `4`). Its list (the same `role="list"` of `SidebarListItem` rows as every group, `id` = the button's `aria-controls`, `aria-labelledby` pointing at the heading) renders only while open. It opens by itself when the page being read (`slug`) is in it. Every other group renders exactly as today. Keep the open state as component `$state` (no storage). Put the "is this a folded group" test in one small pure exported function in `src/lib/client/components/sidebars/helpLinks.ts` (e.g. `isFoldedDocsGroup(pages: readonly string[]): boolean` — true when non-empty and every slug starts with `release-notes/`), with a doc comment stating the rule, and test it in `helpLinks.test.ts`.
- Also make sure the Previous / Next ("Reading on") logic still works within the new group (it reads `docsManifest.nav`, so it should without change; check).
- Tests:
  - `src/lib/client/components/sidebars/helpLinks.test.ts`: `isFoldedDocsGroup` true for the four release-notes slugs, false for a mixed group and for an empty list.
  - `scripts/buildDocsOrder.test.ts` (new, unit): import `GUIDE_ORDER` from `./build-docs.js` (its compiler imports are dynamic, so importing is cheap) and assert the last group is `Release notes`, it holds every file in `docs/release-notes/` (read the directory with `fs.readdirSync`, strip `.md`, prefix `release-notes/`), newest first (sort by the numeric suffix after `pr-` descending), and no other group lists a `release-notes/` slug.
  - `src/lib/client/components/sidebars/helpSidebarReleaseNotes.dom.test.svelte.ts` (new): mount `HelpSidebar.svelte` with `vi.mock("$lib/shared/utils/docsIndex", …)` returning a small fixture manifest (two groups: `Reference and help` with one page, `Release notes` with two `release-notes/…` pages) and `getDocMeta`/`loadDocHtml` stubs; provide whatever context the view reads (`JUMP_CONTEXT` → a stub with `registerScope: () => () => {}` etc.; read the component's `getContext` calls first) and mock `$app/state` / `$app/navigation` as needed. Assert: the release-notes heading button has `aria-expanded="false"` and its pages are not in the DOM; clicking it shows them, newest first, and sets `aria-expanded="true"`; the other group's page shows without any click. If mounting the whole view needs more than ~40 lines of stubs, stop and report instead of forcing it.

## Files owned (edit only these)
- `src/lib/client/components/sessionForms/CreationModePicker.svelte`
- `src/lib/client/components/sessionForms/StartSessionForm.svelte` (the genre star's `aria-label` and `title` only)
- `src/lib/client/components/sessionForms/startSessionModes.dom.test.svelte.ts`
- `src/lib/client/components/listItems/CharacterRowItem.svelte`, `src/lib/client/components/listItems/characterRowItem.dom.test.ts`
- `scripts/build-docs.js` (`GUIDE_ORDER` only)
- `src/lib/client/components/sidebars/HelpSidebar.svelte` (the `pageIndex` snippet and the state it needs)
- `src/lib/client/components/sidebars/helpLinks.ts`, `src/lib/client/components/sidebars/helpLinks.test.ts`
- New: `scripts/buildDocsOrder.test.ts`, `src/lib/client/components/sidebars/helpSidebarReleaseNotes.dom.test.svelte.ts`

## Files readable
Anything in the repo. Especially `creationModes.ts`, `characterRowsView.ts`, `Badge.svelte`, `panels/ListGroupLabel.svelte`, `SidebarListItem.svelte`, `docs/release-notes/`.

## Out of scope
`createSession.svelte.ts`, the preset star, the Characters list layout's other parts, Document View's docs index, regenerating the docs (the supervisor does it), STYLE-GUIDE.md and docs/*.md (the supervisor edits those), anything under `src/lib/server/`, `Layout.svelte`, the session page.

## Rules (binding, quoted from the project rules)
- STYLE-GUIDE §6.4 (meta line): "the **facts** (`items`) follow at 12px and are never cut, so a row's date always shows however long its last line."
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name"; "Selection is announced: … `aria-checked` on filter rows, `aria-expanded` on anything that opens."; "Never an interactive inside an interactive."; "Nothing is hover-only."
- STYLE-GUIDE §10: "Sentence case everywhere"; "Help is one sentence. A second sentence is a docs link's words, a field's `title`, or gone."
- STYLE-GUIDE §6.4 folder header: "The header is a `<button aria-expanded>` that collapses the group."
- STYLE-GUIDE §8 motion: honour `prefers-reduced-motion` (`motion-reduce:` variants).
- "It is a **session**, never a *chat*." "No other-product names in any repo file."
- "Comments state the rule, never history (a conformance test fails on "no longer", "used to")."
- No new setting, table, migration, socket event or published name.
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`."
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler."
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- Views never call `toaster`.
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write` (use `npx prettier --check <file>`). Never `npm run build`, `npm run sdk:build`, `npm run docs:build`, vite dev or preview. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never edit `src/lib/generated/`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build.)
- Tests only in this form, never `-u`, never piped into `head` (another lane shares the lock; long waits are normal; never bypass it):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-B-w2-N.log 2>&1"`
  then read the log with the Read tool.
- A reference fixture (anything under `fixtures/`) is never edited.

## Stop and ask when
A rule above blocks the fix, a test outside your files fails because of your change, a new name/setting seems needed, or the code does not match this brief's description. Report instead of guessing.

## Done means
Green: `startSessionModes.dom.test.svelte.ts`, `characterRowItem.dom.test.ts`, `characterSummaryLine.dom.test.ts` (neighbour), `helpLinks.test.ts`, `scripts/buildDocsOrder.test.ts`, `helpSidebarReleaseNotes.dom.test.svelte.ts`, plus `src/lib/client/components/sidebars/characterRowsView.test.ts` and `scripts/release-meta.test.ts`. `npx prettier --check` on every file you changed (report; fix only your own lines).

## Report
Your final message: changed files with line numbers, each user-readable string you added, tests run with pass/fail counts and log paths, anything not done and why, Noticed-not-done.
