# BRIEF spk-1-w4 — the page plays a `playlist` on one element; the page reads the session's Read aloud as it applies (2026-11-24)

Supervisor: spk-1. Read `plans/briefs/BRIEF-spk-1-design.md` §4 and the SP2 bullet of §6 first. The SDK is built: the host `audio` element takes the attribute `playlist` (host elements 1.10; the receiver lets it through, judged per token as `src`), its doc reads: "`playlist` — space-separated app media URLs, each judged as `src`; with it the PAGE owns `src`: it plays the files in order on the same element, moving to the next in its own `ended` handler, skipping one that fails to load, and putting the first back after the last. On a playlist element the events' detail adds `playlistIndex` (0-based) and `playlistLength`, and `pause` · `ended` · `timeupdate` · `loadedmetadata` of a move between files are not delivered, so `ended` arrives once, after the last file; `error` carries `{ playlistIndex, playlistLength }` for the file that failed." You build that page side. App root `/home/jody/github/serene-pub`.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

## Files owned (edit **with the Edit tool only** — never `sed -i`, `python`, a shell redirect or heredoc into a source file, never `prettier --write`; Write only for a NEW file. Two earlier workers broke this. Don't.)
- `src/lib/client/components/host/audioPlaylist.ts` (new) — the page's playlist driver
- `src/lib/client/components/host/audioPlaylist.dom.test.ts` (new)
- `src/lib/client/components/host/receiverPolicy.ts` — hook the driver into the existing `MutationObserver`; `summarize` adds the two detail fields
- `src/lib/client/components/host/ComponentMount.svelte` — the `send` in `fnFor` asks the driver whether this event goes to the worker
- `src/lib/client/components/host/receiverPolicy.audio.dom.test.ts`, `receiverPolicy.playing.dom.test.ts` (add cases if they fit better there)
- `src/lib/client/components/sessionPage/sessionPageProjections.ts` — the `readAloud:` line (~1178) only, and its test if one pins it

## What to build

### The driver (`audioPlaylist.ts`)
State per element in a `WeakMap<HTMLAudioElement, { list: string[]; index: number; advancing: boolean; failed?: … }>`. No global singleton beyond that map; no `crypto.randomUUID`, no `navigator.clipboard` (the page runs on plain-http LAN addresses and phones).
- `syncPlaylist(el)`: called when an `audio` lands with `playlist` or its `playlist` changes. Parse the attribute (split on white space; keep only tokens the SDK's rule accepted — the receiver already judged them, so just split). Empty → forget the element (it plays its `src` as any audio). A list different from the one held → index 0, `el.src = list[0]` (the PAGE owns `src` while `playlist` is present). The same list → nothing. Install the element's own `ended` and `error` listeners once.
- **Moving on**: on `ended` of file i < last: schedule (with `setTimeout(…, 0)`, NOT a microtask — a microtask runs between the listeners of one native event, and the worker's listener must see the state as it was) → `advancing = true`, `index = i + 1`, `el.src = list[i+1]`, `el.play()`; a refused play (`play()` throws or its promise rejects) clears `advancing` and dispatches a `pause` event on the element, as `syncPlaying` does for a refused play. On `ended` of the LAST file: schedule → `index = 0`, `el.src = list[0]` with no play (a later play starts the line over).
- **A file that fails** (`error` while `playlist` is held): schedule → if a later file exists, move to it (`el.src = next`, and `play()` when the line was playing — i.e. `advancing` was true or the element was not paused before the error); if the failed file was the last and the line was playing, dispatch one `ended` on the element (so a listener waiting for the line to end is not stuck), then put the first file back as above.
- `playlistForwards(el, type): boolean` — what the worker hears. On a playlist element: `pause` and `ended` while `el.ended` is true and `index < last` → false (the end of a middle file); while `advancing`: everything except `play` and `error` → false; `play` → true and clears `advancing`. Everything else → true. A non-playlist element → always true (identical to today).
- `playlistDetail(el): { playlistIndex: number; playlistLength: number } | null`.

### Hooking it in (`receiverPolicy.ts`, `ComponentMount.svelte`)
- The observer's `attributeFilter` gains `"playlist"`; an attribute record for `playlist` on an `HTMLAudioElement` → `syncPlaylist`. For added nodes: every `audio[playlist]` (the node itself or inside it) → `syncPlaylist` BEFORE the existing `audio[playing]` → `syncPlaying(a, true)` (so a line landing with `playing` plays its first file).
- `summarize`: for an `HTMLAudioElement` with playlist state and a type in `AUDIO_EVENTS`, the detail is today's `{ currentTime, duration, paused }` plus `playlistDetail(el)`; for `error` on a playlist element the detail is `playlistDetail(el)` (the index of the file that failed — the state is not moved yet because the move is scheduled). A non-playlist element: byte-identical to today.
- `ComponentMount.svelte` `send`: `if (e?.target instanceof HTMLAudioElement && !playlistForwards(e.target, event)) return` before posting (the trailing `timeupdate` send passes its kept event; a kept event whose time has passed is judged by the element's state at send time — acceptable; say so).
- Do not touch `oneSoundAtATime.ts`: its document-wide `play` listener pausing other players stays exactly as it is (the page's own `play()` for the next file is a `play` like any other).

### SP2 (`sessionPageProjections.ts`)
`readAloud:` becomes the server's stamp when present — `(session as { speech?: { readAloud?: unknown } }).speech?.readAloud` when it is `off` · `make` · `play` — else today's `readSpeechSessionSettings(genreFields).readAloud`. Rewrite the comment above it to state the rule (the stamp is the session's Read aloud as it applies: its own value, else its preset's, else its genre's, and `off` where the read-aloud registration is absent; refreshed with every session push). Each person's own playback setting (`spokenPlayback`) is unchanged.

## Tests (`audioPlaylist.dom.test.ts`, happy-dom)
happy-dom's media element does not load or play: drive it with a fake — stub `play` / `pause` on the instance, define `ended` / `paused` / `currentTime` / `duration` with `Object.defineProperty`, and dispatch `ended` / `error` / `play` yourself; advance the scheduled moves with fake timers or `await new Promise(r => setTimeout(r, 0))`. **Assert on primitives only** (strings, numbers, booleans, arrays of them) — a failing assert that prints a happy-dom element has OOM-killed the editor. Cover: order (src goes list[0] → list[1] → list[2]); the moves call `play()`; a middle file's `pause`/`ended` are not forwarded and the last file's `ended` is, once; `summarize` carries `playlistIndex`/`playlistLength`; pause and resume mid-sequence stay on the same file (a `pause` by the person in the middle of file 2 IS forwarded); a failing middle file is skipped and its `error` detail names it; a failing last file during play forwards one `ended`; after the end the first file is back and nothing plays; a refused `play()` on a move forwards a `pause`; an element without `playlist` behaves exactly as today (src untouched, every event forwarded). Plus the projection's `readAloud` (stamp wins; no stamp → stored field).

## Rules you must keep (quoted)
- "Browser code runs on plain-http LAN addresses and phones: no `crypto.randomUUID`, no `navigator.clipboard`."
- "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." (Same spirit for DOM listeners: install the driver's listeners once per element; never remove listeners you did not add.)
- "Sockets: … views register listeners for local state and never call `toaster`." Views never toast.
- "Comments state the rule, never history (no "no longer", "used to", "previously", "now")." No other product's name in any file. A session, never a chat.
- One sound at a time (owner requirement 2026-10-29) stays as it is; do not widen `oneSoundAtATime`.

## Out of scope
SDK files; server files; pre-loading the next file with a second element (ruled out: one element plays the list); a position across the whole line; progressive (growing) lists beyond "a changed list starts at file 1".

## Commands
- Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.
- Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.
- Never `git checkout` / `restore` / `add`. Never `npm run sdk:build`.
- Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do not build.)
- Tests only as (from `/home/jody/github/serene-pub`):
  `flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run <paths> --maxWorkers=3 > /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/spk-1-w4-<n>.log 2>&1"` — never `-u`, never pipe vitest into `head`.
- At the end run: your new test, every `src/lib/client/components/host/*.dom.test.ts` touching audio (`receiverPolicy*.dom.test.ts`, `oneSoundAtATime.dom.test.ts`, `componentMount.dom.test.ts`), `src/lib/client/components/sessionPage/speakHeadingIcons.dom.test.ts`, the projection's tests, and `src/lib/shared/conformance/commentHistory.test.ts`.
- Type check: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .`; `npm run check` is the supervisor's (it covers `ComponentMount.svelte`) — but if `tsc` is clean, also run `npx svelte-check --workspace . --threshold error 2>&1 | grep -A3 ComponentMount` is NOT needed; just report.

## Report (your final message)
Changed files with one line each; the driver's rules as built (file:line); tests run with counts; deviations; Noticed, not done (every constraint you saw for a later persistent audio connection or background music).
