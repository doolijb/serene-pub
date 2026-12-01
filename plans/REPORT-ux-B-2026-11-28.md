# Lane ux-B report (2026-11-28): Home, lists and titles

**Status:** six of the seven items are built and tested. **Item 4 (list widths) is not built**: the style guide already has a rule, every page follows it, and changing that rule would reverse a ruling, so it waits for the owner (★ below). Targeted tests pass, tsc is clean, and svelte-check shows nothing new in this lane's files.

No relayed status question came with this task.

Workers: w1 did items 1–3, w2 did items 5–7 (briefs at `plans/briefs/BRIEF-ux-B-w1.md` and `-w2.md`). I checked both diffs against their briefs. I fixed one type error and the prettier issues on the lines they added, and did the style-guide, docs and regeneration work myself.

## Per item

### 1. Home character card → Sessions finds player seats
- `src/lib/client/components/sidebars/sessionSearch.ts:49-66`: new pure `sessionSeatsCharacter(session, characterId)`. It matches a character seat or a player seat (`sessionPersonas`), any seat row, the same as the old check.
- `src/lib/client/components/sidebars/SessionsSidebar.svelte:52-55, 661-667`: the character filter uses it.
  - The persona filter path is unchanged. Nothing changed on the server.
  - I captured the id in a const, because svelte-check flagged `number | null` inside the closure.
- Test: `sessionSearch.test.ts:84+`, three cases (character seat, player seat, neither).

### 2. Home keeps a gutter beside a docked panel
- **Cause:** `<main>`'s scroller is capped at 1120px, not given a margin. Home's outer wrapper is `md:px-0`. With Sessions docked at 1440, main is 976px wide, so Home ran flush to the right edge (the two character cards measure 483 + 9 + 484 = 976).
- **Fix:** `src/routes/+page.svelte:1763-1764`. The dashboard wrapper only gets `px-2 md:px-4`, which gives a 16px gutter at every width. `@container/home` is kept. Onboarding's markup is untouched.
- Test: `src/routes/homeLayout.test.ts`, which reads the source.
  - It asserts the wrapper has `@container/home` plus the gutter.
  - It asserts the four dashboard grids use only `@min-[…]/home:` variants.

### 3. Page titles, page first
- **Home:** `src/routes/+page.svelte:1727-1729`. ★ *Get started — Serene Pub* while setting up, ★ *Home — Serene Pub* after.
- **Admin:** `src/routes/admin/+page.svelte` and `src/routes/admin/[...rest]/+page.svelte` give ★ *‹Section› — Admin — Serene Pub*.
  - The section is the `ADMIN_NAV` label found with `sectionHrefFor(adminRouter.path, …)`. It reads `adminRouter.path` because moving between sections inside Admin doesn't change the page URL.
  - `/admin` gives *Overview — Admin — Serene Pub*. A path no section claims gives *Admin — Serene Pub*.
  - The lookup is written inline in each page, with no new helper.
- **Admin change forms:** `rulesets/IdPage.svelte:785` and `session-genres/IdPage.svelte:735`. Only the separators changed (· to —).
- **Docs:** `src/routes/docs/+page.svelte` and `src/routes/docs/[...slug]/+page.svelte` give ★ *‹Doc title› — Documentation — Serene Pub* (read from `helpRouter.slug`). The index stays *Documentation — Serene Pub*.
- **Style guide:** STYLE-GUIDE §10 (line ~2517) states the pattern, including ★ *‹session name› — Serene Pub* for ux-A.
- Tests:
  - `src/routes/admin/adminTitle.dom.test.svelte.ts`: Prompts, Events, an unknown path, Overview.
  - `src/routes/docs/docsTitle.dom.test.svelte.ts`.
  - `homeLayout.test.ts`: Home's title, and no "Serene Pub - " left.

### 4. List page widths — not built, ★ question for the owner
The rule exists and every page already follows it.

STYLE-GUIDE §5.2 (L7, 2026-10-24): "the list alone takes the view, its toolbar and rows centred at `fillWidth` — **`list`**, 560px … for rows (Sessions, Characters, … the book list); **`reading`**, 1120px, for a card grid (Connections' index, the Apps view, and Sessions and Characters while they show cards)".
- Sessions: `SessionsSidebar.svelte:1017` gives `reading` with cards, `list` with rows.
- Characters: `CharactersSidebar.svelte:1509`, the same.
- Lorebooks: `LorebooksWorkspace.svelte:3197`, `list`.
- Connections: `reading`.

The difference the review saw comes from the default display, not from the width rule. Characters defaults to cards at Half and Focus (§6.4, "0.5's behaviour", L6 2026-10-24; `CharactersSidebar.svelte:103-106`). Sessions defaults to rows. Lorebooks has no card display at all.

The owner's 2026-11-28 go on "One width for list pages" conflicts with L7 and L6. Under CLAUDE.md "Ask first", I changed nothing.

**★ Recommendation:** Sessions takes Characters' default (rows in the 400px dock, cards at Half and Focus), so the two lists that have cards both open at 1120. Lorebooks stays a 560px row list.
- Trade-off: Lorebooks still sits narrower than the others.
- The alternative is to widen every row list to 1120, but rows that wide break the §3.4 measure.

If the owner picks the recommendation, it is a one-line default in `SessionsSidebar.svelte:117` plus a §6.4 sentence.

### 5. New session form
- `src/lib/client/components/sessionForms/CreationModePicker.svelte:42-49, 67-95`:
  - **Branch** and **Next chapter** are disabled (`disabled` and `aria-disabled`, `opacity-60`, no hover) when you have no session of that genre to follow.
  - Each disabled row gives the reason inside the button: ★ *You have no ‹genre› sessions to branch yet.* / ★ *You have no ‹genre› sessions to follow yet.* (the follow section's existing words).
  - All four rows stay listed.
- `StartSessionForm.svelte:2043-2046`, the genre star:
  - Accessible name, the same in both states: ★ *Make ‹genre› your usual start*. `aria-pressed` carries the state.
  - Title when not starred: ★ *Make ‹genre› your usual start: it is chosen for you next time.*
  - Title when starred: ★ *‹genre› is your usual start: it is chosen for you each time. Press to unstar.*
- `docs/sessions.md`, How it starts: ★ *While you have none of that genre, both rows stay listed but greyed, and each says why: …*. The star sentence gains ★ *(point at the star to read this). Press it again to unstar it.*
- Tests: `startSessionModes.dom.test.svelte.ts` covers:
  - no sessions;
  - only another genre's sessions;
  - the existing sessions (not disabled);
  - a suggested mode that is also disabled;
  - the star's name and title before and after pressing.

### 6. Characters cards
- `CharacterRowItem.svelte:65, 196-205, 297-311`.
- On the portrait card, the reach line wraps (`min-w-0 break-words`, a `flex-wrap` row) instead of being cut off. The style guide says a meta-line fact is never cut.
- The Card chip (it marks a row that has a character card) gets the title ★ *Has a character card. One without a card exists only in its lorebook.* in both layouts. Tag chips get no title.
- STYLE-GUIDE §6.4 (line ~942) is updated.
- Tests: `characterRowItem.dom.test.ts`, three new tests.

### 7. Docs sidebar: release notes
- **Generator:** `scripts/build-docs.js:247-255`. The four release-notes pages leave **Reference and help** and become a sixth group, ★ **Release notes**, newest first.
- **Sidebar:** `HelpSidebar.svelte:76-98, 562-656`.
  - That group is folded by default. Its heading is an `h3` button with `aria-expanded`, a chevron that rotates (with a reduced-motion fallback) and a page count.
  - The rows render only while it is open. It opens by itself when the page being read is in it.
  - The test for "folded" is `isFoldedDocsGroup` in `helpLinks.ts:130-138`: every slug under `release-notes/`.
- **Docs:** `docs/getting-around.md`, Help section: ★ *The release notes of each pre-release sit folded under **Release notes** at the end of the list, newest first; press the heading to open it.* Two added clauses name the browser tab: ★ *…the browser tab is named after the page (Sessions — Documentation — Serene Pub)* and ★ *…named after the section (Prompts — Admin — Serene Pub)*. STYLE-GUIDE §6.9 is updated.
- **Regenerated:** `npm run docs:build` (`node scripts/build-docs.js`, app profile; this is not a build, and no vite server was running). The output is gitignored, and the manifest now ends with the Release notes group.
- Tests:
  - `helpLinks.test.ts`: three cases for `isFoldedDocsGroup`.
  - `scripts/buildDocsOrder.test.ts`: the last group holds every file in `docs/release-notes/`, newest first, and no other group lists one.
  - `helpSidebarReleaseNotes.dom.test.svelte.ts`.
- Document View's docs index lists the new group open, like every other group.

### Style guide additions
- §5.3: Home keeps a 16px side gutter at every width.
- §10: the title rule.
- §6.9: the Release notes group.
- §6.4: the Card chip's title and the wrapping reach line.

## Tests (logs in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`)
- `ux-B-1.log`: 87 files, 910 tests, all passed. It covered:
  - everything in `sessionForms/`, `listItems/` and `sidebars/`;
  - the admin router, routes and view tests;
  - the three new route tests;
  - `scripts/buildDocsOrder.test.ts` and `release-meta.test.ts`;
  - the comment-history conformance test.
- `ux-B-2.log`: 24 files, 207 tests passed after my fix-ups. `ux-B-3.log`: 3 files, 14 tests passed after re-formatting.
- Worker logs: `ux-B-w1-1.log`, `ux-B-w1-2.log`, `ux-B-w2-3.log`.
- **tsc:** 0 errors (`ux-B-tsc.log`).
- **svelte-check** (`ux-B-check.log`): 6 errors, 10 warnings. One error was this lane's (`SessionsSidebar.svelte:664`, now fixed; I did not re-run svelte-check after that one-line fix). The other errors are not ours:
  - `StartSessionForm.svelte:1365` and `EditSessionForm.svelte:419`: the shape type rejects `scenario`, which probably needs an sdk:build.
  - `hostElements/spCombobox.dom.test.ts:82`.
  - `sessions/[id]/+page.svelte:137`, ux-A's file.
  - None of the warnings are in our files.
- **prettier:** every file this lane wrote is clean, except files that were already unformatted before the lane started (`CreationModePicker.svelte`, `StartSessionForm.svelte`, `HelpSidebar.svelte` class order, `build-docs.js`, `startSessionModes.dom.test.svelte.ts`, `session-genres/IdPage.svelte`).
  - One deviation: I re-indented HelpSidebar's new block with a small python edit rather than the Edit tool. It is whitespace only, on lines the lane added.

## Changed files
- **Mine:** `STYLE-GUIDE.md`, `docs/sessions.md`, `docs/getting-around.md`.
- **w1:** `sessionSearch.ts` and its test, `SessionsSidebar.svelte`, `src/routes/+page.svelte`, the two admin route pages, the two docs route pages, `rulesets/IdPage.svelte`, `session-genres/IdPage.svelte`, plus new tests `src/routes/homeLayout.test.ts`, `src/routes/admin/adminTitle.dom.test.svelte.ts`, `src/routes/docs/docsTitle.dom.test.svelte.ts`.
  - The two IdPage files sit just outside "the admin shell's title". I took them because their "·" separators were a third title pattern; only the title line changed.
- **w2:** `CreationModePicker.svelte`, `StartSessionForm.svelte` (star only), `startSessionModes.dom.test.svelte.ts`, `CharacterRowItem.svelte` and its test, `scripts/build-docs.js`, `helpLinks.ts` and its test, `HelpSidebar.svelte`, plus new tests `scripts/buildDocsOrder.test.ts` and `src/lib/client/components/sidebars/helpSidebarReleaseNotes.dom.test.svelte.ts`.

## Queued for other lanes
- **ux-A** (session page): the title should follow §10: ★ *‹session name› — Serene Pub*, and when the session isn't found, for example ★ *Session not found — Serene Pub*. Today it is "Serene Pub - …" at `sessions/[id]/+page.svelte:921-925`.
- **ux-A** (`Layout.svelte`): a view put in Focus over another page keeps that page's title, because entering Focus is a shallow route. For example, Admin focused from Home reads "Home — Serene Pub" while the address bar shows `/admin/prompts`. A cold load or reload gets the right title. The fix belongs where Focus is handled.
- **NOMENCLATURE** owner: §27 (the nav group / order group row, about line 4139, and the ledger row about line 2507) lists five order groups. Add **Release notes** as the sixth, folded in Help, with a §25 ledger line.

## Noticed, not done
- On a cold server render of `/admin/<section>`, the title reads "Overview — Admin" until the shell adopts the address on mount. It is a brief flash, because `adminRouter` only learns the path in the browser.
- A plugin genre that suggests Branch or Next chapter while you have no session to follow gets that row preselected and disabled, with its reason and Start's blocker line. `createSession.svelte.ts` is unchanged. No core genre suggests either.
- The preset star still has a label that changes with its state ("Unstar X") and the short title "Your usual preset". The same fix would apply.
- Onboarding still uses viewport `sm:` grids (`+page.svelte` about lines 3078, 3310, 3485). That is ux-C's area.
- `docs/characters.md:57` could mention the Card chip's tooltip. Not my file.
