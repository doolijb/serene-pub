# Common rules for the round-4 lanes (core-4, sdk-5, sh-1, sp-1) — 2026-11-18

Every lane brief names this file; a supervisor quotes what a worker needs into the worker's brief.

- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by exact name; never a glob.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. `npm run sdk:build` runs from the app root only. The owner's installed app (`…/Serene Pub/serene-pub-v0.6.0-pr-8-linux-x64/…/build/index.js`) is not a dev server: leave it alone, never signal it.
- **One heavy command at a time, across lanes.** Wrap every vitest run and every `sdk:build` in the shared lock, so two lanes never overlap and a build never swaps the dist under a running test:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > <lane-id>-<n>.log 2>&1"`
  (always at least one path; never pipe vitest into `head`). SDK tests: `npm run sdk:test` under the same lock; four SDK failures are known and standing. Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`
- Standing failing app tests, left on purpose: `pipelines/boot/paramsSlotWiring.test.ts`, `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.
- Migrations are generated with `npm run db:generate` (highest is `0170`); never hand-written, never a row at a hardcoded id. Inside `db.transaction(async (tx) => …)` use only `tx`. Never `kill -9` anything.
- Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now"). No other product's name in any repo file. It is a session, never a chat. Views never toast. Absent, never disabled. Members never see model plumbing. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`.
- New or changed names: read `NOMENCLATURE.md` §1 and §24, add the row to the group section and a line to §25 in the same change. Behaviour that moves: update the `docs/<area>.md` in the same change.
- Do what the brief says at the size it says. Anything else you find goes under **Noticed, not done**. Stop and ask (in the report, and stop that part) when: a ★ is unruled, a name not given here is needed, a migration not named here is needed, or a file outside **Files owned** must change.
- Report: changed files, tests run with counts, open ★, Noticed not done, any rule you broke.

**Build memory (2026-11-19).** `npm run build` peaks at about 10.4 GB resident in one process (the adapter step). Under the tests' 10G scope it is OOM-killed (exit 143, `build/index.js` missing). Build with `-p MemoryMax=14G` and without a `NODE_OPTIONS` heap override; tests stay at 10G.
