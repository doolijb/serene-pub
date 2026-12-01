All six fixes are done. The lane tests pass (53 files, 702 tests) and `tsc` exits 0 with an empty log. I checked nothing in a browser, so the stamp position, the picker at 400px and the zone switch on a narrow screen still need your walk.

No serene-pub vite dev or preview server was running, so I ran `docs:build`. It built 165 pages. No fixture was touched.

**1. Version stamp**
- `Layout.svelte:3464`: the phone tab bar's `<nav>` now has `data-phone-tabbar`.
- `PrereleaseWatermark.svelte` (the `@media (width < 64rem)` block): the rule is now `body:has([data-phone-tabbar]) .prerelease-watermark { bottom: 0; line-height: 0.75rem }`.
  - Where the bar isn't drawn (the setup gate, the start-up error page, full screen) the stamp stays at its old corner.
  - The stamp is 0.65rem (10.4px) with a 12px line, so it fits the bar's 12px bottom strip. It sits bottom-right, under the tab labels and over nothing, so I did not need the bottom-left fallback.
- `prereleaseWatermark.test.ts`: it now checks the new rule, that the font size is 0.65rem, that `Layout.svelte` has the marker, and that the stamp never takes a click.
- `STYLE-GUIDE.md` §5.3 (~line 450): I found no stamp sentence from the lane, so I added one.
  - ★ "The pre-release version stamp (`PrereleaseWatermark`) keeps its bottom-right corner; only when the bottom bar (`data-phone-tabbar`) is drawn does it move into the bar's own 12px bottom padding strip, under the tab labels and over nothing, and it is never hidden."

**2. Onboarding model picker** (`DetectedModelPicker.svelte`)
- The Recommended chip is now `h-5 !py-0 leading-5`, the height of the name's line. A marked row has the same classes as an unmarked one, including `min-h-[3.875rem]`, so every row is 62px.
- The reason moved out of the row into one `<p id="wizard-detected-model-reason">` under the list. It sits above the scroll cue and shows whenever a row is marked. The marked radio points at it with `aria-describedby`.
- The paragraph isn't truncated, so it may wrap to two lines at 400px. The wrapping is outside the list, so no row is cut.
- `detectedModelPicker.dom.test.svelte.ts`: the old "reason is in the row" assertion is replaced by three tests. One checks the reason is rendered once, outside every label, and that only the marked radio's `aria-describedby` matches its id. One checks the marked row's height classes match an unmarked one's and the chip is `h-5`. One checks that with no mark there is no reason element.

**3. STYLE-GUIDE ⏳ target** (~1457-1466)
- I restored the ⏳ sentence from HEAD: the Jump pill, and the composer's phone footer "(persona · Send, the rest under its More) waits on the SDK composer…".
- After it I recorded the 30rem rule as what core's skin does until then. The header-faces rule is kept.

**4. Zone switch** (`ZoneSwitch.svelte`)
- The group is now `flex max-w-full min-w-0`. Each button is `max-w-36 min-w-0 flex-1 basis-0`, and `truncate` and `title` are unchanged.
- I added a doc line saying the group is as wide as its labels and never wider than its row.
- I did not cap the width any further. The group stays content-sized (no `w-full`), so a flex-1 button can only share the group's own width. Short labels therefore don't stretch across the row and only shrink, though Cast, Story and World become equal-width thirds of that natural width.
- `zoneSwitch.dom.test.svelte.ts` has a new test for these classes, no `w-full`, and truncating spans.

**5. Docs**
- `docs/getting-around.md`: now says "with no zone switch".
- `docs/connect-a-model.md` line 58: the ★ parenthetical is added after "Click the card, pick a model".
- `docs:build` is done.

**6. NOMENCLATURE §25**
- One ux-C line is appended in the format of the ux-D lines. It covers the zone switch naming, Left/Middle/Right as fallback, Recommended on the onboarding list, the empty-name line, the scroll cue, the implementation names, and `discoverLocal`'s `facts?: ModelFacts`.

**Checks**
- Vitest: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-C-fix-N.log`.
- tsc: `.../scratchpad/ux-C-fix-tsc.log`.

**Not done**
- Nothing was left undone. The one deviation is the stamp sentence in item 1, which I added because the lane had left none.

**Noticed, not done**
- The stamp's `bottom: 0` ignores `env(safe-area-inset-bottom)`. The tab bar's own padding doesn't include it either, so on a notched phone the stamp could sit in the system gesture area.
- The reason `<p>` is not tied to the cue's `aria-live`. That is fine today, but a screen reader hears the reason only on focusing the marked radio.
