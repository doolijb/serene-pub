# BRIEF ux2-C-fix2 — the Pick chip when nobody is lined up — 2026-11-29

One `lane-worker`. Read first: `plans/REPORT-ux2-C-2026-11-29.md` item 6 and its "Noticed", then the code as it stands now in `src/lib/client/components/sessionPage/chipsDrawnElsewhere.ts` (`turnLineNextUpDrawn`, `turnLinePicks`) and `SessionHostViews.svelte:146-185`, and the layout model's `turnLineNextUp.channels` (`src/lib/client/sessionLayout/sessionLayoutModel.svelte.ts` ~176, ~691).

## The gap
The owner-approved item: the Actions row's **Pick who speaks** chip steps out while the turn line itself draws **Pick**. The commonest case is the one a person meets on every turn of a one-to-one session: nobody is lined up, the turn line reads *Waiting for a message — or pick who speaks next* with a **Pick** button — and the chip is currently NOT hidden there, because the previous task could not tell that case from *Waiting for ‹name›* (round waiting on other people; the line then draws no Pick). The rule stays: **hide only when the code positively knows the line draws Pick; unknown means the chip stays.**

## Do
1. Find exactly when the turn line draws its **Pick** with an empty order (`../serene-pub-sdk/core-catalog/components/shared/messages/TurnLine.svelte` and `NextCharacterBlock.svelte`: read only) and which dossier values decide it (the waiting-on-others reading: `sessionPageProjections.ts:1351-1382` `roundWaitingFor`, and wherever the page builds the turn line's dossier).
2. Route that one reading to `SessionHostViews` through the existing `turns` object (or the smallest existing channel between the page and the host views), and make `turnLinePicks` hide the chip when: a turn line is placed for this channel with its next-up half shown (`turnLineNextUpDrawn`), the newest reply did not fail, the order is empty, and the round is not waiting on others. Unit tests for each branch in `chipsDrawnElsewhere.test.ts`, including "waiting on others → chip stays" and "reading missing → chip stays".
3. The previous task published the placed turn lines through a module-level `$state` exported from the layout model file, justified by "one session page is open at a time". Check whether that holds (the docked shell, Document View's session page, two layouts mounted during navigation). If the page wiring you now own can hand the model's value to `SessionHostViews` directly (prop or the existing context), do that and remove the module-level state; if not, keep it and say exactly why it is safe.
4. `docs/sessions.md`, the Actions-row paragraph: make it say what the code now guarantees (Pick steps out while the line offers **Pick** or **Someone else**; it stays with no turn line placed, after a failed reply, and while the round waits for someone).

## Files owned
`src/lib/client/components/sessionPage/{chipsDrawnElsewhere.ts,chipsDrawnElsewhere.test.ts,SessionHostViews.svelte,turnFlow.svelte.ts,sessionPageProjections.ts}`, `src/lib/client/sessionLayout/{sessionLayoutModel.svelte.ts,SessionLayout.svelte}` and tests beside them, `src/routes/sessions/[id]/+page.svelte` (wiring only; it holds much earlier staged work: change the fewest lines), `docs/sessions.md` (that paragraph only). No SDK file. Not `conversationTarget.ts`, not `TurnLine.svelte`.

## Stop and report instead when
It needs an SDK change, a new dossier field name, or any other file.

## Checks
`npx vitest run src/lib/client/sessionLayout src/lib/client/components/sessionPage` in the lock/scope form below (log prefix `ux2-C-fix2`); tsc.

- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `git checkout/restore`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never `sdk:build`, `npm run build`, or vite: the lead builds once at the end. The app loads the SDK from `dist`, so app tests will not see your SDK source edits; test SDK changes with the SDK package's own targeted vitest files run from inside that package folder (e.g. `cd ../serene-pub-sdk/core-catalog && npx vitest run <file>`), under the same lock and scope.
- Never `kill -9`, never `pkill -f`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never touch a process you did not start.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-C-fix2-N.log 2>&1"` (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > …/scratchpad/ux2-C-fix2-tsc.log 2>&1`; errors in files of the other running lane are not yours, say so.
- No migration, setting, table, socket event, or new/renamed/removed published SDK name: stop and report instead. Views never call `toaster`. Members never see model plumbing. It is a session, never a chat. No other product names. Comments state the rule, not history.
- Every sentence a person can read that you add or change is listed in the report marked ★, old → new.
- Findings outside the items go under **Noticed, not done**.
- You cannot rely on the lead reading your transcript: your final message IS the report (changed files, what each item became, tests with real results and log paths, ★ sentences, open ★ questions, Noticed not done). Also write it to the report path if you can.
