# BRIEF rg-1a-w2 — `RunOptions.writeAfter`: a run's writes wait for the host's promises — 2026-11-20

Worker for lane rg-1a (supervisor: rg-1a). You type; the supervisor decided the shape below. Anything that needs a name, option or sentence not given here: stop that part and report it.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal

Add one optional run option to the SDK executor (repo `/home/jody/github/serene-pub-sdk`): `RunOptions.writeAfter`, promises the host hands a run so that every **write-class outlet** in that run waits until all of them have settled. It is how a routine group run *Side by side* (owner RG3) keeps its routines' writes in declared order: core starts all members at once and passes each member the earlier members' "finished or parked" promises. With the option absent, nothing changes.

## Files owned (the only files you may edit)

- `/home/jody/github/serene-pub-sdk/sdk/src/executor.ts`
- new `/home/jody/github/serene-pub-sdk/sdk-tests/writeAfter.test.ts`
- `/home/jody/github/serene-pub-sdk/INTEGRATING.md` — §1i only, one new bullet (anchor below)

Another worker edits `sdk/src/registrations.ts`, `genres.ts`, `announce.ts`, several tests, the guide, and adds a different bullet to INTEGRATING §1i at the same time. Never touch their files.

## Files readable

Anything. Start with `sdk/src/executor.ts` 589–730 (`RunOptions`), 2283–2420 (`checkCancel`, the **write order** comment, `WriteGate`, `writesOnLevel`, `parallelInOrder`, `runLevel`), ~2650 (the root `runLevel` call); `sdk-tests/manyWrites.test.ts` 355–460 (the W1b tests: copy their fixtures' style — `delay` task, `quickWrite` outlet, `bindings`, `publish`, `world` from `./helpers.js`); INTEGRATING.md 1355–1462.

## Rulings and rules you depend on (quoted)

- Owner RN1 (2026-11-18): "Yes: that shape and those names" — the name `RunOptions.writeAfter` is ruled.
- Owner RG3: "Side by side" (stored `parallel`; *async* is a retired word, never use it).
- Standing: core runs the SDK executor and never reimplements the scheduler; "No @2 bumps before 0.7".
- The executor's own rule (comment above `WriteGate`): "A write-class outlet in chain *i* starts only once every chain declared before it … has finished … The wait sits before the node starts, so it is waiting, never execution: no timeout clock runs on it." `writeAfter` extends the same gate to the run's root level; it must keep both properties.
- Comments state the rule, never the history: never write "no longer", "used to", "previously", "now" (a conformance ratchet counts them). No other product's name. It is a session, never a chat.

## What to build (supervisor's decisions; follow exactly)

1. `RunOptions.writeAfter?: readonly Promise<unknown>[]` with a doc comment (🚧, `@experimental` is the interface's tag already — add `@ruling RG3, RN1` style line like neighbours do): every write-class outlet of this run (`effects: 'write'`) waits, before it starts, until every promise given has settled — resolved **or rejected**; reads, prompts and model calls do not wait. A rejected promise opens the gate as a resolved one does: the earlier run's failure is its own, and this run proceeds. The wait is not execution (no timeout clock runs). The executor never inspects what the promises stand for; the host decides when each settles (core resolves a member's promise when that run finishes **or parks at review**). A Stop (`cancelSignal`) is read when the gate opens: a run stopped while waiting ends `cancelled` once released, and writes nothing. Absent or empty: no wait, the run behaves exactly as without the option.
2. Seed the root gate: where the run calls `runLevel({ clauseId: undefined, chain: undefined }, values)` (~2652), pass the wrapped promises as the root `gate` argument (`runLevel(level, scope, clauseMode, iteration, iterationCount, gate)`): `undefined, undefined, undefined, rootGate`. Build `rootGate` once, before the call: `(opts.writeAfter ?? []).map((p) => Promise.resolve(p).then(() => undefined, () => undefined))`. Because nested clauses inherit `gate` (`runClause(…, gate)`, `parallelInOrder(items, gate, …)`), writes inside clauses wait too — no other change is needed; check that it is so and say where in your report.
3. Do **not** change `parallelInOrder`, `writesOnLevel`, `runLevel`'s logic, or the timeout/cancel code. Do not make the wait cancellable (if you see that it would be a small, local change, say so in your report under Noticed; do not build it).
4. Extend the **write order** doc comment above `WriteGate` by one sentence: a run's root level starts with the host's `writeAfter` promises in its gate.

## Tests — new `sdk-tests/writeAfter.test.ts`

`node:test` + `assert/strict`, imports from `@serene-pub/sdk`, `@serene-pub/contracts`, `./helpers.js`, fixtures in the W1b style (own ids, e.g. `wa:task/delay@1`, `wa:outlet/quick-write@1`, `wa:spec/…`). Cases:

1. **Two runs write in order although the second's model call ends first.** Run A: a slow task (e.g. 150 ms) then a write `'A'`. Run B: a fast task (0 ms, logs `'B-read'`) then a write `'B'`, started at the same time with `writeAfter: [runAPromise]`. Log is `['B-read', 'A', 'B']` (B's read did not wait; its write did). Both receipts `ok`.
2. **Absent or empty `writeAfter`: no wait.** Same two runs without the option (and once with `[]`): B writes first (`['B-read', 'B', 'A']`).
3. **A rejected promise opens the gate.** B given `writeAfter: [Promise.reject(new Error('earlier failed'))]` (attach the rejection so Node reports no unhandled rejection before the run takes it, e.g. create it inside the call or `p.catch(() => {})` beside it) — B writes, its receipt is `ok`, and no exception reaches the caller.
4. **A promise that never settles until released holds the write; releasing it lets the write through** (the host's "parked" signal is just its resolve): a manual deferred; assert no write after ~50 ms, resolve, assert the write.
5. **A run stopped while waiting ends `cancelled` with no write.** `cancelSignal` returning a stop once a flag is set; set the flag while B waits on a deferred, then resolve the deferred; B's receipt `outcome === 'cancelled'`, and its write never committed.
6. **A write inside a parallel clause waits too** (the root gate is inherited): B's write sits inside a `.gather(…, { mode: 'parallel' }, …)` chain; it waits for `writeAfter`.
7. **The wait is not execution** (F36): B's write outlet has `timeoutMs: 50` and waits 150 ms on `writeAfter`; its node result is `ok`.

Use short real delays (≤ 200 ms) as `manyWrites.test.ts` does. No fake timers.

## INTEGRATING §1i

Insert ONE new bullet immediately **after** the line that ends with `only on a model call in one that does (checked in \`build()\` and by \`validate()\`).` (the last line of the **Routines.** bullet; use that line as your Edit anchor — it is unique). Title `- 🚧 **Writes in order across runs: \`RunOptions.writeAfter\` (2026-11-20).**` In the section's dense style, say: what it does (rule 1 above, in short); what core passes (for a routine group run *Side by side*, each member gets the earlier members' "finished or parked" promises, so writes land in declared order while model calls overlap); and the **limits**, each one sentence:
- **Reads are not ordered**: only write-class outlets wait, so a routine that reads what an earlier member writes needs *One after another*.
- **A parked run releases the gate**: core settles a member's promise when it parks at review, so a later member's writes land before the parked one's.
- **A Stop takes effect when the gate opens**: the wait does not watch `cancelSignal`; a run stopped while waiting ends cancelled once released, with no write.
- **A detached child run escapes the gate** — use this traced finding (supervisor traced it in the app): `core:outlet/summarize-finished-scene@1` is `effects: 'write'` (`contracts/src/outlets.ts`), so the outlet itself waits at the gate; its host half (`startRoutineSceneSummary`, the app's `sockets/scenes.ts`) starts the genre's summarizer with `void runSceneSummaries(…)` as a run of its own root and returns at once. That run carries no `writeAfter`, and the member's promise settles when the member's run finishes, before the summary is written; so a later member's writes do not wait for the summary.

## Exact-edit rule

New files with the Write tool; changes to existing files with the Edit tool only. Never `sed -i`, `cat >>`, `tee`, `awk`/`perl`/python rewrites, or `prettier --write`. Never pipe prettier output into a file. `npx prettier --check <file>` from `/home/jody/github/serene-pub-sdk/sdk-tests` is fine (tabs, single quotes, no semicolons; match the file).

## Commands you may run

- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. — **You do not build at all in this brief**; the supervisor builds.
- No git command that changes the index or working tree in either repo. `git diff` / `git status` are fine.
- Targeted tests only, under the shared lock, from the sdk-tests dir (they resolve the SDK from source):
  `cd /home/jody/github/serene-pub-sdk/sdk-tests && flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx tsx --test writeAfter.test.ts manyWrites.test.ts > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1a/w2-<n>.log 2>&1"`
  then the same with every executor-facing test file you find by `grep -l "run(" *.test.ts` that is cheap — at least `manyWrites.test.ts seams.test.ts rulings.test.ts` — to prove nothing moved (log `w2-<n>.log`), and `npx tsc --noEmit -p .` (log `w2-tsc-<n>.log`). The other worker's in-progress edits may break the typecheck in their files (`registrations.ts`, `genres.ts`, `announce.ts`, their tests); ignore errors there and say so. Never pipe test output into `head`. Do not run the whole suite (the supervisor does).

## Stop and ask (in your report, and stop that part) when

A name, option or sentence not given here is needed; a file outside Files owned must change; an existing executor test fails.

## Done means

`writeAfter.test.ts` green with the 7 cases; `manyWrites.test.ts`, `seams.test.ts`, `rulings.test.ts` green and unedited; typecheck clean in your files. Report (under 350 words) in your final message: files changed (with the exact lines of the executor change); tests run with counts and log paths; where nested clauses inherit the root gate (file:line); anything you could not do; Noticed, not done.
