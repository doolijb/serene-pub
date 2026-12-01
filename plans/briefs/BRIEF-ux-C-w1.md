# BRIEF ux-C-w1 — onboarding: the model picker and the name field — 2026-11-28

`lane-worker`, under supervisor ux-C. Repo: `/home/jody/github/serene-pub`. Report: your final message (the supervisor reads it); put everything listed under **Report** in it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

### A. The onboarding model picker (`src/routes/+page.svelte` ~2938-2985, the `<fieldset>` under "Choose the model that writes the replies")

Today each row is a radio with the raw identifier (`m.name`, e.g. `hf.co/mradermacher/gemma-4-12b-it-roleplay-sft-epoch2-bf16-i1-GGUF:IQ4_XS`) wrapped over two lines; the list is `max-h-72 overflow-y-auto` and cuts the fourth row in half.

Build:

1. **A pure helper** `src/lib/client/wizard/detectedModelRows.ts` (new), no Svelte, no socket:
   - `detectedModelRow(m: { model: string; name?: string | null; facts?: ModelFacts | null })` returns `{ name, identifier, factLine }`:
     - `name` and `identifier` come from the Models page's own function `modelDisplay(m)` in `src/lib/client/components/connections/modelDisplay.ts` (import it; do not copy it, do not edit that file).
     - `factLine` is composed exactly as the Models page's row does it (`src/lib/client/components/connections/ModelRow.svelte` ~181-195, `factLine`), **minus the context part**: `display.parameters`, `display.quantization`, `formatSize(m.facts?.sizeBytes)` (from `modelDisplay.ts`), the present ones joined with `" · "`. Empty string when none.
   - `bestFitIndex(models, tier: MemoryTier): number` — the index of the model to mark, or `-1`. Rule (the finder's existing rule, `preselectedQuantIndex` in `connections/finder.ts`: "largest that fits"): among models whose `fitFor(m.facts?.sizeBytes, tier)` is `"fits"` (`fitFor` from `src/lib/client/components/connections/memoryTier.ts`), the one with the largest `sizeBytes`; ties keep the earlier index. `-1` when the tier is `"unsure"`, when no model has a size, or when none fits. Quote in a comment: a guess about somebody's hardware is worse than saying nothing, so an unknown fit marks nothing.
   - `bestFitReason(tier, tierReason: string | null): string` — the mark's reason line: `fitSentence("fits", tier)` + `"."`, then a space and `tierReason` when it is given (the detected tier's sentence from `detectedMemoryTier`, e.g. "Picked because this computer has an NVIDIA card with 12 GB."), else `"Fits in 12 GB, the memory you said this computer has."` (★ new sentence; build `"{fit}, the memory you said this computer has."` from `fitSentence`).
   - Do not edit `memoryTier.ts`, `hardwarePicks.ts`, `modelDisplay.ts`, `finder.ts` or `ModelRow.svelte`: import from them.
2. **A component** `src/lib/client/wizard/DetectedModelPicker.svelte` (new) that replaces the `<fieldset>…</fieldset>` block (legend, list and the "You can switch models later in Connections." line) in `+page.svelte`. Props: `models: { model: string; name: string; facts?: ModelFacts | null }[]`, `selected` (`$bindable`, the chosen `model` string), `disabled: boolean`. In `+page.svelte`, pass `provider.models`, `bind:selected={selectedDetectedModel}`, `disabled={connectingDetected}`. Keep everything else in `+page.svelte` (the `detectedSlow` status line, the empty branch, the footer button) as it is. Keep the legend's text and the "switch models later" line word for word.
   - **The tier** is read exactly as the finder reads it (`src/lib/client/components/connections/ModelFinderView.svelte` ~226-236): `pickedTier = readStoredMemoryTier()` in an `$effect` (localStorage does not exist during SSR); `const hardware = useMachineHardware()` called during component init (from `connections/useMachineHardware.svelte.ts`); `detected = detectedMemoryTier(hardware.current)`; `tier = pickedTier ?? detected?.tier ?? "unsure"`; `tierReason = pickedTier == null ? (detected?.reason ?? null) : null`. No new socket event: `models:machineHardware` is the existing admin-only event, and this step is only shown to an admin (`+page.svelte:744`, `if (userCtx.user?.isAdmin) ids.push("llm")`). The component never writes the tier.
   - **Each row** stays a `<label>` holding a real `<input type="radio" name="wizard-detected-model">` (keep `bind:group`, keep the `CHOICE_CARD` look and the `has-[:checked]` ring the row has today; you may copy the CHOICE_CARD class string into the component as a local const with a comment naming its source, `+page.svelte` `CHOICE_CARD`). Inside: the short `name` on the first line (`font-semibold`, one line, `truncate`), the `factLine` under it (`text-xs text-surface-600-400`, one line, `truncate`; omitted when empty). The full identifier is the row's `title` attribute.
   - **The mark**, on the row at `bestFitIndex` only: a chip reading **Recommended** in `preset-tonal-primary` (STYLE-GUIDE §6.15: "At most one option wears a `preset-tonal-primary` **Recommended** chip"; use the chip classes the wizard already uses for its Recommended chip: grep `Recommended` in `+page.svelte` ~2493 and copy them), and under the fact line one more line (`text-xs`, wraps) with `bestFitReason(tier, tierReason)`. The radio's accessible name is the label's text, so the mark is read with it. No mark at all when `bestFitIndex` is `-1`.
   - **Whole rows and a scroll cue.** Rows get one fixed height so the list's `max-height` is a whole number of rows: with the marked row taller, use `min-h` on every row and size the list to show **four unmarked rows** exactly (rows plus gaps; compute it from the row's padding and line heights and say the numbers in a comment), so the fourth row is never cut mid-line at rest. When the list overflows and is not scrolled to its end, show (a) a bottom fade over the list's last 2rem (a `pointer-events-none` gradient from transparent to the card's ground, `aria-hidden`) and (b) under the list, before the "switch models later" line, the line ★ **"{n} models. Scroll the list to see them all."** (`text-xs text-surface-600-400`, `n` = `models.length`). Put the overflow arithmetic in a pure exported function in `detectedModelRows.ts`, e.g. `scrollCue({ scrollTop, scrollHeight, clientHeight }): { overflows: boolean; atEnd: boolean }` (atEnd within 2px), fed from `bind:this` + `onscroll` + a `ResizeObserver` (guard `typeof ResizeObserver`; disconnect on destroy).
   - All visible strings go through `t()` from `$lib/client/i18n/state.svelte`, with `{n}` replaced after `t()` as `+page.svelte` does for `{name}` (~3503).
3. The selection rule is unchanged: the first model stays preselected (`chooseDetectedProvider` in `+page.svelte`). Do not change it.

### B. Get started: the name field (`src/lib/client/components/userForms/WelcomeNameField.svelte`)

1. **One label size.** The Language field's label is the app's `Select` label, which Skeleton draws at `text-xs` with `font-semibold` (the built CSS: `[data-scope=combobox][data-part=label]{font-size:var(--text-xs)…}`, plus `Select.svelte:304` `class="font-semibold"`). "What should we call you?" inherits 14px today. Give its `<label>` `class="text-xs font-semibold"` so both are the STYLE-GUIDE §3.2 field-label row (quoted below). Do not edit `Select.svelte` or `LanguagePicker.svelte`.
2. **Say what an empty name means.** While the field is empty (trimmed), add under the existing note one more `<p>` (same classes as the note, `text-surface-600-400 text-sm`), and add its id to the input's `aria-describedby`:
   ★ **"You can leave it empty: this pub then calls you “{username}”, and the character you play starts as “You”."**
   - `{username}` is `userCtx.user.username` (the app shows `displayName || username`, e.g. `Layout.svelte:1761`; `docs/getting-started.md:41` already says "Leave it empty to go by your username").
   - "You" is `QUICK_PERSONA_FALLBACK_NAME` from `src/lib/client/wizard/quickPersona.ts` (the quick persona's name when no name was given; `quickPersonaName`). Import the constant; do not hard-code the word.
   - Through `t()` with both placeholders replaced after `t()` (use the replacer-function form `.replace("{username}", () => …)` so a `$` in a name is literal).
   - Nothing is blocked: an empty field still moves on as today.

## Files owned (edit only these)
- `src/routes/+page.svelte` — only the detected-model `<fieldset>` block (~2938-2985) and the one import line for the new component. Nothing else in the file.
- `src/lib/client/wizard/detectedModelRows.ts` (new) and `src/lib/client/wizard/detectedModelRows.test.ts` (new)
- `src/lib/client/wizard/DetectedModelPicker.svelte` (new) and `src/lib/client/wizard/detectedModelPicker.dom.test.svelte.ts` (new)
- `src/lib/client/components/userForms/WelcomeNameField.svelte` and `src/lib/client/components/userForms/welcomeNameField.ssr.test.ts`
- `docs/getting-started.md` — only line 41 (the first-screen paragraph) and line 55 (the "short version" of Choose an AI) where they describe what you changed. Proposed additions (★): at line 41 after "Leave it empty to go by your username." nothing new is needed unless the field's new sentence contradicts it; at line 55 after "click it, pick a model": "Each model shows its short name and its size; when Serene Pub knows how much memory this computer has, the largest model that fits is marked **Recommended**, with the reason under it." Keep the doc's style (plain words, bold UI names).

## Files readable
Anything. In particular: `ModelFinderView.svelte` ~220-240, `memoryTier.ts`, `hardwarePicks.ts`, `modelDisplay.ts`, `ModelRow.svelte` ~170-200, `finder.ts` ~1150-1170, `useMachineHardware.svelte.ts`, `quickPersona.ts`, `src/lib/shared/connections/modelFacts.ts` (the `ModelFacts` type), `src/lib/shared/sockets/types.ts` ~2840 (`DiscoverLocal.Provider`).

## Known gap (do not fix; the supervisor is raising it)
`connections:discoverLocal` sends `models: { model, name }[]` only (`src/lib/server/connections/discoverLocal.ts` `chatModelsOf` drops the `facts` it already has). So today `facts` is always absent: the size part of the fact line and the mark will not show in the app until that changes. Build and test them with `facts` present anyway; do **not** edit `discoverLocal.ts` or `types.ts`.

## Out of scope
Changing which model is preselected. Anything else in `+page.svelte`. Any other wizard step. `Select.svelte`, `LanguagePicker.svelte`. The server.

## Stop and ask (in your report, do not decide) when
A name, setting, socket event, migration or table seems needed; a rule below conflicts with what you find; anything outside the files owned.

## Rules (binding; quoted for you)
- STYLE-GUIDE §3.2: "| 12px | 1.4 | 400 | Sans | Field labels, timestamps, meta lines |" and "**The table is closed** … A component picks a row; it never writes `text-[11px]`, `text-[13px]` or `text-[15px]`." `text-xs` is 12, `text-sm` 14.
- STYLE-GUIDE §6.15 (the setup wizard): "A choice is a whole-card button (`CHOICE_CARD` …): a 40px tonal icon tile, a semibold title, a muted one-line explanation in plain words, and the trade as tonal chips … At most one option wears a `preset-tonal-primary` **Recommended** chip. A selected card adds `ring-2 ring-primary-500` and a check (§2.4); it is never filled."
- `memoryTier.ts` header: "**Not sure is a real answer, not a missing one.** It suppresses every fit hint deliberately: a guess about somebody's hardware, rendered in moss green, is worse than saying nothing."
- `hardwarePicks.ts`: "It only PROPOSES. A tier the person chose (`readStoredMemoryTier`) and a build they clicked always win; nothing here writes storage or selects anything. And pickers explain why: every proposal carries its reason."
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name"; "Targets are 44px on touch"; "Nothing is hover-only." (So the full identifier as `title` is a convenience, the short name is the accessible name.)
- STYLE-GUIDE §10: "Sentence case everywhere"; "Help is one sentence."; "the thing you open is a session, never a chat; one installation of Serene Pub is a **pub** … never an _instance_ or a _server_".
- Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`. `localStorage` reads only through the `memoryTier.ts` wrappers (they catch the throw).
- `$state(new Set())` / `new Map()` is not reactive on mutation; use `SvelteSet` / `SvelteMap`.
- Views never call `toaster`.
- Comments state the rule, never history: a conformance test fails on "no longer", "used to".
- Members never see model plumbing: this step is admin-only already; add nothing that shows it to a member.
- No other-product names in any file.

## Tests (Done means)
- `src/lib/client/wizard/detectedModelRows.test.ts`: short name from an `hf.co/...:IQ4_XS` identifier (assert what `modelDisplay` gives, not a guess of yours); `factLine` with facts (`parameters: "8.95B"`, `quantization: "Q4_K_M"`, `sizeBytes: 6_600_000_000` → `"8.95B · Q4_K_M · 6.6 GB"`) and without facts (identifier guesses only); `bestFitIndex` picks the largest that fits, returns `-1` for `"unsure"`, for no sizes, and when none fits, and keeps the earlier of a tie; `bestFitReason` with and without a detected reason; `scrollCue`.
- `src/lib/client/wizard/detectedModelPicker.dom.test.svelte.ts` (`mount`/`flushSync`/`unmount`, as `src/lib/client/sessionLayout/zoneSwitch.dom.test.svelte.ts` does; `vi.mock` `$lib/client/components/connections/useMachineHardware.svelte` to return `{ current: <hardware or null> }`; set/clear `localStorage` per test): rows show the short name with the full identifier as `title`; the fact line; with a detected 12 GB NVIDIA card and sized facts the largest-that-fits row (and only it) has **Recommended** and the reason; with hardware `null` and no stored tier, no row has **Recommended**; with facts absent, no row has it; the radios bind the selection (clicking a row's radio updates the bound value). For the `MachineHardware` shape read `src/lib/shared/connections/machineHardware.ts`.
- `src/lib/client/components/userForms/welcomeNameField.ssr.test.ts`: add cases — the label carries `text-xs`; the empty-name sentence names the username and "You" when the value is empty; it is absent when the value is non-empty. Keep every existing case.
- Run them only like this (one command; another lane shares the lock, long waits are normal; never bypass it, never `-u`, never pipe into `head`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/client/wizard src/lib/client/components/userForms --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-C-w1-N.log 2>&1"` (N = 1, 2, …), then read the log.
- `npx prettier --check <each file you changed>`; fix by hand with Edit, never `prettier --write`.

## Hazards (binding)
- Edit-tool edits only (Write only for the new files).
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You need no sdk:build.)
- Never `git` anything but `diff`/`status`/`log`. Never `npm run build`, vite dev or preview. Never `pkill -f`, never `kill -9`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Nothing in `../serene-pub-sdk` is edited. Anything under `fixtures/` is never edited.
- Lane ux-D is editing the lorebook client folders and Admin › Pipelines / Loadouts right now: do not touch them.

## Report
Changed files with line ranges; every sentence a person can read, marked ★; the row-height arithmetic; tests run with real pass/fail counts and the log paths; prettier results; anything not done and why; **Noticed, not done**.
