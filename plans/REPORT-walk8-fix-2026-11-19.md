# REPORT walk8-fix — 2026-11-19

Saved by the lead from the worker's hand-back. Brief `plans/briefs/BRIEF-walk8-fix.md`.

1. **Empty Memory field showed and saved the present date.** Cause: the fold passed `start` (the line's present) to the date field, which seeds and writes a date into an empty field. `CastMemory.svelte` no longer passes it for either field; the date field is untouched. Tests: both fields empty with nothing stored; setting one field sends only that key (both directions); server test that saving one value leaves the other's columns null.
2. **A refusal was an error.** Server: `checkedMemory` throws `MemoryRefusal`; `amendments:update` catches it, emits `amendments:update:error` with the asker's `requestId` and the sentence, and returns without throwing; nothing reaches `console.error`. `Layout.svelte` lists `amendments:update:error` under "handled when asked", so a refusal carrying a `requestId` is not toasted; `updateCastAmendment` attaches a `requestId` to Memory saves only (other callers still get the toast). The fold runs `castMemoryRefusal` before sending. Tests on both sides.
3. **"The server did not answer in time."** Cause: `updateCastAmendment` waited for a list reply containing the saved row; a member's base version (*From the beginning*) is never in that list, so a Memory save there applied and then timed out after 15 s. A Memory-only save with no row in the list now settles on the list that carries `laterVersions`. After the answer, a cleared value drops its draft. The Clear that did not persist was not reproduced; judged to be the same timeout.
4. **Raw line id.** The Line box shows main when its line is not in `lines`; an effect resets the line when the list changes. Mounting test.

Files: `client/lorebooks/time/CastMemory.svelte`, `client/lorebooks/cast/castSave.ts`, `client/components/Layout.svelte`, `server/sockets/amendments.ts`, `castMemory.dom.test.svelte.ts`, `amendments.castMemory.int.test.ts`, `docs/lorebook-cast.md`.

Lead's follow-up: removed the unread `presentOf` prop and `CastWorkspace`'s `presentOfLine`; declared `requestId?` on `Sockets.Amendments.Update.Params` and dropped the cast in `castSave.ts`. `tsc` 0.

Tests (worker): `tsc` 0; `npm run check` 0 errors; 211 files, 2716 passed (`scratchpad/walk8-1.log`).

## Open
- The base save's list match is loose: any list with `laterVersions` for the lorebook settles it.
- A refusal shows at the fold's bottom, not under the one field.
- After a line delete the fold reads main even if the host has not refreshed `memory`.
- Browser re-check owed.
