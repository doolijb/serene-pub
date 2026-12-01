# BRIEF cpl-H2-w3 — host: `session-history@1`'s `outcomeNumbers` decides; the core spelling only as a ⏳ fallback; the guard; the tests — 2026-11-21

Supervisor: cpl-H2. Report: your final message (the supervisor reads it). App: `/home/jody/github/serene-pub` (paths below under `src/lib/server/` unless absolute). SDK: `/home/jody/github/serene-pub-sdk`.

## Why (owner rulings, quoted)
- G3D (2026-11-18): "Got it. Yes, something like honor mode would be a genre setting that it's pipelines can reference, etc."
- 2026-11-15: a genre-specific setting is a node, never a helper option; no shared field constant that is "a key core reads".
- Comprehension and fidelity first: **the prompts of shipped genres stay byte-identical.** 0.6 is in users' hands: nothing stored changes, a second boot writes nothing.
- Owner PC3 (2026-11-18): "a copy is the administrator's own and stays frozen".

## What already landed (SDK + catalogue, source; the supervisor builds the dist — see Rules)
- `core:query/session-history@1` (`/home/jody/github/serene-pub-sdk/contracts/src/queries.ts` ~362) has a new in-port **`outcomeNumbers`** 🚧: wired — the genre's own Show outcomes field — `false` reads each outcome row as its result in words (`metadata.diceWords`); anything else reads rows as written. Unwired: ⏳ the host reads the session's `showDice` field for that read (to retire with 0.7). Each read's own wiring decides. Rows are never changed.
- Every `session-history` read of every Lair spec wires it (from a `core:script/read-path` step `showOutcomes` reading the Lair's field off `$.input.fields`, or `fields.showDice` off the inlet's `session`); the answer-form, reckoning and turn-order factories wire it when given `outcomeNumbersFrom`. No other genre's spec changed.

## What you build
1. **The binding** — `pipelines/runtime/bindings.ts` `"core:query/session-history@1"` (~577; its `{ ports: [...] }` list ~752): when the port is wired (`"outcomeNumbers" in input`, as `firsthandFor` is detected ~681), pass `outcomeNumbers: input.outcomeNumbers !== false` on the `ctx.read("session_messages", …)` query; unwired, pass nothing. Add `"outcomeNumbers"` to the binding's `ports` list (the declared-reads guard, `pipelines/boot/declaredReads.test.ts`, checks every declared name is read).
2. **The host** — `pipelines/runtime/host.ts`, `case "session_messages"` (~2369–2375): `const noNumbers = typeof q.outcomeNumbers === "boolean" ? !q.outcomeNumbers : await diceHiddenFor(sessionId)` — the wired value decides; only an unwired read calls the fallback. Comment it as a rule (the wired value; ⏳ an unwired read — a plugin genre's spec, an administrator's frozen copy of a core spec — reads the core spelling until 0.7). The `diceHiddenBySession` / `diceHiddenFor` comment (~810) says it is that ⏳ fallback.
3. **The fallback module** — `messages/diceWords.ts`: `SHOW_DICE_FIELD` and `diceHidden` stay (their test `messages/diceWords.test.ts` keeps passing unchanged) and are marked ⏳: read only for a history read that wires no `outcomeNumbers`; retire with 0.7. Rewrite the header's two sentences (~8–18) that say the history read hands a prompt the words "while the session's `showDice` is off": the history read does so when the read's `outcomeNumbers` is `false`, ⏳ or, unwired, while the session's `showDice` is off. Keep everything about the stamp (`outcomeWordsOf`, `DICE_WORDS_KEY`) as it is.
4. **Comments only** (no code): `host.ts` ~3563–3569 (★T-1, the narrator's unprompted line): replace "or from a plugin's own turn order, says nothing" with what is true: the cause reads the session's `narratorInterjections` field by core's key — the cause is the host's fact (★T-1, never from a payload) — so a line that lands after the owner switched it off, or in a genre that declares no such field, says nothing rather than something false (P1). `pipelines/runtime/host.read.sessionCast.ts` ~642–653 (`characterDetail`): keep the text; add that `characterDetail` is core's key and stays so: the session's settings document (`sessions/settings.ts` `readCast` ~317) resolves the same cast read with no pipeline, so no spec could wire it.
5. **The guard** — extend `pipelines/entities/genreProvisos.guard.test.ts` (cpl-H1's) with a second `describe`, its own key list and exemptions: no literal `showDice` (quoted, `.showDice`, `showDice in`) in non-comment lines of `src/lib/{server,client,shared}` outside tests and fixtures, except the fallback module `src/lib/server/messages/diceWords.ts`. Header comment: one more paragraph saying which key and why (the Lair's specs wire `outcomeNumbers`; the fallback module keeps the ⏳ spelling until 0.7). Add a `test.each` of lines it catches and lets pass, as the existing one does.
6. **The int test** — NEW `pipelines/runtime/outcomeNumbers.int.test.ts`, through real roads (the executor and the real `session-history` binding and host, never a re-implementation), with a fake model where a model is needed. Seed an outcome row as `pipelines/prompt/fieldShapingReference.int.test.ts` does (content with numbers; `metadata.diceWords` the words). Cases:
   a. **A made-up genre wires its own key.** A test genre whose Show outcomes field is under another key (`showChecks`), and a minimal spec that reads the history with `outcomeNumbers` wired from that field (a read-path step off `$.input.fields`, as the Lair does): `showChecks: false` → the read's row content is the words; `true` → the numbers.
   b. **The wire beats the spelling.** The same genre also declaring `showDice: false` while its wired `showChecks` is `true` → the numbers.
   c. **No wire, the core spelling** (a plugin genre's spec from before): a genre declaring `showDice`, a spec whose read wires nothing → `showDice: false` hides, `true` shows; a genre with no `showDice` and no wire → the numbers.
   d. **An administrator's frozen copy.** A real Lair send (borrow the harness of `pipelines/prompt/fieldShapingReference.int.test.ts`) where the session's reply pipeline is an administrator's copy of the Lair reply spec whose `session-history` nodes carry no `outcomeNumbers` (the copy as it was stored before this lane: take the shipped document and delete the `outcomeNumbers` key from every `core:query/session-history` node's config, and the `showOutcomes` step if leaving it would be refused). Find how a copy is stored and chosen for a session (search `copy` in `src/lib/server/sockets/pipelines*.ts`, `pipelines/specs/`, and how a preset or session names its reply spec). With `showDice: false`, the planner's prompt holds the words. If storing a copy is out of reach in reasonable time, run the stripped document straight through the runtime for a Lair session and say so.
   e. **Nothing is written; a second boot changes nothing.** A stored plugin genre with a `showDice` field and an unwired spec: boot twice (copy the two-boot pattern of `pipelines/entities/genreProvisos.int.test.ts`); its stored genre row, its spec rows and the session's `genre_fields` are byte-identical after each boot.
   Borrow: `pipelines/entities/genreProvisos.int.test.ts` (made-up genre, stored plugin genre, two boots), `pipelines/prompt/fieldShapingReference.int.test.ts` (Lair session, outcome row, fake model).
7. **Hash pins** — `pipelines/boot/specHashes.test.ts`: after the supervisor's build, the Lair's spec hashes move (reply, room answer, trap, reveal, build room, file room, file current room, scratchpad, keeper, answer form, turn order — whatever the test reports) and nothing else may. Move each pin in the file's own style: `// Moved 2026-11-21 (cpl-H2): <one line why>. (was "<old>")`. If any non-Lair pin moves, STOP and report it — do not move it.

## Files owned
- `src/lib/server/pipelines/runtime/bindings.ts` (the session-history binding only)
- `src/lib/server/pipelines/runtime/host.ts` (items 2 and 4 only: ~810–822, ~2369–2375, ~3563–3569)
- `src/lib/server/pipelines/runtime/host.read.sessionCast.ts` (item 4 comment only)
- `src/lib/server/messages/diceWords.ts`
- `src/lib/server/pipelines/entities/genreProvisos.guard.test.ts`
- NEW `src/lib/server/pipelines/runtime/outcomeNumbers.int.test.ts`
- `src/lib/server/pipelines/boot/specHashes.test.ts` (item 7 only)

## Files readable
Everything under `/home/jody/github/serene-pub/src/` and `/home/jody/github/serene-pub-sdk/` (read only).

## Out of scope
The SDK and catalogue (done). Docs, INTEGRATING, NOMENCLATURE (the supervisor's). `characterDetail`, `authorsNote`, `narratorInterjections` code — comments in item 4 only. `pipelines/prompt/fieldShapingReference.int.test.ts` and its fixture: read only, never edit, never re-record (`CPL_H2_RECORD` must never be set by you).

## Rules (quoted from the lane's rules; obey every one)
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. **You never run `sdk:build` in this task.** The supervisor builds once. Until the supervisor's message says the dist is built, the SDK's `dist` does NOT have `outcomeNumbers`: write items 1–6 first; you may run the guard test (it needs no SDK) and `npx tsc` will flag the new port until the build — that is expected. Run the int test and `specHashes.test.ts` only once the supervisor tells you the build is done (ask in your report if you finish first: say "waiting on the build" and stop).
- Never `prettier --write`, never `git checkout` / `restore`. Never `kill -9`. Edit files with the Edit/Write tools only — never `cat >>`, `sed -i`, heredoc redirects or scripts that write source files.
- Inside `db.transaction(async (tx) => …)` use only `tx`. An int test that opens a DB inside an `it` needs a 60 s timeout.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now" — `src/lib/shared/conformance/commentHistory.test.ts` refuses them). It is a session, never a chat. No other product's name.
- Run tests ONLY under the shared lock, from `/home/jody/github/serene-pub`, never piped into `head`, never with `-u`:
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-H2-w3-<n>.log 2>&1"`
  then read the log with the Read tool.
- New names: none beyond the test file. Anything else: stop and ask.

## Stop and ask when
A non-Lair spec hash moves; a case needs a change outside **Files owned**; a name not given here is needed; the reference (`fieldShapingReference.int.test.ts`) would have to change.

## Done means
Items 1–7 built. Green under the lock: `pipelines/runtime/outcomeNumbers.int.test.ts`, `pipelines/entities/genreProvisos.guard.test.ts`, `messages/diceWords.test.ts`, `pipelines/boot/specHashes.test.ts`, `pipelines/boot/declaredReads.test.ts`, `pipelines/prompt/fieldShapingReference.int.test.ts` (unchanged), `src/lib/shared/conformance/commentHistory.test.ts`. `npx prettier --check` on each changed file (report pre-existing dirt as such). Report: per item file:line; each case and how it runs; pins moved old → new; logs and counts.
