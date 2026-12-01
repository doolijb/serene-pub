# BRIEF tc-1i-w2 — TC3: one settings card for turn order — 2026-11-19

Worker of lane tc-1i (supervisor writes the report). App repo `/home/jody/github/serene-pub`. Return your report as your final message (you cannot save files in `plans/`).

## Goal

Owner ruling **TC3** (2026-11-19, quote, do not reinterpret): *"Show only the chosen turn order's card".* And **TN2** (2026-11-18): each option keeps its own settings.

In the session settings form (`src/lib/server/sessions/settingsForm.ts`, `build` ~1387–1457), every pipeline the session runs draws a card (`pipelineGroup`, the loop over `ordered` ~1436). Story registers five turn order options on `core:event/turn-order-asked@1`, so five cards draw today. After this change, **of the pipelines registered on Turn order asked, only the option that runs for the session draws a card.**

## What to build

1. **Read the running option once, from what the form already resolves for the Turn order control** — not a second lookup. Today `turnOrderField` (~260–308) computes `offered = onEvent(resolved.effective, event)`, returns null under 2 offered, reads `defaultKey`, then `const { run } = await registrationsOn(db, session.id, event, { resolved })` and `current = run[0]?.key ?? null`, and returns null (no control) for a session whose column is null and whose `current` is not the default (a session the stored-data pass left in an old shape). Restructure so `build` gets that same `run[0]` (the `EffectiveRegistration`, with its `.pipeline`) from the one `registrationsOn` call, **also for a session whose control is left out**. A suggested shape: an internal (not exported) helper that returns `{ offered, defaultKey, running }` or null when fewer than 2 are offered, called once in `build` after `resolved`, its result passed through `genreGroup` into `turnOrderField` (which then no longer calls `registrationsOn` itself). The number of statements a form build issues must not change (it is one `registrationsOn` call either way; it is made only when 2+ options are offered, as today).
2. **The card filter** in `build`'s loop over `ordered`: skip a pipeline when 2+ options are offered, the pipeline is not the running option's (`running?.pipeline`), and **every** one of its regs (as `byPipeline` holds them) is a registration on Turn order asked (`r.trigger.family === "event" && r.trigger.event === <turn-order-asked event id>`). So: an unchosen option draws no card; a pipeline that is an unchosen option **and** is registered on another event keeps its card; a session with one option (Chat, the Guide…) is unchanged; a session whose Turn order control is left out still shows only its running option's card. If no option runs (`running` null), no option's card draws. One short comment above the filter states the rule (TC3), present tense.
3. Nothing is deleted when a card is not drawn: an unchosen option's stored values (its registration value rows) stay as they are (TN2).

## Tests (in `src/lib/server/sessions/settingsForm.int.test.ts`; add a new `describe` near tc-1g's "the Turn order control…" block, reusing its helpers' patterns: `makeSession`, `form`, `owner`, `updateSetting`, `turnOrderAddress`)
- A plain Story session shows exactly one turn order option card, the running (default) option's; the other four options' pipelines draw none.
- Choosing another option (through `updateSetting` with `{ kind: "turnOrderOption" }`) swaps which single option card draws.
- **TN2:** a value set on option A's card (through `updateSetting` on one of that card's fields — find a field the option's card offers, e.g. who may take a turn) survives choosing B (B's card does not show it; the stored row for A is still there) and is shown again on A's card when A is chosen again.
- A pipeline that is an unchosen option and is also registered on another event keeps its card (build that registration at session scope with the registration row helpers in `src/lib/server/pipelines/registrations/rows.ts`, or however the existing tests in this file add a registration).
- A session whose Turn order control is left out (tc-1g's fixture: `makeSession("core-story-living", { genreFields: { turnMode: "model" } })`) shows only its running option's card (the model option's).
- A Chat session's cards are unchanged (its one turn order option still draws its card if it drew one before).
- The existing test that pins statement counts for a form build (search the file and `src/lib/server/sessions/` for statement pins on `settingsForm`) passes unchanged.

## Docs (yours)
`docs/sessions.md`:
- line ~439 (the bullet **A card for each pipeline the session runs**): "each turn order option (who may take a turn)" becomes the turn order the session runs (only its card shows).
- line ~617 (section "Pipeline settings in a session"): "(Story has a card for each of its five, and each keeps its own values; the choice among them is **Turn order** in the genre's settings above)" becomes: only the card of the turn order the session runs shows; each of the five keeps its own values when you switch and has them back when you switch back; the choice among them is **Turn order** in the genre's settings above. Keep the rest of the sentence. Present tense, plain words, no ids.
Read `STYLE-GUIDE.md` §6.17 ("Pipeline settings", ~line 2166): if it states which cards draw for turn order options, align that sentence; if it does not, leave it and say so.

Run (under the shared lock, paths first, never `-u`):
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run src/lib/server/sessions/settingsForm.int.test.ts src/lib/server/sessions/turnStandstill.int.test.ts src/lib/client/components/sessionForms --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/tc-1i-w2-<n>.log 2>&1"`
Then typecheck once: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (under the same lock and scope; log to the scratchpad). If a test fails on a missing module right after another lane's `npm install`, wait a few minutes and rerun once before diagnosing.

## Files owned
- `src/lib/server/sessions/settingsForm.ts` — only `turnOrderField`, `genreGroup`'s call of it, and `build`. Do **not** touch the Auto-advance display and write bridges (~338–360, ~446–470) or their comments: the supervisor edits those after you.
- `src/lib/server/sessions/settingsForm.int.test.ts`
- `docs/sessions.md` — the two sentences named above only.
- `STYLE-GUIDE.md` §6.17 — one sentence, only if it states which cards draw.

## Files readable
`src/lib/server/pipelines/registrations/resolve.ts` (`registrationsOn`, `onEvent`), `src/lib/server/pipelines/registrations/rows.ts`, `src/lib/client/components/sessionForms/*`, `src/lib/shared/sockets/types.ts`.

## Out of scope (never build)
Any change to the Turn order control's own behaviour or copy; a client change; deleting or moving values; a new socket field, setting or event; removing tc-1g's "leave the control out" rule.

## Stop and ask (stop that part, say why in your report) when
A file outside **Files owned** must change; the client draws cards from something other than the form's groups (so the server filter is not enough); the statement count of a form build would change; a new exported name is needed.

## Rules (quoted from CLAUDE.md, the lane's common rules and the guide)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`. Never `prettier --write`, never pipe prettier output into a file. Never `git checkout` / `restore` in either repo. No git command that changes the index or working tree (no add, checkout, restore, stash, commit).
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (No `sdk:build` is needed in this task: do not run one. No npm, no app build.)
- **The Edit tool only** for changes to existing files: no `sed -i`, no `cat >>`, no python/node replace scripts, no whole-file rewrites of an existing file with Write. Each change is an Edit you can show.
- Inside `db.transaction(async (tx) => …)` use only `tx`. Never `kill -9` anything. Never pipe vitest into `head`.
- Comments state the rule, never the history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now" in the narrative sense).
- No raw id in any sentence a person reads. It is a session, never a chat. Members never see model plumbing.
- Report: changed files, tests run with counts and log paths, any assumption, Noticed-not-done, any rule you broke.
