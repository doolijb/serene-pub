# PROGRAMME (owner, 2026-11-15: "I need them all to be build out. Merge them into the updated plan where they belong.")

One ordered list of every lane ruled or directed on 2026-11-15. Detail lives in the plans named per phase; this
file is the order and the latest rulings. Each lane = brief → cold review → build → scope review → grouped
verification. Facts: `INVENTORY-session-settings-2026-11-15.md`, `INVENTORY-core-session-couplings-2026-11-15.md`.

## Latest rulings (owner's words, 2026-11-15 night) — these rule over earlier text in the detail plans

- **Line picker (reverses "I don't see a use for it" of the same day):** "Keep the line picker. Make it a button
  with a modal that pops out and allows the user to navigate the tree choose current, any time in between, or
  extend the lines in either direction."
- **Knowledge / presence leaks and where the filter lives:** "I expect you to close all the leaks as part of the
  sprint. When querying on a characters history/knowledge, have it be a toggle that's on by default, that way a
  modder can disable it if they want to do somethign custom. Since it's an SDK built-in, I'm thinking it should
  be in the query markup, not in the helper tooling that core genres use."
  ⚠ Against it, same day earlier: "build what we want best practice into our SDK helper (all features are opt in
  on invoke)" and opt-in "pipeline/node". The later words rule: the toggle is on the query, default on.
- **"The model decides":** "Maybe instead of "Model Decides", we can make that option a built-in event.
  Pipelines get registered to that event in the config, and each one becomes a new option in the dropdown."
  (Replaces relaxing the SDK's swap-fit rule.)
- **The step-time-limit switch must be visible when on:** "Yes, notification/activity, admin dashboard, and in
  the session activity/turn order widget."

- **Timelines and writes (owner, 2026-11-16; settles D46):** "I think we should enforce true type safety for
  dates." Then: "Genres must respect timelines if they are writing to the lore book. Refuse the fucking write if
  dated entries don't get a date". Lead's reading: the lorebook's timeline is the authority, at the write. On a
  lorebook that keeps a timeline, a write of anything dated (a history entry, a dated change, a scene's stamp)
  that arrives without a date is **refused with a sentence**, never written undated; whatever genre wrote it.
  No session is locked to a lorebook; the "stance" design (requires / excludes / either) is dropped except for
  the SDK telling an author, before run time, that a step writes dated lore without a date wired.
  Same day, two more: "This is what we are enforcing type safety on timelines lorebooks" (the guarantee is scoped
  to lorebooks that keep a timeline) and "Sessions are locked to one lorebook for now" (a session's lorebook
  does not change, so whether it has a timeline is a fact of the session: the run can be told it, typed; the
  lane verifies the code really holds a session to one lorebook and names every path that could change it or
  flip the lorebook's timeline switch under a live session).
  And: "Once the session starts, the lorebook can't be swapped." (a rule to enforce, not only to check: any
  path that swaps a started session's lorebook is closed, with a sentence).

- **A story's first date (owner, 2026-11-16, later; settles D47 and supersedes the "Year 1, day 1" worry of
  2026-11-11 by removing that default altogether):** "If the genre/preset supports undated, use undated by
  default. With dating on, default to real calendar. For an existing lorebook, default to the most recently
  active point. There shouldn't be a scenario where it defaults to 1-1-1. The exception would be if the
  genre/presets session init pipeline changes the date." Lead's reading: (1) a new lorebook made for a session
  starts with no timeline wherever its genre / preset allows that; (2) a new lorebook that does keep a timeline
  starts on the real calendar at today's real date; (3) a session on an existing lorebook starts at that
  lorebook's most recently active point; (4) no code path may fall back to year 1, month 1, day 1; (5) a
  genre's or preset's create pipeline may set another date. So a lorebook that keeps a timeline always has a
  date, play's writes are always dated, and the refusal of an undated write is a backstop.

- **Rulings page, 2026-11-16 evening (owner's answers; full quotes in `DISCUSS-LATER.md` rows D6–D59):**
  - **Prompts (D58, D59):** the session's owner picks a prompt and may read its wording ("There should be a
    preview button for prompts"); a guest sees nothing; outside a session only an administrator. A call offers
    only the prompts made for its own pipeline, plus its default. "Regular users shouldn't be able to choose
    advanced settings, like context templates etc. Such settings shouldn't be able to be set as user surfaced
    (admin only). SDK should ignore context/variable template exposure to users on build, possibly with a
    warning." "Guests can only see the session detail view, and manage cast/cards they own." New: a session
    option, for sessions that allow multiplayer, by which the owner lets guests add / manage their own
    personas and characters, or not.
  - **Who was there (D57, D21):** "It's up to the sessions scene management/compiler to determine who gets
    listed in the scene. For core catelogue, we will go with: Spoke at least once, and further filtering by
    cast members position. For dated lorebooks, we should also store the time the scene started and ended so
    we have the full window." A benched seat is not ruled out "if they were active at least once during the
    window and location didn't rule them out." Lead's reading: *position* = the place a cast member is in (the
    location slot), not a posture stat (declined 2026-11-14); the scene's stored cast list is the one answer
    queries read, and core's compiler fills it by that rule.
  - **Lorebook file (D37):** "Back them out. We aren't ready to re-enable exports." Lines in a format-3 key:
    yes in principle, not built until export returns.
  - **Dates:** a new session on an undated timeline lorebook starts today, shown, with a branch / date picker
    (D52b); "We should have/create a universal, highly polished and beautiful component that we can reuse for
    tree/time navigation." A genre / session sets its own fictional time when none is chosen, or a starter
    lorebook's current point offers it (D52a). The calendar's leap rule gets "a logic builder where operators
    can be set/chained" (D52d). Import and the notes fallback follow the undated default (D53a); Story's
    description says "story time when the lorebook keeps it" (D53b); the switch's words stand (D54); history
    entries are left out of a prompt while the timeline is off (D55).
  - **Time in query results (D56):** "no one has shipped a plugin, and we can still freely edit our core
    catelogue. Consider if the query param should always be on by default and deliver it's values or null when
    available. We need the same behavior to match across querying anything that could carry timelines/time."
  - **Knowledge:** a hand tie always wins over play's (D39); one knowledge switch per pipeline, under Advanced
    (D36); a tie play writes off Full is offered in Apply (D41).
  - **Others:** deleting a lorebook a session uses is refused, naming the sessions (D50); Edit stays always
    free (D14); whoever a run blocks may stop it (D15); Auto-advance on / off everywhere and Story keeps
    *Next turn* / *Whole round* (D6); the Line picker reading is right (D7).

- **State of the work the rulings page added (lead, 2026-11-17; each has `plans/REPORT-<lane>-2026-11-1x.md`):**
  built and scope-reviewed, lane tests only until full run 14 (running 2026-11-17): `io-2` (member-sheet keys
  backed out), `lb-1` + fix (deleting a lorebook in use is refused), `kn-5` + fix (a hand tie wins; one
  knowledge switch per pipeline), `tl-4` (undated-default paths, Story's description, history out of prompts
  with the timeline off, Dungeon Crawler's day label), `tm-1` and `tm-2` + fix (story time in what a run reads;
  the cast's `storyTime` declared in the SDK; presences ignored and compiled scenes kept with the timeline
  off), `gs-1` + fix (who reads prompts), `gs-2a` + fix (an administrator inside someone else's session is a
  guest; the compiled prompt is the owner's), `gs-3a` + fix (two guest seat switches, the freeze, a guest's
  card-less cast list). **Full run 14 on 2026-11-17** (27,224 passed; only the four tests left failing on purpose; SDK suite, Svelte
  check and build clean); both repos staged for the owner's commit. **Built since, lane tests only:** `kn-6` +
  fixes (play's ties in Apply, D41), `sdk-g7` (template exposure ignored with a warning, G7), `gs-2b` + fix
  (Edit session for a guest is the participants list; a guest cannot reorder seats), `gs-2c` + fix (the notes
  closed to a guest; a guest still manages the card they brought; the scene list sends a guest no summary
  text; administrators no longer receive other people's summary drafts), `gs-2d` + fix (controls that open the
  notes are absent for a guest in the shared widgets). `ss-3b-1` + fix (one rule for which prompts a model call offers; the table; the panel's write refuses what
  is not offered), `wt-1b` + fix lanes (a character reads only the scenes it was in: param `speakerInCast` on
  every read that can return a history day, judged once in the host's lore read). `rt-1` (a routine's `when` is applied), `perf-1` + fix and `perf-2` + fix (statements per reply: Story 2076 → 1036, the Lair 4668 → 2500; programme 0.5 done). **Full run 15 on 2026-11-17** over all of it: 27,414 passed; only the four tests left failing on purpose (one comment reworded by the lead); SDK suite the four known; Svelte check and build clean; **both repos staged again**. **After run 15 (2026-11-17):** `rp-1`; `perf-3` + fix and `perf-4` + fix (statements per reply: Story 1036 → 806, the Lair 2500 → 1928; a two-member push 338 → 220; remaining: the cast memo cleared around every host call and commit, `host.ts` 851–856, ~53 / ~102 per reply); `cpl-A` + fix (3.6 one definition of `STANDARD_GENRE_ID`; 3.8 summary registrations found by `summaryRegistrationOf` with a stated pick rule); UI walk of the built app with no model (`REPORT-walk-2026-11-17.md`) and its fixes `walk-fix-A`–`D` (phone switch scroll, guest toast and lorebook opener, stale prompt card, tab strip, one-press accounts turn-on through the new `sockets/runHandler.ts` so the admin logbook records it). `cpl-B1` HELD (a no-op until ★3.1-A; folds into `cpl-B2`). **Full run 16 on 2026-11-17:** 27,305 passed in `src` plus 395 in `scripts` and the egress check; only the three files left failing on purpose; Svelte check 0 errors; build clean; app repo staged again (SDK unchanged). New owner questions on the page: SM1–SM3, S3, S4. Open from the walk: entry inspector wording, `derived_inert` warnings in the delete refusal dialog, seeded admin created date, admin seeded at id 1, `AccountsCard.svelte` toasts from a view. **To build:** `gs-3a2` (the
  owner seats for a guest: waits on S1, S2 / D65), `gs-3b` (shared cards: waits on C1 / D68), `ss-3b-2`
  (prompt rows on every call: waits on the owner seeing the table and P1 / D69), `wt-1a` (who a scene lists:
  waits on B1, B2 / D70), the tree / time navigation component and the leap-rule builder (D52b, D52d: to
  propose), turn controls (D6; 2.3), the Line picker (D7; 2.5), routine groups (2.6), distances (1.6), cast
  Memory (1.5), idle-running (2.8), small repairs (2.9), phases 3 and 4. **Open with the owner (rulings
  page):** S1, S2 (D65), D64, W1 (D66), A1 (D67), C1 (D68), P1 (D69), B1, B2 (D70).

- **Rulings page, second round, 2026-11-16 (owner; full quotes in `DISCUSS-LATER.md` D60–D63):**
  - **Guests:** a guest sees the session page plus the full participants list read-only (G1); neither opens nor
    edits the session's notes (G2); Prompt details is for the session's owner and administrators only (G5); in
    another person's session an administrator is a guest (G6).
  - **Seats (G3, G4):** "Owners can also assign cast/cards they own to the guests. Guests can bring their own
    if enabled. Guests can grab the sessions/lorebooks cast members if also enabled. So two settings, both on
    by default. The genre still has to opt in to characters/personas since we still have to support the user
    as a speaker and envoys etc. Guests can't choose directly from the owners card list, but can choose from
    shared cards from other users, shared cards are copied into the lorebook unlinked." Off freezes guests'
    seats as they are.
  - **SDK (G7):** a spec that exposes a context / variable template to users: "ignored, with a warning"
    (softens today's error).
  - **Time:** no switch; time is always delivered, null when the lorebook keeps no timeline (T1); while the
    timeline is off, dated presences are ignored: everyone listed is present (T2); earlier scenes also include
    compiled scenes while the timeline is off (D60).
  - **Knowledge:** standing in a place wins over a hand *Kept from* (K1): as built.

- **Undated by default includes Story (owner, 2026-11-16; settles D48):** asked whether "If the genre/preset
  supports undated, use undated by default" includes Story: "Yes, story as well". So a new session's own
  lorebook starts **without** a timeline for every genre that does not require one (Story, Chat, Guide); a
  preset may still say `timeline: true`; the Lair and Dungeon Crawler require one. Existing sessions and
  lorebooks keep their switch. Lane `tl-3`, after `tl-2b`.

- **Dates, three more (owner, 2026-11-16; settles D49):** to the three questions (existing campaigns with no
  date; is "default to real calendar" the real calendar at today's real date, and how to fix the leap rule;
  Story: Minimal on a timeline lorebook): "1. Go with the safest option for existing lorebooks 2. Yes 3. User
  gets a choice, undated by default without an existing lorebook." Lead's reading: (1) existing sessions and
  lorebooks with no date are left exactly as they are; nothing dates them; for them only a history entry is
  refused, as today. (2) A new dated lorebook starts on the real calendar at today's real date (the owner's time
  zone); the leap-rule defect is fixed by **adding** a correct real calendar for new dated lorebooks, not by
  changing the built-in one in place (the safest option for existing lorebooks). (3) Starting a session with no
  existing lorebook, the person chooses story time on or off on the start form, off by default; on an existing
  lorebook that lorebook's own switch stands, and on a lorebook that keeps a timeline every genre and preset,
  Story: Minimal included, dates what it writes.

## How this file is kept (owner, 2026-11-15: "I want everything moving, and I don't want to hear "done" just for the rest of the sprint to get left behind and forgotten.")

- Every lane below has a **State**. The lead updates it when a lane is briefed, building, built, verified.
- A report to the owner says what is finished **and what is still open in this file**, every time. "Done" is said
  of the programme only when every row is verified or moved to `plans/DISCUSS-LATER.md` with the owner's word.
- Items that need the owner live in `plans/DISCUSS-LATER.md`; nothing waits silently anywhere else.

## Phase 0 — foundations first (owner, 2026-11-15: "perhaps you should first prioritize optimizing those files and the verification suite")

Done before Phase 0: `time-t6f` and `time-t7d` (+ fix lane) verified 2026-11-16 (full run 9: standing 21
failures only after four pinned expectations were updated; build, tsc, check clean).

| # | Lane | State |
|---|---|---|
| 0.1 | **Verification suite speed.** | **verified 2026-11-16** (`REPORT-fnd-1-2026-11-16.md`): full run 82.4 → 62.9 min (run 10, standing 21 failures only); `tsc` warm 8 s; `npm run check` 48 s. Follow-ups still open: 0.1b bootstrapped template (~7 min more; needs an option name ★), 0.1c one full run at 4 workers with the memory sampler, 0.1d `scripts/*.ts` and `vitest.config.ts` are in neither type-check pass |
| 0.2 | **Split the files every lane collides in**: `pipelines/runtime/bindings.ts` (>9k lines), `pipelines/runtime/host.ts` (>13k), `sockets/sessions.ts` (>11k), `sockets/narrativeGraph.ts` (>6k), `EditSessionForm.svelte` (~3.7k). Mechanical moves by area behind unchanged exports; no behaviour change; one file at a time, each verified; announced to the peer session before each. | mapped (`INVENTORY-file-splits-2026-11-15.md`): `bindings.ts` first (7 steps, 10.4k → ~1.4k lines), then `host.ts`, `sessions.ts`, `narrativeGraph.ts`, `EditSessionForm.svelte`; `bindings.ts` **split, built 2026-11-16** (`REPORT-fnd-2a-2026-11-16.md`): 10,363 → 2,009 lines + 7 files; pipelines and conformance tests show only standing failures; **verified 2026-11-16** (full run 11: standing failures only; build, tsc, check clean). `host.ts` **split, built 2026-11-16** (`REPORT-fnd-2b-2026-11-16.md`): 13,150 → 7,466 lines + 8 files, steps 1–5; step 6 (lore commits, ~1,500 lines) not done, it needs a getter for `turnMessageId`; scope review no objection; **verified 2026-11-16** (full run 12, 62 min: standing failures plus two pinned tests broken by `ss-7-fix`, fixed by the lead: a reply run is no longer announced as *working* at its start). `sessions.ts` **split, built 2026-11-16** (`REPORT-fnd-2c-2026-11-16.md`): 12,643 → 2,059 lines + 9 files, all 8 steps; lane tests green; confirmed by the Phase 0 full run. **From here a full run happens once per phase, not per lane (owner, 2026-11-16: "Can't you just build everything, then run verification last?"); each lane runs its own tests and `tsc`.** `narrativeGraph.ts` **split, built 2026-11-16** (`REPORT-fnd-2d-2026-11-16.md`): 6,194 → 453 lines + 5 files. `EditSessionForm.svelte` **split, built 2026-11-16** (`REPORT-fnd-2e-2026-11-16.md`): 4,167 → 3,168 lines + 9 files, rendered HTML identical in 81 states. **All five files split.** Still to do: the `host.ts` lore-commit step (~1,500 lines; needs a getter for `turnMessageId`). |
| 0.3 | **Standing test failures**: the 21 app files / 26 tests and the SDK's 4. Each is fixed, or deleted with the reason written down; the suite ends green so a run reads clean at a glance. | triaged 2026-11-16 (`INVENTORY-standing-failures-2026-11-16.md`: 22 stale expectations or environment, 1 comment ratchet, 1 unsure, 2 real defects that need the owner: D19, D20); **built 2026-11-16** (`REPORT-fnd-3-2026-11-16.md`): 18 of 19 files fixed, tests and comments only; left failing on purpose: `paramsSlotWiring` (D19), `panel/groups` (D20), `guideGrounding` (D22); scope review running; confirmed by the Phase 0 full run |
| 0.4 | **Walk what was built** in an isolated running instance (knowledge filter in Story and the Lair, dates in prompts, migrations 0166–0167, entry defaults, earlier walks owed) and one **upgrade of a copy of real data** by the recorded recipe. Findings become fixes or rows here. | to do after 0.1 |
| 0.5 | **Statements per reply** (Story ~2,040, the Lair ~4,580 per run, measured 2026-11-15): profile one reply, cut repeated reads. | to brief |
| 0.6 | **Import / export round trip**: a test that exports a lorebook with lines, dated links, knowledge ties and marks, imports it, and compares everything; fix what is lost (links' dates and lines today). | **built 2026-11-16** (`REPORT-io-1-2026-11-16.md`): every lorebook column classified and guarded (25 tables, 350 columns); round-trip, duplicate, overwrite and old-file tests; member sheets and aliases now survive a file; lines are **not** carried: ⚠ ruling conflict D37; other gaps D38 |
| 0.7 | **Docs against behaviour**: each `docs/*.md` page checked against its feature; false statements fixed (two found on 2026-11-15: locked settings, Tone "Before you start"). | **done 2026-11-16** (`REPORT-doc-1-2026-11-16.md`): all 47 pages, ~2,700 statements, ~80 sentences fixed; one code defect fixed by the lead (deep link to the step-time-limits card); D32–D34 for the owner. Follow-up 0.7b: the pages' in-flight lines after `ss-2a` and `io-1` land; ten cannot-tell items; a wrong comment in `genres.ts` ~1555; NOMENCLATURE's **Make a lorebook from it** label; three stale code comments |
| 0.8 | **Audit of the areas not touched on 2026-11-15** (connections and models, speech, image generation, the admin shell, plugins): read-only; findings land here or in DISCUSS-LATER. | audited 2026-11-16 (`REPORT-audit-untouched-areas-2026-11-16.md`): 7 findings; five fixed by lane `aud-1` (**built 2026-11-16**, `REPORT-aud-1-2026-11-16.md`, lane tests green; scope review running; confirmed by the Phase 0 full run); D25, D26 for the owner. 0.8b **built 2026-11-16** (`REPORT-clip-1-2026-11-16.md`): `copyText`, 14 copy sites, a guard test; `JobSheetSampling.svelte` deleted |
| 0.9 | **Bug (owner, 2026-11-16): after editing an earlier line, a swipe's reply still quotes the pre-edit text.** Cause: a routine still running when the reply is swiped lands its writes afterwards (`sockets/sessions.editedLineRerun.int.test.ts`, race case `it.fails`). **Ruled 2026-11-16:** "Shouldn't need to automatically stop/backtrack the routines etc if the activity is properly surfaced in the activity/turn bar"; then: "no, the button would still be disabled. But have the user manually stop what ever is running first". So: nothing is cancelled or taken back automatically; **while any run is in progress in the session, the actions that re-run or remove a reply are disabled** (lead's reading: swipe, regenerate, retake, Back, delete; the server refuses them too, as its busy door already does while a person's line is being answered, `sockets/sessions.ts` ~3163–3237), with words naming what is running; the person stops it on the Turn line (lane 2.7) or waits. ★ whether **Edit** is disabled too (lead: yes for the reply a run is reading and the lines before it, since an edit during a run is how the old words got filed). Built with lane 2.7, pulled forward to right after the `bindings.ts` split; the test's race case then asserts the refusal. | ruled; built with lane 2.7 |

## Phase 1 — finish the lorebook and knowledge sprint (`PLAN-entry-time-and-lines-2026-11-14.md` §11)

| # | Lane | State |
|---|---|---|
| 1.1 | `time-t7d` structured `date` / `dateDelta`, layouts per parent, calendar readable (and `time-t6f`: Story and the Lair place the knowledge filter, the warning, stored cast) | **verified 2026-11-16** |
| 1.2 | **Filters live in the queries.** Every SDK read that returns lore, links, places or history for a run that speaks as one cast member takes a toggle, on by default, for (a) what the character knows and (b) what it was there for; a modder switches it off per query. This closes every leak at the source: lore lanes, entity and vector search, the scene's place listing and ways, link-borne names (the link hop, `withLinks`), the triggers scan and recursion. `core:query/unknown-entries@1`, the `firsthandFor` / `firsthandBy` ports and the exclusions wiring in Story and the Lair are replaced. Cold review must settle: how a query learns the run's speaker; the presence rule that is safe as a default (lead: a scene's stored cast **or** spoke in it, so a silent listener keeps the scene); narrator and multi-voice steps read everything. | facts gathered (`INVENTORY-query-filters-2026-11-16.md`); cold review 2026-11-16 cut it in two: **`kn-2a` built 2026-11-16** (`REPORT-kn-2a-2026-11-16.md`): `knownToSpeaker`, default on, on every lore / link / place read; standing-place exception; knowledge leaks closed; `unknown-entries@1` removed; prompts byte-identical for unchanged data; lane tests green; scope review done and its fix lane `kn-2a-fix` **built 2026-11-16** (the off switch's working spelling documented and tested, core tools filtered, +3 statements explained); confirmed by the Phase 1 full run; D27, D28, D30, D31 for the owner; follow-up: a card-less seat's tool calls still read everything; **`kn-2b`** presence toggle, waits on D21 (benched seats are not in a scene's stored cast) |
| 1.3 | Attended-scene summaries as a core read (a character who missed part of a day); the shipped behaviour uses it | facts gathered 2026-11-16 (`INVENTORY-attended-scene-summaries-2026-11-16.md`): ruled 2026-11-14, not built; an unwired earlier attempt exists (*firsthand*: spoke in the scene; drops a whole day for one missed scene); **waits on the owner: what counts as attended** (D21 and D57) before a brief |
| 1.4 | Knowledge screens: **Known by** on the entry, **Knows** on the cast member (buttons + drag), bulk mark; hand kinds **Knows** / **Kept from**; SDK write API with recipes, placed by no shipped pipeline | facts gathered (`INVENTORY-knowledge-screens-2026-11-16.md`: the data layer exists, no socket, no screen, no SDK write); briefed in two halves, both in cold review 2026-11-16: `kn-4a` the screens, cut by cold review into **`kn-4a1` built 2026-11-16** (`REPORT-kn-4a1-2026-11-16.md`: the door, the **Not common knowledge** toggle, **Known by**, bulk mark; 374 lane tests green; scope review running; D39, D40, D45 for the owner) and **`kn-4a2` built 2026-11-16** (`REPORT-kn-4a2-2026-11-16.md`: the **Knows** tab, a two-zone pool with drag and a button for every drag; the three fixes; lane tests green), `kn-4b` the SDK write + recipes **built 2026-11-16** (`REPORT-kn-4b-2026-11-16.md`): outlet `note-entry-knowledge@1`, refuses over a hand tie, session-only when not on Full, taken back with its reply, three checked recipes; lane tests green, SDK suite standing failures only; scope review running; D41, D43 for the owner |
| 1.5 | Cast Memory (advanced fold) | to brief |
| 1.6 | Distances (*has been there* at scene close; step-count walk; two measurements as queries) | to brief |
| 1.7 | Timeline stance typed in the SDK (requires / excludes / either; values and writes typed to match; `validate()` refuses a mismatch) | facts gathered (`INVENTORY-timeline-stance-2026-11-16.md`); **re-scoped by the owner 2026-11-16** (see Latest rulings: refuse an undated write of dated lore on a lorebook with a timeline); facts gathered (`INVENTORY-undated-lore-writes-2026-11-16.md`); briefed (`briefs/BRIEF-tl-2.md`) and cut by cold review: **`tl-2a` built 2026-11-16** (`REPORT-tl-2a-2026-11-16.md`): nothing bypasses the lorebook lock (a guard test holds it; the two ruled moves allow-listed); `SessionSettingsV1.timeline` tells a run whether its session keeps a timeline; the timeline switch reported; found: deleting a lorebook in use clears sessions' lorebook (D50), `current-date` can appear with the timeline off (for `tl-2c`); D47 ruled 2026-11-16 ("A story's first date"); **`tl-2b` built 2026-11-16** (`REPORT-tl-2b-2026-11-16.md`: the most recently active point `storyStartOf`; Year 1 removed from history writes and scene filing, a guard test; it stopped on the calendar: the built-in one prints today's weekday wrong); **`tl-2d` built 2026-11-16** (`REPORT-tl-2d-2026-11-16.md`; lane tests and both prompt baselines green, no full run; scope reviewed, small fixes applied; its open points are D52); **`tl-3a` built 2026-11-16** (`REPORT-tl-3a-2026-11-16.md`: a new session's own lorebook keeps no timeline unless its genre requires one or its preset says so, Story included; existing data and the boot pass untouched; scope reviewed, a weak test and three doc sentences fixed by the lead; D53); **`tl-3b` built 2026-11-16** (`REPORT-tl-3b-2026-11-16.md`: the start form's **Keep a timeline** switch for a session with no chosen lorebook, create parameter `notesTimeline`, the date line; scope reviewed, five fixes built by `tl-3b-fix`; D54); lane tests only, no full run; **`tl-2c` built 2026-11-16** (`REPORT-tl-2c-2026-11-16.md`: one typed answer `loreWriteDateOf` (dated / timeless / undatable) for every pipeline lore write; items, entry updates, held changes and cast versions carry the story's day; a backstop refusal for rows that store a date; undatable lorebooks unchanged; scope reviewed, six fixes built); `tl-2d-fix` built (Time passes… on a story with no date is refused in words; the year-less history sentence restored); **`tl-2e` built 2026-11-16** (`REPORT-tl-2e-2026-11-16.md`: no story date in a prompt without a timeline; scope reviewed; `tl-2e-fix` building: no key on the published cast query, no extra statement, summary transcripts); D55; **full run 13 on 2026-11-16** (26,982 passed, 27 failed in 17 files; SDK suite and `npm run build` clean); lane `fnd-4` fixed or re-pinned every new failure but the Dungeon Crawler's day count (`REPORT-fnd-4-2026-11-16.md`: two real defects fixed); `io-2` built (member-sheet keys backed out of the lorebook file, D37a); building: `tl-4`, `lb-1` (refuse deleting a lorebook in use, D50), `kn-5` (a hand tie always wins, D39; one knowledge switch per pipeline, D36); to brief: `kn-6` (play's ties in Apply, D41: moves the row like a link, Back stops at Apply), prompts and guests (D58, D59), who was there (D57, D21), time in query results (D56), the tree / time navigation component and the leap-rule builder (D52b, D52d), turn controls (D6), Line picker (D7); D60 for the owner; `tl-4` briefed (import and notes fallback follow the undated default, Story's description, history out of prompts with the timeline off, Dungeon Crawler's day 1, the next-chapter re-pin) (no date in a prompt with the timeline off) (`briefs/BRIEF-tl-2d.md`: the real leap rule and a real calendar for new dated lorebooks; a new dated session starts today; the start form shows the date; the last Year 1 defaults; import / export of undated history); D51 for the owner; **`tl-3`** (undated by default, Story included; the start form's choice) briefed, after `tl-2b`; **`tl-2c`** (play's writes dated; the backstop refusal; no date in a prompt with the timeline off) unblocked 2026-11-16 (D48, D49 ruled), to brief after `tl-2b` reports; the first brief (`briefs/BRIEF-tl-1.md`) is superseded; earlier: cold review 2026-11-16 not launched (D46): whose stance (genre or preset), and whether any stance may promise a non-null date given "genres expect, never lock"; the review's five corrections are recorded in the brief |
| 1.8 | Admin debug switch: step time limits off, shown while on in notifications / activity, the admin dashboard and the session's Turn line | **built 2026-11-16** (`REPORT-dbg-1-2026-11-16.md`): migration 0168, SDK run option, Diagnostics card, Needs you item, standing notice, admin-only Turn line marker; lane tests green, SDK suite four known failures; scope review running; D24, D29 for the owner |

## Phase 2 — session settings (`PLAN-session-settings-cleanup-2026-11-15.md`)

| # | Lane | State |
|---|---|---|
| 2.1 | `ss-2` one store and one writer for session values | cold review 2026-11-16 cut it in two: **`ss-2a` built 2026-11-16** (`REPORT-ss-2a-2026-11-16.md`): `registrations.values` is the one store; the panel resolves in the run's order; boot pass `sessionOverrideFold`; lane tests green; scope review done and fix lane `ss-2a-fix` **built 2026-11-16** (one shared rule for what the run reads, called by the run, the panel, the fold and the attic; the fold never changes another address); D35, D42 for the owner; **`ss-2b` built 2026-11-16** (`REPORT-ss-2b-2026-11-16.md`): `writeGenreFields` / `writeRigour`, every writer routed, the preset switch atomic, a guard test; scope review running. The summaries half is dropped: already settled by the 2026-11-12/13 rulings |
| 2.2 | Prompt row per model call for every session owner (on by default) + two views (normal / in order of operation, one switch for the tab) | facts gathered 2026-11-16 (`INVENTORY-prompt-rows-2026-11-16.md`); briefed (`briefs/BRIEF-ss-3a.md`) and **held by cold review, not launched**: any member can read every prompt's name and wording today, a ratified rule that conflicts with later rulings (D58); prompt pools are per step type, so a row on every call would offer prose prompts to JSON routines (D59); the row count is double digits per genre. Waits on the owner (D58, D59) |
| 2.3 | Turn controls. **Turn order options are pipelines registered on one built-in core event** (🚧 "decide who speaks next"); each registration a genre or preset makes is one entry of the **Turn order** select, exactly one active per session; round robin, by user, random, narrator replies, a model-backed one and a genre's scripted one are all such pipelines; nothing implied; scripts per genre. **Auto-advance** on / off (★ still open: keep *Next turn* / *Whole round* as Story's own option). Charter (S10). Core's silent default goes. Importers map *manual* to Auto-advance off. | to brief |
| 2.4 | Locks shown read-only with their cause (reverses R32); locks honoured at run time | **built 2026-11-16** (`REPORT-ss-5-2026-11-16.md`): shown read-only in words with its cause on the Settings tab, Read aloud block and narrator cadence; one rule `settingLocksOf` makes a lock hold in the run, the panel and the form; scope review done and fix lane `ss-5-fix` **built 2026-11-16** (routines and background sampling honour a lock; a `null` lock shows what lies below); confirmed by the Phase 2 full run; D44 for the owner |
| 2.5 | Line picker as a button + modal over the lorebook's tree: pick a line's present, any time in between, or extend a line in either direction (to define with the owner: what "extend" creates) ; replaces the Line and Story clock rows | to brief |
| 2.6 | Routine groups: the group owns trigger, stacking, caps, sequential / async; routines keep order, mode, own settings; boot pass | to brief |
| 2.7 | Turn line lists background runs with Stop; Continue stays when Send is hidden; Composer setting *Show the Send button* (no effect on phones); swipe, regenerate, retake, Back, delete refused while a counted run is in flight (programme 0.9); Edit left free (D14); whoever a run blocks may stop it (D15) | **built 2026-11-16** (`REPORT-ss-7-2026-11-16.md`); verified as built by full run 11 (2026-11-16); scope review found six items, fix lane `ss-7-fix` **built 2026-11-16** (six fixes, lane tests green); full run owed (with the `host.ts` split). Not built: event pipelines as runs (D16). Follow-ups: a status cleared mid-run drops from the page's list; lineage child runs hold re-runs with no status; a layout with no Turn line has no Stop for a routine |
| 2.8 | *Keep running while nobody is playing* (shown only when a group can fire unattended; bounded by the system limit) | to brief |
| 2.9 | Small repairs: How strict narrowing on the server, On revision's description, docs drift, dead settings (per-item ★), save-at-once | to brief |

## Phase 3 — core stops special-casing genres (to be written as its own plan from the couplings inventory)

3.1 Scenes, summaries, earlier scenes, close-out and settle follow the channels a genre declares as story, not
`main`. 3.2 One definition of a round, stated by the genre's turn-order pipeline. 3.3 Genre settings core acts on
by name become steps the genre places (prompt- and turn-shaping ones) or declared genre properties (permission
gates). 3.4 Core listeners (vectorization, read aloud, scene hook, form re-check, goals) become registrations a
genre or preset can drop. 3.5 Genre-specific names leave core (`story-goals`, the `table` slug, lane membership
by annex shape). 3.6 One fallback genre. 3.7 Remove the three unused opt-in flags. 3.8 Close out and summarize
found by registration, not fixed keys.

## Phase 4 — Story: Living world (experimental) (`PLAN-living-world-preset-2026-11-15.md` §9)

Moments carry channel and lane; the genre proposes a scene's cast; the per-character place value and turn pool by
focus; Messages views with **Cut to…** / **Bring here…**; the preset with the reckoning field; lore from a side
scene.

## Costs the owner has been told (2026-11-15) and how they are handled

- Modders must declare a turn order: handled by 2.3 (registering one shipped pipeline is one line) plus a
  copy-and-paste starter in the guide.
- Breaking SDK shapes land together before 0.7 (dates, routine groups, turn-order registration, prompt flag,
  query toggles): one upgrade note per lane; the recipes test runs every guide example.

## Rulings page, third round, first answers (owner, 2026-11-17)

Owner's words, then the lead's reading where the answer picked no option.

- **S1** (owner seats for a guest): "Let's reshape the persona seats (UI). One persona seat group per user. The owner can seat anyone they want to whoever they want as long as it's something they can see. The guest can seat to themselves when allowed, with cards they are allowed." *Reading:* the participants area shows one group of persona (player) seats per person in the session; the owner may put any card or cast member they can see into any person's group; a guest adds to their own group only, under the two guest switches. AI-played seats are their own group and belong to no guest.
- **S2**: "No: the owner re-assigns only seats holding their own cards or card-less cast members" + "Guest cast members can still be moved to the ai playable seats by the owner freely, even personas". *Reading:* a guest's card is never handed to another person; the owner may move any guest's seat, a persona included, to the AI-played group.
- **C1**: a shared card's copy lands in **the session's notes**.
- **A1**: "Can't apply to a lorebook owned by someone else. On apply would require cloning the lorebook to the session owner first. Sharing is for viewing only, not editing. We can add more granular permissions later to allow co-editing/playing, but not in this sprint, just don't block the future permission structure from being able to be implemented in core." *Reading:* Apply never writes into a lorebook the session's owner does not own; there, Apply offers to copy the lorebook to the session's owner first and applies into the copy. The check stays one function so a later permission can widen it.
- **D64**: "Administrators also get Prompt details inside a session they are a guest of" + "Actually we shouldn't allow non admins to see the full diags anyway, could be considered semi sensitive." The first half is built now. The second half reverses G5 (2026-11-16, "The session's owner and administrators only") for owners: asked on the page as **DG1** (and **DG2**, the token count), not built.
- **S3**: say nothing beside a seat no person plays.
- **S4**: "Make it a session permission when guests are invited, exist in the session. Hide otherwise like the rest." *Reading:* taking a seated card-less member that no person plays is allowed under the session's **take cast members** switch; the guest switches show only when the session has guests (invited or present), and are absent otherwise.

Lanes: `gs-3a2` (S1, S2, S3, S4), then `gs-3b` (C1; same form), `ap-1` (A1), `gs-4` (D64 first half).

- **DG1 (owner, 2026-11-17, in conversation):** "Correct on d64. I was not considering the users permission level. Regular users see the error and a basic generic user friendly description of the problem and a suggestion to notify admin." Reverses G5 (2026-11-16, "The session's owner and administrators only") for owners: **Prompt details is administrators' only** (Inspect run already was: R55, 2026-09-23; the lead's earlier wording that owners had it was wrong); a person who is not an administrator, the session's owner included, sees that something failed, a plain description, and a suggestion to tell an administrator. Lanes `dg-1a` (the gates) and `dg-1b` (failure wording: audit first; a plain sentence plus "An administrator can see the details." already exists in `utils/generationStatus.ts`). DG2 (the token count) is still open on the page.

## Rulings page, third round, second answers (owner, 2026-11-17)

Owner's words, then the lead's reading where no option was picked.

- **PS1** (the owner gives a guest a persona that has a card): picked "copy into the notes", then the note, which rules: "If the card owner is the session owner, seat the card as a cast member, keep the card connected. There's no reason to make it cardless just because a guest is using it. You're over thinking it." *Reading:* the session owner's own card is seated **linked** for the guest; whoever holds the seat speaks as it. Only a card that belongs to someone else (shared) is copied card-less into the notes (C1).
- **HM1** (the sheet of the owner's character a guest plays): "Session owner via their own card or cast in the lorebook. Granular permissions later to allow co-editin". *Reading:* only the card's owner (the session's owner) changes that character's sheet; the guest takes its turns. The check stays one place so a later permission can widen it.
- **MV1**: "Move the old seat's lines to the new seat, then remove the old seat."
- **AP1**: "The plugins and core catalogues starter lorebooks are not owned by users, but by the source. Admins have limited management and can't mutate or delete them, only disable them or remove the plugin. To mutate, the admin/user clones it first". *Reading:* nobody writes a provided lorebook, the enabling administrator included: no Apply, no entry edits, no delete; only disable, or remove the plugin.
- **AP2**: "Let's just clone the starter lorebook instead on session start so we are never superimposing on something that can get deleted." *Reading:* a new session never plays directly on a provided lorebook; it is copied at start like any other starter. This replaces playing on a live provided lorebook pub-wide (★M3-1's later reading). Existing sessions: asked (AP3), not rewritten.
- **DG3**: old failed replies keep showing what they showed. "For the future, never publish raw errors directly to the message body". *Reading:* a rule for every writer of a message row's error text: no receipt-derived or thrown reason goes into the body; the body carries a sentence written for people, the reason goes where administrators read it.
- **DG2**: the token count is administrators' only, like the rest.
- **B1**: active means spoke at least once in the scene.
- **B2**: "Keep latest version, track change history". *Reading:* a scene's cast lists speakers only; no "edited by hand" lock: the latest write stands, and each change to a scene's cast is recorded in change history so an overwritten hand edit can be seen and brought back.

Lanes: `gs-3a3` (PS1, HM1, MV1; after `gs-3b`), `ap-2` (AP1, AP2), `dg-2` (DG2, DG3; after `dg-1-fix`), `wt-1a` (B1, B2).

- **B2, confirmed (owner, 2026-11-17, in conversation):** "B2, no, hand edits aren't treated differently. Just keep a change history so a user can overwrite. Optionally we can probably add a manual lock to all entry types so pipelines can't make edits to individual locked entries". So: no hand-edit marker; the latest write of a scene's cast stands; change history lets a person bring an earlier version back. **The manual lock** (any entry of any entry type can be locked by a person; a pipeline's write to a locked entry is refused) is the owner's idea, said as optional: asked on the rulings page (EL1) before anything is built (a new stored field and a migration).
  Added by the owner the same day: "We can probably add a cast member lock as well to prevent pipeline edits to cast members, I.e. a pipeline that adjusts cast member details over time". EL1 on the page now covers entries of every entry type **and cast members**.

## State after full run 17 (2026-11-17, evening)

Built, reviewed, fixed and staged in the app repo (SDK unchanged; nothing committed): `gs-4` + `dg-1a` (Prompt details: an administrator in the session only), `dg-1b` / `dg-1c` / `dg-1-fix` / `dg-2` (failure wording: a non-administrator never reads a model call's raw reason; no raw reason in a message row's body; the token count is administrators' only), `ap-1` + fix and `ap-2a` + fix (Apply never writes another person's lorebook; a live provided lorebook is read-only to everyone; `canWriteLorebook`), `gs-3a2` + fix (seats grouped by person, **Played by**, a guest takes a card-less member), `gs-3b` + fix (a guest plays a shared card as a card-less copy in the notes), `gs-3a3a` + fix (the owner seats their own card, linked, for a guest; only the card's owner changes its sheet), `wt-1a` + fix (a scene's cast lists who spoke, by the line's stored speaker; refresh 5 statements for a listed speaker). **Full run 17:** 27,663 passed; 16 new failures triaged by `fnd-6` (`REPORT-fnd-6-2026-11-17.md`: one real defect, a frozen-column read in `sessions/guestSeats.ts`; the rest stale fixtures or mocks under HM1 / DG3); re-run of the affected groups 870/870; only the three files left failing on purpose remain; Svelte check 0 errors; build clean; prompt fingerprints identical to `perf-3-shas-final.txt`; statements per reply Story 806, the Lair 1928.

**Not built, waiting on the owner (rulings page):** `gs-3a3b` the cross-kind seat move (MV2), the card-less sheet rule (HM2), `ap-2b` start on a copy of a provided lorebook (AP3 for existing sessions; AP4 plugin updates), change history for a scene's cast (SC1), narrator-written speech (SC2), the unused cast model call (SC3), the entry and cast-member lock (EL1), DG4–DG6, plus the earlier groups (prompts, turn controls, routine groups, navigation, cast Memory, phase 3).
**Open defects / follow-ups, no owner answer needed:** non-model halts still show step wording to a non-administrator on the card and toast; `pipelines:previewRetrieval` is gated on the session's owner, not administrators (decide whether it is diagnostics); copying the same shared card twice makes two members; the review proposal can show one person twice (side-character and card lines).

## Rulings page, third round, third answers (owner, 2026-11-17 evening)

- **HM2:** "A seat the guest made is theirs; a cast member they took or were handed stays the owner's". (A guest's named seat and their shared-card copy: the guest changes the sheet. A card-less cast member of the lorebook a guest took or was handed: the session's owner.)
- **MV2:** "Earlier lines move to the new seat and keep their kind". With MV1: the cross-kind seat move is go (`gs-3a3b`).
- **AP3:** "Leave them as they are and offer the merge, also when the lorebook was switched off".
- **AP4:** "A provided lorebook always takes its source's updates".
- **DG4:** keep the steps on the progress card for everyone. **DG5:** tell the sender in plain words that attachments can't be sent here. **DG6:** regular users get the embedding mark's state only, worked out on the server.
- **SC1:** go: a scene is a subject of change history, with a cause for the compiler's writes (a migration). **SC2:** a cast member with a speech tag in the narrator's lines counts as having spoken. **SC3:** switch the cast-reading step off for scene summaries and remove the code that read it (an SDK core-catalogue change).
- **EL1:** "Build it now, as described": a manual lock on any entry of any entry type and on a cast member; while locked no pipeline write changes it (refused, the run record says so); a person still edits it by hand (a migration).
- **W1:** hide story dates on old lines while the timeline is off.
- **PR:** build the prompt rows as the table shows.
- **P1** (no option picked): "What do you mean by unmarked? That a prompt has no node it belongs to? Prompts should always be listed under a specific. Offer all for that node/pipeline to any user that owns a session. Only show disabled/hidden prompts to admins for use." *Reading:* every prompt is listed under one specific pipeline step; a session's owner is offered every enabled prompt of that step; disabled or hidden prompts are shown to administrators only. A prompt that records no pipeline belongs nowhere, so it is offered to no session until an administrator gives it one; administrators see such prompts (with the hidden ones) so they can place them.

Lanes: `ss-3b-2` (PR, P1), `w1` + `dg-6` (W1, DG6), `gs-3a4` (HM2), `gs-3a3b` (MV1, MV2), `ap-2b` (AP2, AP3, AP4), `el-1` (EL1; migration), `sc-1` (SC1; migration, after `el-1`), `sc-2` (SC2, SC3), `dg-5` (DG5). New on the page: HW1 (seven failure sentences that name plumbing).

## State after full run 18 (2026-11-18, early)

Built, reviewed, fixed and staged in both repos (nothing committed) since run 17: `dg-1d-0/1/2` + fixes (a halt outside a model call: a sentence marked for people reaches everyone, everything else is plain for a non-administrator; the failed row, the routine log, save / delete refusals, card actions; DG5 the attachments sentence), `dg-2` and `small-1/2` (token count, embedding mark's state, story dates hidden with the timeline off, model plumbing out of the settings payload; **the recovery key's hash no longer sent to clients**), `ss-3b-2` + fix (prompt rows; P1), `ap-2b` (a session starts on a copy of a provided lorebook; the merge always works), `el-1a` / `el-1b` (entry, scene and cast member locks; migration `0169`; HM2 through `lorebook_bindings.created_by`), `gs-3a3b-1/2` + fix (a seat moves between a person and the AI, both ways, with **Played by**), `sc-2a` (speech tags), `sc-1` + fix (a scene's cast in Edit history; migration `0170`), `sc-3` (dead cast-reading code removed; the model step was already off), `walk2-fix-A/B`. **Full run 18:** 27,992 passed; four new failures (sender-fixable attachment refusals had turned plain) fixed by `fnd-7`; affected groups re-run green; only the three files left failing on purpose remain; Svelte check 0 errors; build clean; prompt fingerprints unchanged (Story 806, the Lair 1928 statements per reply).

**Not built, waiting on the owner (rulings page):** plugin updates overwriting earlier edits (AP5), a shared copy's source (SH1), speak-as by seat (SP1), prompts with no pipeline (PR2, PR3), failure sentences that name plumbing (HW1; add "vision switched off" and the attachment reasons that name a connection), and the earlier groups (turn controls, routine groups, navigation, cast Memory, phase 3, X1–X4, SM1–SM3).
**Open, no owner answer needed:** a browser walk of everything since the second walk; Back / Forward of a scene opened at the taken line loses its cast and history; `assertSeatDecider` does not hold a proposal on a card-less AI-played seat for the owner; open session pages are not told when a member is locked; leftover references to a plugin's card after a merge (`session_characters.character_id`, `session_messages.character_id`).

## State after full run 19 (2026-11-18)

**Full run 19 over the final state: 28,024 passed; only the three files left failing on purpose (4 tests).** Since run 18: `fnd-7` (sender-fixable attachment refusals keep their words), the third UI walk (`REPORT-walk-3-2026-11-18.md`) and its fixes `walk3-fix-A/B/C`, each seen working in a browser on the built app (scene Restore; seat lists after moves; phone routing; the notes inspector; "your persona"; the administrator's failed row; reader requests; lock mark; the attachment explanation for a member). Svelte check 0 errors; build clean; both repos staged; nothing committed. Rulings page: 32 open (new: WK1; HW1 now eight sentences).
**Follow-ups in progress (no owner answer needed):** Back / Forward of a scene opened at the taken line; a proposal on a card-less AI-played seat held for the owner; telling open session pages when a member is locked; references to a plugin's card left after a merge; cast-version Edit history requested for readers.
- **`small-3` (2026-11-18), after run 19:** Forward restores a scene's cast with the scene (the `rewind_taken` snapshot carries it; no Edit history row); a model proposal on a card-less AI-played seat is held for whoever holds its sheet (`assertSeatDecider` covers `seated_member`); cast-version Edit history is not requested for readers. No change needed: no session-page surface reads a member's lock; after a merge and an uninstall the session keeps its seats and speakers (both card columns are `on delete set null`; pinned by a test). Verify set 197 files, 2,313 tests; `tsc` 0; Svelte check 0 errors; build clean; staged. **Everything that does not wait on the owner is done.**

## Rulings page, third round, fourth answers (owner, 2026-11-18)

- **AP5** (no option picked): "There's no plugins published yet that users have. No data fix needed. Starter lorebooks always overwrite on plugin update. A users own custom starter lorebook is their own, unchanged." *Reading:* a provided lorebook is overwritten by its source at every update, earlier hand edits included; no copy is saved first and no migration is written for edited rows; a lorebook a person owns (a clone, or one they made into a starter) is never touched by an update.
- **SH1:** "Store the source and stop offering a card that guest already copied into this session" (one nullable field on the cast member; a migration).
- **SP1:** "Make the choice by seat, so every character a person holds can be chosen" (core-catalogue composer widget and its request; the by-card request is still accepted).
- **WK1:** "All fine as built", with the note "Media can still be added, just can't update the casts configuration". Points 1–4 stand. The note touches point 5 (art from a run on a locked cast member is refused today) and has two readings; asked back as **WK2** (D79). Nothing changed until answered.
- **HW1:** "Reword all eight as proposed and show them to everyone".
- **PR2:** "A switched-off plugin's prompts are offered to nobody" (as built; the 2026-09-24 rule stands, "disabled" in P1 meant hidden).
- **PR3:** "Add both: a pipeline choice on a prompt for administrators, and a manifest field for plugins".
- **TC1:** "Every genre gets an on / off switch; Story adds a second setting for how far it runs". **TC2:** the Turn order choice shows "To the session's owner, with the turn settings, advanced controls on or off" (only where the genre offers more than one option).
- **RG1** (no option picked): "Presets can declare groups, genre has a default preset." *Reading:* a routine group is declared by a preset; a genre's groups are the ones its default preset declares; a preset may declare its own groups and place routines in them.
- **RG2:** "One counter and one run limit per group". **RG3:** "Side by side means the group's own routines run together; the group still finishes before the next queued work". **RG4:** nobody is playing = "Nobody has sent anything for a while" (as today's limit works; whether a tab is open is not checked).
- **X1:** a run keeps the cast it started with (as built). **X2:** a routine skipped by its condition stays due (as built).
- **X3:** "No cap: every attended scene's summary, whatever the length", with the note "That measurement is arbitrary. Limits should be done by token/entry limits defined in pipelines, configurations etc. we may be moving more towards scenes over history entries for per character knowledge." (The twice-the-day cap is removed; core invents no length rule of its own.)
- **X4:** "Add a warning for genres and rulesets too".

Lanes: `small-4` (X3, HW1), `ap-3` (AP5 with AP4: a provided lorebook always takes its source's updates), `sh-1` (SH1; migration), `sp-1` (SP1; SDK core catalogue), `pr-3` (PR3; app + SDK manifest), `x-4` (X4; SDK), `tc-1` (2.3 turn controls: TC1, TC2), `rg-1` (2.6 routine groups and 2.8 idle running: RG1–RG4). SDK-touching lanes run one at a time.
**Still open on the page (26):** WK2, AP6, AP7, TN1–TN4, RN1–RN4 (D80; turn controls and routine groups are planned, `PLAN-turn-controls-2026-11-18.md` and `PLAN-routine-groups-2026-11-18.md`, and wait on these), SM1–SM3, N1–N3, CM1–CM4, G3A–G3E.
**Lanes as briefed after planning:** `core-4` (X3, HW1, AP5/AP4), `sdk-5` (X4, PR3), `sh-1` (SH1), `sp-1` (SP1); `tc-1a…h` and `rg-1a…f` not started.

## Rulings page, third round, fifth answers (owner, 2026-11-18, later)

- **WK2:** "A lock stops runs changing the cast member's details and sheet; art a run makes is still added".
- **AP6:** "Remove both: the lorebook becomes exactly what the source ships" (rows the source dropped and rows a person added are removed at an update; the owner was told an older session still playing on that lorebook loses those rows).
- **AP7:** "Extend the refresh to all of it" + "And drop deleted rows" (a core starter's cast, knowledge ties, exits, calendar, clock, name and Rules refresh on upgrade, and rows the release no longer ships are removed).
- **TN1:** "Use these names" (`PLAN-turn-controls-2026-11-18.md` §2). **TN3:** "Move those sessions to Round robin and say so in the upgrade note, naming each session". **TN4:** "Remove them in this work" (the old turn-order SDK names).
- **TN2** (no option picked): "I don't understand the issue here". Lead's choice, told to the owner in plain words: each Turn order entry keeps its own pool and mention settings (no new machinery); existing sessions keep today's values on the entry they use.
- **RN1:** "Yes: that shape and those names" (`PLAN-routine-groups-2026-11-18.md`). **RN2:** Keep running while nobody is playing is "Off until the owner switches it on" (real-clock routines in existing sessions stop running between sends at the upgrade). **RN3:** "The first routine's settings become the group's, with a line in the routine log". **RN4:** Run now "runs that routine alone and leaves the group's counter untouched".
- **SM1:** "Off stops the automatic run only; the button still works" (as built). **SM2:** "Remove the field now" (the genre declaration's separate scene-summary field; the four shipped genres move to the registration). **SM3:** "No genre means every field, as the SDK says".
- **N1** (no option picked): "Should use a premier library that's well sorted and maintained. You can propose some options and design mockups. I think a vertical tree with a horizontal option is best for the full view". (Owed: library options and mockups; then a ruling.)
- **N2:** "A chain of rows: every N years, except every N, unless every N, with add and remove". **N3:** "Replace all six with one shared date field".

Lanes: `wk-2` (WK2), `ap-4` (AP6, AP7, and AP1's "can't mutate" for a plugin's card), `sm-1` (SM2, SM3), `nav-2` (N2), `nav-3` (N3), `nav-1` research + mockups (N1), `tc-1a…h` (turn controls: go), `rg-1a…f` (routine groups and idle running: go). SDK-touching lanes one at a time.
**Still open on the page:** CM1–CM4, G3A–G3E, N1 (after the mockups), PC1 (the Pipeline picker's wording), PC2 (a shipped prompt's pipeline).

## Rulings page, third round, sixth answers (owner, 2026-11-18, evening)

- **PC1:** the Pipeline picker's wording is "Fine as written".
- **PC2** (no option picked): "Sounds like you're describing configs on a pipeline, there should be no choices to make on a shipped pipeline. Custom configs get updated where settings are compatible. Give admins a note when the configs diverge after an update." *Reading:* a shipped prompt offers no choice of pipeline (as built: its source files it). What an administrator customises is their own copy; a copy takes its source's later updates wherever the two are still compatible, and administrators get a note when a copy and its source diverge after an update. The second half is new work (a copy that follows its source; the divergence note): facts and a proposal owed before building (D83).
- **CM1:** "Fold: Memory. Fields: "Remembers as of ‹line, date›" and "Nothing before ‹date›"". **CM2:** nothing-before drops "Events only: history days, scene summaries and earlier scenes". **CM3:** the prompt shows "The session's date: the body is in the present". **CM4:** "Deleting a line moves Memories on it to the parent line, and the delete says how many". Cast Memory (1.5) is go: `briefs/BRIEF-cm-1.md` to be refreshed against these, cold-reviewed, built (a migration).
- **G3A:** "Several story channels, each with its own scenes and rounds", with the note: "The turn order dictates the order of when cast/envoys respond to user messages. The genre/pipelines handle where they pull messages from. Events and routines can bypass turn order by design and even pull in benched users if designed to, I.e. a city living on in the background."
- **G3B:** "One round, stated by the genre's turn-order pipeline".
Phase 3.1 (scenes follow the story channels a genre declares) and 3.2 (one definition of a round) are go once turn controls have landed; `PLAN-core-genre-couplings-2026-11-17.md` to be refreshed against G3A's "several story channels" (it assumed one).
**Still open on the page:** N1L, N1V, N2C, N2P, N3M, N3S, G3C, G3D, G3E.

## Navigator: go (owner, 2026-11-18, evening)

"Mockup looks good. Do another mockup for the cast viewer version. Need to visualize time travel as well" → mockups C (the cast view: what a character remembers and where their body is) and D (the session's clock moving back and forth) added to https://claude.ai/code/artifact/981c2bf0-eda7-4b35-a478-22cafddabf94 → **"Mockups work. Run with it"**.
*Reading:* N1L and N1V are ruled as recommended on that page: two layers over one model; the drawing on the flow library the app already ships (kept on its 1.x), the list on Skeleton's Tree View; our own date-placed lane layout; the list and the vertical tree, with horizontal as a switch on the full view; the cast view (C) and the played-order arcs (D) are part of it. Lane `nav-1` (programme 2.5): to plan, cold-review and build; the cast view depends on cast Memory (`cm-1`). Still to define with the owner (row 2.5): what "extend a line" creates.
**Still open on the page:** N2C, N2P, N3M, N3S, G3C, G3D, G3E.

## Rulings page, third round, seventh answers (owner, 2026-11-18, night)

- **CM5:** "Yes: what the character lived through in this session is theirs" (as the cast Memory brief builds it).
- **PC3:** "I meant settings only; a copy is the administrator's own and stays frozen". Nothing to build for copies (`PLAN-copies-follow-source-2026-11-18.md` Step 1 is dropped); owed: one check that each existing settings notice names its cause and its undo. **PC4** ("Take it by itself, show it afterwards with Undo") applied only if copies followed; with PC3 it has nothing to act on.
- **AP8:** "Before deleting, copy each row a session points at into that session's notes" (then a plugin's lorebook becomes exactly what the source ships; lane `ap-5`).
- **TN5:** "Use the existing showIf; add no new name".
- **NX1:** "Forwards: move the line's present to the new date, writing nothing. Backwards: only on the main line, by starting an empty day at the earlier date" (lane `nav-1d`).
- **N2C:** "Allow any number of levels", with the note "Something in the middle. Give a liberal limit, but a limit so it can't be used abusively." (Lead: at most eight levels.) **N2P:** "Say the whole rule". **N3M:** "Add the month names for widgets". **N3S:** "Show the problem while typing; Save behaves as today" (as built).
Lanes: `ap-5` (AP8); `cal-1` (SDK and app: leap levels beyond three with a limit, the prompt's whole leap rule, month names for widgets, the Chronicle's Move the clock on the shared date behaviour); `nav-1d` (NX1).
**Still open on the page:** G3C, G3D, G3E.

## Rulings page, third round, eighth answers (owner, 2026-11-18, night)

- **G3C:** "Read aloud, the scene hook and goals become registrations a genre or preset can drop; vectorization and the form re-check stay in core", with the note: "Yep, they should registered to the event at the end of a reply. Vectorization remains managed by core for now. We have several retrieval options so a lack of vectors shouldn't break anything, only degrade unless a custom node queries only for vectors etc."
- **G3E:** "Remove the two that nothing declares; keep the one in use" (removes `turnSeatChanges` and `forms.modelAnswers`; keeps `castFromLorebook`).
- **G3D** (no option picked): "Are we talking about access permissions etc, or something else? A node that requires Internet access for instance causes that permission to surface up the chain, I.e. to the plugin. I'm not sure what permissions a genre alone would directly need." The question was badly named: these are play rules core finds by a setting's exact name (`keepEveryTurn`; owner / player sheet latitude and item moves; `tools`), not access permissions. Re-asked in plain words as G3D on the page (D89).
Phase 3 as ruled so far: 3.1 several story channels, each with its own scenes and rounds (G3A); 3.2 one round, stated by the genre's turn-order pipeline (G3B); 3.4 read aloud, the scene hook and goals registered on the end-of-reply event and droppable (G3C); 3.7 two flags removed (G3E). `PLAN-core-genre-couplings-2026-11-17.md` to be refreshed against these before any lane.
**Still open on the page:** G3D (re-asked).

**G3D ruled (owner, 2026-11-18, night):** "Got it. Yes, something like honor mode would be a genre setting that it's pipelines can reference, etc." *Reading:* the play rules (whether earlier turns may be changed, sheet and item latitude, whether the model may use tools) are a genre's own settings that the genre's declaration and pipelines point at; core reads what the genre declares and never a setting's name (the first option). Phase 3 has no open question; its plan is to be redone against G3A–G3E before any lane.
**The rulings page is empty.**

## Owner, 2026-11-18 night: performance, packages, the engine

"As far as query amount, a modder should be able to narrow them considerably. A setup that doesn't have everything enabled already shouldn't be making as many calls" · "If I'm right, all those queries should still be relatively cheap. Even with multiple active users on a pub" · "Upgrade to the latest safe version of pglite, also look at the rest of the packages. Look at what quiries we can gate when a setup doesn't support it." · "Also yes, actively optimize as you go." · "Are there more database views we can leverage?" · (earlier the same evening) "My hope is that SP and the SDK makes most purpose built clients I.e. dungeon crawling, living worlds etc redundant."
- Measured: `INVENTORY-statements-floor-2026-11-18.md` (a fixed floor of ~780 + ~406 statements per Story or Chat reply whatever is enabled; ~1.3 ms each; one connection).
- Plan: `PLAN-statements-floor-2026-11-18.md` (lanes p6-0 … p6-5; p6-0 measurement started; cold review running). No database view enters it (a per-run memo or one joined query does the job without a migration).
- Packages: `INVENTORY-dependency-audit-2026-11-18.md`; group A applied at the next quiet point; group B as small tasks; group C left.
- PGlite: `INVENTORY-pglite-upgrade-2026-11-18.md`; an upgrade is a conversion of every install's data; asked as PG1 (D90).

## Rulings page, ninth answers (owner, 2026-11-18, night)

- **PG1:** "Do it, starting with a prototype on a copy of real data" (PGlite 0.2.17 → 0.5.15 by a start-up conversion; the prototype first, nothing shipped until it is proven).
- **PF1:** "No line when the condition only looks at the event itself; keep the line when it looks at the session" (a registration whose `when` reads only `event.*` declines quietly; R24's run-list line stays for a condition on the session's state). As `tc-1d` built it.
- **PF2:** "Skip it when there is no clock to move" (the round tick; one new fact on the round's event).
- **PF3:** "Leave the narrator's name out where the genre registers no narration".
Lanes: `pg-0` (the prototype, in the scratchpad, on a copy; no repo change), then `pg-1…` (the start-up conversion, recovery, backups, packaging, tests); PF2 and PF3 join `p6-4`.
**The rulings page is empty.**

## State after full run 20 (2026-11-18, night) — the first full run over the day's lanes

Gates: `tsc` 0, `sdk:build` clean, `npm run check` 0 errors, `npm run build` clean. `sdk:test`: 4908 tests, the four standing failures only. App `src scripts`: **28,410 passed, 15 failed in 12 files** (60 min). Four of the 15 are the three files left failing on purpose. **New: 11 tests in 9 files** → fix task `cp1-fix`:
- `sockets/sessions.sendChannel.int.test.ts` (3): auto-advance reads `off` where the test expects a fire (tc-1e: a real defect or a fixture genre that declares no switch).
- `sessions/genreFieldDefaults.int.test.ts` (3), `pipelines/runtime/host.sessionSettingsQuery.int.test.ts` (1): expectations of the old settings shape (tc-1e).
- `plugins/pluginVariables.int.test.ts`, `plugins/pluginDefaultConfigName.int.test.ts` (suites fail in setup): the showcase plugin `showcase.twenty-questions` swaps onto `core:spec/story-turn-order#decide.rules.strategy`, a node tc-1d removed; the plugin must register a turn order option instead.
- `sockets/sessions.guestEditSession.int.test.ts` (1): pipeline cards = 0 since tc-1d removed swaps (tc-1g's).
- `shared/lorebooks/lineColumns.test.ts` (1): `TypeError … reading 'date'` (nav-1b-fix).
- `characters/frozenColumns.guard.test.ts` (1): two frozen-column reads in session-path files (a lane read `characters.*` there).
- `pipelines/boot/bootstrap.queries.int.test.ts` (1): expected 0 to be 70.
Built since run 19 and covered by this run: core-4, sdk-5, sh-1, sp-1, small-5, nav-23, ap-4, tc-1a, tc-1b, tc-1d, tc-1e, nav-1a, nav-1b, shake-1/2, p6-0, p6-12 and their fix tasks. Not yet done: the browser walk; package group A; the transaction detector (pg-1a).

## State after full runs 21 and 22 (2026-11-19, checkpoint 1)

- **Run 21** (after `cp1-fix`, `pg-1a`, `walk4-fix`, `walk4-fix2`): 28,473 passed, 4 failed in 5 files: the three standing files (`paramsSlotWiring`, `panel/groups`, `guideGrounding`) and the two plugin files waiting on **TQ1**. Transaction abort detector: zero hits.
- **Package step** (app only): handlebars 4.7.10, dompurify 3.4.17, vite 6.4.5, vitest 4.1.12, @xyflow/svelte 1.7.1; ranges raised in `package.json`. svelte, kit, Skeleton unchanged. **Run 22** on these: identical totals. `tsc` 0, `check` 0 errors, build OK (the first build of the step ended with a terminate signal during the adapter step, cause not found; the retry passed).
- **Not done, owner's word needed:** the SDK repo's own handlebars (4.7.9) and the liquidjs exact pin (10.29.0, both repos in step): needs npm at the SDK root.
- Reports: `REPORT-walk-4`, `REPORT-walk4-fix`, `REPORT-walk4-fix2`, `REPORT-pg-1a`, `REPORT-cp1-fix` (all 2026-11-18).
- **Open from the checkpoint:** shake unreproduced (needs the reporter's layout and scaling, or a Windows check); `sessions:updateSetting` race on a newly shown row; `setDefaultPersona` / `setFolder` on a provided card unchecked; reach-before-`showIf` order untested; `lineColumns.test.ts` fork assertion; minimap contrast unmeasured; walk 5 running; staging after walk 5.
- **Waiting on the owner:** TQ1, TA1, PG2–PG6.
- **Next lanes after staging:** cm-1 (A → B ∥ C → E), tc-1c, then tc-1g; a full run every two or three lanes.

## Tenth answers (owner, 2026-11-19)

- **PG2:** "Yes: write a backup in the old format before switching". **PG3:** the old database folder is kept "Until an administrator deletes it from Data and backups". **PG4:** convert "By itself at the first start of the new version". **PG5:** the old engine ships "Through the 0.7 releases". **PG6:** "Always try, and report if it fails". → `PLAN-pglite-engine-upgrade-2026-11-18.md` lanes pg-1b…pg-7 are unblocked.
- **TA1:** a genre that never declared Auto-advance is "Off, and say so: a warning to the modder at build and install, and a line on the Turn line for the session's owner". → warning in the SDK build and the install door (lane ta-1); Turn line sentence in tc-1g; INTEGRATING §6 sentence and the CLI template line in tc-1h.
- **TQ1:** "Build it: a plugin can add a turn order option to a genre it names". → plan and lane `tq-1` (SDK declaration, install check, plugin-owned rows removed on uninstall; migrate Twenty Questions, Whodunit, Writing Room; the two red plugin test files go green). Until it lands, tc-1c leaves plugin rebinds untouched.
- **WK5A:** toasts sit "Top centre everywhere". → STYLE-GUIDE §6.21 rewritten, the toast region moved (lane wk5-toasts).
- **WK5B:** the failed Edit session save is titled "Session not saved".
- **WK5C:** on a view opened by its own address "Escape does nothing there" (as `walk5-fix` built it); docs state it.

## State after full run 24 (2026-11-19, checkpoint 2)

Covers `walk7-fix`, `wk5-rulings`, `cm-1`/`cm-2`/`cm-3`, `tc-1c`, `tc-1c-fix`, then `cp2-fix` and `walk8-fix`.

- Full run 24: `tsc` 0; 2726 files, 28660 passed. Failing: the five standing files, plus `sockets/sessions.actions.int.test.ts` (the test counted other sessions' relays; fixed in the test).
- Scope reviews of cm-3 and tc-1c-fix → `REPORT-cp2-fix-2026-11-19.md`. Walk 8 → Memory fold data bug and three more → `REPORT-walk8-fix-2026-11-19.md`. Walk 9 clean (`REPORT-walk-9-2026-11-19.md`).
- After the fixes: 734 files of the affected folders, only the standing `paramsSlotWiring` pair failing; build clean (14G scope). Not re-run as a whole suite after `cp2-fix` / `walk8-fix`.
- Staged in both repos (app 368 files, SDK 56). Nothing committed.

Open from this checkpoint: WK8A, CM7 (rulings page; D101); walk 8's "Noticed" list; walk 9's three noticed items; a session left by the turn controls pass costs 11 reads per boot until TCP1; Story 991+3 and Lair 1320+171 have no pinning test; "Session not saved" and the run-log Memory line unchecked in a browser (the second needs a model).

## Eleventh answers (owner, 2026-11-19, later)

- **TQ2** the SDK field is `turnOrderOptions`.
- **TQ3** a plugin's option reads in "A separate group in the list headed by the plugin's name"; note: "Add another list group for local custom ones".
- **TQ4** a plugin naming a genre that is not installed: "Install, warn the administrator, and offer the option once that genre arrives".
- **TQ5** plugin removed: "Clear the choice at uninstall: the session is simply on the default".
- **CM6** Memory's sentences and labels: "Use them as written".
- **CM7** the run-log line on relationship reads: "Whenever the read used a Memory, like the other reads (as built)".
- **TCP1** "The lock wins: such a session auto-advances from now on, and the upgrade note names it". The ⏳ readers for the old shape go.
- **TCP2** the TN3 note: "Use it as written".
- **WK8A** "On a phone, an error toast lasts as long as a success toast (about 3 seconds)".
- **TC3** "Show only the chosen turn order's card".
- **TC4** the turn controls' words: "Use them as written".
- **TC5** "A heading for every declared group, even over one setting" (the lead's two-or-more rule is undone).
- **PG7** "The page has a "Try again" button; nothing retries by itself".

Lanes: `tc-1i` (TCP1 + removing the bridges, TC3, WK8A); TC5 done by the lead; `PLAN-plugin-turn-order-options` takes TQ2–TQ5 then cold review then `tq-1…5`; PG7 into the engine plan (boot lane).

## Twelfth answers (owner, 2026-11-19, evening)

- **TQ6** the heading over locally made turn orders: "Made on this pub".
- **TQ7** what counts as local custom: "Both of the above" — turn orders an administrator added through a session preset, and those of a genre the administrator wrote on this pub.
- **TQ8** a disabled plugin: "Same as uninstall: clear the choice".
- **TCP3** a session set to run the whole round in a genre that only offers the next turn: "The genre's rule wins: they run to the next turn from now on, and the upgrade note names each".

Lanes: `tc-1j` (TCP3 in the stored-data pass, sessions only; a preset holding the same value stays left until asked); tq-2 takes TQ8 (disable clears as uninstall does); tq-3 takes TQ6 and TQ7 (needs the origin of a locally written genre carried to the list).

## Rule priority (owner, 2026-11-19, evening)

"Rule priority core > genre > preset > config". Said in answer to the lead's question whether TCP3 ("The genre's rule wins") also holds for a preset carrying the same old value. Lead's reading (to be corrected if wrong): where layers state conflicting rules, core's wins over a genre's, a genre's over a preset's, a preset's over the session's own settings ("config"). Applied now: `tc-1j` converts a preset's unconvertible Auto-advance string (P1) the same way as a session's (the genre's pin wins, an upgrade note names the preset). It is not read as changing how unlocked defaults cascade (a session's own unlocked value still overrides a preset's default).

## State after full run 25 (2026-11-19, checkpoint 3)

Covers `cp2-fix`, `walk8-fix`, `tc-1g` + fix, `tc-1h`, `tc-1i`, `pg-3`, the lead's TC5 change. `tc-1j` and `tq-1` landed after the run began and were tested by their own folders.

- Full run 25: 2734 files, 28812 passed. Failing: the five standing files, plus `plugins/eventHost.fanout.test.ts` once (passes alone; the second timing flake under a loaded run today, after `media/avatarPicker.dom.test.svelte.ts`).
- Build clean (14G scope). Walk 11 running. Staged in both repos (nothing committed).
- Engine: pg-2a, pg-2c measured; pg-3 built and scope-reviewed. Next: the swap lane (pg-1b+pg-4), which converts existing data at first start: the lead tells the owner before it is staged.
- Plugin turn orders: tq-1 built; tq-2 building; tq-3 (list groups: TQ3, TQ6, TQ7), tq-4, tq-5 to follow.
- Still left by the turn controls pass, by design: S2 (`dropped` rows), P2 (fold conflict), S1+S3 (both rulings apply; not combined yet: follow-up), unreadable strings, plugin-owned rows.

## PGN1 (owner, 2026-11-19, night)

"The copy's own pipelines are the truth; anything not copied keeps using the source's pipeline". Note: "Should ask whether or not to duplicate the pipelines to. Copies of external plugin items should never take the source name. Might be a good idea to add an admin system setting for what name to use for items built-in app in the pub."

Lead's reading: (1) ruled: a genre copied on this pub has one set of registrations, decided when it is made: the copy where a pipeline was copied, the source's pipeline otherwise; the boot's projection writes nothing more for it; existing copies heal at the next start. (2) The copy form asks whether the pipelines are copied too (to be checked against the form's existing scope choice). (3) A copy of a plugin's item never carries the plugin's name (which name is meant, id namespace or display name, is being checked against what copies are called today). (4) "Might be a good idea": a system setting for the name items made on the pub carry; not go: the lead proposes after the facts (P3: who changes it, why, what breaks without it).

## Thirteenth answers (owner, 2026-11-19, night)

- **PGN2:** "One setting under Admin, General: the pub's owner slug. Asked the first time something is copied, stored, then used by every form". Lane pgn-3.
- **PGN3:** "Ids only: a copy never sits under a plugin's owner slug. Display names may still mention where it came from". Nothing more to build beyond pgn-1 item 6; the three `core` refusal wordings are made one in pgn-3.
- **SP1:** "Leave them; the tests stay failing and listed as known". Twenty Questions, Whodunit and Battleship are not ported; `plugins/pluginVariables.int.test.ts` and `plugins/pluginDefaultConfigName.int.test.ts` stay on the standing list; plugin turn orders are verified by tests and Writing Room only.
- **PG8:** "Stay on the new version showing the failure page until someone presses Try again". `BRIEF-pg-4.md` correction 2 updated: no rollback, no switch.
- **PG9 still open** (blocks lane pg-4). The questions page had PG9 nested inside PG8's options by a bracket fault (lead's error), so it may not have been shown as a question; fixed in Version 70.

## State after full run 26 (2026-11-19, night, checkpoint 4)

- Full run 26 (`src scripts`): 2737 files passed, 5 failed, 2 skipped; 28907 tests passed, 4 failed. The five files are the standing list only (`paramsSlotWiring` ×2 tests, `config/panel/groups.int`, `guideGrounding.int`, `pluginVariables.int`, `pluginDefaultConfigName.int`; the last two stay by SP1). Neither timing flake fired. `tsc` clean; build clean.
- Covered: tc-1k, tq-2 (+fix), tq-3, pgn-1 (+fix), pgn-2, pl-1, pl-2. Staged in both repos.
- Next: short walk of the plugin install fixes; lane pgn-3 (owner slug setting, PGN2); tq-5 (docs). Engine swap lane pg-4 waits on PG9.

## State after full run 27 (2026-11-20, checkpoint 5)

- Full run 27 (`src scripts`): 2747 files passed, 5 failed, 2 skipped; 28976 tests passed, 4 failed: the standing list only. `tsc` clean; build clean. Staged in both repos.
- Covered: pgn-3 (owner slug setting, migration 0175; scope review: no objection), walk15-fix, pl-3, tq-5 (docs).
- Open with the owner (page): SC1, RO1, TQ9, PG9 (PG9 blocks lane pg-4). ★ wording to confirm: `REPORT-pgn-3`, `REPORT-pl-3`, `REPORT-walk-15` (fix section).
- Next: walk 16 (owner slug forms, Admin names, walk 15 fixes); Writing Room declares its four values as settings (plugin repo); then rg-1a… / nav-1c… per the programme while the engine lane waits.

## State after full run 28 (2026-11-20, checkpoint 6)

- Full run 28 (`src scripts`): 2749 files passed, 5 failed, 2 skipped; 29006 tests passed, 4 failed: the standing list only. `tsc` clean. SDK suite 4995 of 4999, the three standing failures only (the guide fence check is green). Build clean on the second try: the first failed on a guide fence whose opening line held backticks (lead's edit; fixed). Staged in both repos.
- Covered: walk 16 and walk16-fix, rg-1a (+fix), rg-1b (+fix, migration 0176), the lead's four test and guide edits.
- Open with the owner (page): RGN1, RGN2, RGN3, RGN4, SC1, RO1, TQ9, PG9 (PG9 blocks lane pg-4; RGN2 blocks rg-1e; RGN3 blocks rg-1f; RGN4 decides the run limit's reach).
- Next: rg-1c (group firing, one cadence counter, run limit per group with today's reach), then rg-1d; Keep running is built in rg-1e.

## State after full run 29 (2026-11-20, checkpoint 7)

- Full run 29 (`src scripts`): 2753 files passed, 6 failed, 2 skipped; 29079 tests passed, 4 failed. Five failing files are the standing list; the sixth, `sessions/branch.state.int.test.ts`, failed only on removing its temp folder (`ENOTEMPTY`) and passes alone (6 of 6). `tsc` clean. Build clean. SDK unchanged since run 28, its suite not re-run. Staged.
- Covered: rg-1c (+fix), rg-1d (+fix), nav-1c (+fix), nav-1d (+fix), the lead's `lineDrawing.test.ts` type fix.
- Not yet seen in a browser: all four lanes (walk 17 next).
- Open with the owner (page): RGN1, RGN2, RGN3, RGN4, RGN5, NV1, NV2, SC1, RO1, TQ9, PG9 (PG9 blocks pg-4; RGN2 blocks rg-1e; RGN3 blocks rg-1f; NV1 and NV2 block nav-1e).
- Next: walk 17 and its fix round; nav-1f (cast overlay) brief and cold review.

## Rulings 2026-11-20 (owner, rulings page; quoted)

- **SC1** — "Honour it, and first set Chat (and any core genre that should have one) to declare a scenario". The list of core genres is with the owner as SC2 before anything is built.
- **RO1** — one neutral sentence: "This session is read-only: its genre is not available (not installed, or switched off). Messages are safe to read; new turns resume when the genre is available again."
- **TQ9** — "No heading: they are the genre's own turn orders, like any genre's. "Made on this pub" is only for pipelines made here".
- **RGN1–RGN5** — recorded in `PLAN-routine-groups-2026-11-18.md`.
- Walk 17 and walk17-fix: `REPORT-walk17-2026-11-20.md`, `REPORT-walk17-fix-2026-11-20.md`. Still open with the owner: SC2, NV1, NV2, NV3, PG9.

## State after full run 30 (2026-11-20, checkpoint 8)

- Full run 30 (`src scripts`): 2759 files passed, 5 failed, 2 skipped; 29194 tests passed, 4 failed. The five failing files are exactly the standing list. `tsc` clean. SDK suite: 4996 of 5000 pass, the three standing failures. Build clean. Staged in both repos.
- Covered: walk17-fix (+fix2), ro1-tq9, ap-5 (+fix), rg-1f-a (+fix), rg-1e (+fix).
- Not yet seen in a browser: all of the above (walk 18 next).
- Open with the owner (page): SC2, RGN6, RGN7, RGN8, NV1, NV2, NV3, PG9 (RGN6 blocks rg-1f-b; RGN7 the Keep running wording and behaviour; RGN8 the unreachable preset layering; NV1 and NV2 block nav-1e; NV3 blocks nav-1f; PG9 blocks pg-4; SC2 the Scenario lane).
- Next: walk 18 and its fix round.

## Rulings 2026-11-20, second batch (owner, rulings page; quoted)

- **SC2** — no option picked; note: "How about chat and lair. I'm having trouble seeing a purpose for it in dungeon crawler". *Lead's reading, built:* Chat gains a scenario declaration, the Lair keeps its own, Dungeon Crawler and the Guide declare none. Story (declares one today, not named) is left as it is and asked as **SC3**.
- **RGN6** — "Scene keeping" (key `scene-keeping`). Unblocks rg-1f-b.
- **RGN7** — "Off means: runs only while someone has the session open", note: "Open and active while off. Off allows things to continue while idle/gone up to a limit." *Lead's reading:* with Keep running off, a real-time routine runs only while someone has the session open and is active; the second sentence describes **On** (it continues while people are idle or gone, up to the existing limit). To confirm in the lane's report; "active" is built only if the server already knows it, otherwise "open" and the lead returns to the owner.
- **RGN8** — "Keep the refusal and remove the unreachable code: an administrator duplicates a preset to change its group".
- **NV1** — "As planned: in the navigator from the session's edit form, with advanced controls on". **NV2** — "Draw every played date on the line the session reads now, with a sentence saying so". Unblock nav-1e.
- **NV3** — "The present of the line the workspace is reading". Unblocks nav-1f.
- **NV4** — "The workspace follows to the parent line, like the sessions". **NV5** — "Call it Close".
- **NV6** — no option picked; note: "Forks on a dated lorebook should always have a start date, and enforce safety". A new rule: on a dated lorebook a fork always has a fork date, refused at the write otherwise; "still following" cannot arise there. Existing forks with no date need a forward path: planning pass first (lane nav-1g), any choice it finds goes to the owner.
- **CP7** — "Remove the seat-change flag with its cadence; keep the AI-answers-a-form flag as a genre's opt-in". Supersedes G3E for `forms.modelAnswers` (G3E, 2026-11-18: "Remove the two that nothing declares; keep the one in use"). Unblocks cpl-B, narrowed.
- **CP1** — "The session's round stays the main channel's; a pipeline can ask for any channel's round by name". **CP4** — "Back takes the newest turn on the channel you are in". Unblock cpl-C (after cpl-B).
- **CP2** — "Goals listen for the notes changing, so a hand tick is announced at once".
- **CP3** — "A genre has only what it registers" (not the lead's recommendation: installed plugin genres have no read aloud, scene hook or goals until their authors register them; core genres register them in the catalogue; the docs and the plugin guide say so). CP2 and CP3 are for cpl-F.
- **Still open:** SC3, CP5, CP6, PG9.

## State after full run 31 (2026-11-20, checkpoint 9)

- Full run 31 (`src scripts`): 2759 files passed, 7 failed, 2 skipped; 29225 tests passed, 6 failed. Five failing files are the standing list; the other two (`sockets/amendments.moveDownTheTree.int.test.ts`, `sockets/narrativeGraph.guards.int.test.ts`) pinned the lowercase line name in a sentence, were updated to **Main** and pass alone (12 files, 197 tests with the editor folder). `tsc` clean. SDK suite: 5012 of 5016, the three standing failures. Build clean. Staged in both repos.
- Covered: cal-1 (+fix), walk18-fix (+fix2, fix3), the lead's doc and teach-mark casing.
- Seen in a browser (walk 18): walk17-fix, TQ9. Not yet seen: cal-1, the walk18-fix round, RO1 (no route without editing data), ap-5 (needs a plugin with a lorebook), rg-1e (nothing shipped declares a group until rg-1f-b).
- Open with the owner (page): SC3, SC4, SC5, NV7, NV8, CP5, CP6, PG9.
- Go, in order (SDK lanes one at a time): rg-1f-b (+RGN7, RGN8) ‖ nav-1e (+NV4, NV5) → cpl-B ‖ nav-1f → scn-1 ‖ nav-1g-a → cpl-C. Then walk 19.

## Rulings 2026-11-20, third batch (owner, rulings page; quoted)

- **SC3** — "Story keeps its scenario, as today". **SC4** — "Chat's prompt prints the scenario when there is one". **SC5** — "Leave both as they are: neither has a Scenario field" (Twenty Questions and Battleship; not the lead's recommendation; no plugin repo is touched). Unblock lane scn-1.
- **RGN9** — "Show them in the widget, named (skipped, paused, note), by adding one field to the published shape".
- **RGN10** — "Add an activity signal: the tab is visible, or the person did something recently" (not the lead's recommendation). What "recently" is, as a number, is with the owner as RGN11 before anything is built.
- **NV7** — "At update, give each old fork the date of the newest thing it could already see". **NV8** — "Switching the timeline on dates its forks in the same step, and the Timeline card says how many". **NV9** — "Refuse the write and say why: the owner sets the Story clock first" (as built in nav-1g-a). Unblock nav-1g-b.
- **CP5** — "Each story channel's open scene is closed and summarized by itself; the session settles once". **CP6** — "Keep reading the older name for one more release, then retire it; a switched-off summarizer refuses a pressed Summarize, in words".
- **PG9** — "Dev never converts by itself: in dev, an old-engine folder shows a page saying so, and converts only with an explicit switch". Unblocks pg-4.
- **Still open:** CP8, CP9, RGN11.

## Rulings 2026-11-20, fourth batch (owner, rulings page; quoted)

- **RGN11** — "Active means visible and the person did something in the last 10 minutes" (not the lead's recommendation). With Keep running off, a real-time routine runs only while at least one person of the session has its tab visible AND did something in it in the last 10 minutes; the number is fixed in core. Lane rg-1h.
- **CP8** — no option picked; note: "The SDK shouldn't be opinionated on this. Allow as long as one member of the party has permission to only and manage it". *Lead's reading:* a private or personal channel may be a story channel; the SDK refuses nothing there, except a story channel that nobody in the party can read and manage. Core then never puts a private story channel's rounds, scenes, summaries or Back state into anything shared with members who cannot read it (per-person reads where a read is shared). Applies to cpl-C-fix (as briefed), cpl-D1, cpl-D2, cpl-F.
- **CP9** — no option picked; note: "Only main moves it automatically. Pipelines via routines, events etc can still move the clock too." The round tick moves the story clock on the main channel's rounds only; a genre's own routine or event may move the clock from any channel. Carried by cpl-D1.
- **Still open:** PG10.

## Structural hardening (owner, 2026-11-20: "I agree, all 3 need to be addressed")

Three structural weaknesses of the codebase, named by the lead and agreed by the owner. Each gets a read-only inventory and plan first; the plan's lanes and any open decisions go to the owner before anything is built (planning is not go for the lanes themselves).
- **H1 — one owner for "who may see this".** Lane views, audience checks and access checks are applied handler by handler; a handler that forgets leaks (found 2026-11-20: scene names across members' lanes in Played order; the shared rewind state naming private story channels; scenes, cues and scened-message lists reaching guests unfiltered; a stranger holding a session open). Wanted: one module every push and reply to a session goes through, and an audit of every socket push against it. Plan: `PLAN-visibility-one-owner-2026-11-20.md`.
- **H2 — the oversized files.** `pipelines/runtime/host.ts` (~7,800 lines), `shared/sockets/types.ts` (~16,000), `sockets/scenes.ts`, `LorebooksWorkspace.svelte`, `EditSessionForm.svelte` (each over 3,000). Wanted: split along seams that already exist, behaviour byte-for-byte, no published name moved. Plan: `PLAN-oversized-files-2026-11-20.md`.
- **H3 — rules written more than once.** Lane keys, "which channel is the story", the leap maths' second copy, "who has this session open", and the rest phase 3 is drawing in. Wanted: an inventory of every rule with two definitions, each either folded into a phase 3 lane or given its own. Plan: with H2's.
- **Priority (owner, 2026-11-20):** "Measure immediate priority so we can get the features in sound, not don't stop making an inventory for the next sprint". *Lead's reading:* this sprint stays on getting the features in and sound (the queued lanes, their reviews, walks and fix rounds); the hardening inventories keep going in the background as the next sprint's material and do not reorder or delay this sprint's lanes. The one exception is a confirmed leak or defect in what ships or is about to ship: fixed now, in the lane that already touches it.
- **The sprint's target (owner, 2026-11-20):** "I.e. features solid for pr-9". The cut line for pr-9 is proposed on the rulings page (PR9) and is not ruled yet.
- **Phase 3 and 4 (owner, 2026-11-20):** "Let's finish phase 3 and can hold and further discuss 4". Phase 3 is finished in this sprint, for pr-9: cpl-D1, cpl-D2, cpl-E, cpl-F, cpl-G, cpl-H1, cpl-H2 after the lanes already ruled. Phase 4 (Story: Living world) is on hold until the owner and the lead discuss it; nothing of it is planned or built meanwhile. The remaining pr-9 question is the database engine (PR9 on the page).
- **Visibility (H1):** the inventory is `PLAN-visibility-one-owner-2026-11-20.md`. Leaks it confirmed in the released app are fixed this sprint: run status naming a hidden channel (lane `vis-1`); `scenes:list` / `cues` / `scenedMessageIds` / `openScenes` (cpl-D1 item 6); the rewind state (cpl-C-fix). Rules it needs from the owner: VS1–VS4 on the page.

## State after full run 32 (2026-11-20, checkpoint 10)

- Full run 32 (`src scripts`): 2772 files passed, 7 failed, 2 skipped; 29391 tests passed, 11 failed. Five failing files are the standing list. The other two described the world before a lane that did not run them: `sessions/settingsForm.routineGroups.int.test.ts` (Story now declares Scene keeping; rewritten to assert what the form draws for it, the "no group pays nothing" cases moved to Chat) and `pipelines/runtime/loreWriteDate.guard.test.ts` (an allow-list entry for code nav-1g-a changed; removed). Both pass with `settingsForm.int` (3 files, 94 tests); no product code changed. `tsc` clean. SDK suite: 5015 of 5019, the three standing failures. Build clean. cpl-C-fix landed after the run (44 files, 352 tests green alone). Staged in both repos.
- Covered: nav-1e (+fix), rg-1f-b (+fix), nav-1g-a (+fix, fix2), cpl-B, nav-1f (+fix), cpl-C (+fix).
- Not yet seen in a browser: all of the above and cal-1 (walk 19 running).
- pr-9 scope (owner, 2026-11-20): the features built, the ruled lanes, ALL of phase 3, the confirmed visibility leaks; phase 4 held. Open with the owner: PR9 (the engine), VS1–VS4, PG10.
- Go, in order (SDK lanes one at a time; at most two supervisors): scn-1 ‖ nav-1g-b ‖ vis-1 (worker) → rg-1g ‖ rg-1h → cpl-D1 → cpl-D2 → cpl-E → cpl-F → cpl-G → cpl-H1 → cpl-H2; pg-4a where a slot is free.

## State after full run 33 (2026-11-20, checkpoint 11)

- Full run 33 (`src scripts`): 2800 files passed, 5 failed, 2 skipped; 29645 tests passed, 4 failed. The five failing files are the standing list; nothing new. `tsc` clean. SDK suite: the three standing failures. Build clean. Staged in both repos.
- Covered: scn-1 (+fix), nav-1g-b (+fix), vis-1 (+fix, fix2), walk19-fix-a, walk19-fix-b, rg-1g (+fix), rg-1h (+fix), cpl-D1 (+fix), pg-4a (+fix), run32-fix.
- Not yet seen in a browser: all of the above (walk 20: a guest and a Lair session, for the visibility fixes from the guest's side).
- Open with the owner: PR9, VS1–VS4, NV10, NV11, AD1, AD2, CE1, CG1, PG10.
- Go, in order: cpl-D2 (SDK lane) ‖ walk 20 → cpl-F → cpl-H1 → cpl-H2. Held on an answer: cpl-E (CE1), cpl-G (CG1), vis-2 (VS2), pg-4b (PG10, PR9). Phase 4 held.

## State after full run 34 (2026-11-21, checkpoint 12)

- **Run:** tsc 0 · `sdk:build` 0 · `sdk:test` 5064 tests, the three standing failures · app 2812 files passed, 8 failed: the five standing files plus three from this stretch's lanes, fixed after the run and re-run green with their folders · build exit 0.
- **Fixed after the run:** (1) `core:query/earlier-scenes@1.channel` (cpl-D2) was read through a cast and not named in the handler's declared reads: now read and declared (`bindings.outlets.ts`); (2) no core spec wires that port because no core genre declares a story channel: excused in `UNFILLED_IN_PORTS` with that reason (`conformance/wiring.test.ts`); (3) `settings.fieldsReaders.int.test.ts` froze a Story session answering `false` for keep every turn from a preset value under a key Story never declared: with provisos (cpl-H1) a genre that names none has none, so the literal is `undefined`.
- **Covered:** walk 20 fixes a, b, c · cpl-D2 (+fix) · cpl-H1. Phase 3: B, C, D1, D2, H1 built; H2 briefed (narrowed to dice display and character detail); E, F, G held on CE1, CG1, CF1–CF3.
- **Staged** in both repos. Next: walk 21 on this build; cpl-H2.

## Owner's rulings, 2026-11-21 (questions page; answers quoted)

- **PR9** "pr-9 includes the engine swap". pg-4b still waits on PG10.
- **VS1** "They see a neutral line (for example: Something is happening elsewhere) with no name and no channel". **VS2** "A file follows its message: you can fetch it only if you can read that message". **VS3** "No extra reach: an administrator who is a guest reads what a guest reads, with prompts only for the messages they can already read"; note: "Still able to reach via admin page". **VS4** "The event goes only to people who can read that channel". → lane vis-2.
- **NV10** "Date them like any other fork". **NV11** "Date it the moment its line first gains something dated". **NV12** "Draw it: a parent takes its place from where its forks leave it". → lane nav-1h.
- **AD1** "Add a third option: No character". **AD2** "Keep it: the empty group is where a guest adds a persona" (nothing to build).
- **CP10** "One settle point per story channel: a summary settles only its own channel's lines". → lane cpl-D3 (stored data: plan and cold review first).
- **CH1** "Keep the name provisos; accept the preset change, and warn at install when a plugin preset pins such a setting". → small task ch1-warn.
- **CH2** "Keep the builder option". **CH3** "Accept the cost; re-record the statement counts only": done 2026-11-21 (12 values moved, all `statements` of the six Lair windows; no prompt or row byte), cpl-H2 staged.
- **CE1** "Three turns as the turn order counts them: it ends after three speakers have had a turn"; note: "Should offer both options, turn and round". Lead's reading of the note: both units stay offered to an author, *Turns* (now the turn order's turns) and *Rounds* (the genre's stated count, untouched). → cpl-E.
- **CG1** "No migration: remove the old reading and the special rule". → cpl-G.
- Still open with the owner: PG10, CF1, CF2, CF3.
- Order: cpl-E (SDK lane) ‖ vis-2 → cpl-G (SDK lane) ‖ nav-1h + AD1 → ch1-warn → cpl-D3 → full run 35, walk 22. pg-4b after PG10; cpl-F after CF1–CF3.

## Owner's rulings and asks, 2026-11-21 (second round)

- **NV13** "The moment it happens, during play, from the parent line or the fork's own rows" (a still-undated fork gets its date). → lane nav-1i (the 27 write sites; a second rule for the fork's own rows; the line's detail says when and why it was dated).
- **CE2** not ruled; owner's note: "Thoughts? Should we have options, or delegate to pipelines? Start by testing ideas this against 30 different ruleset scenarios, consider possible game types, tabletop, narrative, really challenge it." Answered in a document (https://claude.ai/artifact/Ped2KkfjxtEqnodCXP2uJw): proposal: Turns count the holder's turns, fallback to rounds when the holder has no seat; no option, no genre setting. Asked as CE3. cpl-E stays held.
- Owner: "I won't be scrolling up to read everything, so you can put your report in a document with a link".
- Built since the first round (unstaged, under full run 35): cpl-G, vis-2 (+fix), nav-1h (NV10, NV12), AD1, ch1-warn, cpl-D3 (migration 0177).
- Open with the owner: CE3, PG10, CF1, CF2, CF3.

## State after full run 35 (2026-11-21, checkpoint 13)

- **Run:** tsc 0 · `sdk:build` 0 · `sdk:test` 5091 tests, the three standing failures · app 2822 files passed, 6 failed: the five standing files plus `pipelines/registrations/groupRows.int.test.ts` (its 0176 test compared a whole `sessions` row after migrating to the newest index, so 0177's new column showed: it now compares the columns the 0175 row had), fixed and re-run green · build exit 0.
- **Covered:** cpl-H2 (staged earlier, first full run), cpl-G, vis-2 (+fix), nav-1h (NV10, NV12), AD1, ch1-warn, cpl-D3 (migration 0177). `sessions.lairUnknownEntries` ceilings moved before the run (total 1487 → 1489: the dice display read step, CH3; the during/after split follows the await order).
- **Phase 3:** B, C, D1, D2, H1, H2, G, D3 built. Left: cpl-E (CE3 with the owner), cpl-F (CF1–CF3).
- **Staged** in both repos. Next: walk 22 on this build.
- Open with the owner: CE3, NV14, PG10, CF1, CF2, CF3.

## Owner's rulings, 2026-11-23: rulesets overhaul moves to pr-10

- Owner, on building the rulesets overhaul into pr-9 or pr-10, after the lead recommended pr-10: "Sounds good. We will hash out the details for the rulesets overhaul after pr-9 ships."
- **cpl-E leaves pr-9** (the overhaul replaces it); **CE3 is superseded** and off the questions page. Phase 3 for pr-9: B, C, D1, D2, H1, H2, G, D3 built; left: cpl-F (CF1–CF3).
- pr-9 adds no new ruleset or action names that the overhaul would retire. pr-9 ships with timed effects as in pr-8 (to list in the pr-9 notes: turn-counted effects count character replies; scene-long and rest-long effects appear never to end, not yet confirmed by a test).
- The owner's direction for the overhaul (not a go; details after pr-9) is quoted in the document "Rulesets: do we need to rethink them?" https://claude.ai/artifact/Em247K8QyoXmjb39xBy6q6: narrow shell, core defines turn and round, the genre decides when narrative and calculated changes run, effects per round unless a condition is met, actions declared by rulesets and recorded per swipe, a new word for pipeline actions. No plan is drafted until the owner opens it.
- Open with the owner: NV14, PG10, CF1, CF2, CF3.

## Owner's rulings, 2026-11-23 (second set)

- **NV14** "Given that, check again at every start-up instead". nav-1i is rewritten: no write site gains a check; the start-up pass (and the timeline switch-on) also looks at a fork's own rows. Supersedes NV13's "the moment it happens" (2026-11-21) by the owner's own answer, given the new fact.
- **CF1** "By being there: core calls its function only when the genre's registration is present".
- **CF3** "They come and go together: the hook is part of Scene keeping, not a separate thing to drop".
- **CF2** no option picked; note: "Read aloud is a property of the message. Content for the audio is built via pipelines, context template and the Oracle gets the audio. It's then saved to the message, multiple files are added in order. We will probably need a different way to handle open/persistant audio connections. For auto-play on, it plays automatically in the listed order, I.e. chunking multiple audio files. For persistent connections, should probably consider how we could handle music, or even procedurally generated music for example. Background music isn't a pr-9 target, just don't build any blockers for it." Lead: not ruled for any of the three; a narrower follow-up goes to the owner after the facts of today's read aloud are checked against this description.
- **PG10** "Dev shows the latch page and does nothing, even with a half-finished conversion; go ahead with the swap lane on those terms". pg-4b may start: alone, from a clean checkpoint, no dev server from this repo up for the whole lane.
- Order: nav-1i (small) → pg-4b alone → cpl-F (after the CF2 follow-up) → full run 36, walk 23.
- Open with the owner: CF2 (follow-up to come).
- (2026-11-23, later) CF2 replaced on the questions page by **CF4** (is the small lane the whole lane) and **CF5** (several audio files per message: now or later), after a read-only check of today's read aloud: it is already a registered pipeline (`core:spec/speak-message`, the Read aloud action) started by core when the session's setting is not Off; goals already depend on Story's sweep registration and its goal duty (core still names the key `story-goals`); the scene hook runs on every reply without checking for Scene keeping. Audio is one joined file per line today, not several.
- Noticed in that check, not confirmed by a test, not done: the client reads the session's raw genre fields for auto-play, so a preset-only "play" makes audio but does not auto-play; switching to another alternative of a line keeps the earlier alternative's audio under the new text; the page-wide one-sound-at-a-time rule (`client/components/host/oneSoundAtATime.ts`) would pause background music.
- nav-1i cold review: five corrections folded into the brief; lane launched (one worker). Not built, for the owner: where a person sees that a fork was dated at start-up (P1); server log and docs only.
- Open with the owner: CF4, CF5.

## Owner's rulings, 2026-11-23 (third set)

- On goals, in chat: "I don't think core/sdk should own goals at all, though we can provide a genre specific widget for it."
- **CF4** "No: also give read aloud and goals a registration of their own, separate from the action and the sweep"; note: "Goals shouldn't be built into core/sdk, 100% genre." Lead's reading: goals leave core and the SDK entirely (the announcing function, the key name, the notification kind if it is goals-only) and become Story's own registration and pipeline in the catalogue; read aloud's automatic start becomes a registration of its own (CF1: by being there). CF2 was never picked: the lane builds "the registration says the genre has it; the existing Read aloud setting stays the person's on and off" and lists that under ★.
- **CF5** "In pr-9: save the pieces as separate files in order and play them in order"; note: "They don't have to be separate files per line, that's up to the pipeline and how it handles what will be spoken." Lead's reading: a message can hold several spoken audio files in order; how many is the speaking pipeline's choice; the player and auto-play play a message's files in order. New lane **spk-1** (first written as aud-1; that name belongs to a lane of 2026-11-16).
- Earlier the same day (CF2 note): "Background music isn't a pr-9 target, just don't build any blockers for it."
- Order after pg-4b (running alone): nav-1i-fix (worker) ‖ cpl-F (SDK lane) → spk-1 (SDK lane) → full run 36, walk 23.
- Open with the owner: nothing on the questions page. ★ notes not on the page: the Timeline card sentence (nav-1i ★1); nothing shows that a fork was dated at start-up (nav-1i ★7).
- (2026-11-23, later) Cold reviews of the two new briefs. **spk-1**: ten corrections folded in (one page-owned element plays the list; the take is named in `SpokenMeta`; one outlet call in one transaction; default one file per voice group with `gapMs` baked in; the swipe defect re-described; missed readers). Questions **SP1** (the player with several files) and **SP2** (a preset's Play and auto-play). **cpl-F**: HELD on **CF6** (what goals fully in the genre needs: two general SDK steps, a run per hand tick, or fewer announcements), **CF7** (what "has Scene keeping" means: Story · Minimal keeps the group with both routines off), **CF8** (how read aloud's registration is declared: action kind found by key, a new marker, or a real event run). The first spk-1 brief was saved over `BRIEF-aud-1.md` (a lane of 2026-11-16) by mistake; restored from the index, new lane renamed spk-1.
- Open with the owner: CF6, CF7, CF8, SP1, SP2.

### 2026-11-23: pg-4b (engine swap) built

Report `plans/REPORT-pg-4b-2026-11-23.md`. Engine 0.5.15 (Postgres 18), pinned exactly; 122 touched files green, tsc 0. Not yet run: scope review (running), full run 36, build, walk. nav-1i-fix launched after it.
Told the owner: dev latches on the Postgres 16 dev folder until `SERENE_PUB_DEV_ENGINE_CONVERSION=1`; `db:migrate` / `db:studio` / `db:recover -- --backup` refuse that folder until converted; a production run without `SERENE_PUB_DATA_DIR` converts the default folder at first start; no backup made before this build can be restored until pg-5; a transaction that swallowed a failed statement now rejects at commit.
Open ★ from the lane: all conversion copy, `db:recover --retry-conversion`, the Try again path, the upgrade-note topic and event, keeping unused `db/postgres.ts`.
Later the same day: nav-1i-fix done and staged (2 files / 37 tests, tsc 0). pg-4b scope review: one high finding (a failed conversion record let `db:migrate` through) → fix task `BRIEF-pg-4b-fix.md` running. Full run 36 (cp20 logs) started on the swap. Questions page v116. Open with the owner: CF6, CF7, CF8, SP1, SP2, PG11 (old backups restorable before pr-9?), PG12 (conversion wording and `--retry-conversion`).
pg-4b accepted and STAGED 2026-11-23: pg-4b-fix done; full run 36 = five standing files + `storyLaneReplay.int.test.ts` (wall-clock cache in `channels/lanes.ts`, not the engine; test made deterministic, unstaged, fixture untouched → RP1); real-data conversion check passed on a copy (127 s; second boot changes nothing); re-run after fixes 106 files / 921 tests green, tsc 0. Questions page v117. Open with the owner: RP1, PG11, PG12, CF6, CF7, CF8, SP1, SP2. Next by answer: pg-5 (if PG11 = in), cpl-F, spk-1.

### Owner, 2026-11-24: "Make your best guesses for the rest and go"

The lead's recommendations therefore rule, each the lead's guess and open to being overruled:
- **RP1** correct the three Story turn totals in `storyLaneReplay.json` by hand (done, unstaged). The check then showed the three plain-session turn totals differ the same way (1129/1141/1141 against 1126/1138/1138): NOT changed, asked as **RP2** (the only open question on the page, v118).
- **PG11** pr-9 waits for old backups to restore → lane pg-5 (`BRIEF-pg-5.md`), next.
- **PG12** the conversion wording and `db:recover -- --retry-conversion` ship as written.
- **CF6** two general steps (notify members; a line that is not a turn), Story announces both ticks. **CF7** the Scene keeping group being present. **CF8** action-kind registration found by key. → cpl-F released.
- **SP1** the browser's player with "2 of 3". **SP2** a preset's Play auto-plays. → spk-1 released, after cpl-F (SDK lanes one at a time).
Order: cpl-F (SDK lane) ‖ pg-5 (app, after its cold review) → spk-1 → full run 37, build, walk 24.
pg-5 built 2026-11-24 (report `plans/REPORT-pg-5-2026-11-24.md`): old-engine backups restore from `/recovery` and `db:recover`; the kept original is in the set-aside list. 13 files / 270 tests, tsc 0. Staged except `shared/sockets/types.ts` and `NOMENCLATURE.md` (shared with cpl-F, staged when it lands). ★ open: every sentence S1–S9, L1, C1, P1; refuse deleting a kept original when `meta.json` is unreadable; Firefox drops a silent response after 300 s (a restore of a database above ~700 MB from `/recovery` may show a network error though it finishes).
cpl-F reported 2026-11-24 (report `plans/REPORT-cpl-F-2026-11-24.md`, design `plans/DESIGN-cpl-F-2026-11-24.md`): F1 read aloud registration built (reference red on statement totals only: +2 per actions listing, +1 per settled reply with Read aloud on); F2 built, cast refresh gated on Scene keeping, the *End scene here* binding left for every session that places scenes (lead's guess: keep as built); **F3 goals STOPPED after design** (three visible differences). Staged in both repos. tsc 0; 433/435 (replyEndReference statements; storyLaneReplay standing). Questions page v119: **RP2** (statement totals by hand, standing rule?), **CF9** (goals: pr-10 / build with mechanisms / accept changes). Next: spk-1 (SDK lane) now.
spk-1 reported 2026-11-24 (report `plans/REPORT-spk-1-2026-11-24.md`, design `plans/briefs/BRIEF-spk-1-design.md`): a line's spoken audio is one `core:audio` part per file, named by `SpokenMeta.assetIds`, played in order by one page-owned element; one file per voice group by default; attach is one transaction; swipe defect fixed (each version keeps its own spoken record); SP2 built as a payload stamp. 39 files / 389 tests, tsc 0, sdk:test standing three only. Staged in both repos. No migration. `replyEndReference` moved further: speaks count 10 lower (transaction statements unseen by that counter) and one Lair frame changed places. Questions page v120 open: RP2 (widened), RP3 (the Lair frame order), SP3 (hand-spoken line in a session without the read-aloud registration no longer plays by itself), CF9. Full run 37 launched (logs `cp21-*`); then walk 24.
Full run 37 (2026-11-24, logs `cp21-*`): tsc 0, sdk:build 0, sdk:test standing three, build 0. App: 11 files failed of 2844. Standing five; `storyLaneReplay` and `replyEndReference` (await RP2/RP3); NEW: `0108_layering_registrations.int.test.ts` (an include list drops `read-aloud-on-settle`: real regression of cpl-F → fix task `BRIEF-cpl-F-fix.md`, running); `fieldShapingReference` (`lair.showDice.true` total +2) and `sessions.lairUnknownEntries` (ceiling 1289, measured 1293): statement counts, attributed to the listing reload (RP2) but not traced one by one; `sessions.seatMoveToPerson` case 7 failed in the run, 23/23 alone (treated as load flake, snapshots not compared).
Walk 24 (partial, production build, fresh scratch data, port 5241): fresh install boots on the new engine and shows the welcome steps; Admin › Data and backups lists a kept original with its size, date and true label; no console errors; `/recovery` is 404 while the database opens (as designed). NOT walked: conversion page and old-backup restore in a browser (covered by int tests and the 11-23 real-data check only), the read-aloud absent sentence, the several-file player (needs a speech model: owner's say).

### Owner's rulings, 2026-11-24 (questions page v120)

- **RP2** "Yes, as a standing rule: statement totals only, cause shown, edited by hand". → lane rp-2: remove the listing reload, then correct the totals by hand with file / old / new / cause.
- **RP3** "Accept the new order and re-record those two cases" (the two Lair read-aloud cases of `replyEndReference`; one-off).
- **SP3** "Keep it as built: no registration means nothing plays by itself".
- **CF9** "Move it to pr-10 and design it with the rulesets overhaul". Goals stay as they are in pr-9.
Nothing is open on the questions page.
pg-6 built 2026-11-24 (report `plans/REPORT-pg-6-2026-11-24.md`): new `attic/upgrade.engine.int.test.ts` drives an unconverted 0.5.3 folder (both fixtures) through `db/index.ts` and `startup`; a–d hold, no production fault; 20 files / 338 tests, tsc 0; `docs/upgrading-from-0.5.md` corrected (pre-upgrade backup is new-engine; way back to 0.5.3 is the `-pg16-` archive or the kept folder; engine failure = Try again). Staged. ★ the doc sentences; the rename-the-kept-folder route back to 0.5.3 is untested advice. rp-2: Part 1 done (reload skipped, listing identical), Part 2 with a second worker.
rp-2 reported 2026-11-24 (report `plans/REPORT-rp-2-2026-11-24.md`): reload skipped for identities already judged (listing identical; Story default listing 6 reloads → 0); 34 statement totals and 2 ceilings corrected by hand in five files; RP3 frame move done in the two Lair keys. Staged, the `storyLaneReplay` pair included. LEFT RED: `replyEndReference` key `goals.tickedAgain` (owner's `sessions:actions` frame now first; total 972 → 942) → question RP4 (page v122). Seat-move 'second boot changes nothing' tests (`sessions.seatMove` case 9, `sessions.seatMoveToPerson` case 7) are load-dependent: the snapshot's `stored.order` is null or a computed turn order depending on when the turn-order run lands; not touched. Full run 38 launched (logs `cp22-*`).
Full run 38 (logs `cp22-*`): tsc 0, sdk:build 0, sdk:test standing three, build 0. App: 7 files failed of 2847: standing five; `replyEndReference` (`goals.tickedAgain` only, RP4); `curatedIcons.test.ts`, caused by rp-2's recorded listing fixture being scanned as a core declaration → the scan now skips `fixtures` folders (1 file green, staged). No other count moved.
Seat-move 'second boot changes nothing' tests: cause is test timing (the move queues a turn-order run via `announceSeatChanges` → `emitSessionEvent` without `wait`; its `writeTurnOrder` raced the first snapshot). No boot pass writes. Both tests now await `sessionEventsIdle` first; 2 files / 45 tests green; staged. pg-7 brief (`BRIEF-pg-7.md`) in cold review.
pg-7 cold review (2026-11-24): six corrections folded into `BRIEF-pg-7.md`; worker launched. FOUND: on Android the converter's children and old-archive restore cannot start (`spawn(process.execPath)` in `engineConversion/stages.ts` ~109 and `db/recovery.ts` ~1316; Android embeds Node in-process, `android/README.md` 143–157). Derived from code, not tried on a device. → question PG13 (page v123). Open with the owner: RP4, PG13.
pg-7 built 2026-11-24 (report `plans/REPORT-pg-7-2026-11-24.md`): `prunePgliteEngines` keeps exactly the loaded files of the two alias packages (desktop and Android); budget ★ linux/macos 425 → 445, windows 380 → 385 (estimate from pr-7 CI + measured +19.0 MiB; first CI run replaces it); `scripts/smoke-engine-conversion.mjs` passes on a pruned local payload (0.5.3 tiny converted in 25 s) and is a step in `release.yml` after the ONNX smoke, before signing; `docs/install.md` paragraph ★. 3 files / 56 tests, tsc 0. Staged. Not verified: Windows/macOS paths and bundled Node (CI only). Noticed: `CI=true` makes `getDbDataDir` ignore `SERENE_PUB_DATA_DIR`; health says ready after a stopped conversion; Android prune deletes LICENSE/NOTICE files (pre-existing). Engine plan: pg-1…pg-7 built; open: PG13 (Android), pg-2b (WAL soak, after the swap).

### Owner, 2026-11-24 (questions page v123, and chat)

- **RP4** "Accept, and make it a rule: an actions update that only changes place may be moved by hand, cause shown". → worker correcting `goals.tickedAgain`.
- **PG13** no option picked; note: "Would it be better to do it in worker threads on all platforms so we have one lane to maintain? Or is there a big performance trade-off?" → scratch-only measurement spike (children vs `worker_threads`: time, memory, failure isolation) running; recommendation after the numbers. PG13 stays open.
- New request, in chat: "Also need to open and display a page showing current status. I.E. database upgrades, database migrations, etc in progress. Same in the tray icon menu." → inventory of start-up status surfaces running; then a brief with ★ proposals (page, copy, tray items) for the owner before building.
Start-up status: inventory `plans/INVENTORY-startup-status-2026-11-24.md`, proposal `plans/PLAN-startup-status-2026-11-24.md` (NOT go). Questions ST1–ST3 on the page (v125). Open with the owner: PG13 (awaiting the threads measurement), ST1, ST2, ST3, the pr-9 size budget (445/385 MiB, estimate).
RP4 applied: `goals.tickedAgain` frame moved, total 972 → 942; `replyEndReference` 19/19 twice; staged. Threads spike saved (`plans/INVENTORY-engine-threads-spike-2026-11-24.md`): threads ≈ processes in time (8.8 s vs 9.3 s), peak ~1.2 GB in-process, ~250 MB held 5 s after, parent survives terminate and heap-limit; not measured: Android, Windows, WASM abort in a Worker. PG13 on the page now recommends threads on every platform (page v125).

### Owner's rulings, 2026-11-24 (questions page v125)

- **PG13** "Worker threads on every platform, one path (recommended, after measuring)". → lane pg-8 (`BRIEF-pg-8.md`): one path, the child-process launcher removed; a hard engine abort inside a Worker is tested first.
- **ST1** "On every start, until the app is ready" (NOT the lead's recommendation: the status page opens on every start).
- **ST2** "Server, page and tray in pr-9; Android after the Android engine fix". → lane st-1 (`BRIEF-st-1.md`: record, page, health), then st-2 (the Go launcher: status line, Show progress, opening on every start, the ST3 line).
- **ST3** "Say "Needs attention: the database move stopped"".
The proposal's sentences ship as written and are listed ★ in the lane reports. Both briefs in cold review; the two lanes run in parallel with disjoint files. Nothing is open on the questions page. Still to tell/decide with the owner: the pr-9 size budget (445/385 MiB, estimate); the untested "rename the kept folder" route back to 0.5.3; a device run for Android after pg-8.
pg-8 and st-1: cold reviews folded in (pg-8: `extractAndVerify` moves to a Worker too if the abort test passes ★; SIGTERM = recorded failure with a true reason ★; docs/NOMENCLATURE handed to the lead. st-1: Android keeps today's wait ⏳ (a 503 would trip its 120 s limit and its Restart mid-migration); gate before the start-up import; record afresh per `initialiseDatabase` pass; health fields `startupStep`, `attention` ★). Both supervisors launched 2026-11-24, in parallel. After both: scope reviews, full run 39, build, real-data check, walk; then st-2 (Go launcher).
st-1 built 2026-11-24 (report `plans/REPORT-st-1-2026-11-24.md`): start-up progress record (`startup/progress.ts`), one status page before the start-up import (local peer; bare 503 + Retry-After for everyone and everything else), start-up stopped page, health `startupStep` + `attention`; Android waits as today (⏳ `requestsWaitDuringStartup`). 10 files / 209 tests, boot int 29, tsc 0. Staged; scope review running. ★ open: every sentence and name in the report; `update` shows on a brand-new install; `old-data` spans attic→pipelines; open tabs navigating during start-up get a 503 for `__data.json`. st-2 brief (`BRIEF-st-2.md`, Go launcher) in cold review. pg-8 still running.
st-1 scope review: no scope objection; four low findings → fix task running ("pass" → **start-up attempt**; §25 names; View Logs opens its folder; one reader of the launcher env). st-2 cold review folded in (first-answer open for plain start, tray Start/Restart and exit-76 restart; NOT the update start or attach; recovery opens once; Show progress hidden in StateUpdating; one status writer via a gate callback + guarded poller; Publish keeps latest; tooltip truncated); worker launched. Questions page v127: ST4 (window during an in-app update; rollback does not close windows today), ST5 (fresh-install line), ST6 (`__data.json` during start-up).
st-2 built 2026-11-24 (report `plans/REPORT-st-2-2026-11-24.md`): tray line "Starting: ‹step›", engine detail in the tooltip, **Show progress** (starting only), client opens once at the first health answer on plain start / tray Start / Restart / exit-76 restart, recovery opens once, "Needs attention: the database move stopped", guarded health poll (500 ms starting, 5 s ready), Publish keeps latest, tooltip cut to 127 units. `go build/vet/test ./...` pass (re-run by the lead). Launcher staged; its doc lines staged with st-1-fix. NOT verified: any webview showing the 503 page and honouring Refresh; the real tray. Update start and attach unchanged (ST4 open).
pg-8 built 2026-11-24 (report `plans/REPORT-pg-8-2026-11-24.md`): every conversion stage and the ordinary restore's open-and-probe check run in `worker_threads` Workers; child-process launcher removed; abort test passed first (a hard engine abort stays in its Worker; main `process.exitCode` untouched); SIGTERM = recorded failure ★ "Serene Pub was stopped while this step was running."; `processPeakRssMB` replaces per-stage peaks. 26 files / 428 tests, tsc 0. Measured: peak ~1.33 GB in the app's process (big 0.5.3 fixture), ~200 MB still held 60 s after; an OOM kill now takes the app (proved in a 700 MB scope), failure page at next start. Staged with the NOMENCLATURE row/§25 line and two ★ troubleshooting sentences (lead). Scope review and full run 39 (logs `cp23-*`) running. Noticed: old engine read a junk-overwritten heap file without error (pre-existing, not investigated); `children/` folder name untrue (rename = owner's call); `sealTarget` blocks the main thread 4–6 s. Unverified: Android (owner's device run).

### Owner's rulings, 2026-11-24 (questions page v127)

- **ST4** "Yes: open the window, and make roll back close windows first (recommended)"; note: "Yes, but either browser/window based on default/preference. Warn the user before the window closes/goes down. Tray menu displays the status." → lane st-3 (`BRIEF-st-3.md`, Go): update start opens the default client at the first answer; roll back closes windows first and a failed rename is not journaled as rolled back; the tray names the step during an update. "Warn the user before the window closes" has more than one reading: st-3 builds the tray saying why first, and reports the other forms (notification, delay, page) for the owner (ST7 to come).
- **ST5** "Say "Setting up your pub" on a fresh install". **ST6** "Let that one kind of request wait, as before". → worker st-1b after full run 39.
pg-8 scope review: in scope; fix a `failed` Worker never terminated (`stages.ts` 144–148), add the untested SIGTERM re-raise test, stale "child scripts" in `record.ts:5` → fix task after full run 39.
CHECKPOINT 2026-11-24 (owner asked for a quick checkpoint and a working build): everything built today is staged in both repos (nothing committed); `build/` is the production build from full run 39 (current with the tree), smoke-started on scratch data: status page (503) then the app (200). Full run 39: tsc 0, sdk standing three, build 0; app = standing five + `replyEndReference` (`readAloud.story.off` frame order under load; green alone) + `lineNavigator.dom` ("loading" timeout under load; green alone). The owner is using `~/.local/share/SerenePub`: do NOT copy from or touch it until they say; real-data check deferred. Pending: pg-8 fixes (terminate a failed Worker; SIGTERM re-raise test; record.ts comment), st-1b (ST5, ST6), st-3 (cold review running), reply-end frame order under load.
st-3 cold review: an EXISTING launcher defect: a roll back whose rename fails (Windows, files held open) journals `RolledBack` and `clearStaging()` deletes `previous/`, the only copy of the old version, then starts the failed version (`machine.go` 421–441, 527–542). Lead authorised one new journal phase (★) to fix it inside st-3. Other corrections: update start opens only when apply closed a launcher window or no client was connected; no first-answer open when the launcher replaces itself; Show progress only while Roll back is offered; `CanRollBack` from the phase not the text. Launched: st-3 (Go), pg-8-fix, st-1b. Question ST7 (form of the warning) on the page v129.
**ST7** (owner, 2026-11-24) "Say it in the app's confirm dialog before an update". Done by the lead: `updates/Page.svelte` confirm adds ★ "Serene Pub's own window closes while it updates and opens again by itself, showing progress." Staged. Questions page empty (v130).
st-3 built 2026-11-24 (report `plans/REPORT-st-3-2026-11-24.md`): roll back closes windows first; new journal phase `rolling-back` (★ lead-authorised): a failed move keeps `previous/`, starts nothing, says it could not finish, and finishes at the next start; APPLY deleted before the journal so an older launcher re-applies nothing; update start opens the default client at the first answer only when apply closed a launcher window or no client was connected, never when the launcher replaces itself; tray "Finishing update: ‹step›", Show progress while Roll back is offered; tray says why a window closes. gofmt/build/vet/test and windows vet pass (re-run by the lead, uncached). Staged; scope review of both launcher lanes running. Noticed, open: `apply()` ~255 `RemoveAll(previous/)` may destroy a pending old version; tray Restart / exit-76 restart can open a second client beside an open window; macOS pending-restore sentence does not fit.
pg-8-fix done and staged (3 files / 64 tests, tsc 0). st-3-fix done and staged (launcher checks re-run by the lead incl. -race). Everything is staged. Full run 40 launched WITHOUT sdk:build and WITHOUT npm run build (logs `cp24-*`): the owner's `vite preview` runs from the repo (cwd serene-pub), so nothing may rebuild `build/` or the SDK dist under it. BLOCKED on the owner's preview server: refreshed build, real-data check. The SDK is unchanged since run 39, so its tests need no rerun.
Build refreshed 2026-11-24 22:38 at the owner's word (preview stopped): `npm run build` exit 0 on scratch data, while full run 40 was running (its results may show noise from the concurrent `svelte-kit sync`). Smoke on a fresh scratch install: status page "Setting up your pub — Done / Getting things ready (N of 28) — Running for …", then the app; stopped cleanly.
Full run 40 (logs `cp24-*`, tests only): tsc 0; app = standing five + `replyEndReference` (`readAloud.story.off` again: `sessions:rowChanged` after two `sessions:actions` pairs under load; green alone). Same case in runs 39 and 40 → frame order in that reference is timing-dependent; read-only investigation running (which pairs are ordered only by timing, incl. the RP3/RP4 moves). The seat-move and lineNavigator tests passed.
replyEndReference under load: cause found by reading (not measured): `sessions:rowChanged` is sent by an un-awaited 250 ms trailing debounce (`sessions/rowPush.ts` 62, 100–130) that no settle waits for; `sessions:actions` goes through an ordered chain (`sessions/actionsPush.ts` 55–66). Their relative order, and whether/how often rowChanged appears in a case, is timing only; no client depends on it. The RP3/RP4 positions are not timer-driven but not code-ordered either (stable so far). → question RP5 (page v131): recommended, drop the rowChanged family from this reference. Fixture untouched.
2026-11-25, owner in chat: (1) "Can you quickly fix the MaxListeners?" (11 drain listeners on [Gzip] under `vite preview`). Cause: the preview server's compression middleware forwards `drain` listeners to the gzip stream; SvelteKit's `res.once("drain")` self-removal looks on the response, so one listener leaks per backpressure pause. Fixed in `vite.config.ts` `configurePreviewServer`: the request's `accept-encoding` is dropped, so preview does not compress (production `build/index.js` never did). Checked on a scratch preview: no `content-encoding`. Staged. (2) "having no round handler is an error in the sdk, but the core refuses it, can we allow it without consequence?" — not located: the SDK only WARNS for a genre whose defaults register nothing on `turn-order-asked` (`sdk/src/genres.ts` ~1067) and no core refusal was found by search; asked the owner for the exact message.
2026-11-25, owner: the message was "[dispatch] refused a chat prompt: this prompt has no turn for the model to answer …" and "can we allow it without consequence?" → SURFACED: this changes the ruling of 2026-10-18 ("Every chat prompt ends on a user turn"; a prompt of instructions alone with nobody named was refused). Built at the owner's ask: such a prompt now gets the bare handoff turn "[Your turn]" (the wording the same file already used after a model's line with nobody named) and goes out, logged as a repair; nothing is sent without a user turn, so the 10-18 reason (strict chat models answer nothing) still holds. `prompt/endOnUserTurn.ts` + test (9 pass). Staged; not rebuilt (the owner's preview may be running).
Build refreshed 2026-11-25 00:44 at the owner's word (exit 0, scratch data): includes the bare-handoff prompt change and the preview no-compression fix. Not smoke-started this time.

### 2026-11-25: owner "Continue completing pr-9, don't replace the current build in the repo folder"

No `npm run build`, no `sdk:build` until the owner says. Launched: pg-2b (WAL soak, scratch measurement; `BRIEF-pg-2b.md`) and pg-9 (does the conversion miss a damaged table file; read-only investigation; `BRIEF-pg-9-junk.md`).
Walk 25 (the current `build/` of 00:44, scratch copies of the tiny 0.5.3 fixture, port 5247, no rebuild): (1) the status page shows every step in order through a real upgrade: engine move (Step 3…8 of 8) → backup → update → Converting your 0.5 data → Getting things ready (N of 19) → the app, 12 s; kept original + both backups on disk; Admin › Data and backups lists the kept original; home shows the upgraded session; no console errors. (2) SIGTERM mid-conversion (restore stage): stopped in 2 s; record = failure at `restore`, "Serene Pub was stopped while this step was running."; original still Postgres 16, no kept folder; next start shows the stopped page with that reason and Try again; health = `ready` + `attention: "engine-stopped"` (one poll after `starting`). (3) Try again (POST → 303 → /): status page through the whole retry to the app, 13 s. Found and fixed: the stopped page printed the reason with two full stops (`page.ts` `withoutFullStop`, test; 2 files / 56 tests; staged, NOT in the current build).
pg-2b measured 2026-11-25 (`plans/INVENTORY-wal-soak-2026-11-25.md`; the worker returned no report, the lead read its logs and ran the old-engine comparison): the log is NOT bounded while the app runs (16 → 240 MB over 200k writes, linear; a CHECKPOINT takes 20–90 ms and returns it to 64 MB; flat at 64 MB with one every 20k writes); the old engine grew the same way (5 → 117 MB over 100k); the app issues no CHECKPOINT. No budgets test added. → question PG14 (page v132). Open with the owner: RP5, PG14.
pg-9 investigated 2026-11-25 (`plans/INVENTORY-damaged-original-2026-11-25.md`): a table file zeroed or truncated in the ORIGINAL is read by the old engine as fewer/no rows with no error; `convertDirectory` then succeeds (20000 → 0 rows, `ok: true`). Random-byte damage fails loudly. The old app showed the same loss; the original is kept. One check (index entries pointing at missing heap pages/line pointers, via pageinspect) caught every silent kind, ~200 ms on the big fixture, no false alarm in the cases tried. → question PG15 (page v133). Open with the owner: RP5, PG14, PG15.

### Owner's rulings, 2026-11-25 (questions page v133)

- **RP5** "Leave the card-update frames out of this reference". → worker rp-5 (`BRIEF-rp-5.md`): the recorder drops `sessions:rowChanged`; those frame entries removed from the fixture by hand, nothing else.
- **PG14** "Yes: trim when the log passes its limit, checked once a minute". → pg-10 (`BRIEF-pg-10.md`), in cold review.
- **PG15** "Run the check and warn, but still convert". → pg-11 (`BRIEF-pg-11.md`), in cold review.
Standing from the owner, 2026-11-25: "don't replace the current build in the repo folder": no `npm run build`, no `sdk:build`, until told. Nothing is open on the questions page.
rp-5 done and staged (22 `sessions:rowChanged` frame entries removed, recorder filters them); 1 of 3 runs then failed on a statement total (`readAloud.lair.make` 4796 vs 4807) → rp-5b running (measure whether the row push's reads fall inside the counted window; if so stub it in this check and correct totals by hand). pg-10 (log trim) and pg-11 (damaged-original warning) launched after cold reviews: pg-10 is a registered service, keeps "something was written" via the WAL insert position; pg-11 runs the check on the schema stage's in-memory clone, ships `pageinspect.tar.gz` (130 KB) in the bundle, budget between chunks, every leaf entry dead or not.
pg-10 built 2026-11-25 (report `plans/REPORT-pg-10-2026-11-25.md`): `db/logTrim.ts`, a registered service (`services/register.ts`), once a minute: CHECKPOINT only when `pg_ls_waldir()` is over `SHOW max_wal_size` AND the WAL insert position moved since the last trim/start; never throws, never overlaps, skips a closed handle; one log line per trim. Int test 48 → 32 MB; budgets test: 666 MB of log written, peak 80 MB (limit + one segment), 10 trims. 16 tests + budgets green, tsc 0. Staged (the `vitest.config.ts` serialInt line and NOMENCLATURE row are staged with pg-11, which is editing the same files).
rp-5b done and staged (table in `plans/REPORT-rp-2-2026-11-24.md`): the reply-end reference stubs the card-update push; 8 totals corrected by hand (RP2); 5/5 runs green. Open risk: `sessions:runStatus` frames are also timer-driven.
pg-11 built 2026-11-25 (report `plans/REPORT-pg-11-2026-11-25.md`): the table check runs in the schema stage on the in-memory clone, never fails a conversion; `pageinspect.tar.gz` kept in the bundle; 30 s budget between chunks; silent on every healthy case tried, flags all five silent damage kinds; warning in the upgrade note, the status page, the kept original's delete confirmation and the old-archive restore's recovery log. 27 files / 470 tests, tsc 0. Staged. ★ open: every sentence; the name **table check**; an admin notification (proposed, not built: needs a new notification kind). Full run 41 (tests only, no build) launched, logs `cp26-*`.

### Full run 41 (2026-11-25, tests only; no SDK build, no production build, by the owner's "don't replace the current build")

Type check clean. 2845 files / 30,261 tests pass. Failing: the five standing files, plus three, none a product defect:

- `db/engineConversion/convert.int.test.ts` "the schema stage writes the same pre.sql and post.sql…" (pg-11's own test): it compared `postmaster.pid` between the check-on and check-off arms; the pid file differed in one arm only. **Fixed in the test** (pid file left out of the comparison; control and log files still compared; no data file may change). Green alone.
- `registrations/replyEndReference.int.test.ts` `readAloud.story.make`: `sessions:runStatus` and `sessions:turnOrder` frames swapped places. This is the timer-driven `runStatus` risk already noted. Green 3 of 3 alone. **Open: not fixed.**
- `routines/storyLaneReplay.int.test.ts`: a statement total one higher (1129 → 1130) in the full run; in one of three small reruns the Story turns were 21 and 10 higher with one more `sessions` read. Green 14 of 15 further runs, alone and under load. The one differing run caught with a statement dump held one extra `loadouts` read just after a reply's last message update; the call path was not captured (no repeat in 8 runs with stacks recorded). So some work a turn sets off is not waited for by `settleSessionEvents` and lands inside or outside the counted window by load. **Open: cause not identified; nothing changed; fixture untouched.**
- One unhandled error, `document is not defined`, attributed to `client/components/sidebars/connectionsList.dom.test.svelte.ts` (a late callback after its environment closed); the file's tests pass. **Open: not looked at.**

### PG16 ruled (owner, 2026-11-26)

"PG16 — Should administrators also get a notification? Yes: notify administrators when a table is suspect (recommended)". Task **pg-12** briefed (`plans/briefs/BRIEF-pg-12.md`) and running: one new notification kind `core:notification/engine-check-found@1`, raised once to every admin by the boot that moved the database, only when the table check named a table. Questions page: nothing open.

### Carried check: do the showcase plugins still load? (2026-11-26, probe run, nothing changed)

Each built showcase package was installed into a fresh test database with `installPluginPackage` (temporary probe test, removed after):

- **whodunit, battleship, writing-room: install**, no refusal (9, 7 and 12 specs; one genre each).
- **twenty-questions: does not install.** "swap 'showcase.twenty-questions:task/turn-natural@1' onto 'core:spec/story-turn-order#decide.rules.strategy': 'core:spec/story-turn-order' has no node 'decide.rules.strategy'". This is the cause of two of the five standing failing test files (`pluginVariables`, `pluginDefaultConfigName`).
- Not run, read from code: the sources of twenty-questions (`src/genre.ts:97`), whodunit (178–181) and battleship (164) still declare the retired genre keys `slots` / `sheets` / `customAttributes`, which `genre()` refuses by name (`sdk/src/genres.ts:1320`). The installed packages pass because the install does not go through that refusal; a rebuild of any of the three from source would be refused.
- **Open (★, plugin repos, not touched):** twenty-questions needs its turn-order swap moved to a node that exists and the three sources need the retired keys removed, or pr-9's notes say the showcase plugins are not updated for it.

### pg-12 built; nan-1 checked (2026-11-26)

- **pg-12** (PG16): notification kind `core:notification/engine-check-found@1`, held by `writeEngineMovedNote`, raised once at the end of the `attic` start-up task (lead's decision: administrators do not exist earlier on a 0.5.3 start). Report `plans/REPORT-pg-12-2026-11-26.md`. Scope review running; staged after it. Open: a restore of an old-format backup that finds a suspect table raises nothing (not asked); the hold is memory only.
- **nan-1**: no handler writes, deletes or matches every row for an id of `null`, `undefined`, `NaN` or `"abc"` (31 events × 4 ids × 2 actors, 13 tables fingerprinted; 248 pass, 8 expected-fail). **Finding F1 (★ open, question NA1):** `characters:delete`, `connections:delete` and `completionTemplates:delete` answer success for an id that matched nothing. Noticed: `characters:update` forwards raw "Failed query: select …" text to the client for a non-numeric id. Report `plans/REPORT-nan-1-2026-11-26.md`.

### fx-1: timed effects, confirmed by test (2026-11-26)

Confirmed: effects lasting "for the scene" or "until a rest" never end by themselves (a scene close and a rest hand the engine nothing; `UNTIMED_EXPIRY` / `UNTIMED_UNITS`, `rulesets/engine.ts`). Turn-counted effects end after that many replies from the story's side (characters AND narrator; a person's own lines never count); round and clock units end as story time passes. Shipped pieces with the never-ending shapes: Wherewithal's Shaken and Worn out, the dice-pool template's Afraid. Workaround: remove the effect by hand on the sheet. Pinned by `src/lib/server/rulesets/timedEffects.test.ts` (19 tests). Not driven against a database: swipe, regenerate, Back, the real scene-closing path. ★ pr-9 notes sentences in `plans/REPORT-fx-1-2026-11-26.md`.

### pg-12 staged (2026-11-26)

Scope review's four findings fixed (pg-12-fix); 18 files / 221 tests pass, tsc clean. Staged. Not yet in a full run or in `build/` (the owner's "don't replace the current build" stands). Open on the questions page: NA1.

### Owner, 2026-11-26: "Use your best guess" — what the lead took it to cover, and what not

Taken as: decide the open design questions by the lead's recommendation. NOT taken as lifting the two explicit holds ("don't replace the current build in the repo folder"; "Do NOT touch .local appdata… If and when you need to, let me know"): no rebuild, no copy of `.local` data.

- **NA1: yes.** `characters:delete`, `connections:delete`, `completionTemplates:delete` refuse a row that is not there, with each file's existing sentence ("Character not found or not owned by user." / "Connection not found." / "Completion template not found"); somebody else's card and no card get the same answer. The test's findings table is empty (no expected failures). tsc clean; tests queued behind full run 42.
- **Timed effects: said in the docs.** `docs/stats-and-states.md`, new paragraph "How long a piece lasts" (★ lead's wording under this instruction), from fx-1's confirmed behaviour. The claim about Back is left out (not tested).
- **Showcase plugins: not updated in pr-9.** Twenty-questions' source already uses the new turn-order option; only its built package is stale, and rebuilding it (and whodunit, battleship) needs the retired genre keys removed and a current SDK build, which is held. Listed for after the rebuild is allowed.

### Full run 42 (2026-11-26, tests only) and NA1 tests

Type check clean. 2850 files / 30,533 tests pass. Failing: the five standing files, plus two:
- `registrations/replyEndReference.int.test.ts` `readAloud.story.make`: the SAME swap as run 41 (`sessions:runStatus` before `sessions:turnOrder`, owner and guest). Twice in two full runs, never alone: under load it is the usual order. **Open, question RP6.**
- `audiocpp/binary.test.ts` "download unpacks, replaces, records the row": the downloaded archive was still in `.downloads` when the test looked. Green 3 of 3 alone; not touched by today's work. **Open: load-sensitive, not looked into.**
- `storyLaneReplay` passed this time.

NA1: two existing tests in `sockets/characters.softDelete.int.test.ts` expected a silent success when deleting somebody else's card; they now expect the refusal and still assert nothing changed. `routeIdNotANumber` 254/254 with no expected failures; the other delete tests (connections, completion templates, sprites, gallery, logbook, seats) pass (337). Staged.

### RP6 ruled and done (owner, 2026-11-26)

"RP6 — Leave the run-status frames out of this reference too? Yes: leave run-status frames out of this reference (recommended)". `registrations/fixtures/replyEndReference.json`: 286 `sessions:runStatus` frame entries removed by script (the file otherwise byte-identical: a parse and re-write round trip was asserted first), across 17 cases; `readAloud.story.off.manualPress.noVoiceModel` now records no frames. `replyEndReference.int.test.ts` drops that event when it records frames, with the rule in a comment. Green twice beside the story lane replay. Staged. Questions page: nothing open.

## Rebuild and full run 43 — 2026-11-27 (owner: "Go ahead and rebuild now. I'll copy and delete .local data")

- **Built:** `sdk:build` 0 · tsc 0 · `npm run build` 0 (`build/` written 2026-11-27 00:34; it now holds pg-10, pg-11, pg-12, rp-5/rp-5b, NA1, RP6 and the `withoutFullStop` fix).
- **SDK tests:** 5105 tests, the three standing failures (two `deriveDontSpell` allowances, one docs vocabulary check).
- **App tests (logs `cp28-*`):** 2850 files passed, 7 failed of 2859: the five standing files, plus `storyLaneReplay` (the known load-sensitive statement count) and `client/lorebooks/navigator/lineNavigator.dom.test.svelte.ts` (a `waitFor` that timed out under load). Both pass alone (17/17).
- **Smoke:** the build starts on a fresh scratch folder, reaches the app, Admin › History opens, no console errors.
- **Walk of the engine move with a damaged table** (the test fixture's small old-engine folder, one table file zeroed): the status page shows the move and its steps; the log and the History note name the table; `notifications:list` for the admin returns one open `core:notification/engine-check-found@1`, level attention, naming the table, linking to the History entry. NOT seen rendered: the fixture folder has no system settings row, so the app shell stays on "Loading your pub…" on it (a limit of the fixture, not checked further).
- **Noticed, not done:** a start on that fixture logs `audio.cpp: model rows did not re-sync` (a foreign key to a completion template the fixture lacks) and carries on; a data folder whose `meta.json` version is newer than the app stops start-up after the engine move has already been done (seen when the walk's own meta said `0.6.0` against app `0.6.0-pr-8`; the stopped page still shows the table-check finding).
- **Not done here:** the real-data check (the owner is handling the `.local` copy themselves); showcase plugin packages (their sources still declare retired genre keys).

## Real-data check of the engine move — 2026-11-27 (owner: "Don't read private data. You can use the multiplayer one instead, but there's not much in it")

Source read only: `~/Serene Pub/multiplayer_data` (0.5.3-beta, old engine, 65 MB database, 7 users). Copied to scratch without backups, the lease removed from the copy, started on the 2026-11-27 build; copy deleted afterwards. `private_data` and `.local` were not read.

- **First start:** the engine move ran (original kept, old-format backup written, table check: none suspect, 1 not checked: `chat_lorebooks` has no usable index), then the 0.5.3 upgrade ran through the attic to the end, 8 History notes, one "upgrade done" notification, no engine-check notification (right: nothing suspect). No error in the log. The app answered and showed the sign-in page.
- **Second start:** "previous shutdown: clean", "No migration needed", no move, no upgrade, no new files.
- **After:** engine 18; 7 users, 8 sessions, 21 characters, 64 messages, 16 lorebooks.
- **Not done:** signing in and reading the data on screen (the copy has accounts; no passphrase was used or reset). A large folder (the threaded conversion at size) is still unchecked on real data.

## UX pass, run 44 and the walk — 2026-11-28 (owner: "Fix/improve all", on `plans/REVIEW-ux-2026-11-28.md`)

Plan: `plans/PLAN-ux-pass-2026-11-28.md`. Lanes ux-A, ux-B, ux-C, ux-D, then fix tasks ux-AB-fix, ux-D-fix, ux-C-fix after the scope reviews. Reports: `plans/REPORT-ux-*-2026-11-28.md`. After-screenshots: `plans/review-ux-2026-11-28/after/`.

- **Run 44 (logs `cp29-*`):** tsc 0 · `npm run build` 0 · app tests 2872 files passed, 7 failed of 2881: the five standing files, plus `storyLaneReplay` (load-sensitive) and `utils/characterCardParser.caps.test.ts` (one case timed out at 5 s under load). Both pass alone (21/21).
- **Walk of the new build** (fresh scratch folder, 1440 and 400 wide, the model connection pointed at a dead address before the first message), by review finding:
  1. Missing session: its own page, "Go to Sessions", own title, no toast. **Gone.**
  2. Failed reply: "Could not reach the model. It may not be running. Check its connection in Admin › Connections." **Wording gone.** Retry, Try again and the regenerate icon are all still there, and the pill is still cut: held as question UX6.
  3. Admin › Overview: after the connection's models are next synced, the Models card and Needs you say "Ollama is not answering" with **Open connection**. Straight after the failed reply it is still green. **Half gone: question UX9.**
  4. Persona card on Home opens Sessions with the session listed. **Gone.**
  5. Home beside a docked Sessions panel: nothing clipped. **Gone.**
  6. Model picker: short names, size line, Recommended with its reason, a count and scroll line. **Gone**, with one thing seen: the Recommended row was eighth and out of sight while its reason stood under the list (folded into question UX8).
  7. Phone session page: switch reads Cast · Story · World, composer is one row, the stamp sits under the tab labels, a reload shows the page asked for. The switch cut "Story" and "World" short with room to spare: fixed by the lead (`ZoneSwitch.svelte`: buttons keep their label's width as basis and only shrink when the row is too narrow; test updated; sessionLayout 37 files / 562 tests pass), measured at 400 and 320 with short and long labels.
  8. Lorebook: zero chips hidden, priority mark named, bottom bar reworded, list card left-aligned. **Gone.**
  9. Empty side panels and portraits: not built (questions UX7, UX1). The header's two avatars are readable.
  10. Titles: every page, Admin section and docs page has its own, page first. Small targets: Admin › Pipelines 56 → 2, Admin › Loadouts 29 → 2. List widths: not built (question UX4).
  Measured on 38 routes at both widths: no sideways scroll, no unnamed button, the only console error the deliberate missing page.
- **Rebuilt after the switch fix** (log `cp30-build.log`).
- **Open with the owner:** UX1–UX9 on the questions page.
- **Noticed, not done:** at 400 wide one element on Loadouts is wider than the screen without causing scroll; Focus over another page keeps the old tab title; `modelDisplay.ts` reads the first quantisation in a model id, not the tag; the stamp ignores the phone's bottom safe area; svelte-check errors older than these lanes (`sessions/[id]/+page.svelte:137`, `StartSessionForm.svelte:1366`, `EditSessionForm.svelte:419`, `spCombobox.dom.test.ts:82`); `composerFlow.seatRef.test.svelte.ts` is never collected by vitest.

## UX review, second pass — 2026-11-28 (owner: "Do another pass")

Findings only, nothing changed: `plans/REVIEW-ux-pass2-2026-11-28.md`, screenshots in `plans/review-ux-2026-11-28/pass2/`. Walked on the 2026-11-28 build with a stand-in model server (canned prose; the owner's model server and GPU not used): real replies and their controls, session settings and layout, the character wizard, accounts, the member view, Document View. Ten findings; the first three are defects (a member's Session settings raises an error toast from `users:list`; the "not answering" line outlives the recovery until the next sync; a member's direct visit to a plumbing address shows the wrong page under that page's title). Scratch data left for the owner to delete: the session scratchpad's `ux2-data` folder (a removal was blocked by a safety check).

## UX pass 2 built, the owner's answers UX1–UX13 and UXR1–UXR4 built, run 45 and the walk — 2026-11-29/30

- **Go:** owner 2026-11-29 "I approve all items you listed" (`plans/PLAN-ux-pass2-2026-11-29.md`); owner 2026-11-30, thirteen answers and then four more (`plans/RULINGS-ux-2026-11-30.md`, `plans/PLAN-ux-rulings-2026-11-30.md`).
- **Lanes and reports:** `plans/REPORT-ux2-{A,B,C,D}-2026-11-29.md`; `plans/REPORT-uxr-{H,M,S,P}-2026-11-30.md` (each with its scope review and fixes). Lead: UX3 (version `0.6.0-pr-9` across the app, the twelve SDK packages, the lock file, the plugin template, Android version code 9), UXR1 (reference fixture: 16 added lines, nothing else), UXR2 (Overview's check line), NOMENCLATURE §23 (starter character retired) and §25.
- **Run 45** (logs in the session scratchpad, `cp35-*`, `sdk-test3.log`): SDK build ok; SDK tests 5,112, 3 failed (the standing three); tsc clean; app tests 2,895 files, 6 failed (the standing five and `storyLaneReplay.int.test.ts`, load-sensitive, passes alone); build ok. Every changed Svelte file in both repos (119) compiles with the Svelte compiler (two compile errors reached the owner's dev server before this check: a `<svelte:head>` inside a block in `Layout.svelte`, a missing comma in the Overview page).
- **Pins moved, cause written beside each:** the catalogue golden and the Story and Chat create-spec pins (SDK `coreCatalog.test.ts`, `writes.test.ts`; app `specHashes.test.ts`): ux2-D's rewording of cost sentences. Not proven by deletion.
- **Walk** (fresh scratch data, the stand-in model server, administrator and a member, 1440 and 400 wide; screenshots `plans/review-ux-2026-11-28/after-2026-11-30/`). Seen: version pr-9; the Recommended model preselected and scrolled to; "a plain conversation with the model"; Pick a character with no shipped character, a name-only character through the wizard; one "is typing" and one Stop while a reply streams, desktop and phone; no duplicate Pick or Regenerate in the Actions row; the "What can be attached" button; a failed reply with only the plain sentence, the pill "Last run failed" with the reason as its title, Inspect run's "Why this reply failed"; a retried reply stamped when written; the arrow "Write another version; this one is kept"; Overview "Checked when you opened this page, just now"; Sessions as cards at Half; a lowercase phrase accepted as a passphrase with the new hint; "That username and passphrase don't match."; a member's Session settings with no toast and no cost words; a member adding the administrator as a guest (picker, save); `/connections`, `/models`, `/sampling`, `/loadouts`, `/admin`, `/admin/users` as a member: "That page doesn't exist", title "Not found — Serene Pub", no toast; phone turn line "Your move, or pick who speaks", no sideways scroll; "Writing to the story"; the empty Lore tab with no filters; member preset cards with no calls line; Document View home and its session edit page with no error.
- **Not seen in the walk:** the run card titled "The reply" (no card showed during a one-step reply); an administrator's reload of `/connections` for a flash; the Overview line's "Connections last checked" wording before a check answers; Scenario and Characters side tabs; light theme.
- **Noticed, not done:**
  - Pick a character with no characters still says "Pick one, or add your own."
  - `characters:create` with no `description` key fails on the column's not-null constraint and answers the general error sentence (the app's own forms send an empty string).
  - After a failed **Try again**, the run card above the composer prints the service's raw text for an administrator ("The reply failed · Inspect · ‹raw text›"): UX5 moved it off the message, not off the card. Not checked as a member.
  - For a stand-in failure, Inspect run's "Why this reply failed" showed the service's text without the connection and model line.
  - The onboarding "Just call me …" persona create has no refusal handling (`src/routes/+page.svelte:1251-1256`).
  - The invite page shows no passphrase hint. A 10–11 character `SERENE_PUB_ADMIN_PASSWORD` or recovery value is now refused.
  - A failed line that is neither a character's nor the Narrator's keeps its detail under the message; an old failed reply reached only by a widget's own paging opens Inspect run without the stored detail.
  - On the Characters list at 400 wide the "In the session '…'" line runs under the Card chip.
  - No test compiles `Layout.svelte`; svelte-check runs out of memory on this machine.

## pr-10 opened — 2026-11-30 (owner: "When you are done, go ahead and start working on the pr-10 queue")

- The queue: the rulesets overhaul (owner's direction of 2026-11-23, not yet a go) and goals out of core and the SDK (owner CF9, 2026-11-24).
- Done so far, read-only: four inventories of the code as it is (`plans/INVENTORY-pr10-{ruleset-surface,turns-effects,actions,goals}-2026-11-30.md`; common brief `plans/briefs/BRIEF-pr10-inventory-COMMON.md`) and one proposal (`plans/DESIGN-pr10-rulesets-and-goals-2026-11-30.md`). Nothing is built.
- Open with the owner: PT1–PT20 on the questions page (renamed from P1–P20 on 2026-12-01: "P1" collided with an answered question of 2026-11-18). No lane starts until they are ruled; then the plan, the cold review, and lanes.
- Also pasted to the owner the same day: a change log for 0.6.0-pr-9 since the `v0.6.0-pr-8` tag (from the docs diff; not written to a file, at the owner's word).
- Fixed the same day after the pr-9 walk: the SDK's `TurnLine.svelte` read `runs` before declaring it (the SDK repo's CI check); preset cards warned about models a preset would only be better with (`registrations/unserved.ts`).

## pr-9 release fixes, and pr-10 step 0 — 2026-12-01

- **Engine conversion failed on macOS and Windows in CI** (release run 46713181597: "Smoke-test the database engine conversion in the bundle" failed on macos-x64, macos-arm64, windows-x64; passed on linux-x64). Cause: the old tools (`pglite-tools-pg16` 0.2.4, `dist/pg_dump.cjs`) read `pg_dump.wasm` from their own `file://` URL with the first seven characters cut off: `%20` stays in a path with a space (every macOS install is inside `Serene Pub.app`) and Windows leaves `/C:/…`. Reproduced on Linux from a folder with a space ("ENOENT … pg%20dump…/pg_dump.wasm"). Fix: `importPgDump` in `db/engineConversion/children/common.mjs` answers a read of a missing `pg_dump.wasm` from the path that URL names, only during the dump; `schema.mjs` uses it. Test: `db/engineConversion/importPgDump.int.test.ts` (the tools alone fail there with ENOENT; the wrapper dumps). Windows is proven only by the next CI run.
- **Android "Server startup timed out" on the pr-9 upgrade** (owner 2026-12-01; ST2 of 2026-11-24 had put Android "after the Android engine fix"). The shell counted every "starting" answer toward a 120 s limit and its Restart ended the engine move. Now (`android/…/MainActivity.kt`, `NodeService.kt`): the launch screen says *Unpacking Serene Pub* / *Starting Serene Pub…* with elapsed time; as soon as the server answers, the WebView shows the server's start-up status page; **Restart** is offered only after three minutes with no answer at all, beside **Keep waiting**. The server's Android special case is gone (`requestsWaitDuringStartup`, `androidStartupGate`, `engineGateResponse` removed from `hooks.server.ts` / `startup/statusPage.ts`); tests updated; `docs/install.md`; NOMENCLATURE row. Kotlin compiles (`./gradlew :app:compileDebugKotlin`); **not run on a device**.
- **Release workflow**: `prepare` waits for the pinned `@serene-pub/*` versions on npm (the Android job had installed while the SDK was still publishing); the bundle's licence check accepts `PSF-2.0` (argparse 3.x, same licence text as the accepted `Python-2.0`).
- **pr-10 step 0** (engine reads sections): `plans/REPORT-pr10-0-2026-12-01.md`. Full app run after it: 2,897 files; the five standing failures; `avatarPicker.dom` and `eventHost.fanout` failed under load and pass alone; the gate test failed while being edited and passes.
- Tests for this entry: 23 files / 393 passed (`cp41.log`), then the dump test and the engine guard 23/23 (`cp42.log`); tsc clean.
- Not looked at: the Docker job's failure in the same run ("Build and push image").
