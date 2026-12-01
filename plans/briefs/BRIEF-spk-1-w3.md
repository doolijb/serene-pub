# BRIEF spk-1-w3 — server half: one file per voice group, the list attached in one transaction, the swipe defect, SP2's stamp (2026-11-24)

Supervisor: spk-1. Read `plans/briefs/BRIEF-spk-1-design.md` whole first (sections 1–3 and 6 are yours). The SDK side is built (`npm run sdk:build` done): `SpokenMeta.assetIds?`, `CueSpan.assetIndex?`, `attach-audio@1` in-port `media: S.mediaList`, `speak@1` out-port `media: S.mediaList`, `SessionDossierV1.speech.readAloud?` exist in `@serene-pub/sdk` / `@serene-pub/contracts`; the core spec `core:spec/speak-message` wires `media: $.speak.media` beside `audio` and `meta`. App root: `/home/jody/github/serene-pub`; paths below are under `src/lib/server/` unless marked.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Files owned (edit **with the Edit tool only** — never `sed -i`, `python`, a shell redirect or heredoc into a source file, never `prettier --write`; Write only for a NEW test file. The last two lanes each had a worker break this; the previous worker of this lane did too. Don't.)
- `pipelines/speech/audio.ts`, `pipelines/speech/audio.test.ts`
- `pipelines/runtime/dispatchSpeech.ts` and its tests `pipelines/runtime/dispatchSpeech.store.int.test.ts`, `dispatchSpeech.loadouts.int.test.ts`, `dispatchSpeech.members.int.test.ts` (change an assertion only where the one-file assumption is the thing changed; list each)
- `pipelines/runtime/bindings.providers.ts` (the `core:oracle/speak@1` binding only), `pipelines/runtime/bindings.outlets.ts` (the `core:outlet/attach-audio@1` binding only)
- `pipelines/runtime/host.ts` — the `core:outlet/attach-image` / `attach-audio` case (~6566–6760) and the swipe outlet's metadata write (~6150–6235) only
- `pipelines/runtime/host.helpers.ts` — `replaceSpokenAudio` (~693–763) and a new post-commit helper beside it
- `pipelines/runtime/attachAudio.int.test.ts` (add cases; keep the existing ones passing or change them only where the one-file assumption is the thing changed)
- `pipelines/registrations/readAloudRegistration.ts`, `speech/onMessageSettled.ts` (`worthSpeaking` only)
- `sockets/sessions.shared.ts` (the `speech:` stamp in `getSessionFromDB` only)
- new tests: `speech/readAloudStamp.int.test.ts`, `pipelines/runtime/swipeSpoken.int.test.ts` (or cases in `attachAudio.int.test.ts` — your choice, say which), `media/spokenRetention` / cull cases with several files per line (find the existing spoken retention / cull tests; add cases there)
- `pipelines/speech/spokenFilesReference.int.test.ts` and its fixture — re-record ONLY with `SPK_1_RECORD=1`, only after your change, and only to show the diff (see Tests)

## What to build

### A. One file per voice/inflection group (`dispatchSpeech.ts`, `audio.ts`)
- **Everything up to and including the call loop stays byte-identical** — grouping, the `format` asked for (`formatOf`), the request objects, the order of calls. The reference proves it (Tests).
- After the calls, per group in order: one piece → that piece is the file; several pieces → `joinAudio(pieces, zeros)` is the file (resampling note as today); several pieces that `joinAudio` cannot join → each piece is its own file, in order.
- **The pause**: every group's LAST file except the last group's gets `gapMs` (clamped as today, default 200) of trailing silence when it is WAV — a new pure helper in `audio.ts`, e.g. `withTrailingSilence(bytes: Buffer, ms: number): { bytes: Buffer; durationMs: number } | null` (null for non-WAV; sample-exact zeros in the file's own format; tests in `audio.test.ts`). A file that cannot take it (not WAV) gets none, and the run log notes it once: `the pause between parts was not added: the model returns <mime>` (★ admin-facing note, the supervisor's wording).
- The two old notes go: "…which cannot be joined; only the first part is kept" and "the audio of the later parts could not be joined and was not kept". A format that cannot be joined notes instead: `the model returns <formats>, which cannot be joined; each part is kept as its own file`.
- **Store** all files with `storeGeneratedMedia` (same meta `{ spoken: true }`, same owner, run and step). It may skip an empty file or dedupe identical bytes: keep the file list and the cue map aligned to what was actually stored (drop a skipped file and its spans; an identical file may appear twice in the list).
- **Transcript** per file: the group's text (a piece file: the piece's text). One artifact per file created.
- **Cue map**: each group's cues share the group's span inside ITS file: `{ cue, startMs: 0, endMs: <the group's speech duration, before any trailing silence>, assetIndex: <file index> }` — write `assetIndex` only when it is not 0. A group spread over several piece files: its cues get no span. A file whose duration is unknown: no span. `source` is `concatenated` when any span exists, else `none`. **A one-file line's cue map and `SpokenMeta` must equal today's exactly** (the reference's case 1).
- `SpeakResult` gains `media: MediaRef[]` (every stored file in order); `audio` = `media[0] ?? null`. `emptySpeakResult` gives `media: []`. `SpeakPlan.joined`: keep the type's values, set it to describe the in-group joins (`single` when every file is one piece, `concatenated` when a WAV group was joined, `mp3` when an MP3 group was byte-joined); stop writing `first-only`. Add `files: number` to `SpeakPlan` (the receipt's count of files). Update the file's header comment (the flow says "joinAudio … one audio file out").
- The `streaming` param stays accepted and off.

### B. The speak binding (`bindings.providers.ts`)
`ok({ main: result.audio, audio: result.audio, media: <result.media, or [result.audio] when the result has no media list>, cueMap, spokenAs, meta })`; `none()` publishes `media: null`. The fallback matters: `replyEndReference` mocks `dispatchSpeech` with a result that has no `media`.

### C. The attach outlet (`host.ts`, `host.helpers.ts`, `bindings.outlets.ts`)
- Binding: read port `media` too (`{ ports: ["target", "audio", "media", "meta"], params: ["replace"] }`).
- The take: a non-empty `p.media` array (entries with a string `uuid`) is the take in order; else `p.audio` as a one-file take (today's checks and messages). Nothing to attach → `written: false` as today. The legacy base64 path stays single and unchanged.
- Resolve with `mediaParts(...)`; check it keeps the refs' ORDER and gives one part per ref even when a uuid repeats (fix in the call site if not; `mediaParts` itself is shared — if it must change, stop and ask).
- **One transaction** (`db.transaction(async (tx) => …)`, and inside it ONLY `tx`, cast as the file's other cases do): `replaceSpokenAudio(tx, target, keep)` with `keep` = the new take's asset ids; `appendParts(tx, …)` with every part; when `meta` or a swap: the metadata write through `legacyMessage(tx, …)` / `updateLegacy(tx, …)` with `nextSpokenMetadata(current.metadata, spokenMeta ? { ...spokenMeta, assetIds } : null)`, `assetIds` = the attached parts' `data.assetId` in order. `getMessage`/`appendParts`/`updateLegacy` must run on `tx` (check they pass their `db` down; if one reaches the outer `db` internally, stop and ask).
- `replaceSpokenAudio` no longer deletes files: it deletes the doomed PARTS (in the transaction) and returns `{ swapped: number; orphans: number[] }` (the spoken file ids those parts showed, minus `keep`). A new helper beside it, e.g. `deleteOrphanedSpokenFiles(db, ids)`, runs AFTER commit: for each id, delete it only when no `core:audio` part still names it (today's `still` check) — through `deleteSpokenFiles`. Keep the doc comment's rules (a voice note is never touched; the new files are never deleted).
- After commit: `record(...)` per attached file and once for the message; ONE `announceWithParts(messageId)`. Return `{ id: messageId, messageId, assetId: <first>, sessionId }`.

### D. The swipe defect (`host.ts`, swipe outlet) — failing test FIRST
The reference's case 5 already shows it (`plans/briefs/BRIEF-spk-1-design.md` §6; fixture `pipelines/speech/fixtures/spokenFilesReference.json` key for the regenerate case): selecting an earlier alternative leaves `metadata.spoken` as the other alternative's. Write the failing test to THIS description (a never-spoken alternative must show no spoken record; swiping back must show its own record), run it, see it fail, then fix: on every swipe, file the current `metadata.spoken` without `pending` into `swipes.spokenHistory[previous index]` (pad the array to `history.length` with null), then set `metadata.spoken` to `spokenHistory[new index] ?? null`, keeping a live `pending` marker on the line (`{ ...(restored ?? {}), pending }` when one was there; `spoken: { pending }` when nothing is restored). A row with no `spokenHistory` heals on its first swipe: no boot pass.

### E. SP2 — a preset's Play auto-plays (`readAloudRegistration.ts`, `onMessageSettled.ts`, `sessions.shared.ts`)
- New exported helper in `pipelines/registrations/readAloudRegistration.ts`: `sessionReadAloudMode(db, sessionId): Promise<ReadAloudMode>` — `sessionSpeechSettings(db, sessionId)`; `off` → `"off"` (return before any registrations read); then `effectiveRegistrations(db, sessionId)`; `!readAloudOnSettleIn(resolved?.effective ?? [])` → `"off"`; else the settings' mode. It must make exactly the reads `worthSpeaking` makes today, in the same order.
- `worthSpeaking` uses it (`if ((await sessionReadAloudMode(db, p.sessionId)) === "off") return false`, then the row read as today). Same statements, same order.
- `getSessionFromDB`'s `speech:` stamp: `{ ...(await speechAvailability(db)), readAloud: await sessionReadAloudMode(db, sessionId) }`. Measure what it costs per `sessions:get` (statements) and report it.
- Test `speech/readAloudStamp.int.test.ts`: a Story session storing no Read aloud under a preset whose value is Play → the stamp says `play`; the session's own stored `make` wins over the preset; a preset that drops `read-aloud-on-settle` → `off`; and `worthSpeaking`'s behaviour unchanged (an existing test may already cover it — name it).

## Rules you must keep (quoted)
- "Inside `db.transaction(async (tx) => …)` use only `tx` — the outer `db` deadlocks PGlite silently; `db/transactionGuard.ts` throws in dev/test." The database engine is PGlite 0.5.15: a transaction that swallowed a failed statement rejects at commit.
- "0.6 is in users' hands. A change to stored data or ids ships with a forward migration or boot pass and a test that a second boot changes nothing." — this design needs NO migration and NO boot pass: a stored one-file line (no `assetIds`) must keep playing and re-speaking exactly as today (the reference's case 7). If you find you need either, stop and ask.
- "Migrations are generated (`db:generate`)" — none expected; if one seems needed, stop and ask.
- "Comments state the rule, never history (ratchet `src/lib/shared/conformance/commentHistory.test.ts`: no "no longer", "used to", "previously", "now")." · No other product's name in any file. · It is a session, never a chat. · Views never toast (no client code here).
- TTS shaping is universal and deterministic: "same line, same requests, byte for byte".
- Members never see model plumbing: the new receipt notes go to the run log (admin), never a person-facing sentence.

## Out of scope (write under Noticed, never build)
Progressive attach; streaming; the client and the page; SDK files; NOMENCLATURE / docs (the supervisor); a deleted line's orphaned spoken file (the reference's case 6 shows it is left today — note only); `attachments/history.ts` feeding every audio part into history attachments (noted only).

## Commands
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never `git checkout` / `restore` / `add`. Never run `npm run sdk:build` (the supervisor builds).
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not build.)
- Tests only as (from `/home/jody/github/serene-pub`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-w3-<n>.log 2>&1"` — never `-u`, never pipe vitest into `head`.
- The reference: first run it in COMPARE mode after your change and save that log (it shows the full diff against the baseline); then record with `SPK_1_RECORD=1 npx vitest run src/lib/server/pipelines/speech/spokenFilesReference.int.test.ts …`; then `diff` the new fixture against `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-reference-baseline.json` into `…/scratchpad/spk-1-reference-diff.txt`. Every `requests` entry must be identical; explain every other difference in your report. Then two compare runs green.
- NEVER record or run with a record flag: `replyEndReference` (`CPL_F_RECORD`), `storyLaneReplay`, or any other fixture.
- Type check: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` (report errors in files you touched).
- Tests to run at the end: every file you touched or added, plus `src/lib/server/speech/onMessageSettled.int.test.ts`, `src/lib/server/speech/readAloudRegistration.int.test.ts`, `src/lib/server/sockets/mediaSpoken.int.test.ts`, `src/lib/server/media/generatedMedia.int.test.ts`, `src/lib/server/pipelines/boot/registryHashes.test.ts`, `src/lib/server/pipelines/boot/specHashes.test.ts`, `src/lib/server/pipelines/boot/bindingCompat.test.ts`, `src/lib/shared/conformance/wiring.test.ts`, `src/lib/shared/conformance/commentHistory.test.ts`. `registryHashes` / `specHashes` will move for `attach-audio@1`, `speak@1` and the speak spec: update those lines deliberately (that file's own rule: "Update the line in the same commit as the edit") and list each.

## Report (your final message)
Changed files with one line each (file:line for each design item A–E); tests run with counts; the reference diff summary (requests identical? files / parts / spoken / frames / statements per case before → after); the swipe test's failing run then passing run; the `sessions:get` statement cost; every sentence or note added; deviations; Noticed, not done.
