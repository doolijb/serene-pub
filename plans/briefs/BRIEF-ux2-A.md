# BRIEF ux2-A — a member at an address they may not open — 2026-11-29

One `lane-worker`. Source: finding 3 of `plans/REVIEW-ux-pass2-2026-11-28.md` (screenshot `plans/review-ux-2026-11-28/pass2/r12-member_connections.png`); plan item 15 and the "Item 15" line of the Challenger round in `plans/PLAN-ux-pass2-2026-11-29.md`.

## Goal
Signed in as a member (accounts on, not an administrator), opening `/connections`, `/models`, `/sampling`, `/loadouts` or any `/admin…` address directly gives ONE behaviour: the not-found state, with the not-found title, and nothing of the page. Today the four keep their own tab title and show whatever panel was open before; `/admin` does `goto("/")`.
- Use the existing not-found sentence and look (`src/routes/+error.svelte:28` "That page doesn't exist"; and the session page's not-found block, `routes/sessions/[id]/+page.svelte:938-948`, for how a not-found state is drawn inside the shell). Do not write a new sentence unless none can be reused; a member must not be told the page exists (standing ruling: members never see or touch model plumbing — connections, models, sampling, loadouts).
- Find how the shell decides (`src/lib/client/shell/viewRoutes.ts:65` `viewForPath`; `Layout.svelte:1258-1340` "Focus has an address"; `routes/admin/+layout.svelte:25-27`; the four route pages are empty pages with their own title) and where a member's rail already omits these views (`connections/visibility.ts` or equivalent): reuse that same predicate — never a second list of "plumbing" views.
- Both shells if both route these addresses (check Document View's equivalents; if they differ, report, fix only if the same predicate applies there).
- The administrator's behaviour is unchanged; single-user mode (accounts off) is unchanged. The decision must wait until the shell knows the user (memory: "Shell knows user before pages mount") so an administrator reloading `/connections` never flashes not-found.
- Update `docs/getting-around.md` if it describes this.

## Files owned
`src/lib/client/components/Layout.svelte`, `src/routes/admin/+layout.svelte`, `src/lib/client/shell/viewRoutes.ts`, `src/routes/{connections,models,sampling,loadouts}/+page.svelte`, tests beside them (new test files allowed), `docs/getting-around.md`. If a tiny shared not-found component must be extracted from the session page to reuse it, STOP and report the smallest shape instead (the session page is not yours).

## Checks and rules
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `git checkout/restore`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never `sdk:build`, `npm run build`, or vite: the lead builds once at the end. The app loads the SDK from `dist`, so app tests will not see your SDK source edits; test SDK changes with the SDK package's own targeted vitest files run from inside that package folder (e.g. `cd ../serene-pub-sdk/core-catalog && npx vitest run <file>`), under the same lock and scope.
- Never `kill -9`, never `pkill -f`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never touch a process you did not start.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-A-N.log 2>&1"` (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > …/scratchpad/ux2-A-tsc.log 2>&1`; errors in files of the other running lane are not yours, say so.
- No migration, setting, table, socket event, or new/renamed/removed published SDK name: stop and report instead. Views never call `toaster`. Members never see model plumbing. It is a session, never a chat. No other product names. Comments state the rule, not history.
- Every sentence a person can read that you add or change is listed in the report marked ★, old → new.
- Findings outside the items go under **Noticed, not done**.
- You cannot rely on the lead reading your transcript: your final message IS the report (changed files, what each item became, tests with real results and log paths, ★ sentences, open ★ questions, Noticed not done). Also write it to the report path if you can.
