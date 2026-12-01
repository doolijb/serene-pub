# BRIEF ux2-C-w2 — one Stop, the composer's one-item menu, "Writing to the story", the phone turn line (SDK side) — 2026-11-29

Supervisor: lane ux2-C. Owner go 2026-11-29 ("I approve all items you listed"), plan `plans/PLAN-ux-pass2-2026-11-29.md` items 4, 6, 7 and 9 as amended by its Challenger round. You type; the supervisor decided the design below. Anything not covered here: stop and say so in your report.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

All paths below are under `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/` unless written in full.

## Goal

### A. One Stop while a reply streams (item 4)
Today a streaming reply shows a red **Stop** pill in its own row (`messages/SessionMessage.svelte`, snippet `stopButton`, rendered at ~835 and in folio controls ~991) **and** the composer's **Stop** (`messages/SessionComposer.svelte` ~1203, Send becomes Stop). The run card already yields its Stop to the row, and the turn line already yields its Stop to the composer (`messages/TurnLine.svelte` ~80-91, `composerStops`, comment: "The composer under this line already offers Stop … this line does not offer a second. With Send hidden, or no Composer beside, this line always offers the reply's Stop.").

Apply the **same rule** to the row's standing Stop pill: in `SessionMessage.svelte`, do not render `stopButton` when the composer offers Stop for this row, i.e. when `composerSendShown(composerSendShownOf(conv.dossier), conv.ctx.layout?.v1?.tier)` (import from `../composer/target`, exactly as TurnLine does) **and** this row is the newest row (`isLastMessage`) **and** it is generating. An older row still generating keeps its pill (the composer's Stop is about the newest). The line's ⋮ menu entry *Stop generating* is untouched. Write the condition once (a `$derived`) with a short comment stating the rule; do not duplicate TurnLine's helper logic beyond the two imported functions.

Known limit (the supervisor is queuing the host side, do not work around it): a Messages copy's dossier does not carry `composer.sendShown` today, so it reads as shown, as TurnLine reads an absent answer.

Also update the comment block at the top of `TurnLine.svelte` (and the `status` comment ~115-118) so it no longer says the run's card above the composer says *is typing* with its step: the card now names the run and leaves the status to the row while the row is generating. Comments only there; no behaviour change in TurnLine.

### B. The composer's one-item "⋮" menu becomes the item itself (item 6, second half)
`messages/SessionComposer.svelte` ~1153-1199: the footer's **More** (⋮) popover holds the panes (`morePanes`) and, under them, **What can be attached** (`readersOffered`, `openReaders`). When `morePanes.length === 0 && readersOffered`, the popover holds exactly one item. In that case draw **no popover**; draw instead one icon button beside Attach/Preview that calls `openReaders()` directly:
- icon `circle-help` (any lucide kebab name works in `sp-icon`), size 16;
- `title="What can be attached"` and `aria-label="What can be attached"` (the existing sentence; no new copy);
- widget parts: `messages.composer-icon-button composer.icon-button messages.composer-readers-button composer.readers-button` (no new part name; `composer-readers-button` has no CSS rule of its own, `composer-icon-button` draws the round icon button);
- placed where the ⋮ trigger was (after Preview, before Send).
When `morePanes.length > 0`, the popover stays exactly as today (panes, then What can be attached).

### C. "Writing to Main" → "Writing to the story" (item 7)
`composer/ComposerWidget.svelte` ~101-106 draws `Writing to {label}` from `fields.writingTo` (built in `composer/target.ts`; the host's label for `main` is a title-cased fallback, "Main", when the genre declares no label). Change **only the fallback**: when the writing-to channel's slug (`channel.split(":")[0]`) is the default channel `main` **and** the dossier declares no label for it (`dossier?.composer?.channelLabels?.[slug]` absent — check the real field path in `src/shared/ui/conversation/dossier.ts` or wherever `ConversationDossierV1` is declared), the label is `conversation.t("the story")`. A declared label (e.g. a genre's *Sanctum*, or a declared label for `main`) is shown unchanged. The line never "goes": it shows whenever it showed before. The composer's follow rule (which channel it keeps) is untouched — owner ★11 of 2026-11-05 ("keeps the last channel shown and says *Writing to ‹channel›*") and memory "the Composer follow rule is not touched without the owner". If the default channel constant is exported to core-catalog components (search `DEFAULT_CHANNEL`), use it; else the literal `"main"` with a comment.

### D. The phone turn line fits (item 9)
`messages/NextCharacterBlock.svelte` ~150-153: the sentence *Waiting for a message — or pick who speaks next* is cut on a phone ("…pick who spea…"). At the compact (phone) tier — `conversation.ctx.layout?.v1?.tier === "compact"`, the same tier `composerSendShown` reads — show **"Your move, or pick who speaks"** instead. Other widths keep the existing sentence. The standstill sentence (`no-turn-order`) is unchanged. No CSS change (the default widget stylesheet is not this lane's file).

## Files owned (edit only these)
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/messages/SessionMessage.svelte`
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/messages/SessionComposer.svelte`
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/messages/TurnLine.svelte` (comments only)
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/messages/NextCharacterBlock.svelte`
- `/home/jody/github/serene-pub-sdk/core-catalog/components/shared/composer/ComposerWidget.svelte`
- tests: `/home/jody/github/serene-pub-sdk/sdk-tests/coreConversationComponent.test.ts`, `coreComposerComponent.test.ts`, `coreComposerAttachments.test.ts` (add cases; update assertions your change breaks, e.g. `coreComposerAttachments.test.ts:160` reads the readers button's text, which an icon button no longer has — assert its `aria-label` instead, and keep a case where panes exist so the popover path is still covered)

## Files readable
Anything, including `composer/target.ts`, `messages/conversation.svelte.ts`, `messages/MessageControls.svelte`, `src/shared/ui/conversation/*`, the app's `src/lib/client/styles/widgets.css` (read only), and the existing tests' harness (`sdk-tests/harnessGuard.ts`, `mountTurnLine` in `coreConversationComponent.test.ts`, which mounts `messages`, `composer` or the turn line from source).

## Out of scope
- The turn line's failed pill and **Try again** (open question UX6): untouched.
- No new sentence a person reads except: "the story" (C) and "Your move, or pick who speaks" (D). The button in B reuses "What can be attached".
- No new widget part, setting, event, published SDK name, stored field. No change to `composer/target.ts`, `turn-line/settings`, `src/shared/ui/turn-order/index.ts` (its own copy of the waiting sentence stays), any app file, `widgets.css`, STYLE-GUIDE, NOMENCLATURE or docs (the supervisor queues those).

## Rules that bind this work (quoted)
- STYLE-GUIDE §6.16: "A session widget's markup carries **no look**: no spacing, type, colour, radius or `preset-*` classes. Its elements carry **widget parts** … `data-widget-part`, a whitespace-separated token list". Use only existing part names.
- STYLE-GUIDE §9: "Every interactive element is a real `button`, `a` or input with an accessible name; icon-only buttons carry `aria-label`". "Nothing is hover-only."
- STYLE-GUIDE §10: "Sentence case everywhere."
- CLAUDE.md: "It is a **session**, never a *chat*." · "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." · Browser code: "no `crypto.randomUUID`, no `navigator.clipboard`."
- Comments state the rule, not history.

## Stop and ask when
Any change needs the composer's follow rule, a new name, part, setting or event, or a file outside the list; the dossier has no `channelLabels` reachable from ComposerWidget.

## Tests (Done means)
The SDK suite uses node's test runner via `tsx`, run from inside `sdk-tests` (component tests compile the `.svelte` sources directly; no `sdk:build`). Run only in this form (another lane shares the lock; long waits are normal; never bypass):

```
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsx --test --test-concurrency=2 coreConversationComponent.test.ts coreComposerComponent.test.ts coreComposerAttachments.test.ts coreTurnLineComponent.test.ts widgetParts.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-C-w2-1.log 2>&1"
```
(increment the log number per run; drop a file name from the list only if it does not exist, and say so). Then `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-C-w2-tsc.log 2>&1` (report only errors in your files). `npx prettier --check` each file you changed.

Add test cases for: A — a streaming newest row draws no `messages.message-stop` while the composer shows Send (and does draw it when the dossier says `composer.sendShown: false` at a non-compact tier, if the harness lets you set that); B — with no panes and attachments offered, no `messages.composer-more` trigger, one `messages.composer-readers-button` with `aria-label` "What can be attached" that opens the dialog; C — writing to `main` with no declared label reads "Writing to the story", and a declared label (existing *Sanctum* case) is unchanged; D — at tier `compact` the waiting line reads "Your move, or pick who speaks", elsewhere the old sentence (existing tests at ~1930/1969 keep passing).

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (This lane never runs `sdk:build`, `npm run build` or vite at all.)
Never `git checkout/restore/stash` in `../serene-pub-sdk` — most of it is uncommitted. Never `prettier --write`. Never `kill -9`, never `pkill -f`. Never touch a process you did not start.

## Report
Your final message: changed files; what each of A-D became (file:line); every sentence a person can read that changed, old → new; tests run with pass/fail counts and log paths; anything you could not do and why.
