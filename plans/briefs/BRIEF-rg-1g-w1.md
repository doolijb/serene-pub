# BRIEF rg-1g-w1 — SDK: the Runs widget names routine lines; Retry / Try again only when the line may be rerun (2026-11-20)

Worker brief from the rg-1g supervisor. SDK repo: `/home/jody/github/serene-pub-sdk`. App repo (only for running commands): `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
Owner ruling RGN9 (2026-11-20): "Show them in the widget, named (skipped, paused, note), by adding one field to the published shape". A routine's skip, pause or note shows in the admin-only Runs widget with its kind's word and its sentence ONCE, never as **Stopped**. Plus: Retry / Regenerate / Try again are absent unless the line may be rerun by this person.

## Build (exactly this)
1. `sdk/src/widgets.ts`, interface `SessionRunV1` (~2790): add one optional field, after `haltReason`:
   ```ts
   	/**
   	 * 🚧 Set when the row is a routine-log line that is not a run: a routine
   	 * firing that was skipped or paused, or a note the pub wrote (RGN9). Its
   	 * words are `haltReason`, already a sentence. Absent on a run.
   	 */
   	routineKind?: Extract<RoutineLogEntryV1['kind'], 'skipped' | 'paused' | 'remarked'>
   ```
   (`RoutineLogEntryV1` is declared in the same file ~2751.) Nothing else in that file.
2. NEW file `core-catalog/src/shared/ui/routine-log/index.ts` (Write is allowed for this new file only): a plain module (no Svelte). Header comment: `@serene-pub/core-catalog/routine-log` — what a routine-log line's outcome reads as, shared by While you were away (`routine-log`) and the Runs widget (`session-runs`): the kind's word, then the line's sentence, once. 🚧 Provisional with both widgets. Move into it, from `core-catalog/components/shared/routine-log/routineLog.ts` (~26–33 and ~73–86), the `OUTCOME` table (private) and the `outcomeOf` rule, as ONE exported function:
   ```ts
   /** A routine-log line's outcome in words: the kind's word, or the line's sentence when it already says it ("Skipped: …", "Paused …"), a note's sentence, or an unknown kind's reason. @experimental */
   export function routineLogOutcomeWords(kind: string, reason?: string | null): string
   ```
   Same behaviour as `outcomeOf` today, branch for branch (no reason → the word, or the kind itself when unknown; `remarked` or unknown kind with a reason → the reason; a reason starting with skipped/paused (case-insensitive, word boundary) → the reason; else `Word: reason`). Look the kind up with `Object.hasOwn`, so `toString` etc. are unknown kinds. `import type { RoutineLogEntryV1 } from '@serene-pub/sdk'`.
3. `core-catalog/components/shared/routine-log/routineLog.ts`: delete `OUTCOME` and `outcomeOf`; `import { routineLogOutcomeWords } from '@serene-pub/core-catalog/routine-log'`; the line's `outcome: routineLogOutcomeWords(e.kind, e.reason)`. Nothing else changes there.
4. `core-catalog/package.json` `exports`: add `"./routine-log"` right after `"./session-runs"`, same shape (`./dist/shared/ui/routine-log/index.d.ts` / `index.js`).
5. `sdk/src/componentImports.ts` `COMPONENT_IMPORTS`: append at the end, after `session-runs`:
   `// 🚧 2026-11-20 (rg-1g, RGN9): the routine log's words, shared with the Runs widget — appended.` then `'@serene-pub/core-catalog/routine-log',`. Update the two pins that list the whole array: `sdk-tests/coreComponentSources.test.ts` (~162, the `kit` list) and `sdk-tests/hostElements.test.ts` (~209), appending the same entry last.
6. `core-catalog/src/shared/ui/session-runs/index.ts`:
   - `import { routineLogOutcomeWords } from '../routine-log/index.js'`.
   - `SessionRunRow` gains `routineKind: NonNullable<SessionRunV1['routineKind']> | null` with a doc comment: set on a routine-log line that is not a run (skipped, paused, a note); such a row reads its kind's word and sentence, never Stopped, carries no `data-outcome` and has no steps; null on a run. Update the `outcome` field's comment: rides on `data-outcome` on a run.
   - `sessionRunRows`: `const kind = r.routineKind ?? null`; `outcomeWords: kind ? routineLogOutcomeWords(kind, r.haltReason) : runOutcomeWords(r.outcome)`; `stoppedAt: kind ? null : runStoppedAtWords(r)`; `routineKind: kind`. Nothing else changes.
7. `core-catalog/components/shared/session-runs/SessionRunsWidget.svelte`: on the `<li data-widget-part="session-runs.entry row">`, `data-outcome={run.routineKind ? undefined : run.outcome}`; wrap the Steps toggle `<button data-widget-part="session-runs.steps-toggle">` in `{#if !run.routineKind}` … `{/if}`. No new part, no new attribute, no other change.
8. `core-catalog/components/shared/messages/SessionMessage.svelte` ~1153–1162: wrap the `messages.message-retry` button (and its comment) in `{#if line.rerunnable !== false}` … `{/if}`. Use exactly `line.rerunnable !== false` (NOT the existing `canRerun`): a row whose host sent no `rerunnable` keeps the button as it was. Comment one line above it: `<!-- Absent unless the viewer may rerun this line (\`rerunnable\`); a line with no verdict keeps it. -->`
9. `core-catalog/components/shared/messages/TurnLine.svelte` ~405–415: keep the `{:else if turnState === "failed" && replyIsLast && reply}` branch as it is and wrap only the `messages.turn-line-retry` button inside it in `{#if conv.line(reply.id).rerunnable !== false}` … `{/if}` (so a viewer who may not rerun sees no button there, and NOT the next-up block). Same one-line comment.
10. Tests (SDK, `node:test` + `assert`, append to existing files with the Edit tool):
    - `sdk-tests/coreSessionRuns.test.ts`, in `describe('the plain half')`: a row with `routineKind: 'paused', outcome: 'halt', haltNodeKey: null, haltReason: 'Paused: nobody has this session open.'` → `outcomeWords` exactly `'Paused: nobody has this session open.'` (once), `stoppedAt` null, `routineKind` `'paused'`; `'skipped'` with `'Skipped: already waiting'` → the sentence once; `'remarked'` with `'Scene keeping ran as one.'` → the sentence; `'remarked'` with no reason → `'Note'`; a plain `halt` run → `routineKind` null and `'Stopped'`. And `routineLogOutcomeWords` directly (import from `@serene-pub/core-catalog/routine-log`): `('ran')` → `'Ran'`, `('failed','timed out')` → `'Failed: timed out'`, `('toString')` → `'toString'`, `('weird','its words')` → `'its words'`.
    - same file, a component test beside the administrator one (reuse `mountRuns` and `run()`): a routine row (`routineKind: 'skipped'`, `outcome: 'halt'`, `haltReason: 'Skipped: already waiting'`) and a plain halted run: the routine row has NO `data-outcome` attribute, its `session-runs.outcome` text is `Skipped: already waiting`, it has no `session-runs.stopped-at` and no `session-runs.steps-toggle`; the plain run keeps `data-outcome="halt"`, `Stopped` and its Steps toggle.
    - `sdk-tests/coreConversationComponent.test.ts`, after `'after a failure the pill says why and the right half is Try again'` (~1796): one test, `{ timeout: 120_000 }`: with a failed reply (`reply: { error: { message: 'connection timed out' }, content: '' }`) and `d: turnDossier({ lines: { 1: line('You'), 2: { ...line('Wren'), controllable: false, rerunnable: false } } })` (a guest's view of the owner's failed reply): the turn line has no `messages.turn-line-retry` and no `messages.turn-line-continue`; mounted with `entry: 'messages'` on the same data, no `messages.message-retry`. Then with `rerunnable: true` (the owner's view): both `messages.turn-line-retry` (turn-line entry) and `messages.message-retry` (messages entry) present. Unmount every view in `finally`. Do not change existing tests.

## Rules (quoted from the supervisor's rules; follow exactly)
- Edit tool only for existing files; Write only for the one new file in step 2. No `cat >>`, no `sed -i`, no heredoc into a repo file.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now").
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." — You do NOT run `sdk:build` or `sdk:test` at all: the supervisor builds and tests once after your work. Never `git checkout/restore/stash/add` in either repo; never `prettier --write`; no npm command at the SDK root; never `kill -9`.
- Other lanes' unstaged work sits in the SDK tree (e.g. `core-catalog/src/registry/genres.ts`, `genres/chat/respond.ts`): do not touch any file not named above.
- It is a session, never a chat. Absent, never disabled. No raw id or raw error to a person.
- Run no npm / npx / vitest / node:test command at all: the supervisor builds and tests. Read the surrounding code carefully instead.

## Files owned (only these)
`sdk/src/widgets.ts` (the one field), `sdk/src/componentImports.ts` (the one entry), `core-catalog/src/shared/ui/routine-log/index.ts` (new), `core-catalog/src/shared/ui/session-runs/index.ts`, `core-catalog/components/shared/routine-log/routineLog.ts`, `core-catalog/components/shared/session-runs/SessionRunsWidget.svelte`, `core-catalog/components/shared/messages/SessionMessage.svelte`, `core-catalog/components/shared/messages/TurnLine.svelte`, `core-catalog/package.json` (the one export), `sdk-tests/coreSessionRuns.test.ts`, `sdk-tests/coreConversationComponent.test.ts`, `sdk-tests/coreComponentSources.test.ts`, `sdk-tests/hostElements.test.ts` (the one list entry each).

## Stop and ask when
Anything above does not fit the code as it stands, a file outside this list must change, or a name not given here seems needed: stop that part and say so in your report.

## Done means
All edits made; report lists each change as file:line, the exact test names added, and anything that did not fit. Return the report as your final message (under 300 words).
