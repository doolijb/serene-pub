# BRIEF rg-1f-b-w1 — a routine-log line that is not a run is not a failure, for an administrator (2026-11-20)

Supervisor: rg-1f-b. App repo `/home/jody/github/serene-pub`. Report back in your final message (under 500 words).

## Goal

A routine's skip, pause or note is stored as a `pipeline_runs` row (`trigger_family = 'routine'`, outcome `halt`, `receipt.meta.routine.{skipped|paused|remarked} = true`, see `src/lib/server/pipelines/routines/log.ts` ~100–117 and `routines/run.ts` `routineLine`). Three administrator views read such a row as a failure or a stop. Make each read the routine line's kind instead. Before the catalogue declares its first routine group (the next lane step), the boot fold writes one note per affected session, so this must hold first.

The routine-log kind is the SDK's `RoutineLogEntryV1["kind"]`: `ran · failed · stopped · skipped · paused · remarked` (spelled only in the SDK; the app derives the type from it — derive, never spell the union again). "Not a run" = `skipped`, `paused`, `remarked`. `failed` and `stopped` stay runs.

## Design (decided by the supervisor; build exactly this)

1. **One reader of the kind, server side.** In `routines/log.ts` extract the kind computation in `routineLog` (~107–117) into an exported pure function, e.g. `routineLineKindOf(meta: Record<string, unknown> | null, outcome: string): RoutineLogEntryV1["kind"]`, and use it there. Same precedence as today (skipped, paused, remarked, then the outcome).
2. **The runs row carries the kind.** `src/lib/server/sockets/pipelines.ts` `pipelinesRuns` (~3230–3390): select `receipt::jsonb -> 'meta' -> 'routine'` the same way `log.ts` does (a small jsonb sub-object; never the whole `receipt` — the comment at ~3299 explains why), and add to each row `routineKind`: `routineLineKindOf(...)` for a row whose `triggerFamily === 'routine'`, else `null`. Type it in `src/lib/shared/sockets/types.ts` `Sockets.Pipelines.Runs.Response["runs"][number]` (~13667) as `routineKind: RoutineLogEntryV1["kind"] | null` with a one-line doc comment.
3. **`runsOnly` on the read.** `Sockets.Pipelines.Runs.Params` gains `runsOnly?: boolean` — "leave out routine-log lines that are not runs (a skip, a pause, a note)" — filtered in SQL on the server before `limit` (so the Runs widget's Show more, which compares rows shown with the limit, stays right). Filter: not (trigger_family = 'routine' and one of the three meta flags is true).
4. **Runs widget** (`src/lib/client/components/sessionPage/requests/sessionRuns.ts`): its `pipelines:runs` read asks `runsOnly: true`. Find where the read params are built (`answerSessionRuns` / `SessionRunsRead`), and add it there; nothing else in the widget changes (its words live in the SDK and are not touched).
5. **Admin Pipelines page** (`src/lib/client/admin/sections/pipelines/Page.svelte`): a client helper `isRoutineLineNotARun(kind)` exported from `src/lib/client/components/pipelines/inspector/receiptView.ts` (beside `routineLineOf`), used here:
   - `failuresOf` (~98) and the **Failed only** filter (~159) leave such rows out; `okCount` (~162) becomes "rows that are not failures" so the aside's "N of M ok" never counts a note as a failure.
   - Health dots (~171–188) and the Recent runs row dot (~251): such a row's dot uses a neutral surface colour (read `STYLE-GUIDE.md` §2 colour roles for the right neutral token; ok stays `bg-success-500`, a real failure stays `bg-warning-500`); its title / row words say `routine note`, `routine skipped` or `routine paused` (the same words as the run inspector's chip, `RunInspector.svelte` ~307–316 — reuse one helper for these words, don't spell them a third time) instead of the raw outcome.
6. **Run inspector badge** (`src/lib/client/components/pipelines/inspector/RunInspector.svelte` ~195–205 and ~296): for a routine line that is not a run (`routineLine` already computed there), the outcome badge (`halt` in warning tone) is not drawn — the chip already says what the line is.
7. **Comments and lists**: `src/lib/server/pipelines/routines/run.ts` ~268 spells part of the kind union — type it from `RoutineLogEntryV1["kind"]` (or the app's derived type) instead; touch nothing else in `run.ts`. `src/lib/client/styles/widgets.css` ~8910: the comment's kind list gains `remarked`. `STYLE-GUIDE.md` §6.16: the routine-log kind lists gain `remarked` (a note: its sentence alone, neutral) — only those list lines.

## Files owned (edit only these)
`src/lib/server/pipelines/routines/log.ts`; `src/lib/server/pipelines/routines/run.ts` (line ~268 only); `src/lib/server/sockets/pipelines.ts` (`pipelinesRuns` only); `src/lib/shared/sockets/types.ts` (the `Runs` namespace only); `src/lib/client/components/sessionPage/requests/sessionRuns.ts`; `src/lib/client/admin/sections/pipelines/Page.svelte`; `src/lib/client/components/pipelines/inspector/receiptView.ts`; `src/lib/client/components/pipelines/inspector/RunInspector.svelte`; `src/lib/client/styles/widgets.css` (the one comment); `STYLE-GUIDE.md` (§6.16 kind lists only); tests next to these files (new ones with Write, existing ones with Edit).

## Files readable
Anything. Especially `src/lib/server/pipelines/routines/run.ts` `routineLine`, existing tests near each file (`*.test.ts`, `*.dom.test.ts`, `*.int.test.ts`).

## Out of scope
The Runs widget's own code and words (SDK `core-catalog`); the routine log component; any other reader; the SDK.

## Stop and ask (in your report; stop that part) when
A name beyond `routineLineKindOf`, `routineKind`, `runsOnly`, `isRoutineLineNotARun` seems needed; a file outside Files owned must change; a test you did not write fails for a reason you cannot tie to your change.

## Tests (Done means)
- Unit: `routineLineKindOf` for each kind; `isRoutineLineNotARun`.
- Int (add to an existing `pipelines:runs` int test if one exists — `grep -rln "pipelinesRuns\|pipelines:runs" src --include=*.int.test.ts`): a routine pause / note row comes back with its `routineKind`, a plain run with `null`; `runsOnly: true` leaves the pause and the note out and keeps the run.
- DOM test if the admin page or inspector already has one (`grep -rln "RunInspector\|sections/pipelines/Page" src --include=*.dom.test.ts`); otherwise state that none exists.
- Run: `src/lib/server/pipelines/routines`, your new/changed test files, `src/lib/client/components/pipelines`, `src/lib/shared/conformance`. Typecheck once at the end.

Commands (exact; one heavy command at a time — the lock serialises across lanes):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/rg-1f-b-w1-<n>.log 2>&1"` — always at least one path; never pipe vitest into `head`; never `-u`. Read the log with grep/tail afterwards.
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (paste the tail of its output).
Standing failures you may see and must leave: `pipelines/boot/paramsSlotWiring.test.ts` (2 tests), `pipelines/config/panel/groups.int.test.ts`, `pipelines/runtime/guideGrounding.int.test.ts`.

## Rules (quoted from the project's rules; they bind you)
- *"This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."*
- *"Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."*
- *"Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."*
- *"Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'."* (You run no `sdk:build` at all in this task.)
- New files with Write; changes to existing files with the **Edit tool only** — no `sed -i`, no `cat >>`, no heredoc appends, no python or scripted rewrites, no `prettier --write`. No git command that changes the index or working tree (`add`, `commit`, `checkout`, `restore`, `stash`). No migration. No `npm run build`. Never `kill -9`.
- Comments state the rule, never the history: never "no longer", "used to", "previously", "now" in a comment (a conformance test rejects them). No other product's name in any file. It is a **session**, never a *chat*. Views never call `toaster`. Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. `$state(new Set())` is not reactive — use `SvelteSet`/`SvelteMap`.
- Inside `db.transaction(async (tx) => …)` use only `tx`.
- Do what this brief says at the size it says. Anything else you notice goes in your report under **Noticed, not done**.

## Report
Changed files with line ranges; every sentence a person reads that you added or changed (quoted); tests run with log paths and pass/fail counts; tsc result; Noticed, not done; any rule you broke.
