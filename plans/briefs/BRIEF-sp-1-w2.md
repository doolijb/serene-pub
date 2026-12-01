# BRIEF sp-1-w2 — app client: choose which seat you write as — 2026-11-18

Worker of lane `sp-1` (supervisor reads your report). App repo: `/home/jody/github/serene-pub`. Use absolute paths.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Owner ruling (2026-11-18, SP1): "Make the choice by seat, so every character a person holds can be chosen" — "A change to the core-catalogue composer widget and its request, with the old by-card request still accepted."

The SDK side is built (dist is current): `ConversationComposerV1` has optional `seats?: Array<{ seatRef: string; name: string }>` and `seatRef?: string | null`; a new widget request `'write-as': { params: { seatRef: string }; result: void }`, asked by core only (`WIDGET_REQUEST_ASKERS['write-as'] === 'core'`). Core's composer lists `c.seats` when present (else `c.personas`), shows the list with two or more, and asks `write-as` on a pick. `send` is **unchanged** (no `seatRef` on it): the page answers `send` from its own selection.

The socket param is in place (supervisor edited it): `Sockets.SessionMessages.SendPersonaMessage.Params.seatRef?: string` — "the player seat the line is written from, by its participant reference (`player-seat:<id>`) … When given it decides the speaker and `personaId` is not read." A server worker is building the door at the same time; you only send it.

**`seatRef`** = the seat's participant reference, which the server fills on every `sessions:get` player-seat row as `ref` (`player-seat:<session_personas.id>`). Read it with the existing client reader `seatRefOf(seat, "player")` (`src/lib/client/components/sessionPage/projections/seatIdentity.ts:70`, host-filled `ref` first). Never write the words "seat key"; it is not the state-owner key `player_seat:<id>`.

## Files owned (the only files you may edit)

- `src/lib/shared/sessions/playerSeat.ts` and `playerSeat.test.ts` — add one function only (below). **Do not edit `isCardlessPlayerSeat`** or any existing function.
- `src/lib/client/components/sessionPage/sessionPageData.svelte.ts`
- `src/lib/client/components/sessionPage/sessionPageProjections.ts` (only the `composer:` block ~1211–1230 and the destructure ~850–900)
- `src/lib/client/components/sessionPage/composerFlow.svelte.ts` (only `handleSend`, ~248–282)
- `src/lib/client/components/sessionPage/requests/writeAs.ts` (new), `requests/writeAs.test.ts` (new), `requests/index.ts`, `requests/askers.test.ts`, `requests/switchPersona.test.ts`
- `src/routes/sessions/[id]/+page.svelte` — one line only: the `writeAs` dep beside `switchPersona` (~line 749).
- `src/routes/document-view/sessions/[id]/+page.svelte` (the Speaking-as list ~59–77, `send()` ~205–222, the `<select>` ~881–892) and `src/routes/document-view/sessions/speakAs.dom.test.svelte.ts`
- Docs: `docs/sessions.md` (section "Switch which persona you write as", ~line 195), `docs/group-sessions.md` (one sentence where a person's seats are described).

Never touch `src/lib/shared/sockets/types.ts`, any server file, or anything another lane owns (`db/schema.ts`, `cast/sharedCardCopy.ts`, `sockets/sessions.update.ts`, `sockets/lorebooks.ts`, `sessions/guestSeats.ts`, `lorebooks/tableRegistry.ts`, `EditSessionForm.svelte` belong to lane `sh-1`, building now).

## Build

1. `playerSeat.ts`: add, beside `ownCardlessPlayerSeats`:
   ```ts
   /** 🚧 `userId`'s own seats in play, carded or card-less, in the order given (position): every seat they write as (`isOwnPlayerSeat`). */
   export const ownPlayerSeats = <S extends PlayerSeatLike>(seats: readonly S[] | null | undefined, userId: number | null | undefined): S[] =>
   	(seats ?? []).filter((s) => isOwnPlayerSeat(s, userId))
   ```
   Test in `playerSeat.test.ts`: mixed carded and card-less seats are listed in order; another person's, a benched, a removed and a nameless card-less seat are not.
2. `sessionPageData.svelte.ts` (~527–635). Page state only, never persisted (out of scope: remembering the choice across a reload):
   - `ownSeats = $derived(ownPlayerSeats(session?.sessionPersonas, userCtx.user?.id))`.
   - Replace `selectedPersonaId` with `selectedSeatRef = $state<string | null>(null)`, reset in the existing `loadedSessionId` effect (keep that effect keyed on the id, as its comment says).
   - `currentSeat = $derived(ownSeats.find((s) => seatRefOf(s, "player") === selectedSeatRef) ?? ownSeats[0] ?? null)`.
   - `currentUserPersona = $derived(currentSeat ?? userPersonasInSession[0])` — same type as today (a row or `undefined`); keep `userPersonasInSession` as it is (other readers).
   - `ownCardlessSeat = $derived(currentSeat && currentSeat.personaId == null ? currentSeat : null)` — the card-less seat the viewer writes from; update its doc comment to say so.
   - `writeAs(seatRef: string)`: when `ownSeats` has a seat whose `seatRefOf(s, "player") === seatRef`, set `selectedSeatRef`; else `throw new Error("That seat is not one you write as here.")` (the asking widget reads it; never a toast).
   - `switchPersona(personaId)`: select the own seat whose `personaId` is that card (`selectedSeatRef = seatRefOf(seat, "player")`); no own seat holds it → no change.
   - Expose `ownSeats`, `currentSeat` (getters) and `writeAs` in the returned object beside `switchPersona`.
3. `sessionPageProjections.ts` `composer:` block: keep `personas` / `personaId` exactly as they are; add
   - `seats`: `ownSeats` mapped to `{ seatRef, name }` with `seatRef = seatRefOf(s, "player")` (skip a seat whose ref is null) and `name = participantForRefIn(session, seatRef)?.name || s.seatName?.trim() || s.persona?.name || ""` (`participantForRefIn` is in the same file);
   - `seatRef`: `currentSeat ? seatRefOf(currentSeat, "player") : null`.
   Read `ownSeats` / `currentSeat` from `src.data` defensively (`?? []`, `?? null`): three fixtures (`conversationDossier.identity.dom.test.svelte.ts`, `promptDetailsFlag.projection.test.ts`, `stepTimeLimitsOff.projection.test.ts`) build `src.data` without them and you may not edit those files.
4. `composerFlow.svelte.ts` `handleSend`: when `d.data.currentSeat` exists, add `seatRef: seatRefOf(currentSeat, "player")` to `msg` (only when non-null). Everything else unchanged (personaId still computed and sent; the server ignores it when `seatRef` is given).
5. `requests/writeAs.ts` (pattern: `requests/switchPersona.ts`, `requests/takeSeat.ts`):
   ```ts
   /**
    * 🚧 `write-as` (core only): write as another of the viewer's seats, by the
    * seat's participant reference (`seatRef`). The page's own choice judges it
    * (`writeAs`): a seat not among the viewer's own in play is refused.
    */
   export interface WriteAsDeps { writeAs(seatRef: string): void }
   export function answerWriteAs(params: unknown, deps: WriteAsDeps): void — refuse (throw) a missing / blank / non-string `seatRef`; else `deps.writeAs(seatRef.trim())`.
   ```
   `requests/index.ts`: import it, add `writeAs: WriteAsDeps["writeAs"]` to the deps beside `switchPersona` (~278), and `"write-as": (p, _from, d) => { answerWriteAs(p, d) }` beside `"switch-persona"` (~494). `src/routes/sessions/[id]/+page.svelte` ~749: `writeAs: (seatRef) => data.writeAs(seatRef),`.
   Tests: `writeAs.test.ts` (answers; blank refused; `WIDGET_REQUEST_ASKERS["write-as"]` is `"core"`; a plugin's widget asking `write-as` through `guardWidgetRequests` is refused with "only core's own widgets ask 'write-as'" and the page's answer never runs; core's composer is answered — mirror `switchPersona.test.ts`). Add `write-as` to the core-only refusal in `askers.test.ts` (~line 27). `switchPersona.test.ts` stays green; add nothing unless a case is missing.
6. Document view `src/routes/document-view/sessions/[id]/+page.svelte` — the same rule, by seat (it is the same choice in the other shell):
   - The list is `ownPlayerSeats(session?.sessionPersonas, userCtx.user?.id)`; shows when it has two or more (as today); `<select>` bound to a `selectedSeatRef` (`$state<string | null>(null)`), each `<option value={seatRefOf(cp, "player")}>` keyed by that ref, label `cp.seatName?.trim() || cp.persona?.name` as today. Keep the label **Speaking as** and the id `a11y-session-speaking-as`.
   - The current seat: the selected one, else the first own seat. `send()`: with a current seat, emit `seatRef` and `personaId: currentSeat.personaId ?? null`; with none, as today (`session?.sessionPersonas?.[0]?.personaId`, else the existing error). Keep `showAddPersonaCTA` and `availableOwnPersonas` as they are.
   - `speakAs.dom.test.svelte.ts`: keep the existing test green (the fixture rows have no `isActive`/`removedAt`, so all read as in play); add: a mixed list (one carded seat, one named card-less seat `{ id: 5, personaId: null, userId: 2, seatName: "Maren", persona: null }`) lists both; a benched own seat (`isActive: false`) is not listed. If asserting the emitted `seatRef` is easy with the hoisted `socket.emit`, add it; otherwise skip.
7. Docs (same change as the behaviour): `docs/sessions.md` "Switch which persona you write as": the footer's chevron lists **every seat you hold in this session** — each persona with a card and each seat with a name but no card — when you hold two or more in play; a benched seat isn't listed; the choice lasts while the page is open (a reload starts from your first seat). Keep the heading (anchors link to it) unless it reads wrong; keep **Switch persona** as the button's name. `docs/group-sessions.md`: one sentence that a person holding several seats picks which one they write as from the composer (link to the sessions section). Plain, user-facing words; never "chat"; no internal names.

## Rules you work under (quoted)

- NOMENCLATURE R1 "One word, one meaning"; R3 "Qualify, never abbreviate to the bare noun". The only new names you may add are `ownPlayerSeats`, `ownSeats`, `currentSeat`, `selectedSeatRef`, `writeAs` / `answerWriteAs` / `WriteAsDeps` (and the `writeAs.ts` file). Anything else new: stop and ask.
- "It is a **session**, never a *chat*." Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now").
- "**Sockets:** one domain context per event family … is the only listener, and the only place that toasts; views register listeners for local state and never call `toaster`." Views never toast.
- "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`."
- Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`.
- Members never see model plumbing. Absent, never disabled.
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`." Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore`.
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You need no sdk:build; do not run one.)
- **Every vitest run goes through the shared lock**, from `/home/jody/github/serene-pub`, always with at least one path, never piped into `head`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/sp-1-w2-<n>.log 2>&1"`
  then read the log. Typecheck (heavy, run once at the end): `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` — report only errors in your files; others belong to other lanes.

## Stop and ask when

A name not listed is needed; a file outside **Files owned** must change; anything a user sees beyond what is described (new copy, a new control). Write it in the report and stop that part.

## Done means

Green, via the lock: `src/lib/shared/sessions/playerSeat.test.ts`, `src/lib/client/components/sessionPage/requests/writeAs.test.ts`, `requests/askers.test.ts`, `requests/switchPersona.test.ts`, `requests/send.test.ts`, `requests/index.test.ts`, `src/routes/document-view/sessions/speakAs.dom.test.svelte.ts`, `src/lib/client/components/sessionPage/conversationDossier.identity.dom.test.svelte.ts`, `src/lib/client/components/sessionPage/promptDetailsFlag.projection.test.ts`, `src/lib/client/components/sessionPage/stepTimeLimitsOff.projection.test.ts`; `tsc` with no error in your files; `npx prettier --check` on each edited file (report pre-existing warnings as such).

## Report

Return in your final message (no report file): changed files, tests run with counts, anything not done, any rule broken.
