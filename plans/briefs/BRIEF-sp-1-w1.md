# BRIEF sp-1-w1 — SDK: the composer chooses who you write as, by seat — 2026-11-18

Worker of lane `sp-1` (supervisor reads your report). Repo: `/home/jody/github/serene-pub-sdk` (the SDK, sibling of the app at `/home/jody/github/serene-pub`). Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner ruling (2026-11-18, SP1): "Make the choice by seat, so every character a person holds can be chosen" — "A change to the core-catalogue composer widget and its request, with the old by-card request still accepted."

Today the composer's **Write as** list shows only personas with a card (`c.personas`, `personaId`) and switches with `switch-persona { personaId }`. Make it list the viewer's **seats** (each player seat they hold, carded or card-less), additively: nothing published is removed or renamed.

## Files owned (the only files you may edit)

- `/home/jody/github/serene-pub-sdk/sdk/src/sessionDossier.ts` — only `ConversationComposerV1` (~line 537).
- `/home/jody/github/serene-pub-sdk/sdk/src/widgets.ts` — only the request map entry, `WIDGET_REQUEST_ASKERS` and `WIDGET_REQUEST_APIS` rows for the new request (next to `switch-persona`, lines ~1759, ~2905, ~3042).
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/messages/SessionComposer.svelte`
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/composer/ComposerWidget.svelte` — only if strictly needed (probably not).
- Tests: `/home/jody/github/serene-pub-sdk/sdk-tests/widgetSections.test.ts`, `/home/jody/github/serene-pub-sdk/sdk-tests/composerStates.test.ts`, `/home/jody/github/serene-pub-sdk/sdk-tests/coreComposerComponent.test.ts`.

Another task may edit `sdk/src/rulesets.ts`, `rulesetDocument.ts`, `exposure.ts`, `cli/src/compiler.ts` while you work: never touch them. Lanes `core-4` and `sdk-5` left uncommitted work in this repo: build on it, never revert it.

## Build

1. `sessionDossier.ts`, `ConversationComposerV1` gains two optional fields beside `personas` / `personaId` (which stay, unchanged):
   ```ts
   /**
    * 🚧 Every seat the viewer writes as here — each player seat of theirs in
    * play, with a card or card-less — by its participant reference (`seatRef`,
    * the seat's `SessionCastV1.sessionPersonas[].ref`, `player-seat:<id>`) and
    * the name it is shown by. When present the composer lists these, not
    * `personas`. @experimental
    */
   seats?: Array<{ seatRef: string; name: string }>
   /** 🚧 The seat of `seats` the viewer writes as; null when none. @experimental */
   seatRef?: string | null
   ```
   (Wording may be tightened; keep the facts. Comments state the rule, never history: no "no longer", "used to", "previously", "now".)
2. `widgets.ts`: a new request beside `switch-persona`:
   ```ts
   /**
    * 🚧 Core's composer: write as another of the viewer's seats, by its
    * participant reference (`ConversationComposerV1.seats[].seatRef`). The
    * page judges it: a seat not among the viewer's own in play is refused.
    */
   'write-as': { params: { seatRef: string }; result: void }
   ```
   Asked by core only: `'write-as': 'core'` in `WIDGET_REQUEST_ASKERS`; `'write-as': 'session'` in `WIDGET_REQUEST_APIS`. `switch-persona` stays exactly as it is. **`send` is unchanged** — no `seatRef` param on `send` (the page answers `send` from its own selection; a plugin's widget still cannot choose who speaks).
3. `SessionComposer.svelte` (persona code at ~301–311, placeholder ~536–544, footer list ~1022–1066):
   - When `c.seats` is present, render from it; else from `c.personas` exactly as today (the old path stays, for a host that fills no seats).
   - Active entry: `c.seats.find(s => s.seatRef === c.seatRef) ?? null`. The list (the `sp-popover` with **Write as**) shows when there are **two or more** seats; with one, the static chip as today; with none, nothing.
   - Avatar by seat: `<sp-avatar ref={seat.seatRef} …>` (the seat's participant reference is the avatar reference).
   - Choosing an entry asks `conv.request("write-as", { seatRef: s.seatRef })` and closes the popover. `aria-current` marks the active seat. Key the `#each` by `seatRef`.
   - Placeholder: `Write as ${active.name}…` from the active seat when seats are present (the same rule as the persona path), else as today.
   - Keep every existing `data-widget-part` name and the copy (**Write as**, **Switch persona**, `aria-label="Switch persona (currently …)"`): no new part names, no new UI words.
   - Send is unchanged: it still sends `personaId: c?.personaId ?? null`.
   - Keep it simple: derive one `entries` list `{ key, name, avatarRef, active, choose() }` from whichever source applies, so the markup is written once.
4. Tests:
   - `widgetSections.test.ts` (~line 318): add `'write-as'` to the core-only kinds loop; assert `widgetRequestRefusal('write-as', { owner: 'acme.dice', grants: ['session:full'] })` is `"only core's own widgets ask 'write-as'"`; assert `WIDGET_REQUEST_KINDS.includes('write-as')` and `WIDGET_REQUEST_APIS['write-as'] === 'session'` if the file already checks APIs that way (follow its style).
   - `coreComposerComponent.test.ts` (happy-dom mount via `mountComponent`; copy the existing `dossier()` fixture): (a) **mixed carded and card-less seats are listed**: `seats: [{ seatRef: 'player-seat:4', name: 'Ann' }, { seatRef: 'player-seat:7', name: 'Maren' }]`, `seatRef: 'player-seat:7'` → the chip shows *Maren*, the menu lists both, choosing *Ann* asks `write-as` with `{ seatRef: 'player-seat:4' }` (see how `take-seat` requests are read at `sdk-tests/coreConversationComponent.test.ts:1311`: `view.requested.filter(r => r.kind === …)`); (b) one seat → no menu, the chip shows its name; (c) no `seats` → the persona list renders from `personas` and asks `switch-persona` as today; (d) the placeholder reads *Write as Maren…*. Keep each test's DOM small.
   - `composerStates.test.ts`: only if a natural place exists for a type-level check that a `ConversationComposerV1` with `seats` / `seatRef` type-checks; otherwise leave it.

## Rules you work under (quoted)

- NOMENCLATURE R1 "One word, one meaning"; R3 "Qualify, never abbreviate to the bare noun". The names `write-as`, `seats`, `seatRef` are ruled by the lead's brief; introduce **no other** new exported name, part name, setting or UI word. Never write "seat key". `seatRef` is the seat's participant reference (`player-seat:<id>`), not the state-owner key `player_seat:<id>`.
- "It is a **session**, never a *chat*." Comments state the rule, never history (ratchet: no "no longer", "used to", "previously", "now").
- Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. Views never toast.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`." Never `prettier --write`. Never `git checkout` / `restore` in either repo.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."
- **Do not run `sdk:build` or `sdk:test` at all** — the supervisor runs one build and the SDK tests after your report. You may typecheck your edits with `cd /home/jody/github/serene-pub-sdk/sdk && npx tsc --noEmit -p .` (light). If you want to run one test file, ask in your report instead.
- Heavy SDK DOM tests: a failing `assert` on a happy-dom element has OOM-killed VS Code — assert on strings/booleans you extract (`el?.textContent`, `!!el`), never pass a DOM node to `assert`.

## Stop and ask when

A name not listed here is needed; a file outside **Files owned** must change; anything a user sees beyond what is described. Write it in the report and stop that part.

## Done means

The edits above, `npx tsc --noEmit -p .` clean in `sdk/` (and in `sdk-tests/` if cheap: `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit` may fail only because `@serene-pub/sdk` dist is stale — say so if it does), `npx prettier --check` on each edited file.

## Report

Return in your final message (no report file): changed files, what each change does, checks run with results, anything you could not do, any rule you broke.
