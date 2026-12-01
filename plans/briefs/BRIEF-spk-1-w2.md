# BRIEF spk-1-w2 — the spoken files reference, recorded BEFORE the change (2026-11-24)

Supervisor: spk-1. Read `plans/briefs/BRIEF-spk-1-design.md` for context (you change no behaviour: you pin today's).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Goal
A new reference test that pins, with a fake speech BACKEND (the real `dispatchSpeech`, the real speak pipeline, the real `attach-audio` commit), what speaking a line does today — so the next worker's change shows up as an exact diff, and so "the service requests per line are unchanged byte for byte" can be proven by comparing two recordings. Record it once against TODAY's code and build, then signal that the baseline exists.

## Files owned (create only these; edit them **with the Edit tool** after creation — never `sed -i`, never a shell redirect or heredoc into a source file, never `prettier --write`)
- `/home/jody/github/serene-pub/src/lib/server/pipelines/speech/spokenFilesReference.int.test.ts` (new)
- `/home/jody/github/serene-pub/src/lib/server/pipelines/speech/fixtures/spokenFilesReference.json` (new; written ONLY by the test itself when `SPK_1_RECORD=1`)
- the signal file `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-baseline-recorded` (create with `touch` when done)
- a copy of the recorded fixture at `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-reference-baseline.json` (`cp`, after recording)

## How (model it on what exists; read these first)
- `src/lib/server/pipelines/registrations/replyEndReference.int.test.ts` — the shape of a reference: a `seen` collector, record-or-compare on an env var (`CPL_F_RECORD`), `expect.soft` per key, statements counted per step, frames captured. Copy its recording mechanics; use `SPK_1_RECORD`.
- `src/lib/server/pipelines/runtime/dispatchSpeech.store.int.test.ts` — the fake BACKEND: `getSpeechAdapter` mocked with an adapter whose `synthesizeSpeech(req)` records `req` and answers a small deterministic WAV; `resolveCapabilityTarget` mocked; `resolveVoice` mocked. In this reference, `resolveVoice` must give the speaker and the narrator DIFFERENT voice ids (e.g. by `cueVoice`), so a two-voice line makes two groups. Find how the service input limit reaches `splitForLimit` (`dispatchSpeech.ts` ~608, `target.limit` from `speech/speechTarget.ts`) and give the fake target a small limit so one case is split.
- `src/lib/server/speech/readAloudRegistration.int.test.ts`, `src/lib/server/speech/onMessageSettled.int.test.ts`, `src/lib/server/pipelines/runtime/attachAudio.int.test.ts` — how a session, a reply line and a Read aloud press (`core:spec/speak-message#read-aloud` through `fireAction`) are set up, and how socket frames are spied (`broadcastToSessionUsers` / `emitToUser`).

## Cases (each its own `it`, each recorded under its own key)
1. **one voice, short line** — a reply whose text is all dialogue in one voice; one Read aloud press.
2. **two voices** — dialogue and narration in one reply (speaker and narrator voices differ); one press.
3. **over the service limit** — one voice, text longer than the fake limit (split into 2+ pieces); one press.
4. **re-speak** — case 1's line pressed twice; the second replaces the first.
5. **regenerate** — a line spoken, then a new alternative recorded for it (the swipe/regenerate path the app uses — find it: `core:outlet/swipe-message` or the regenerate flow), the new alternative spoken, then the first alternative selected again. Record the spoken record and the audio parts visible at each step (do NOT assert what is right: pin what happens).
6. **delete** — a spoken line deleted; record which parts and which files remain.
7. **stored legacy line** — a row written directly the way a pre-list line looks (one `core:audio` part, `metadata.spoken` WITHOUT any list), then a Read aloud press on it.

## What each case records (normalised so the fixture is stable)
- `requests`: every `synthesizeSpeech` request object, in order, exactly (text, voice, format, speed, direction, language, seed — whatever keys arrive).
- `files`: the `files` rows written (in id order, ids replaced by their order index): `mime`, `meta` (minus volatile keys such as runId), `transcript`, `durationMs`, `filename`, and the stored byte length.
- `parts`: the message's parts after the case (type, step, revision, ordinal, and `data` with `assetId` replaced by the file's order index or `"gone"`).
- `spoken`: `metadata.spoken` and `metadata.swipes?.spokenHistory` (with `at` replaced by `"<at>"`, any asset id by its order index).
- `frames`: the socket frames the case caused (event name and a normalised payload subset that shows the message's parts and spoken record), in order.
- `statements`: the statement count per press (as `replyEndReference` measures it).
- `deletedFiles`: which file indexes were deleted from the `files` table during the case.

## Rules you must keep (quoted)
- "Never re-record it or any other reference fixture; only your own new fixture records, and only with `SPK_1_RECORD=1`." — never touch `replyEndReference`'s or any other fixture.
- Two files are NOT ours and must not be touched or run-with-record: `src/lib/server/pipelines/routines/storyLaneReplay.int.test.ts`, `src/lib/server/pipelines/routines/fixtures/storyLaneReplay.json`.
- "Inside `db.transaction(async (tx) => …)` use only `tx`." · "Never add a top-level `await` to `src/lib/server/db/index.ts`; await `dbReady`." · "`socket.off(event)` with no handler removes every listener" (not expected here).
- An int test that opens a DB inside an `it` needs a 60 s timeout under load (`vi.setConfig({ testTimeout: 60_000 })`).
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). It is a session, never a chat. No other product's name in any file.
- The fixture must be deterministic: run the test twice in compare mode after recording; both runs must pass. If a key flickers between runs (timing), normalise it or leave it out and say which.

## Out of scope
Any change to app or SDK source. Fixing anything you notice (write it under Noticed, not done — in particular, if case 5 shows the spoken record not following the alternative, that is a known suspected defect: pin it, say what you saw).

## Commands
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never run `npm run sdk:build` (another worker builds only after your signal file exists).
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not build.)
- Tests only as (from `/home/jody/github/serene-pub`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "SPK_1_RECORD=1 npx vitest run src/lib/server/pipelines/speech/spokenFilesReference.int.test.ts --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-w2-<n>.log 2>&1"`
  (drop `SPK_1_RECORD=1` for compare runs; never `-u`; never pipe vitest into `head`).
- Type check your file: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report only errors in your file).

## Done means
The test records, then passes twice in compare mode; the fixture copied to the scratchpad; the signal file touched LAST.

## Report (your final message)
Files created; test runs with counts; the fixture's per-case summary (requests count, files, parts, statements per press); anything normalised away and why; what case 5 and case 6 showed; Noticed, not done.
