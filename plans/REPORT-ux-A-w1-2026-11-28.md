# REPORT ux-A-w1 — 2026-11-28

Status line (relayed-question rule): done; all briefed tests pass.

## Changed files
- `src/lib/server/utils/generationStatus.ts`
  - Constants and `isUnreachableError` (new): ~lines 46-105. `UNREACHABLE_SENTENCE`, `UNREACHABLE_MEMBER_MESSAGE`, `UNREACHABLE_ADMIN_MESSAGE` exported; `UNREACHABLE_CODES`, `UNREACHABLE_TEXT` private.
  - `friendlyErrorFromUnknown` return gains `unreachable?: true` (final return only; failed-query and quoted-query branches unchanged).
  - `persistGenerationErrorRow`: `unreachable = !composed && raw.unreachable === true` → no `connection`, no `code`, message = member text, `plainMessage` = admin text. Doc comment extended with the rule. `ComposedError` and every other error: path unchanged.
- `src/lib/client/admin/sections/overview/Page.svelte` ~119-122 (`failing`) and 127-160 (Models card lines + comment). Reads `m.syncErrors ?? []`, filters `capabilities.length > 0`.
- `src/lib/server/sockets/connections.ts` `connections:update`, just after `delete (updateData as any).model`: `modelsSyncedAt = null` when payload `type` or `baseUrl` differs from `stored`. Computed before the write; the payload's own copy is still stripped.
- `docs/troubleshooting.md` (new line after the "No model is set for Reply" line), `docs/sessions.md` line 340.
- New tests: `src/lib/server/utils/generationStatus.unreachable.int.test.ts`, `src/lib/client/admin/sections/overview/overviewModelsCard.dom.test.svelte.ts`, `src/lib/server/sockets/connections.addressResync.int.test.ts`.

## Sentences a person reads (★)
- ★ Member row message: "Could not reach the model. It may not be running. Let whoever runs this pub know."
- ★ Administrator row message / notification: "Could not reach the model. It may not be running. Check its connection in Admin › Connections."
- ★ Models card line: "{name} is not answering" (links `/admin/connections/{id}#models`).
- ★ Docs: the troubleshooting bullet and the sessions.md "It fails" bullet, verbatim from the brief.

## Tests (real counts)
- Run 1 (new three files): 3 files, 12 tests passed. Log `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/ux-A-w1-1.log`.
- Run 2 (the 8 existing files in the brief): 8 files, 83 tests passed. Log `.../scratchpad/ux-A-w1-2.log`.
- (f) The reply-failed notification is covered in my own file: it mocks `userPush` and reads the `notifications` row's `vars.error` for an admin presser (admin text) and a member presser (member text). Passed.
- Run 1 happened before I applied prettier's formatting to the new int test file (whitespace only); not re-run.

## Prettier
- New dom test, new addressResync test, `Page.svelte`: clean. New unreachable test: formatted by copying prettier's stdout over the file (no `--write`), now clean.
- `generationStatus.ts`, `connections.ts`, `docs/troubleshooting.md`, `docs/sessions.md` fail `--check`, and also fail it at `HEAD` (checked via `git show HEAD:file | prettier --stdin-filepath`); not reformatted, to keep the diff to the task.

## Assumptions
- Rule 3 of A.1 also holds when the cause chain has an unreachable code AND an outer other code: unreachable wins (tested).
- The four-level walk counts the error itself as level 1 (a code on the 5th error is not seen; tested).
- C compares the payload to `stored` by strict inequality, as the existing `changed()` helper does; a payload that re-sends the same `baseUrl` leaves the stamp.
- Doc comment above `OPAQUE_GENERATION_SENTENCE` contains "It used to say…" (pre-existing history wording); I did not touch it (not a comment I changed).

## E. Sweep: how error text reaches a session message row or body
Single funnel for the row's `error` column: `persistGenerationErrorRow` (generationStatus.ts:222). Its callers:
- `runReply.ts:384` (`refuse`): the surface's own sentence, `forPeople(ComposedError)`. Everyone reads it. Not raw.
- `runReply.ts:713`: receipt people-sentence if present, else the plain reply sentence path. Everyone; not raw (receipt's other reasons stay on the run record).
- `runReply.ts:791`: a `ComposedError` as raised, else the plain sentence (foreign message kept in the server log). Not raw to everyone; a composed unmarked error's words reach administrators only via `connection.detail`.
- `liveRow.ts:491-519` (`failedWith`, hook backstop): `lastError`, the thrown object, else plain sentence. Same funnel, same rules. Raw service text (e.g. `fetch failed`) goes only to `connection.detail` (administrators), except the new unreachable case, where it goes nowhere on the row.
- `runHandler.ts` (~100-115 is the socket handler's catch, not a message row): answers the asker with `GENERIC_FALLBACK` (+ administrator suggestion for non-admins); no raw text. The row-failing site at `runHandler`-adjacent pipelines code (the `end.kind === "err"` block in the pipeline host, near lines 785-797 of the quoted excerpt) is the funnel above.
- `sessions/derelictReplies.ts:54` and `attic/etl/sessions.ts:232`: the fixed `DERELICT_REPLY_SENTENCE`; constant, everyone, not raw. The attic also copies `m.error` verbatim from 0.5.3 rows (old rows keep what they showed; raw by origin).
- `utils/activityStore.ts` (~40-75): activity cards, not message rows. `ComposedError` words (query text stripped) shown as written; any other error is the opaque sentence with its text in `connection.detail` (administrators). Not raw to members.
- Grep for other `error:` writes to `sessionMessages`: none besides the above (`messages/store.ts:809` and `speech/onMessageSettled.ts:213` copy/read the column, they do not compose text).
- `content`: no site found that writes an error's text into `content`; not exhaustively audited beyond the grep of `sessionMessages` writers named above.
- Remaining raw text for administrators only: `connection.detail` on any non-composed failure other than the new unreachable class (e.g. a reset, a 500 body). Intended by the DG3 ruling.

## Noticed, not done
- The SDK's failed-message and composer-bar components still must render the new sentences (supervisor queues those).
- Old failed rows keep "Generation failed — the service reported an error." (no rewrite, by ruling).
- Four files above were already not prettier-clean at HEAD.
