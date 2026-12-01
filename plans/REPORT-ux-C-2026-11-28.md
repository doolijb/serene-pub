# Lane ux-C report, 2026-11-28: the first five minutes and the phone session page

Relayed status question: none received.

## Summary
- **Built, with tests:** items 1, 2 and 3 in full, and the header-avatar half of item 4.
- **Built but not showing yet:** in item 1, the size part of each row and the **Recommended** mark only appear once the server sends model facts to onboarding (★Q1). They work in tests now.
- **Not built:** item 4's empty-panel sentences. Both panels are the SDK's Stats widget, and their empty line is a genre-layout setting in `../serene-pub-sdk`, which this lane may not edit (★Q2).
- **Checks:**
  - tsc: exit 0, empty log.
  - svelte-check: 5 errors, none in this lane's files.
  - Lane tests: 26 files, 253 passed.
  - Nothing was checked in a browser. The composer row, the scroll cue and the stamp's position need the lead's walk at 400px.

Two workers did the typing. Briefs: `/home/jody/github/serene-pub/plans/briefs/BRIEF-ux-C-w1.md` (onboarding) and `/home/jody/github/serene-pub/plans/briefs/BRIEF-ux-C-w2.md` (session page). I checked both reports against the diffs and made three fixes myself:
- I fixed w1's test files so they type-check (`ModelFacts` needs `source`).
- I changed the scroll cue's fade to end in the wizard card's colour, `surface-200/800`, instead of the row colour.
- I re-ran everything after those fixes.

## Item 1: onboarding model picker
**What changed**
- New `/home/jody/github/serene-pub/src/lib/client/wizard/detectedModelRows.ts`. All pure:
  - `detectedModelRow`: the short name and full id come from the Models page's own `modelDisplay`. The size line is put together the same way as `ModelRow.svelte`'s `factLine`, without the context part, using `formatSize`.
  - `bestFitIndex`: uses the finder's rule, "largest that fits". It only counts `fitFor === "fits"`. When the fit is unknown it returns -1, which means no mark.
  - `bestFitReason` builds the reason sentence; `scrollCue` decides whether the list is scrolled to its end.
- New `/home/jody/github/serene-pub/src/lib/client/wizard/DetectedModelPicker.svelte`:
  - It reads the memory tier exactly as `ModelFinderView` does: the stored tier first, then `detectedMemoryTier(useMachineHardware().current)`, else "unsure". It never writes the tier.
  - Each row shows the short name on one truncated line and the size line under it. The full id is the row's `title`.
  - At most one row gets a **Recommended** chip, the wizard's existing chip and word, with the reason under it.
  - Every row is the same height (62px), and the list is exactly 4 rows tall (276px), so no row is cut in half at rest.
  - While the list overflows and isn't scrolled to the end, a fade covers its bottom and a line appears under it.
- `/home/jody/github/serene-pub/src/routes/+page.svelte`: one import (~16), and the old `<fieldset>` (~2941) is replaced by `<DetectedModelPicker models={provider.models} bind:selected={selectedDetectedModel} disabled={connectingDetected} />`. Nothing else in the file changed.
- The first model is still preselected; that is unchanged.

**No new socket event.** `models:machineHardware` is already admin-only (`modelPresence.ts:57`). The wizard only shows this step to an admin (`+page.svelte:744`, `if (userCtx.user?.isAdmin) ids.push("llm")`). So the requirement that onboarding is run by the pub's admin holds.

**What onboarding is missing.** `connections:discoverLocal` sends only `models: { model, name }[]`. The server already has each model's facts but drops them (`src/lib/server/connections/discoverLocal.ts`, `chatModelsOf`, `.map((m) => ({ model: m.model, name: m.name || m.model }))`). So in the app today:
- There is no size in GB, and no mark ever shows.
- The size line falls back to guesses from the id string, and those can be wrong. For `…-bf16-i1-GGUF:IQ4_XS` the row reads "12B · bf16", because `modelDisplay` takes the first quantisation it finds.

**★ sentences**
- ★ "{n} models. Scroll the list to see them all."
- ★ Reason with a detected tier: "Fits in 12 GB. Picked because this computer has an NVIDIA card with 12 GB." This is `fitSentence` plus the finder's existing sentence.
- ★ Reason with a tier the person chose: "Fits in 12 GB, the memory you said this computer has."
- The reason sentences are English only, like the finder's sentences they reuse.
- ★ `docs/getting-started.md:55` gained: "(each shows its short name and its size; when Serene Pub knows how much memory this computer has, the largest model that fits is marked **Recommended**, with the reason under it)".

## Item 2: onboarding step 1
**What changed** (`/home/jody/github/serene-pub/src/lib/client/components/userForms/WelcomeNameField.svelte`)
- The "What should we call you?" label is now `text-xs font-semibold`. That matches the Language label: the build's CSS draws Skeleton's combobox label at `text-xs`, and `Select.svelte:304` adds `font-semibold`. This is the STYLE-GUIDE §3.2 field-label row (12px).
- While the field is empty, a second note shows under it and is added to the input's `aria-describedby`. Nothing is blocked.
- Which names apply: the app shows `displayName || username`, and the quick persona falls back to `QUICK_PERSONA_FALLBACK_NAME` ("You", `quickPersona.ts`).

**★ sentences**
- ★ "You can leave it empty: this pub then calls you “{username}”, and the character you play starts as “{fallback}”." In the app, `{fallback}` is filled with "You".
- ★ `docs/getting-started.md:41` now ends: "Leave it empty to go by your username; the field says so, and that the character you play then starts as “You”."

## Item 3: phone session page
**Column switch** (`/home/jody/github/serene-pub/src/lib/client/sessionLayout/`)
- `sessionZones.svelte.ts` has a new pure `zoneSwitchLabels()` and a `labels` state. `publish` writes the labels only when they change, and `reset` clears them.
- `SessionLayoutRender.svelte:51,150`: the existing publish effect now also passes `labels: zoneSwitchLabels(model.zones, (id) => flow.widgetLabel(id))`, plus the import.
- `ZoneSwitch.svelte`: each button shows its label in a truncating span, is at most `max-w-36` wide, and carries a `title`.
- **The rule:** a button is named after the first tab of its zone's top panel. Its `title` lists every tab in that zone, top panel first, joined with " · ". If two zones would read alike, or a title is blank, those buttons show Left / Middle / Right instead. Before any labels are published, the position words show.
- With the default layout the switch reads **Cast · Story · World**.
- The layout editor (`ArrangeInspector`) still uses position words.

**Composer** (`/home/jody/github/serene-pub/src/lib/client/styles/widgets.css` ~2103-2142)
- One new block, `@container sp-widget (width < 30rem)`. It responds to the widget's own width, not the viewport.
- It reuses the minimal skin's existing pattern: the persona shows as its face alone, and Send/Stop as their icon, with the word kept as the accessible name. Nothing is hidden; Actions, Attach, Preview and More all stay.
- The arithmetic, checked against the CSS: the row needed ~379px against ~334px available at a 400px screen; it now needs ~305px.
- A 360px phone can still wrap to two rows.
- I count this file as part of the composer, since core's composer look lives only here; the markup is the SDK's.

**Version stamp** (`/home/jody/github/serene-pub/src/lib/client/components/PrereleaseWatermark.svelte`)
- **I moved it rather than hid it.** The component's own purpose is that a pre-release build is "always on screen" so it is never mistaken for a release.
- Below 64rem, and unless the shell is in full screen, it sits at `bottom: 4.5rem`. The phone bar is 69px tall: 8 + 48 + 12 + a 1px border.
- It uses a viewport query because the stamp and the bar both belong to the shell (§5.3). `pointer-events: none` is untouched.

**★ sentences** (docs and STYLE-GUIDE)
- ★ `docs/session-layout.md:392`: "Each button is named after the first tab at the top of its zone (with the default layout, **Cast**, **Story** and **World**); hover it for every tab in that zone."
- ★ `docs/session-layout.md:396`: "…one button per zone, named the same way."
- ★ STYLE-GUIDE §5.3 and §6.5: the zone-switch rule above.
- ★ STYLE-GUIDE ~1496-1503: the old ⏳ "phone footer waits on the SDK" sentence is replaced with the 30rem rule. The header-faces rule is added in the same passage.

## Item 4: first session's side columns
**Avatars, built** (`/home/jody/github/serene-pub/src/lib/client/components/Header.svelte` ~234-238 and ~591-598)
- Earlier faces now sit on top: `z-index: {CAST_SHOWN - i}`, as `AvatarStack` does.
- The overlap is 6px instead of 10px. The 2px ring plus 6px covers 8px of the next face, and its initial starts about 8.5px in, so every initial stays readable.
- STYLE-GUIDE records this; the 44px session rows keep their 40% overlap.

**Empty-panel sentences, not built.** See ★Q2.

## Tests
- `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-C-1.log`: **26 files, 253 passed.** It covers:
  - `src/lib/client/wizard/` and `src/lib/client/components/userForms/`;
  - `sessionZones.test.ts`, `zoneSwitch.dom.test.svelte.ts`, `sideSlot.test.ts`;
  - all of `src/lib/client/styles/`;
  - `prereleaseWatermark.test.ts`, `headerCastStack.dom.test.svelte.ts` and the four existing header dom tests;
  - `src/routes/homeLayout.test.ts`;
  - `src/lib/shared/conformance`, which includes the comment-history check.
- `.../scratchpad/ux-C-2.log`: wizard and userForms again after my test-type fixes, **7 files, 72 passed.**
- Worker logs: `ux-C-w1-1..3.log` and `ux-C-w2-1..2.log` in the same folder.
- New test files:
  - `src/lib/client/wizard/detectedModelRows.test.ts`, `src/lib/client/wizard/detectedModelPicker.dom.test.svelte.ts`, `src/lib/client/components/prereleaseWatermark.test.ts`, `src/lib/client/components/headerCastStack.dom.test.svelte.ts`.
  - The picker tests check: short name, size line, the mark only when the fit is known, no mark without hardware, no mark without facts, and that the radios bind.
- Extended test files:
  - `welcomeNameField.ssr.test.ts`: the label size, and the empty-name sentence shown or absent.
  - `sessionZones.test.ts` and `zoneSwitch.dom.test.svelte.ts`: the switch labels, including the clash and blank-title fallbacks.
  - `widgets.narrow.test.ts`: the composer block.
- No existing test was reworded.
- **tsc:** exit 0, empty `ux-C-tsc.log`.
- **svelte-check** (`ux-C-check.log`): 5 errors, none in lane files. They are in `spCombobox.dom.test.ts:82`, `EditSessionForm.svelte:419`, `StartSessionForm.svelte:1366`, and `sessions/[id]/+page.svelte:137` twice; the last two predate this lane, as ux-A reported.
- **Prettier:** clean on every file this lane wrote. `widgets.css`, `STYLE-GUIDE.md`, `docs/session-layout.md`, `widgets.narrow.test.ts` and `sessionZones.test.ts` already had warnings, and our lines add none.
- No fixture was touched.

## Open ★ for the lead and owner
- **★Q1, model facts in onboarding.** Recommendation: send the facts the server already has.
  - `discoverLocal.ts` `chatModelsOf`: `.map((m) => ({ model: m.model, name: m.name || m.model, ...(m.facts ? { facts: m.facts } : {}) }))`, and add `facts?: ModelFacts` to `DiscoveredModel`.
  - `src/lib/shared/sockets/types.ts` ~2849: `models: { model: string; name: string; facts?: ModelFacts }[]`.
  - This adds no new event or name; the same payload carries an existing type. It turns on the size line and the mark with no client change.
  - Trade-off: the response grows by one small object per model. Both files are outside this lane.
- **★Q2, empty side panels.** Both Cast and World are copies of the SDK's Stats widget (`../serene-pub-sdk/core-catalog/components/shared/stats/StatsWidget.svelte`).
  - Its empty line comes only from each copy's `emptyState` widget setting. Genre layouts declare it in `../serene-pub-sdk/core-catalog/src/registry/layouts.ts`, which already does this ~476-509. Core has no `emptyState` code.
  - So the fix is an SDK edit to the layout's `widgetSettings` (~101 `stats`, ~114 `stats#world`).
  - World isn't empty either: it draws a declared slot, "Inventory: none". `emptyState` would not fire there, and changing that line is a StatsWidget change.
  - The ruling: STYLE-GUIDE §6.7 (R10, 2026-11-05) says "A session widget with nothing to show draws nothing … not placeholder text". The `emptyState` route ("in the genre's words") fits it, because a genre opts in.
  - Open question: whether a changed registry default reaches existing sessions, since stored layouts are out of scope.
  - Proposed wording: Cast ★ "Your cast's stats show here once the story gives them some."; World ★ "The world's state shows here once the story sets some."
- **★Q3, preselection.** Recommendation: preselect the **Recommended** row when there is one. Not built, because the brief didn't ask. Trade-off: the default pick changes for admins who press straight through.
- **★Q4, wording.** Every sentence marked ★ above.

## NOMENCLATURE (§25 lines proposed for the lead; no new term introduced)
- "2026-11-28 (lane ux-C): the **zone switch**'s buttons are named by what each zone holds, the title of the first tab of the zone's top panel. **Left** / **Middle** / **Right** remain only for a blank title or two zones reading alike, and in the layout editor. No new term."
- "Recommended" is reused on the onboarding model list, as the existing wizard chip per §6.15. No ledger line is needed.

## Queued for other files or lanes
- `docs/getting-around.md:174`: "with no **Left · Middle · Right** switch" → "with no zone switch".
- `docs/connect-a-model.md:58`: after "Click the card, pick a model", add ★ "(each shows its short name and size; when Serene Pub knows how much memory this computer has, the largest that fits is marked **Recommended**, with why)".
- ★Q1 server and types change: lead.
- ★Q2 SDK layout `emptyState`, and the Stats widget's "none" line: lead or owner.

## Not done
- The empty-panel sentences (★Q2).
- No browser check of anything.

## Noticed, not done
- `modelDisplay.ts`: for an id with a `:TAG`, the quantisation is the first match in the whole last segment ("bf16"), not the tag ("IQ4_XS"). The Models page shows the same thing when a host sends no facts. Fix: prefer the tag after ":".
- The test environment's global `localStorage` has no `removeItem`; the picker's DOM test stubs it.
- `src/lib/client/wizard/serviceRoadChecklist.ts` and its test fail prettier from before this lane.
- A layout with two Messages copies at the tops of two zones will show position words on the switch, by the rule above.
- ux-D's edits sit in the same files as this lane's in `STYLE-GUIDE.md` (§9, the library chip) and possibly `widgets.css`. Edits were local, and none collided.

## Changed files
- `/home/jody/github/serene-pub/src/routes/+page.svelte` (import, picker block)
- `/home/jody/github/serene-pub/src/lib/client/wizard/detectedModelRows.ts` (new) and `detectedModelRows.test.ts` (new)
- `/home/jody/github/serene-pub/src/lib/client/wizard/DetectedModelPicker.svelte` (new) and `detectedModelPicker.dom.test.svelte.ts` (new)
- `/home/jody/github/serene-pub/src/lib/client/components/userForms/WelcomeNameField.svelte` and `welcomeNameField.ssr.test.ts`
- `/home/jody/github/serene-pub/src/lib/client/sessionLayout/sessionZones.svelte.ts`, `ZoneSwitch.svelte`, `SessionLayoutRender.svelte` (publish effect and import), `sessionZones.test.ts`, `zoneSwitch.dom.test.svelte.ts`
- `/home/jody/github/serene-pub/src/lib/client/styles/widgets.css` (one block) and `widgets.narrow.test.ts`
- `/home/jody/github/serene-pub/src/lib/client/components/PrereleaseWatermark.svelte` and `prereleaseWatermark.test.ts` (new)
- `/home/jody/github/serene-pub/src/lib/client/components/Header.svelte` (cast stack) and `headerCastStack.dom.test.svelte.ts` (new)
- `/home/jody/github/serene-pub/STYLE-GUIDE.md` (§5.3 and §6.5 zone switch, the ~1496-1503 composer and faces sentence)
- `/home/jody/github/serene-pub/docs/getting-started.md` (lines 41, 55) and `/home/jody/github/serene-pub/docs/session-layout.md` (lines 392, 396)
