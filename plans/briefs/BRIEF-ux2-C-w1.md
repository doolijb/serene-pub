# BRIEF ux2-C-w1 — the run card and the Actions row's duplicates (app side) — 2026-11-29

Supervisor: lane ux2-C. Owner go 2026-11-29 ("I approve all items you listed"), plan `plans/PLAN-ux-pass2-2026-11-29.md` items 4 and 6 as amended by its Challenger round. You type; the supervisor decided the design below. Anything not covered here: stop and say so in your report.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

### A. The run card above the composer (item 4: one "is typing", plain words)
File: `src/lib/client/components/pipelines/RunProgressCard.svelte`.

Today, while a reply streams, the card reads **"Respond"** on the left and **"Nell Haverly is typing · 1/2"** on the right, while the reply's own row already says *Nell Haverly is typing* beside the name. Change it so:

1. **Left text = the run's shown name**, not the spaced identifier label. The shown name is `RunStatusFrame.name` as the session store holds it: `sessionStore.runsOf(sessionId).find((r) => r.runId === run.runId)?.name` (`import { sessionStore } from "$lib/client/sessions/store/sessionStore.svelte"`; record type `SessionRunRecord` in `src/lib/client/sessions/store/records.ts`). For a reply it is `the reply` (`REPLY_RUN_NAME`, `src/lib/shared/sessions/runsInProgress.ts`); for an action, the action's name; for a routine, its label. Show it with **only its first letter upper-cased** (`The reply`, `Time passes`) — drop the `capitalize` class on that span (it upper-cases every word). When the store has no name for the run, fall back to today's `title(r)` (label spaced out), still first-letter only.
2. **Right text = the run's status, unless the row already says it.** When `rowStops` is true (a row on this channel is generating: that row shows its own status beside the name and its own Stop), the card shows **no status text**. Otherwise as today: `status(run)`, else `run.stage`.
3. **Drop the step count text** (`· {run.step}/{run.steps}`). Keep `· N%` when `run.percent` is set. The bar itself stays as it is (indeterminate when no percent).
4. **The receipt** (`lastFinished`) uses the same name: remember each in-flight run's shown name while it is in flight (a `SvelteMap<string, string>` filled in the same `$effect` that fills `inFlightSeen`, reading the store under `untrack` as that effect does), and title the receipt with it, first letter only, else today's fallback. The receipt's caption (`outcomeCaption`) is unchanged.
5. Update the component's comments so they state the new rule (the card names the run and leaves the status to the row while a row on its channel is generating). Comments state the rule, not history.

Put the pure word logic in a new helper `src/lib/client/components/sessionPage/runCardWords.ts` (e.g. `runCardName(name, label)` → first-letter-capitalised string; `runCardStatus({ status, stage, rowStops })` → the right-hand text or `""`), with a vitest unit file `src/lib/client/components/sessionPage/runCardWords.test.ts` covering: name preferred over label; label fallback spaced and first-letter only (`"adventure-look"` → `"Adventure look"`); `"the reply"` → `"The reply"`; status hidden when `rowStops`; status shown otherwise; stage fallback. The card imports the helper. (The helper lives under `sessionPage/` because that folder is the lane's; `pipelines/` gives the lane only the card.)

### B. The Actions row stops repeating what is on screen (item 6, first half)
File: `src/lib/client/components/sessionPage/SessionHostViews.svelte`, snippet `extraControlsContent`. Follow the existing precedent `turnLineContinues` (lines ~140-153, used at ~277: "One Continue at a time … the turn line above the composer already offers one … so this row draws none beside it"). The challenger's ruling: the chips are **hidden only while the same control is drawn elsewhere on screen, never dropped outright**.

1. **Pick who speaks** (`extraActionOn("pick", channel)`, ~315): not drawn while the turn line draws its own pick. The turn line (`../serene-pub-sdk/core-catalog/components/shared/messages/NextCharacterBlock.svelte`, read it) draws a pick in exactly two cases, both only while `turns.shouldShowNextCharacterBlock`:
   - `!order.length && candidates.length` and the round is not waiting on others (`waitingFor` empty or entries exist on this channel) → **Pick**;
   - the channel has a head entry (an entry whose `channel ?? "main"` equals this composer's channel) and `turns.canChooseDifferentCharacter` → **Someone else**.
   (When the round waits on others with no entry here, the line shows *Waiting for …* and no pick: the chip stays.) Read `order`/`candidates` from `turns.turnOrder` exactly as `turnLineContinues` does. For `waitingFor`, read what the page hands the turn line: find where `sessionPageProjections.ts` builds `turn.waitingFor` (`roundWaitingFor`, ~1345) and reuse the same value if the host views can reach it cheaply (through `turns`, `data` or a getter); if it cannot be reached without new plumbing, ignore the waiting case (hide on the Pick case regardless) and say so in your report.
2. **Regenerate** (`extraActionOn("retry", channel)`, ~404): not drawn while the newest reply draws its own Regenerate button. The chip regenerates `data.lastMessage` (`turnFlow.handleRegenerateLastMessage`); the row's quick button is drawn when the message venue's primary set lists core `retry` and the row may be regenerated. Hide the chip when **all** hold: the chip itself is not disabled (`extraChip(t)` → `!chip.disabled`), `actions.canRegenerateLastMessage` is true, and `venueOn("message", channel).primary` contains an action with `specSlug === "core" && key === "retry"` (check the real shape of `venueOn`'s return in `actionList.svelte.ts`). A disabled chip stays (its reason is the explanation the row would not show).
3. Leave `retake` (the other Regenerate, other channels only) and Continue as they are.

Put the two predicates in a new pure helper `src/lib/client/components/sessionPage/chipsDrawnElsewhere.ts` (e.g. `turnLinePicks({ show, order, candidates, channel, canChoose, waitingFor })` and `rowRegenerates({ chipDisabled, canRegenerateLastMessage, messagePrimary })`), with `src/lib/client/components/sessionPage/chipsDrawnElsewhere.test.ts` covering every branch above (show false → false; empty order with candidates → true; waiting on others with no entry here → false; head on another channel only → false; head here with canChoose → true; head here without canChoose → false; regenerate: each of the three conditions false → false, all true → true). SessionHostViews calls them; keep `turnLineContinues` as it is.

## Files owned (edit only these)
- `src/lib/client/components/pipelines/RunProgressCard.svelte`
- `src/lib/client/components/sessionPage/SessionHostViews.svelte`
- new: `src/lib/client/components/sessionPage/runCardWords.ts`, `runCardWords.test.ts`, `chipsDrawnElsewhere.ts`, `chipsDrawnElsewhere.test.ts` (same folder)

## Files readable
Anything. In particular `turnFlow.svelte.ts`, `actionList.svelte.ts`, `sessionPageProjections.ts`, `swipeControls.ts`, the SDK `TurnLine.svelte` / `NextCharacterBlock.svelte` / `SessionMessage.svelte`, `runCardScope.ts`, `runOutcome.ts`.

## Out of scope
- No sentence a person reads may be added or changed beyond: the card's left text becoming the run's shown name. If you think another sentence must change, stop and report.
- The turn line's failed pill and Try again (open question UX6): untouched.
- No server file, no SDK file, no `sessionLayout/` file, no `widgets.css`, no docs (the supervisor does docs).
- No new socket event, setting, stored field, published SDK name.

## Rules that bind this work (quoted)
- CLAUDE.md: "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." · "`socket.off(event)` with no handler removes **every** listener app-wide; always pass the handler." · "Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`." · "views register listeners for local state and never call `toaster`." · "It is a **session**, never a *chat*." · "Members never see or touch model plumbing" (the run's shown name is never a model, connection or prompt name — that is the server's rule for `name`; do not add any other source).
- Memory rule: never read in an `$effect`-called method the state that method writes; untrack reads in effect bodies (the card's existing effects show the pattern).
- STYLE-GUIDE §10: "Sentence case everywhere". §9: "Nothing is hover-only."
- Comments state the rule, not history.

## Stop and ask when
A predicate cannot be written from data the host views already hold; any change seems to need a new name, field, event or setting; anything outside the files above.

## Tests (Done means)
Run, from `/home/jody/github/serene-pub`, only in this form (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into head):

```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run src/lib/client/components/sessionPage/runCardWords.test.ts src/lib/client/components/sessionPage/chipsDrawnElsewhere.test.ts src/lib/client/components/pipelines/runCardScope.test.ts src/lib/client/components/pipelines/runOutcome.test.ts src/lib/client/components/sessionPage/turnControls.test.ts src/lib/client/components/sessionPage/remoteActions.dom.test.ts src/lib/client/components/sessionPage/remoteTurnOrder.dom.test.ts src/lib/client/components/sessionPage/actionList.advancedControls.dom.test.svelte.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-C-w1-1.log 2>&1"
```
(increment the log number per run). Then typecheck:
```
cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-C-w1-tsc.log 2>&1
```
and report errors in your files only (errors in other lanes' files are not yours; say so). `tsc` does not check `.svelte` files: also run `npx svelte-check --threshold error --workspace src/lib/client/components/sessionPage` if it finishes in reasonable time (capped scope, same lock), else say you did not. `npx prettier --check` your files.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build`, `npm run build` or vite at all.)
Never `git checkout/restore`. Never `prettier --write`. Never `kill -9`, never `pkill -f`. Never touch a process you did not start. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`.

## Report
Your final message: changed files; what each of A1-5 and B1-3 became (file:line); every sentence a person can read that changed, old → new; tests run with pass/fail counts and log paths; anything you could not do and why.
