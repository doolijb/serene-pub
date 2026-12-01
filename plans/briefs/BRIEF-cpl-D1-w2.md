# BRIEF cpl-D1-w2 — SDK part: each scene boundary names its lane; the round tick on main only — 2026-11-20

Supervisor: cpl-D1. You are a `lane-worker`. SDK repo `/home/jody/github/serene-pub-sdk` (`con:` = `contracts/src/`, `cat:` = `core-catalog/src/`), app `/home/jody/github/serene-pub`. You are the only worker in the SDK.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'.
**You run NO `sdk:build` and NO `sdk:test`**: the supervisor builds once after you finish, then runs the tests. You edit source only.

**Tool rules (broken by a worker in every lane today — do not):** edit existing files ONLY with the Edit tool. No scripted rewrites (python/sed/awk/perl/node writing files), no `cat >>`/heredoc into repo files, no `prettier --write`. No git command that changes index or tree (`add`, `checkout`, `restore`, `stash`, `commit`) in either repo — most of the SDK is uncommitted. Never `kill -9`. No new file in either repo except where listed. Comments state the rule, never history (never "no longer", "used to", "previously", "now", "was"). No other product's name. It is a session, never a chat.

## Rulings (owner, quoted)
- G3A (2026-11-18): "Several story channels, each with its own scenes and rounds".
- CP9 (2026-11-20): "Only main moves it automatically. Pipelines via routines, events etc can still move the clock too."
- 0.6 version freeze: no `@2` and no version bump; a changed core spec keeps `SCENE_BOUNDARIES_VERSION = '1.0.0'` and its hash pin moves (the supervisor records it).
- "No new SDK name" for the round tick condition: use the event-condition form the SDK already has.

## Files you may edit (nothing else)
1. `con:queries.ts` — the `SceneBoundary` interface and the `sceneBoundaries` query's doc comment only.
2. `con:outlets.ts` — the `channel` in-port's doc line in `proposeSceneCue` only (and the outlet's ⚠/🚧 paragraph if it states the `main` default).
3. `cat:shared/sceneBoundaries.ts` — the spec.
4. `cat:genres/defaults.ts` — the `roundTick` registration line only (and its doc comment).
5. `sdk-tests/coreSceneBoundaries.test.ts`, `sdk-tests/coreGenreDefaults.test.ts` (the round-tick test) — tests.
6. `/home/jody/github/serene-pub-sdk/INTEGRATING.md` — one bullet sentence block after the line that begins `  Each story channel (\`lore: 'story'\`) keeps its own turns and rounds` (~1443).
7. A scratch script ONLY in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-D1-digest-proof.mjs` (Write tool).

## What to build
**A. `SceneBoundary.channel`** (`con:queries.ts`, find `export interface SceneBoundary`): add a required field
```ts
/** 🚧 The story lane the line is on (`main`, or a story channel's slug). */
channel: string
```
The `sceneBoundaries` doc comment: it walks each of the session's story lanes (`main`, and each channel the genre declares with `lore: 'story'`), each with its own rounds, anchor, open scene and boundary triggers; returns `SceneBoundary[]` with `main`'s first, then each other lane's, each in line order; where it says `main` channel / "in line order on `main`", say that instead. Keep `@experimental` and the rest.

**B. The outlet's `channel` doc** (`con:outlets.ts`, `proposeSceneCue`, `ports.in.channel`): `/** The channel lane \`at\` is on, any spelling (canonicalised); absent or blank: the lane the line \`at\` is on. */`. If the outlet's prose elsewhere states the `main` default, align it. Change nothing else in the definition (ids, slots, ports, review).

**C. The spec** (`cat:shared/sceneBoundaries.ts`): one more part, key `lane`, reading `channel` off the item, placed after `reason` in the chain, and the outlet reads it:
```ts
textPart(textPart(textPart(jsonPart(m, w, 'at', …), w, 'trigger', …), w, 'reason', …), w, 'lane', ($) => $[ITEM], 'channel', 'Its lane')
	.outlet('place', ($) => C.proposeSceneCue.v1({ at: $.at.main, channel: $.lane.text, reason: $.reason.text, trigger: $.trigger.text, params: slot.params() }), …)
```
(the pattern is `cat:genres/story/reckon.ts` ~589–592). Every existing node key, label and expose stays exactly as it is (`input`, `find`, `boundary`, `at`, `trigger`, `reason`, `place`). `SCENE_BOUNDARIES_VERSION` stays `'1.0.0'`. Update the file's header doc: the query reads every story lane of the session (`main` and each `lore: 'story'` channel), and each boundary is placed on its own lane. The label `Its lane` is copy a person sees (★ for the owner; report it).

**D. The round tick** (`cat:genres/defaults.ts`, `const roundTick = lazy(() => register(coreEvents.roundEnded, roundTickSpec()))`): add the condition in the form the SDK already has for event registrations — a `when` reading the event's payload under `event.` (see `sdk/src/registrations.ts` ~151 and ~1259, and `cat:factories/turnOrder.ts` ~141 `when: { on: 'event.asked', in: [...] }`). The `round-ended` payload carries `lane` (`'main'` for main; the app emits `{ messageId, lane, turn, round, speakers }`). So:
```ts
register(coreEvents.roundEnded, roundTickSpec(), { when: { on: 'event.lane', equals: DEFAULT_CHANNEL } })
```
`DEFAULT_CHANNEL` (`'main'`) is already exported by `@serene-pub/sdk` (`sdk/src/channels.ts:47`); import it from `'@serene-pub/sdk'` as the file imports its other SDK names. No new export, no new helper. Doc comment above it: the tick moves the clock when MAIN's round ends (CP9); a genre's own routine or event on another story channel may still move the clock.

**E. Tests** (node:test, the files' own style; tests state the rule):
- `coreSceneBoundaries.test.ts`: in the outlet test, `place.config.channel` is `ref('boundary.item.lane', 'text')`; `node('boundary.item.lane')` exists, reads `channel` off the item (its params `path: 'channel'`, look at how the other parts' params are applied by `applyWiring` — assert what the built document actually holds for `trigger` and assert the same shape for `lane`); every pre-existing node key is still present (list them). A new test: `SceneBoundary` carries `channel` — a type-level check is enough (`const b: SceneBoundary = { at: 1, trigger: 't', reason: 'r', channel: 'main' }` compiles; import the type from `@serene-pub/contracts`).
- `coreGenreDefaults.test.ts`, the round-tick test: for Story and the Lair the registration's `when` deep-equals `{ on: 'event.lane', equals: 'main' }`. Change no other assertion.

**F. INTEGRATING** — after the `Each story channel …` line, one line in the same indented style:
`  🚧 The scenes routine (\`core:spec/scene-boundaries\`) walks each story lane with that lane's own rounds, and each \`SceneBoundary\` names its \`channel\`; \`propose-scene-cue@1\` with no \`channel\` places the cue on the lane the line \`at\` is on. An opening scene (\`scenes.first\`), a time action's marker and the judged scene check stay on \`main\`; one place key serves the session, so a place change can begin a scene on every story lane. The round tick (\`core:spec/round-tick\`) moves the clock only when \`main\`'s round ends (\`when: { on: 'event.lane', equals: 'main' }\`, CP9); a genre's own routine or event on another channel may still move the clock.`

**G. The digest proof script** (scratch only; do not run it — it needs the rebuilt dist; the supervisor runs it): `cpl-D1-digest-proof.mjs`, an ES module run as `cd /home/jody/github/serene-pub-sdk/sdk-tests && node cpl-D1-digest-proof.mjs` would fail to resolve from scratch, so write it to be run as `cd /home/jody/github/serene-pub-sdk/sdk-tests && node --input-type=module < <path>`. It: imports `coreAnnouncement` from `@serene-pub/core-catalog`, `canonicalize` from `@serene-pub/sdk`, `createHash` from `node:crypto`, `fs`; reads the OLD document from `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/cpl-D1-announcement-before.json` (captured before any edit; its digest is `cef97f4a3a70680f`); prints `old` (16-hex digest of the old doc, expect `cef97f4a3a70680f`), `new` (digest of the new doc), then `proof`: a deep copy of the NEW doc where (1) every registration on round-ended naming `core:spec/round-tick` (search the genres' `defaults` / registration lists wherever they sit in the document: walk the whole document and drop the `when` key from any object with `pipeline === 'core:spec/round-tick'` whose `when` deep-equals the new condition) and (2) every entry of `pipelines` (and any other place the document embeds the scene-boundaries spec document, found by walking for objects with `id === 'core:spec/scene-boundaries'` and a `nodes` array) is replaced by the OLD document's entry at the same place — then its digest; it prints `proof equals old: true|false`. Also print the list of top-level paths where old and new differ (a small recursive diff, first 40 paths) so the move can be described.

## Done means
- `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit -p .` — report what it says (it typechecks the tests against the BUILT dist, so errors naming `channel`/`lane` that need the rebuild are expected: say which).
- Each changed file passes `npx prettier --check <file>` or you report the warning (do not `--write`).
- Report (final message, under 350 words): each file changed with line numbers; the exact new `when` and spec part; every ★ (the `Its lane` label, the `SceneBoundary.channel` doc, the outlet doc); anything you could not do.
