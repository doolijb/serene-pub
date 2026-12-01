# BRIEF ux-B — Home, lists and titles — 2026-11-28

`lane-supervisor`. Go: owner 2026-11-28 "Fix/improve all" on the UX review. Runs beside lane ux-A.

## Goal (plan items 4, 5, 6 except the session page, 7, 8, 9, 11)
1. **Home character card → Sessions.** The card sets only `digest.sessionCharacterId` (`src/routes/+page.svelte` ~586-590) and the filter checks only `sessionCharacters` (`src/lib/client/components/sidebars/SessionsSidebar.svelte` ~659-664); persona matching is a separate `searchByPersonaId` path. Make a character filter match sessions where that character is played by a person as well as by the model, in the browser, so tapping your own persona on Home lists the sessions you play it in. No server change.
2. **Home reflows beside a docked panel.** With Sessions docked (after **New session**) at 1440 wide nothing on Home is clipped at the right edge (screenshot `d2-new-session.png`). STYLE-GUIDE §5 has the container-query rules: Home must respond to the space it has, not the viewport.
3. **Page titles: one pattern, page first: "<page> — Serene Pub".** Today "Sessions — Serene Pub" but "Serene Pub - Get started", "Serene Pub - Not Found"; Home keeps "Get started" after onboarding (title at `src/routes/+page.svelte` ~1727); every Admin section is "Admin — Serene Pub" and every docs page "Documentation — Serene Pub". Fix: Home is "Home — Serene Pub" once onboarding is done ("Get started — Serene Pub" during it); each Admin section "<Section> — Admin — Serene Pub"; each docs page "<Doc title> — Documentation — Serene Pub"; any other "Serene Pub - X" title follows the pattern. The session page (`src/routes/sessions/[id]/+page.svelte`) is lane ux-A's: do not edit it. If one shared helper already builds titles, use it; do not add a new abstraction for two call sites.
4. **List pages use one width.** Sessions and Lorebooks sit in a narrow centred column while Characters and Connections use the wide one (screenshots `d-lorebooks.png`; compare the four pages). Find the rule in STYLE-GUIDE §5/§6 for list pages; make the pages follow it; if the guide has no rule, propose one (★) in the report, apply the wide one, and add the sentence to STYLE-GUIDE.
5. **New session form.** A start that cannot apply yet is disabled with its reason in words (Branch and Next chapter when the person has no session to follow); the star beside each genre has a title and accessible name saying what it does. Read `docs/sessions.md` on session starts first; no start is removed.
6. **Characters cards.** The line "In Session with N…" is cut off and the "Card" chip's meaning is not given: let the line wrap or shorten it in words (★), and give the chip a title saying what it means (find what it marks first).
7. **Docs sidebar.** Pre-release notes (pr-1, pr-3, pr-6, pr-7) are not listed one by one to every reader: one collapsed "Release notes" group, newest first. Find how the sidebar is generated (`src/lib/generated/docs/` is generated: change the generator or the sidebar component, never the generated files by hand; if regenerating needs a command, say which and run it only if it is not a build).

## Files owned
`src/routes/+page.svelte` (Home parts and its title only; lane ux-C will edit onboarding later, so leave onboarding's markup and logic alone); `src/lib/client/components/sidebars/SessionsSidebar.svelte`; the list pages and panels for Sessions, Lorebooks, Characters, Connections (their width wrappers only); the new-session form component(s); the characters card component; the admin shell's title and the docs route's title and sidebar; a title helper if one exists; tests for these; `STYLE-GUIDE.md` (list-width rule, title rule), `docs/getting-around.md` and `docs/sessions.md` if behaviour described there moves.
**Not yours (lane ux-A is editing them now):** `src/lib/client/components/Layout.svelte`, `src/routes/sessions/[id]/+page.svelte` and the session page's components, `src/lib/server/utils/generationStatus.ts`, `src/lib/client/admin/sections/overview/Page.svelte`, anything under `src/lib/server/`.

## Out of scope
Onboarding, the lorebook workspace's entry lists and filter chips (lane ux-D), the phone session page, renaming any genre, the version number.

## Done means
Targeted tests for: the persona filter; Home at a narrow container (the dom test asserts the layout class/rule you rely on); titles for Home, an Admin section, a docs page; a disabled start with its reason; the docs sidebar group. Plus every existing test file beside the code you changed.

## Rules for this lane (all binding)
- Read first: `.claude/guides/multi-agent.md` (you are a supervisor), `plans/PLAN-ux-pass-2026-11-28.md` (whole file, including the challenger round), `plans/REVIEW-ux-2026-11-28.md` and its screenshots in `plans/review-ux-2026-11-28/`. Read down what your items trigger: STYLE-GUIDE.md by section (§5 Layout, §6 Components, §9 Accessibility, §10 Writing as needed), the `docs/<area>.md` you change, NOMENCLATURE §1/§24/§25 before any new name.
- At most 2 `lane-worker` agents at once. Each worker brief carries its rules inline.
- No migration, no new setting, no new table, no new socket event, no new published name: if one seems needed, STOP and report with options.
- Standing rulings: members never see or touch model plumbing (connections, models, sampling, loadouts); it is a session, never a chat; one domain context per event family is the only place that toasts, views never call `toaster`; toasts must not cover actions; no other-product names in any repo file; browser code runs on plain-http LAN and phones (no `crypto.randomUUID`, no `navigator.clipboard`); `socket.off(event)` always with the handler; `SvelteSet`/`SvelteMap` for reactive sets and maps.
- Comments state the rule, never history (a conformance test fails on "no longer", "used to").
- Edit-tool edits only. Never `git` anything but `diff`/`status`/`log`. Never `prettier --write` (use `npx prettier --check <file>`). Never `npm run build`, `npm run sdk:build`, vite dev or preview. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never `pkill -f`; never `kill -9`. Nothing in `../serene-pub-sdk` is edited.
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane needs no sdk:build.)
- Tests only in this form, never `-u`, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-B-N.log 2>&1"` (another lane shares the lock: long waits are normal; never bypass it).
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-B-tsc.log 2>&1` (errors only in the other lane's files are not yours: say so). Also `npm run check` output for the svelte files you changed if tsc does not cover them.
- Every changed behaviour gets a test beside the neighbours (dom tests follow the `*.dom.test.svelte.ts` pattern already in the folder). Existing tests that pinned the old wording are updated, with the reason in the report.
- A reference fixture (anything under `fixtures/`) is never re-recorded or edited: if one fails, STOP and report.

## Report (your final message; you cannot write report files, so put everything in it)
Per item: what changed, file:line; every sentence a person can read, marked ★; tests run with real results and log paths; tsc summary; what was NOT done and why; **Noticed, not done**; anything queued for another lane.
