# BRIEF ux2-C — the controls of a turn — 2026-11-29

Lane supervisor (at most 2 `lane-worker` at once). Go: owner 2026-11-29, "I approve all items you listed".

## Goal
Plan items 4–9 as amended by the challenger round (points 3, 5 and the "also taken" paragraph): one "is typing" and one Stop while a reply streams and a progress bar in the SDK run status's own plain words; the swipe count showing after Regenerate (diagnose first: the UI exists at SessionMessage.svelte:797-829); Pick and Regenerate chips hidden from the Actions row only while drawn elsewhere on screen; the More dot titled or removed (find what it signals first); the composer's one-item ⋮ menu replaced by the item itself; "Writing to Main" → "Writing to the story" (label fallback only, the follow rule is untouched); a retried reply shows the time it was written without rewriting `createdAt`; the phone turn line fits.

## Files owned
As listed for ux2-C in the plan's last section. Nothing under `sessionForms/`, no SDK `registry/genres.ts`, no `seed/`. `src/lib/server/**` only if item 5 or 8 proves to be a server defect: then the smallest fix in the one file that owns it, named in the report; `sockets/sessions.ts` and `runtime/host.ts` are yours alone this round if needed.

## Out of scope
UX6 (the failed pill and Try again on the turn line) is open: do not touch. Empty-panel hints (UX7). Anything in lane ux2-D's file set.

## Stop and ask when
A fix needs a stored-data change, a new event, or a published SDK name; an item cannot be done without touching the composer follow rule; an earlier owner ruling on these controls surfaces (quote it with its date).

## Done means
Targeted tests for every touched unit green (app and SDK package), tsc clean in your files. Report path: `plans/REPORT-ux2-C-2026-11-29.md`.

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
