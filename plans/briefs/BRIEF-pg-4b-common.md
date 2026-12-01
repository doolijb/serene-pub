# Rules every pg-4b worker follows (quoted by the supervisor; each worker brief names this file and these rules bind you)

You are a `lane-worker` in lane **pg-4b** (the database engine flip with the boot conversion) of `/home/jody/github/serene-pub`. The lane runs ALONE: no other lane edits either repo. The supervisor (not you) runs `npm install`. You edit only the files your own brief owns.

## Safety rules (verbatim from the lead; restate nothing away)
- No dev server from this repo for the whole lane; `pgrep -af "vite dev|build/index.js"` and check each hit's cwd before EVERY edit to `src/lib/server/db/index.ts`, `src/lib/server/startup/index.ts`, `src/hooks.server.ts`. A hit with cwd in this repo → stop, report "blocked on a dev server". The process under `/home/jody/Serene Pub/` (port 3000) is the owner's installed app: never touched, signalled or connected to.
  (Check a hit's cwd with `readlink /proc/<pid>/cwd`.)
- Never open, run an engine against, or write `~/.local/share/SerenePub/` (the default data folder). Engine starts outside vitest always set `SERENE_PUB_DATA_DIR` to a temp folder under `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`. Vitest runs leave `SERENE_PUB_DATA_DIR` UNSET on the command line. The dev switch is set only inside a test file. No application import in vitest `globalSetup`.
- Never run `npm run db:migrate`, `db:studio`, `db:generate`, `npm run dev`, `npm run build`, `npm run sdk:build`. No new migration.
- `npm install` once, at the app root, exact pin, by the supervisor (not a worker), after the pgrep check; no lockfile; never npm at the SDK root or in plugin repos. **Workers never run `npm install` or any npm command that changes `node_modules`.**
- Never `kill -9`; no `git checkout/restore/stash`; no `prettier --write`; workers edit with the Edit tool only (no shell redirects or appends into source files; new files with the Write tool); tests only under the lock and memory cap exactly as `BRIEF-r4-common.md` shows (`flock …/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > log 2>&1"`), never `-u`; typecheck with `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`.
- Never re-record a reference fixture. Migrations `0000`–`0093` byte-identical.

The exact test command (always at least one path; never pipe vitest into `head`; the log name starts with your worker id):
`env -u SERENE_PUB_DATA_DIR flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4b-w<n>-<k>.log 2>&1"`
Typecheck: `cd /home/jody/github/serene-pub && NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p . > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/pg-4b-w<n>-tsc.log 2>&1`

## Verbatim from `.claude/guides/multi-agent.md`
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."*
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You never run `sdk:build` in this lane at all.)

## Project rules that apply (CLAUDE.md, BRIEF-r4-common.md)
- No top-level `await` may be added to `src/lib/server/db/index.ts` (it has exactly two today: `await acquireDatabaseLock()` and the dev-only `await dbReady`); await `dbReady`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Comments state the rule, never history: the ratchet `src/lib/shared/conformance/commentHistory.test.ts` refuses "no longer", "used to", "previously", "now" (as in "this now does"). No other product's name in any repo file. It is a session, never a chat.
- Never publish raw errors to a person: a page shows plain reasons; a remote (non-local) request gets the bare 503 (`renderUnavailablePage()` in `src/lib/server/db/unopenablePage.ts`), nothing else.
- Do what your brief says at the size it says. Anything else you find goes under **Noticed, not done**. Stop and ask (in your report, and stop that part) when: a name not given in your brief is needed for something a person sees, a migration is needed, or a file outside your **Files owned** must change.
- A test that opens a database inside an `it` needs a 60 s timeout (`vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })` at the top of an int file is the pattern).

## Report (your final message)
Changed files with what changed (file:line for each item); tests run with exact counts and every failure's output; `tsc` result; any rule you broke; names you introduced; **Noticed, not done**.
