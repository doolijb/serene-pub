# PLAN ux-pass — build the 2026-11-28 UX review — 2026-11-28

**Go:** owner, 2026-11-28, on `plans/REVIEW-ux-2026-11-28.md`: "Fix/improve all". The lead reads this as a go on every ★ proposal in that review, except the three items under **Held for the owner** below, which a standing rule reserves or which cannot be built here.

Source of every item: `plans/REVIEW-ux-2026-11-28.md` (finding numbers below are its numbers). Screenshots: `plans/review-ux-2026-11-28/`.

## Constraints on every lane

- pr-9 is in users' hands soon: no migration, no new setting, no new table, no new socket event unless a lane stops and asks. These are presentation and wording fixes.
- Standing rulings that bind the wording: members never see or touch model plumbing (connections, models, sampling, loadouts); it is a session, never a chat; one domain context per event family is the only place that toasts, views never call `toaster`; toasts must not cover actions; pickers explain why; no other-product names; browser code runs on plain-http LAN and phones.
- STYLE-GUIDE.md is the design canon: read the section before restyling, update it in the same change when a rule moves. `docs/<area>.md` moves with behaviour. Any new name goes through NOMENCLATURE §1/§24/§25.
- Every sentence a person can read is reported marked ★ (lead's go covers building it; the owner may reword).
- No `npm run build`, no `sdk:build`, no vite by lanes. Tests only under the shared lock in a capped scope. The lead runs the grouped verification and the browser walk at the end.

## Lanes

Round 1 (together): **ux-A**, **ux-B**. Round 2 (together): **ux-C**, **ux-D**. A and C both touch the session page; B and C both touch `src/routes/+page.svelte` (Home and onboarding live there), so they never run together.

### ux-A — failures say what happened (findings 1, 2, 3)
1. **Missing session:** when the session itself is not found, the session page shows only its not-found state with a button back to Sessions; no other request for that session is sent, or their refusals are not toasted. Fix the class: no toast title is built from an event name (find where "Scenes List failed"-style titles are made and give refusals a plain title).
2. **Failed reply:** an unreachable model server is said in plain words; an administrator gets a link to Connections, a member gets "ask whoever runs this pub" and no plumbing. One retry control instead of three (keep the one in the failed message; the bar above the composer and its pill go, or the pill fits). Home's "The reply failed" stays.
3. **Admin › Overview:** the Models card and "Needs you" name a connection that cannot be reached when a filled loadout depends on it, linking to Connections; "a pipeline run failed" stays as a secondary line. Uses what the app already knows about reachability (the Connections page shows "Not reachable"); no new probing schedule.

### ux-B — Home, lists and titles (findings 4, 5, and from 10)
4. Home character card → Sessions filter matches sessions where the character is played by a person as well as by the model.
5. Home reflows when a panel is docked beside it (nothing clipped at 1440 with Sessions docked).
6. Page titles: one pattern, page first ("Session with Nell Haverly — Serene Pub"); Home's title after onboarding; each Admin section and each docs page carries its own name.
7. List pages use one width (Sessions and Lorebooks vs Characters and Connections).
8. New session form: starts that cannot apply yet (Branch, Next chapter with no session to follow) are hidden or disabled with the reason; the genre star has a title.
9. Characters cards: the cut-off "In Session with N…" line and the unexplained "Card" chip.
10. On a phone, a reload opens the page that was asked for, not the panel that was open before.
11. Docs sidebar: pre-release notes are not listed to every reader (grouped under one collapsed "Release notes" entry, newest first).

### ux-C — the first five minutes and the phone session page (findings 6, 7, 9, and from 10)
12. Onboarding model picker: short model name first, the size line under it (the Models page already has it), the best fit for this computer marked with its reason, whole rows and a visible scroll cue.
13. Onboarding step 1: the two labels share one size; an empty name is either said to be fine or asked for.
14. Phone session page: the column switch is named by what each column holds; the composer's controls take one row at phone width; the version stamp does not sit on the tab bar.
15. First session: an empty side panel says in one line what will appear there; the header's two avatars do not overlap into unreadable.

### ux-D — lorebook lists and Admin tap targets (finding 8, and from 10)
16. Entry cards: the "+ + +" chip is labelled (title and accessible name saying what it measures).
17. Filter chips that would match nothing are hidden; the library chip's count agrees with what it filters.
18. The five view buttons have titles; the bottom bar's two halves agree; the Lorebooks list's fit line is left-aligned and its counts have words (title/accessible name).
19. Admin › Pipelines and Admin › Loadouts: controls under 24 px get a 24 px target where the layout allows (STYLE-GUIDE §4 sizes rule).

## Held for the owner (not built by this plan)

- **Portraits for the shipped character and the default persona** (finding 9): needs art, which this session cannot make without an image model on the owner's GPU.
- **The genre named "Chat"** and "a plain chat with the model" (finding 10): a published name; "Removing or renaming a published SDK name is the owner's call" (CLAUDE.md, Standing rulings).
- **The version number** (`package.json` still says 0.6.0-pr-8): a release step.

## Done means

Each lane: its targeted tests green, a report, a scope review. Then the lead: tsc, full app tests, build, and the same walk as the review (desktop and phone) showing each finding gone.

## Challenger round — 2026-11-28 (one round; all four accepted)

1. **Item 3 re-scoped (accept).** The Connections page's "Not reachable" is a browser-side live probe (`client/components/connections/liveStatus.svelte.ts`); the server stores nothing. The server already writes a red "Needs you" row "`<name>` is not answering" keyed on `connections.modelsSyncError` (`server/admin/attention.ts:71-90`, `sockets/adminOverview.ts:80-95`). So item 3 is: (a) the Models card reads `syncErrors` (filtered to connections that fill a loadout) and is not green while one is failing; (b) find why `modelsSyncError` stayed empty after the address changed and a reply failed. If closing (b) means the generation path writes a connections column, that is a P2 ownership question: the lane stops and asks.
2. **File overlap A/B (accept).** `Layout.svelte` and `routes/sessions/[id]/+page.svelte` belong to ux-A only. Item 10 (phone reload restores a panel) and the session page's title move to ux-A. ux-B fixes the title pattern everywhere else and states the pattern; ux-A applies it to the session page.
3. **Item 2 uses the existing mechanism (accept).** Owner rulings 2026-11-17 (memory `feedback_members_never_touch_model_plumbing`): extend `utils/generationStatus.ts` and `connections/visibility.ts`, "never add a second mechanism"; DG3 "never publish raw errors directly to the message body"; "Old failed replies keep what they showed (no rewrite)". The "fetch failed" under the message is a raw error in the body. ux-A adds an "unreachable" classification in `friendlyErrorFromUnknown` and the stored-sentence path, keeps old rows, and sweeps for other raw error text reaching message bodies (the class).
4. **Item 12 reuses the fit logic (accept).** `client/components/connections/memoryTier.ts` (`fitFor`, `fitSentence`) and the existing hardware proposal; when the fit is unknown, no mark ("a guess about somebody's hardware… is worse than saying nothing"). No new event.

Confirmed by the challenger: event-name toast titles are built in one place (`Layout.svelte:426-440`, `humanizeErrorEvent`, the only `onAny` listener; `ERROR_TITLES` 411-421 is a per-event patch list): the class fix replaces the fallback title builder. The Home card sets only `digest.sessionCharacterId` (`routes/+page.svelte:586-590`) and the filter checks only `sessionCharacters` (`SessionsSidebar.svelte:659-664`); the fix can stay in the browser.
