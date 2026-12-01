# BRIEF ux2-D — forms and words — 2026-11-29

Lane supervisor (at most 2 `lane-worker` at once). Go: owner 2026-11-29, "I approve all items you listed".

## Goal
Plan items 10–14 as amended by the challenger round (points 2 and 4):
- 10: `EditSessionForm.svelte` (~3969-3974, also ~3378) asks for `users:list` only when the viewer may read it (check the server handler's real gate); no new request; report what a member adding people would need.
- 11: character wizard to house style (sentence case, "sessions", example agreeing with its advice, formats once, the Name/Nickname icons titled or removed); Description optional in the wizard and in `CharacterForm.svelte:173-181`; onboarding's promise then holds.
- 12: session settings: the `callsPerTurn` line and other cost words show to administrators only where they are a separate field; cost words inside SDK purpose sentences are reworded in story terms (no new SDK field); the opening sentence loses "each pipeline's". Sprite settings "Stickiness" / "Minimum similarity": report where they are declared and whether a purpose sentence exists; reword only the sentence, never the name.
- 13: session side tabs: Lore hides filters and Sort over an empty list and adds NO sentence (R10, STYLE-GUIDE §6.7, open question UX7); the Characters card's initial fits its box ("Inventory: none" stays, UX7); Scenario's Save looks disabled only when there is nothing to save.
- 14: sign-in failure "That username and passphrase don't match." (keep one message for both wrong-name and wrong-passphrase); Admin › General's opening sentence; the Characters card line → "In the session '…'"; Document View Home collapses its checklist when every step is done and says sessions; Settings › User's two write-mode settings under one heading with one explanation (both settings stay, same stored values).

## Files owned
As listed for ux2-D in the plan's last section, plus the tests beside them. Find the SDK widgets behind the Lore, Characters and Scenario tabs and name them in the report; they must not be under `components/shared/messages`, `components/shared/composer`, `src/shared/ui/conversation` or `turn-order` (lane ux2-C): if they are, stop and report.

## Out of scope
The passphrase rules (held for the owner). Turning the wizard into a docked form. Any empty-state sentence. Lane ux2-C's files.

## Stop and ask when
As the plan says; also if making Description optional breaks an import/export or prompt path that assumed text.

## Done means
Targeted tests green (app and SDK package), tsc clean in your files. Report path: `plans/REPORT-ux2-D-2026-11-29.md`.

## Rules (all lanes)
- Read `.claude/guides/multi-agent.md` first, then the plan `plans/PLAN-ux-pass2-2026-11-29.md` whole: its **Challenger round** section overrides the text above it. The findings and screenshots: `plans/REVIEW-ux-pass2-2026-11-28.md`, `plans/review-ux-2026-11-28/pass2/`.
- Read down before delegating: STYLE-GUIDE sections for what you restyle, NOMENCLATURE §1/§23/§24 for any word you introduce (prefer no new names), `docs/<area>.md` for the area; quote what binds into each worker brief (`plans/briefs/BRIEF-<lane>-wN.md`).
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `git checkout/restore`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never `sdk:build`, `npm run build`, or vite: the lead builds once at the end. The app loads the SDK from `dist`, so app tests will not see your SDK source edits; test SDK changes with the SDK package's own targeted vitest files run from inside that package folder (e.g. `cd ../serene-pub-sdk/core-catalog && npx vitest run <file>`), under the same lock and scope.
- Never `kill -9`, never `pkill -f`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never touch a process you did not start.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/<lane>-N.log 2>&1"` (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > …/scratchpad/<lane>-tsc.log 2>&1`; errors in files of the other running lane are not yours, say so.
- No migration, setting, table, socket event, or new/renamed/removed published SDK name: stop and report instead. Views never call `toaster`. Members never see model plumbing. It is a session, never a chat. No other product names. Comments state the rule, not history.
- Every sentence a person can read that you add or change is listed in the report marked ★, old → new.
- Findings outside the items go under **Noticed, not done**.
- You cannot rely on the lead reading your transcript: your final message IS the report (changed files, what each item became, tests with real results and log paths, ★ sentences, open ★ questions, Noticed not done). Also write it to the report path if you can.
