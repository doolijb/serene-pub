# BRIEF scn-1-w3 — server tests: Chat's prompt prints the scenario; Dungeon Crawler keeps stored text; second boot — 2026-11-20

Supervisor: lane scn-1. App repo `/home/jody/github/serene-pub`. Use absolute paths. Line numbers are approximate: find symbols by name. **Tests only — no production code changes in this brief.**

## Context
Owner ruling SC4, quoted: "Chat's prompt prints the scenario when there is one". The supervisor has edited the SDK (`/home/jody/github/serene-pub-sdk/core-catalog/src/genres/chat/respond.ts`, `ASSISTANT_RESPOND_TEMPLATE`): right after the instructions block, before the lorebook block, it adds exactly this block (between the `{{/if}}` closing `instructions` and `{{#if worldLore}}`):

```
{{#if scenario}}

{{{scenario}}}
{{/if}}
```

i.e. the string `"{{#if scenario}}\n\n{{{scenario}}}\n{{/if}}\n"`. **The app consumes the SDK through `dist`, which has NOT been rebuilt yet** (`@serene-pub/core-catalog` resolves to `../serene-pub-sdk/core-catalog/dist`). So tests that read the new template from `@serene-pub/core-catalog` will fail until the supervisor runs `sdk:build`. Write them anyway; run them; report which fail only for that reason. Never run `sdk:build` yourself.

Which scenario prints is decided by `src/lib/server/pipelines/prompt/promptFields.ts` `resolveScenario` (the session's; else none for a group; else the speaking character's card scenario). **Unchanged** — do not edit it; the tests establish what Chat now prints under it. In Chat the speaker is the Assistant (no card: Chat's shape has `characters: { min: 0, max: 0 }`), and `buildTemplateContext` gets `currentCharacterId: $.input.characterId`.

## Build (tests)
1. **New** `src/lib/server/pipelines/prompt/chatScenario.test.ts`. Render `ASSISTANT_RESPOND_TEMPLATE` (import from `@serene-pub/core-catalog`; find the export path the app already uses, e.g. grep how `specHashes.test.ts` or other app code imports core-catalog symbols) through the app's real renderer (`src/lib/server/pipelines/prompt/assemble.ts` `render`, or the lower-level handlebars render the existing `assemble.test.ts` / `renderers.*.test.ts` use — copy their setup; the template uses `{{#systemBlock}}`, `{{#userBlock}}`, `{{#assistantBlock}}` helpers and `sessionMessages`). Cases:
   - The block is present: `ASSISTANT_RESPOND_TEMPLATE.includes(BLOCK)` where `BLOCK = "{{#if scenario}}\n\n{{{scenario}}}\n{{/if}}\n"`.
   - **Byte-for-byte when none:** with no scenario (absent, and `""`), rendering the template equals rendering `ASSISTANT_RESPOND_TEMPLATE.replace(BLOCK, "")` (the template before the change) — compare the full rendered output (messages/text), with instructions present, with and without `worldLore`, and with a couple of session messages.
   - **With one:** with `scenario: "At the gate."` the two renders differ, and the only difference is the scenario text (plus the one blank line) in the system block between the instructions and the lorebook text. Assert precisely (e.g. the system message equals `instructions + "\n\n" + "At the gate."` … — derive the exact expected string from what the renderer produces for the old template, do not guess).
   - **Which scenario (the rule, through `resolveContextInput` from `promptFields.ts`, then rendered or asserted on `.scenario`):** copy the fixture helpers of `src/lib/server/pipelines/prompt/promptFields.test.ts` (`describe("the scenario"` ~152). (a) one-to-one, session scenario set → the session's; (b) one-to-one, no session scenario, the speaking seat's card has a scenario → the card's; (c) no session scenario, speaker is a card-less seat (the Assistant: `currentCharacterId` null) → `""`; (d) `isGroup: true`, no session scenario → `""`; (e) session scenario set and `isGroup: true` → the session's. Name the describe so it reads as Chat's (e.g. "Chat's prompt: which scenario prints").
2. **Dungeon Crawler keeps stored text (one assertion in an existing prompt test).** Find an existing test that renders a Dungeon Crawler prompt with a template context (grep `src/lib/server` tests for `dungeon-crawler` / `DUNGEON_CRAWLER` / `BRIEF_TURN_TEMPLATE` together with `scenario` or `render`); add one assertion (or one small `it`) that a Dungeon Crawler session with stored scenario text still renders it. If no existing test fits within ~40 lines, put the case in `chatScenario.test.ts` instead, rendering `BRIEF_TURN_TEMPLATE` (Dungeon Crawler's calls use it) with `scenario` set, and say so.
3. **Second boot / template pickup** — in `src/lib/server/pipelines/boot/contentAddressing.int.test.ts` (read it first; it already boots a test DB and has "a boot brings every shipped slug onto this build's declaration"). Add one `it`: after boot, the shipped Default config of `core:spec/assistant-respond` (the `pipeline_configs` row with `seed_key = 'pipeline-default:core:spec/assistant-respond'`) resolves its `mode.basic.prompt` template to a source containing `{{#if scenario}}` (read how the template value is stored: `pipeline_config_values` rows, or inherited from the active version's preset — use the app's own reader, e.g. `shippedConfigValuesOf` / `inheritedValues` in `src/lib/server/pipelines/config/named.ts`, rather than raw SQL if one fits); and running the boot seed a second time leaves that spec's `active_version_id`, its version rows and the Default config's value rows unchanged (compare before/after snapshots). Use the same seeding entry the file already uses for "boot". Give the `it` a 60 s timeout. Also report, from reading `followDefaultPreset` (`config/named.ts` ~760–800, called by `saveDocument` when a spec's pointer moves) whether a *duplicated* config keeps its own template wording — do not test it if an existing test (`src/lib/server/pipelines/config/deviations.test.ts`) already covers that rule; name the test that does.

## Files owned (edit only these)
New `src/lib/server/pipelines/prompt/chatScenario.test.ts`; `src/lib/server/pipelines/boot/contentAddressing.int.test.ts`; the one existing Dungeon Crawler prompt test you choose in Build 2 (name it). Read anything. Any other file: stop and say so.

## Out of scope
Any production code, any SDK file, `specHashes.test.ts` (the supervisor records the pins), the Agentic template, Story, docs.

## Rules (quoted from CLAUDE.md / the lane's common rules)
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently."
- "An int test that opens a DB inside an `it` needs a 60 s timeout under load."
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." "It is a session, never a chat" (except chat-completions wire vocabulary).
- Edit tool only for existing files (Write only for the new test file). No git command that changes the index or tree.
- This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not run `sdk:build` at all in this task.)
- Never `prettier --write`. Never `kill -9`. Never pipe vitest into `head`. Never `-u`.

## Tests (only under the shared lock, paths first)
`flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "cd /home/jody/github/serene-pub && npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/scn-1-w3-<n>.log 2>&1"`

## Done means
The three test files run; every failure is explained (expected-until-`sdk:build`, or a real one). Existing cases in the files you touched stay green.

## Report
Final message under 450 words: each test added (file:line, what it asserts), the exact rendered difference with a scenario, which cases fail only for the stale dist, the template-pickup path as you read it (function names, file:line) and whether a duplicate keeps its wording (with the covering test), log paths and counts, Noticed-not-done.
