# BRIEF ux2-B — why Connections showed "9 models" for a server that lists one — 2026-11-29

One `lane-worker`. A diagnosis first; a fix only under the conditions below.

## What was seen
In a walk on scratch data, an Ollama-type connection (created by onboarding against a server listing 9 models) had its address changed (socket `connections:update {connection:{id, baseUrl}}`) to a stand-in server whose `/api/tags` lists exactly one model. Afterwards the Connections page still showed "9 models" on that connection.

## Do
1. Read how a connection's models are stored and synced: `src/lib/server/connections/modelSync.ts` (≈132 `MODEL_SYNC_STALE_MS`, 293-330, 473-478, 555-582 `syncConnectionModelsById`), its callers (`sockets/connections.ts` ≈1568, 2566; `ollama.ts` ≈595), and what `connections:update` does when `baseUrl` changes. Find what the "N models" count on the Connections page counts (client: `src/lib/client/components/connections/…`, `detectedModelRows.ts`).
2. Say, with file:line, which it is: (a) by design — models a server stops listing are kept (say why: user-set per-model data? "missing" marking?) and the count includes them; (b) a defect — an address change does not re-sync, or re-sync never removes/marks models the new server does not list, or the count ignores a "not listed" mark; (c) something else. Write ONE test that pins the observed behaviour through the real sync function with a faked fetch (two lists: nine models, then one).
3. Fix ONLY if it is (b), the fix is inside the connections module (`src/lib/server/connections/**`, `src/lib/server/sockets/connections.ts`) or the count's client file, changes no schema, deletes no stored row a person configured, and adds no setting or event. Otherwise report the smallest fix as a ★ proposal with its trade-off. If the right behaviour is a judgment call (keep vs hide vs mark), do not pick: report the options.

## Files owned
The new test file; and, only under 3, the one or two files of the fix.

## Out of scope
Anything about re-checking a connection after a failed or successful reply (open owner question UX9). `pipelines/**`.

## Checks and rules
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `git checkout/restore`. Never `prettier --write`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never `sdk:build`, `npm run build`, or vite: the lead builds once at the end. The app loads the SDK from `dist`, so app tests will not see your SDK source edits; test SDK changes with the SDK package's own targeted vitest files run from inside that package folder (e.g. `cd ../serene-pub-sdk/core-catalog && npx vitest run <file>`), under the same lock and scope.
- Never `kill -9`, never `pkill -f`. Never read or write `~/.local/share/SerenePub` or `/home/jody/Serene Pub/`. Never touch a process you did not start.
- Tests only as: `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <files> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux2-B-N.log 2>&1"` (another lane shares the lock; long waits are normal; never bypass; never pipe vitest into head). Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > …/scratchpad/ux2-B-tsc.log 2>&1`; errors in files of the other running lane are not yours, say so.
- No migration, setting, table, socket event, or new/renamed/removed published SDK name: stop and report instead. Views never call `toaster`. Members never see model plumbing. It is a session, never a chat. No other product names. Comments state the rule, not history.
- Every sentence a person can read that you add or change is listed in the report marked ★, old → new.
- Findings outside the items go under **Noticed, not done**.
- You cannot rely on the lead reading your transcript: your final message IS the report (changed files, what each item became, tests with real results and log paths, ★ sentences, open ★ questions, Noticed not done). Also write it to the report path if you can.
