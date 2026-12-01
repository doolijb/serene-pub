# BRIEF ux-D — lorebook lists and Admin tap targets — 2026-11-28

`lane-supervisor`. Go: owner 2026-11-28 "Fix/improve all" on the UX review. Runs beside lane ux-C. Lane ux-B has finished and changed the Lorebooks list page's width wrapper: read `plans/REPORT-ux-B-2026-11-28.md` first and build on it.

## Goal (plan items 16, 17, 18, 19)
Screenshots: `d2-lorebook-open.png`, `d-lorebooks.png`. Read `docs/lorebooks.md` and NOMENCLATURE's lorebooks group before touching wording.
1. **Entry cards.** The chip reading "+ + +" / "+ +" has no label: find what it measures, and give it a title and an accessible name in words (★). If a legend already exists elsewhere in the workspace, point to it; do not add a new legend component.
2. **Filter chips.** A chip that would match nothing (count 0) is hidden, except the one currently selected. The chip "Vis Itineris library 51" beside "30 entries": find why the two counts differ and make what the chip says agree with what it filters (if it adds the library's entries to the list, the chip says so in words, ★).
3. **View buttons, bottom bar, list cards.** The five icon-only view buttons at the top right of an open lorebook get titles and accessible names. The bottom bar says "Nothing is dated yet, date an entry and the story time fills in here" beside "now · Wellday, 14 Mistfall, Year 412, 18:00": find what each half reports and reword so they do not read as a contradiction (★). On the Lorebooks list, the fit line ("Story: Perfect · Lair: Perfect · Dungeon Crawler: Perfect", "Freeform — the session chooses the rules") is left-aligned with the rest of the card, and the icon counts (people, lore, places) have titles and accessible names in words.
4. **Admin tap targets.** Admin › Pipelines (56 controls under 24 px at desktop width) and Admin › Loadouts (29): give controls a 24 px minimum target where the layout allows (STYLE-GUIDE §4 sizes; §9 accessibility). List what you changed and what you left small and why (inline text links inside a sentence are exempt).

## Files owned
The lorebook workspace's client components (entry list/card, filter chips, view switch, bottom bar) and the Lorebooks list card; Admin › Pipelines and Admin › Loadouts page components (target sizes only); tests for these; `docs/lorebooks.md` lines that describe what you change; STYLE-GUIDE.md only if a rule moves.
**Not yours (lane ux-C is editing them now):** `src/routes/+page.svelte`, the session page and its components, `Layout.svelte`.

## Out of scope
What a filter matches, how fit is computed, lorebook data, the timeline. Any server change.

## Done means
Targeted tests for: the chip's accessible name; zero-count chips hidden and the selected one kept; view button names; the bottom bar wording; the list card's counts' names. Plus every existing test file beside the code you changed.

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
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-D-N.log 2>&1"` (another lane shares the lock: long waits are normal; never bypass it).
  Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-D-tsc.log 2>&1` (errors only in the other lane's files are not yours: say so). Also `npm run check` output for the svelte files you changed if tsc does not cover them.
- Every changed behaviour gets a test beside the neighbours (dom tests follow the `*.dom.test.svelte.ts` pattern already in the folder). Existing tests that pinned the old wording are updated, with the reason in the report.
- A reference fixture (anything under `fixtures/`) is never re-recorded or edited: if one fails, STOP and report.

## Report (your final message; you cannot write report files, so put everything in it)
Per item: what changed, file:line; every sentence a person can read, marked ★; tests run with real results and log paths; tsc summary; what was NOT done and why; **Noticed, not done**; anything queued for another lane.
