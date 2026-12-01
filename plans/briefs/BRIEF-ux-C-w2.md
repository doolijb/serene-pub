# BRIEF ux-C-w2 — the phone session page: zone switch names, one-row composer, version stamp, header faces — 2026-11-28

`lane-worker`, under supervisor ux-C. Repo: `/home/jody/github/serene-pub`. Report: your final message (the supervisor reads it); put everything listed under **Report** in it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Context: the review's phone screenshot is `plans/review-ux-2026-11-28/m3-session.png` (400px wide): header, a **Left · Middle · Right** switch row, tabs, a composer whose controls take two rows, the bottom bar, and the stamp "0.6.0-pr-8" over the bar's **Views** label. Desktop: `plans/review-ux-2026-11-28/s-2-after-send-dead-model.png` (the header's two faces overlap so "N" is unreadable).

## Goal

### 1. The zone switch is named by what each zone holds

Today `src/lib/client/sessionLayout/ZoneSwitch.svelte` prints `ZONE_LABELS[zone]` ("Left", "Middle", "Right", from `sessionZones.svelte.ts`).

- In `src/lib/client/sessionLayout/sessionZones.svelte.ts` add a pure exported function, e.g.
  `zoneSwitchLabels(zones: Record<ZoneId, readonly { tabs: readonly { instanceId: string }[] }[]>, widgetLabel: (id: string) => string): Partial<Record<ZoneId, { label: string; title: string }>>`.
  **The rule** (write it in the function's comment): a zone's button reads the title of the **first tab of its top panel** (what the eye meets at the top of that zone); its `title` attribute lists every tab title in the zone, top panel first, joined with `" · "`. A zone with no panel gets no entry. When two or more zones would read the same label (trimmed, case-insensitive), those zones read their position word (`ZONE_LABELS`) instead, so the switch never offers two buttons with one name. A blank title also falls back to the position word.
- `SessionZones`: add a `labels` `$state` (the function's return shape, `{}` at start); `publish` takes an optional `labels` and writes it only when it differs (shallow compare of label and title per zone; "Same values write nothing" is the class's existing rule); `reset()` clears it.
- `src/lib/client/sessionLayout/SessionLayoutRender.svelte` ~146-150: the existing `sessionZones.publish({...})` effect also passes `labels: zoneSwitchLabels(model.zones, (id) => flow.widgetLabel(id))` (`model.zones` and `flow.widgetLabel` are already used in that file, ~160 and ~282). Change nothing else in that file.
- `ZoneSwitch.svelte`: each button shows `zones.labels[zone]?.label ?? ZONE_LABELS[zone]` inside a `<span class="truncate">`, the button gets `max-w-36` (a long tab title truncates instead of pushing the switch past a 400px screen), and `title={zones.labels[zone]?.title}`. The group's accessible name stays _Zone shown_; keep the roving focus, `aria-pressed`, `min-h-11 min-w-11`. Update the component's header comment to state the rule.
- `ArrangeInspector.svelte` keeps `ZONE_LABELS` (the editor speaks of positions): do not touch it.
- With the Story genre's default layout the phone switch then reads **Cast · Story · World** (left zone's top panel opens on the Stats copy titled "Cast", the middle's on Messages titled "Story", the right's on the Stats copy titled "World"; the titles come from the layout's widget settings, e.g. `../serene-pub-sdk/core-catalog/src/registry/layouts.ts` ~101-115; read-only for you).

### 2. The composer's controls take one row at phone width (core's widget stylesheet)

The session composer's markup is the SDK's (`../serene-pub-sdk/core-catalog/components/shared/messages/SessionComposer.svelte` ~1045-1230, read-only for you); its look is core's stylesheet `src/lib/client/styles/widgets.css` (§conversation, the footer at ~1573-1590, Send at ~1765-1800, the `@container sp-widget (width < 64rem)` block ~2062-2080 and the `@media (pointer: coarse)` block right after it). The footer is one flex row that wraps: persona chip · **Actions** · (end:) Attach · Preview · More · **Send**.

Measured on the review's 400px screenshot: the composer card is ~350px wide, the footer pads 8px a side, so ~334px is available; the row needs ~379px (persona chip ~70 + Actions ~65 + gap + Attach/Preview/More 44 each + Send ~84 with its word, + gaps), so it wraps into two rows.

Add, **after** the `@media (pointer: coarse)` composer block (so it wins over its `padding-inline` at equal specificity), one block `@container sp-widget (width < 30rem) { … }` that applies the narrow pattern the stylesheet already uses for the `minimal` skin (~2316-2345: "The face alone: the placeholder already says whom you write as" and "Send and Stop: the round icon; the word stays their accessible name"):
- `messages.composer-persona`: the face alone — `min-inline-size: calc(var(--spacing) * 11)`, `justify-content: center`, `padding: 0`; hide `messages.composer-persona-name` and the persona's `> sp-icon[name="chevron-down"]` (`display: none`). The switch keeps its `aria-label` ("Switch persona (currently …)") and `title`; the field's placeholder ("Write as Robin…") still names the persona.
- `messages.composer-send` and `messages.composer-stop`: `inline-size: calc(var(--spacing) * 11)`, `padding: 0`; their `> span` (the word) visually hidden with the same clip declarations the minimal skin uses (`position: absolute; inline-size: 1px; block-size: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap`). Their `aria-label`/`title` stay.
- Nothing is hidden that has no other way in: Actions, Attach, Preview and More all stay.
- Comment the block with the arithmetic: after, 44 (face) + ~65 (Actions) + 44 × 4 (Attach, Preview, More, Send) + 5 gaps × 4px ≈ 305px ≤ ~334px. Say in the comment that a 360px phone (~294px) can still wrap, as the footer's own comment allows ("It wraps only for a notice too long…" is the existing rule; keep the footer's `flex-wrap`).
- The minimal skin's rules (later in the file, higher specificity) must keep winning for that skin: do not move or change them.
- This is a container query on the widget's own box (`sp-widget`), as STYLE-GUIDE §5.3 requires inside the session ("never a viewport variant inside a view").

### 3. The version stamp clears the phone's bottom bar

`src/lib/client/components/PrereleaseWatermark.svelte` is `position: fixed; right: 0.4rem; bottom: 0.2rem`, `aria-hidden`, `pointer-events: none`, rendered by `src/routes/+layout.svelte:472-474` beside the shell. Below the `lg` breakpoint (64rem) the shell draws a bottom bar (`Layout.svelte` ~3459-3470: `pt-2` + `h-12` buttons + `pb-3` + `border-t` = 69px; `lg:hidden`; not rendered in full screen, `{#if !fullscreenOn}`; the shell root carries `data-fullscreen` in full screen, `Layout.svelte:2757`).

**Move it, do not hide it**: the component's own charter is "a pre-release build should never be mistaken for a release one — so it is always on screen". Add to its `<style>`:
`@media (width < 64rem) { :global(body:not(:has([data-fullscreen]))) .prerelease-watermark { bottom: 4.5rem; } }` (72px, just above the 69px bar; in full screen the bar is gone and the stamp keeps its corner). A viewport media query is right here: the stamp is fixed to the viewport and the bar it clears is the shell's, which switches on the viewport's `lg` (STYLE-GUIDE §5.3: "Viewport variants are for the shell"). Comment it with the 69px arithmetic and the reason. Keep `pointer-events: none` ("THE load-bearing line") untouched. Do not edit `Layout.svelte` or `+layout.svelte`.

### 4. The header's faces each stay readable

`src/lib/client/components/Header.svelte` ~232-262 (markup) and ~574-596 (styles): 24px faces (`Avatar size="xs"`, `ring-2` in the bar's ground), `.sp-head-face + .sp-head-face { margin-inline-start: -10px }`, and no stacking order, so each later face paints over the one before it and covers its initial.

- Earlier faces on top, as `AvatarStack` does (`src/lib/client/components/AvatarStack.svelte:76`, `z-index: {max - i}`): give each `<li class="sp-head-face">` `style="z-index: {CAST_SHOWN - i}"` (`CAST_SHOWN` is the file's constant, line 71; the `{#each}` needs the index).
- Overlap a quarter, not 40%: `margin-inline-start: -6px`. Comment the arithmetic: the initial is 11px (`text-meta`), about 7px wide and centred, so it starts ~8.5px into the face; 6px of overlap plus the 2px ring covers 8px, so the next face's initial is clear, and the face on top is whole.
- Keep everything else (the next-turn dot, the clip rules in the `@container sp-head` blocks).

## Files owned (edit only these, only where named)
- `src/lib/client/sessionLayout/ZoneSwitch.svelte`, `src/lib/client/sessionLayout/sessionZones.svelte.ts`
- `src/lib/client/sessionLayout/SessionLayoutRender.svelte` — the publish effect only
- `src/lib/client/sessionLayout/zoneSwitch.dom.test.svelte.ts`, `src/lib/client/sessionLayout/sessionZones.test.ts`
- `src/lib/client/styles/widgets.css` — the one new composer block only; `src/lib/client/styles/widgets.narrow.test.ts`
- `src/lib/client/components/PrereleaseWatermark.svelte`; new `src/lib/client/components/prereleaseWatermark.test.ts`
- `src/lib/client/components/Header.svelte` — the cast stack only; new `src/lib/client/components/headerCastStack.dom.test.svelte.ts` (or a source test, see Tests)
- `STYLE-GUIDE.md` — only: §5.3 the zone-switch paragraph (~679-688), §6.5 the zone-switch paragraph (~1340-1345: "**Left** · **Middle** · **Right**" becomes the rule above), the ⏳ composer-phone-footer sentence (~1499-1501, which says the phone footer waits on the SDK: replace it with what is built — under 30rem of widget the persona is its face and Send its icon, nothing hidden — and keep the Jump-pill sentence), and one sentence on the header faces' overlap where §6.4 describes avatars or where the header's "24px cast stack" is described (~1492).
- `docs/session-layout.md` — lines 392 and 396 only (they name **Left · Middle · Right**). Proposed (★): 392 "…a switch turns on in the header and shows one zone at a time. Each button is named after the first tab at the top of its zone (with the default layout, **Cast**, **Story** and **World**); hover it for every tab in that zone. Only zones that hold a panel are offered…"; 396 "…On a phone it has a row of its own under the header, one button per zone, named the same way. (Its name for a screen reader is *Zone shown*.)…". Keep the rest of each line.

## Out of scope
Anything that changes a stored layout, a layout preset, panel placement or a widget's settings. The SDK (`../serene-pub-sdk`: read-only). `Layout.svelte`, `+layout.svelte`, `ArrangeInspector.svelte`, `AvatarStack.svelte`. Any other part of `widgets.css`. The turn line's retry pill.

## Stop and ask (in your report, do not decide) when
A name, setting, socket event, migration or table seems needed; a rule below conflicts with what you find; anything outside the files owned; the composer arithmetic turns out wrong when you read the CSS (say what you found).

## Rules (binding; quoted for you)
- STYLE-GUIDE §5.3: "Never a viewport variant (`sm:`, `md:`, `lg:`) inside a view: the window is wide while the column is narrow, and the rule fires in the wrong place. Viewport variants are for the shell and for pages in main…"; "**The session's zones** decide from the session's own measured box, never the viewport".
- STYLE-GUIDE §6.5 (today): "It is a segmented control: a `role="group"` named _Zone shown_ with one button per zone that holds a panel, … the chosen one `preset-pressed` with `aria-pressed`, roving focus on the arrow keys, each button 44px tall."
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name; icon-only buttons carry `aria-label`"; "Targets are 44px on touch."; "Nothing is hover-only." (The zone button's visible word is its name; the `title` listing is extra.)
- STYLE-GUIDE §3.2: "**The table is closed** … A component picks a row; it never writes `text-[11px]`, `text-[13px]` or `text-[15px]`."
- STYLE-GUIDE §6.4 Avatars: "Stacked faces use **`AvatarStack`**, ringed in the ground they stand on." / "a fixed slot … overlapping by 40% (`AvatarStack` …)" — that 40% is the 44px session rows'; the header's 24px faces get the quarter overlap above, and the guide says so.
- Comments state the rule, never history: a conformance test fails on "no longer", "used to".
- `$state(new Set())` / `new Map()` is not reactive on mutation; use `SvelteSet` / `SvelteMap`. Plain objects reassigned whole are fine.
- `socket.off(event)` always with the handler. Views never call `toaster`.
- It is a session, never a chat. No other-product names in any file.

## Tests (Done means)
- `src/lib/client/sessionLayout/sessionZones.test.ts`: `zoneSwitchLabels` — first tab of the top panel; title lists every tab in order with " · "; empty zone omitted; two zones with one label both fall back to position words (a third, distinct, keeps its title); blank title falls back; `publish` with the same labels twice writes once (or leaves the object identity alone); `reset` clears.
- `src/lib/client/sessionLayout/zoneSwitch.dom.test.svelte.ts`: published labels are the buttons' text and `title`; without labels the position words still show (the existing tests keep passing; update any that pinned the old words only if they must, and say why).
- `src/lib/client/styles/widgets.narrow.test.ts`: inside the `@container sp-widget (width < 30rem)` block, Send's and Stop's `> span` are clipped, the persona name is `display: none`, Send's `padding` is `0`; and the block comes after the `@media (pointer: coarse)` composer block in source order.
- `src/lib/client/components/prereleaseWatermark.test.ts` (source test reading the `.svelte` file, as `widgets.narrow.test.ts` reads its CSS): a `(width < 64rem)` rule lifts `bottom` to `4.5rem`, it excludes `[data-fullscreen]`, and `pointer-events: none` is still on `.prerelease-watermark`.
- Header faces: a dom test mounting `Header.svelte` with an `openSessionCtx` holding two cast members (follow `src/lib/client/components/headerNotice.dom.test.svelte.ts` / `headerFurl.dom.test.ts` for the contexts Header needs), asserting the first `li.sp-head-face` has a higher `z-index` than the second. If mounting Header proves too heavy, a source test on `Header.svelte` (the `z-index: {CAST_SHOWN - i}` binding and the `-6px` rule) is acceptable: say which you chose.
- Also run the existing tests beside the files you touch: `src/lib/client/sessionLayout/sideSlot.test.ts`, `src/lib/client/styles/`, and the `src/lib/client/components/header*.test.*` files.
- Run them only like this (one command; another lane shares the lock, long waits are normal; never bypass it, never `-u`, never pipe into `head`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/sessionLayout/sessionZones.test.ts src/lib/client/sessionLayout/zoneSwitch.dom.test.svelte.ts src/lib/client/sessionLayout/sideSlot.test.ts src/lib/client/styles src/lib/client/components/prereleaseWatermark.test.ts src/lib/client/components/headerCastStack.dom.test.svelte.ts src/lib/client/components/headerNotice.dom.test.svelte.ts src/lib/client/components/headerFurl.dom.test.ts src/lib/client/components/headerGuestEntry.dom.test.ts src/lib/client/components/headerLayoutEntry.dom.test.ts src/lib/client/components/headerBackTakes.dom.test.svelte.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-C-w2-N.log 2>&1"` (N = 1, 2, …; adjust the header test file name if you choose a different one), then read the log.
- `npx prettier --check <each file you changed>`; fix by hand with Edit, never `prettier --write`. (`widgets.css` and `STYLE-GUIDE.md` may already have warnings from before: report only what your lines add.)

## Hazards (binding)
- Edit-tool edits only (Write only for new files).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build.)
- Never `git` anything but `diff`/`status`/`log`. Never `npm run build`, vite dev or preview. Never `pkill -f`, never `kill -9`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Nothing in `../serene-pub-sdk` is edited. Anything under `fixtures/` is never edited.
- Lane ux-D is editing the lorebook client folders and Admin › Pipelines / Loadouts right now, and may edit other sections of `STYLE-GUIDE.md` and `widgets.css`: use Edit with exact, local `old_string`s only, never rewrite those files.
- Another worker (ux-C-w1) is editing `src/routes/+page.svelte`, `src/lib/client/wizard/` and `userForms/WelcomeNameField.svelte`: do not touch them.

## Report
Changed files with line ranges; every sentence a person can read, marked ★ (the docs and STYLE-GUIDE lines too); the composer arithmetic as you verified it against the CSS; tests run with real pass/fail counts and the log paths; prettier results; anything not done and why; **Noticed, not done**.
