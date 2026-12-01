# spk-1 design note — a line's spoken audio as an ordered list of files (supervisor, 2026-11-24)

Input to the spk-1 worker briefs. Owner go 2026-11-24 ("Make your best guesses for the rest and go"); every name, sentence and default below is the supervisor's guess and is listed ★ in the lane report.

## 1. The stored shape — no column, no migration

- A spoken line is **several `core:audio` parts** on the message, at the step and active revision the attach lands on, in `ordinal` order (one part per file; `appendParts` assigns consecutive ordinals). No new part type, no column.
- **The take is named in the data**: `SpokenMeta` gains `assetIds?: readonly number[]` (★ published, additive) — the line's spoken files in play order, `files.id`, the same number each part carries as `data.assetId`. Written by the **outlet** at commit (it knows what it attached), never trusted from a model. A record without `assetIds` (every line spoken before this lane) reads as today: the newest `core:audio` part. A person's voice note (a `core:audio` part whose file is not spoken media) is never in the list.
- **The cue map**: `CueSpan` gains `assetIndex?: number` (★ published, additive) — which entry of `assetIds` the span sits in; `startMs`/`endMs` are inside that file. Absent reads as 0, so old single-file records read unchanged. Written only when not 0 (a one-file line's cue map is byte-identical to today's).
- **One take, atomically**: the whole list lands in ONE `attach-audio@1` call, in ONE `db.transaction` (replace earlier spoken parts → append the new parts → write `metadata.spoken`), one announce after commit. The earlier files are deleted AFTER commit (disk deletes cannot roll back), each only when no part still shows it. A half-written set is never visible: nothing is announced before commit.
- **0.6 data**: a stored one-file line has no `assetIds` and plays exactly as today; nothing is rewritten, so no boot pass and no "second boot" risk. The reference adds a "stored legacy line" case anyway.

## 2. The contract (additive, no `@2`)

- `core:outlet/attach-audio@1` in-ports gain **`media: S.mediaList`** (★; the name and shape the image outlets and `generate-image@1` already use for "an ordered list of media references"). Non-empty `media` is the take, in order; otherwise `audio` alone is a one-file take (every spec written before this keeps working). `replace: true` replaces the line's earlier spoken files by the WHOLE new list.
- `core:oracle/speak@1` out-ports gain **`media: S.mediaList`** (★): every file of the line, in play order. `main` / `audio` stay `S.audio` and carry the FIRST file (documented: wire `media` to keep every file). ★ risk: a third-party spec wired `speak.audio → attach.audio` keeps only the first file of a multi-group line; no shipped spec does (grepped).
- Requests stay byte-for-byte: grouping, templates, voices, the `format` asked for (`wav` when the line takes more than one call and the model lists it) are untouched. Only what happens to the answers moves.

## 3. What the core spec does (★ default)

- `core:spec/speak-message` wires `media: $.speak.media` (and keeps `audio`).
- The host's speak effect saves **one file per voice/inflection group**, in order. A group's pieces (the service-limit split) are joined inside the group's file as today (no gap inside a group). The published `gapMs` ("Pause between parts (ms)") is **baked into each group's WAV as trailing silence**, every group but the last, so it keeps its meaning and stays deterministic. A group whose format cannot carry silence (MP3 byte-join, or a single non-WAV answer) gets none, and the receipt notes it once.
- A group whose pieces cannot be joined becomes **one file per piece**, in order. The "only the first group is kept" loss goes.
- No new param: a pipeline that wants one joined file is not served by a new switch (nothing for later); the old join code stays as the in-group join.
- Costs per line (one voice, short): unchanged files/rows (1 file, 1 part); a transaction around the attach (+BEGIN/COMMIT) and the post-commit orphan check. N groups: N files, N variants, N transcript updates, N parts in one insert; disk = the same audio plus (N−1)×`gapMs` of silence. Retention and cull already work per spoken FILE (`files.meta.spoken`), so N files per line are swept like one; the **Spoken lines · N files** row counts files.

## 4. The player (SP1 = the browser's own player, with "2 of 3")

- **One page-owned element plays the list.** The host `audio` element gains the attribute **`playlist`** (★ published; host elements 1.9 → 1.10): space-separated app media URLs, each judged like `src`. With `playlist`, the PAGE owns `src`: it sets the first file on landing, and in its own `ended` handler moves the SAME element to the next file and calls `play()` (phones allow a play on an element already started by a gesture or by `autoplay`; a fresh element would be refused). After the last file it puts the first file back without playing, so a later play starts the line over. A file that fails to load is skipped to the next.
- **What the worker hears**: the existing `{ currentTime, duration, paused }` gain `playlistIndex` and `playlistLength` (★, additive) on a playlist element. Between files the page forwards nothing (no `pause`/`ended`/`timeupdate`/`loadedmetadata` of the move), so `ended` arrives ONCE, after the last file, and the conversation's one-playing-line state and the Dialogue box's `autoRead` see one line playing start to end. `error` on a playlist element carries `{ playlistIndex, playlistLength }`.
- **Single-file lines keep `src`** (no `playlist`): byte-identical markup and behaviour for every line spoken before this lane and every one-file line.
- **The spoken line** (`SpokenLine.svelte`): one player per line, keyed by the first part of the take; beside it a small **"2 of 3"** (`messages.spoken-count`; screen reader: "Part 2 of 3") when the line has several files; the clock and caption follow the file playing (the caption reads only spans of that `assetIndex`). A skipped file says once, in muted text, "A part of this line could not be played." (`messages.spoken-skipped`); every file failing reads *Not spoken yet* as today. "Position across the whole line" is withdrawn.
- **The ⋮ › Speech player** plays the same list the same way, with the same count.
- **Auto-play**: the existing rule (newest line, fresh, spoken since this page opened, played once) is decided once per LINE (keyed by the take's first part); once started, the page plays every file. A newer line arriving mid-play: unchanged (the newer line's own autoplay starts; one sound at a time pauses the older one).
- **Progressive attach**: not built; the take lands all at once at the end of the run, as today. It would need an attach per file with `replace` only on the first, a take marker, and the page accepting a growing `playlist` on a live element.
- **Readers that change**: the strip filter (`SessionMessage.svelte`) removes every file of the take, not only the newest audio part; `speechForMenu` carries the list; the Dialogue box's `hasAudio` reads the take; the document view's file chips list every active file of a line (spoken files included, one chip per file) — unchanged, reported.

## 5. No blockers for persistent audio (constraints written down, nothing widened)

`oneSoundAtATime` pauses every `audio`/`video` in the document (background music would be paused by a spoken line); `speechNow` tracks one message line and one player (`line` · `menu`); the `audio` element's `src`/`playlist` are finite app media files (no stream URL); `autoplay`/`playing` are core's alone; spoken audio reaches the page only as a re-broadcast of the message row. None is widened here. `playlist` is a list of finite files on one element: it does not stand in the way of a later persistent source type.

## 6. Defects

- **Swipe (confirmed by a failing test first)**: the swipe outlet restores `reasoning` and `sprite` but not `spoken`. Fix in the same outlet: on every swipe, file the current `metadata.spoken` (without `pending`) under the alternative being left (`swipes.spokenHistory[previous]`), then restore `spokenHistory[new] ?? null`; a live `pending` marker stays on the line. Self-heals rows written before `spokenHistory` existed; no boot pass.
- **SP2 = a preset's Play auto-plays.** One helper decides a session's Read aloud as it applies — the cascade (session > preset > genre) and `off` where the read-aloud registration is absent — and both `worthSpeaking` and the session payload use it (same statements, same order in `worthSpeaking`). The session payload's `speech` stamp gains `readAloud` (★ `SessionDossierV1.speech.readAloud`, additive); the page reads it, falling back to the stored field. Each person's own playback setting still decides for them.
