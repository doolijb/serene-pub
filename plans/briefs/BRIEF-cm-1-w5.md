# BRIEF cm-1-w5 — cast Memory: the fold on the cast member, docs and names (part cm-E)

**Edits: exact-string edits with the Edit tool only. No `sed -i`, no `cat >>`, no scripted rewrites, no `prettier --write`.** The supervisor reads every diff.

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You run no `sdk:build` in this brief.)

Both repos are staged: run no git command that changes the index or working tree. Never `git checkout` / `restore`. Another worker (w4) edits the SDK, `pipelines/runtime/bindings.*.ts`, `pipelines/config/panel/ganged.ts` and `docs/pipelines.md` at the same time: never touch those.

App root `/home/jody/github/serene-pub`.

## Background (already built)

The owner ruled (2026-11-14, 2026-11-18) a cast version's **Memory**: two optional values, empty by default (then the character reads exactly as the session does): **Remembers as of** — a line of the lorebook and a story date on it — and **Nothing before** — a story date. They change only what that character reads when it is the speaker of a turn: its lore is read on that line as of that date; events (history days, scene summaries, earlier scenes) before *Nothing before* are left out; what the character lived through in this session stays theirs (CM5); the session's date in the prompt stays the session's (CM3: "the body is in the present"); with the Timeline off, Memory plays no part (stored values kept). Owner 2026-11-14: "Time travel, a mind in a younger body, a time loop and amnesia are these two values." Deleting a line moves Memories on it to the line it forked from (CM4). A pipeline switch **Read as the speaker remembers** (param `speakerMemory`, on by default; 🚧 ★ label provisional) turns it off per pipeline.

Server side (read `git diff` of these first): stored on `character_versions` (`remembersAsOfBranchId` null = main, `remembersAsOfYear/Month/Day`, `nothingBeforeYear/Month/Day`); `src/lib/shared/lorebooks/castMemory.ts` (`CastMemory`, `castMemoryOf`, `castMemoryRefusal`); the save is `amendments:update` (cast branch) with a new optional `memory?: Partial<CastMemory>` param (`src/lib/shared/sockets/types.ts`, `Update.Params`): a key left out stays, `null` clears; refusals come back as sentences (*Nothing before can't be later than Remembers as of.*, *Remembers as of needs a date: a year at least.*, *That line is not a line of this lorebook.*, the calendar's sentence). A Memory may be later than the story's now (foreknowledge).

## Build

### 1. The fold (new `src/lib/client/lorebooks/time/CastMemory.svelte`; `src/lib/client/lorebooks/CastWorkspace.svelte`; `CastWorkspaceFixture.svelte`)

Ruled CM1 (owner 2026-11-18): *"Fold: Memory. Fields: "Remembers as of ‹line, date›" and "Nothing before ‹date›""*. Lane text, verbatim: *"`client/lorebooks/CastWorkspace.svelte` (the version zone ~2508–2606, behind `showsAdvancedControls`), `CastWorkspaceFixture.svelte`; fold **Memory**; **Remembers as of**: the lorebook's lines as today's flat list (the navigator's picker replaces it later) plus `StoryDateField`, starting from the lorebook's present (`bookPresentOf`, `versions.ts` ~1203), never 1-1-1; **Nothing before**: `StoryDateField`; each with **Clear**; one help sentence per field (provisional copy, listed in the report). Read-only on a provided lorebook (`book.readOnly`, `CastWorkspace.svelte` ~254); absent with the timeline off."* And: *"The fold in the cast workspace edits the version shown on the rail. When that version is not the one in force at the lorebook's present, the fold says so in one sentence (provisional copy; list it)."*

- Re-find the version zone (the line numbers drifted; `VersionRail` is used ~2394–2450). The fold sits in the Member tab's version zone, under the version's fields, **only when** `showsAdvancedControls(...)` is true (follow `BookSettings.svelte` ~4, ~159 for how the setting is read) **and** the lorebook keeps a timeline (find how the workspace already knows it — the book time state / `timelineEnabled`; grep). Absent, never disabled, otherwise.
- The fold: a collapsed disclosure titled **Memory** (follow an existing advanced fold's markup in the lorebook client — `sections/EntryAdvancedFields.svelte` or BookSettings' `<details>` — and STYLE-GUIDE's fold rule; do not invent a new fold component).
- **Remembers as of**: a line choice from the lorebook's lines as a flat list (find the flat line list the workspace or book time already holds — `bookTime.branches` / `lineName`; Main first) using the app's existing select control (the `Select` / Listbox the codebase uses — never a native `<select>` if the codebase has its own), then `StoryDateField` (`src/lib/client/components/inputs/StoryDateField.svelte`; its props: `value` bindable, `problem` bindable, `calendar`, `legend`, `require`, `start`, `extraProblem`) with `start` = the lorebook's present (find the client's value for it; never 1-1-1, never a made-up date), then **Clear**.
- **Nothing before**: `StoryDateField` + **Clear**.
- One help sentence under each field with `FieldHelp` (`components/FieldHelp.svelte`). Provisional copy (🚧 ★, list both in the report): Remembers as of — *"When this character speaks, they read the lorebook on this line as of this date."*; Nothing before — *"When this character speaks, events before this date are left out of what they read."*
- The not-in-force sentence (🚧 ★): *"This version is not the one in force at the story's present; its Memory applies when it is."* — shown only when the rail's shown version differs from the one in force at the lorebook's present (find how the rail knows which is in force).
- Save: one **Save** for the fold that sends `amendments:update` with `memory` for the shown version (find how the version zone already saves a cast version through `amendments:update` and reuse its call, ack and error path — an error sentence from the server shows in the field's `extraProblem` or the zone's existing error line; **views never toast**). **Clear** sends `{ remembersAsOf: null }` / `{ nothingBefore: null }` at once (or clears the field for the Save; pick the one the zone's existing pattern matches and say which).
- Read-only on a provided lorebook: values shown, no Save, no Clear.
- If the cast version rows the client holds do not carry the seven Memory columns, add them to the row the server already sends (find the builder: `buildAmendmentsList` in `src/lib/server/sockets/amendments.ts` and/or the cast versions reply; and its type in `shared/sockets/types.ts`) — the smallest change, no new request. Report exactly what you changed there.
- **The owner's "vertical time view"** is the versions rail (`VersionRail`, built 2026-11-14): verify it shows a cast member's versions down the page, and say so in the report. Build nothing for it.

### 2. Docs and names

- `docs/lorebook-cast.md`: a **Memory** section: what the two values do, that both are empty by default, where to find it (advanced controls on, a lorebook that keeps a timeline, the Member tab's version), the four examples the ruling names (time travel: Remembers as of an earlier date on the main line; a mind in a younger body: Remembers as of a later date; a time loop: Remembers as of the loop's start on its line… — write each in one plain sentence as the two values), that it applies only when the character speaks, that the session's date stays the session's, that a line delete moves it, the pipeline switch, Timeline off.
- `docs/lorebook-time.md`: a short paragraph linking to it (Memory reads a line and a date; with the Timeline off it plays no part; deleting a line moves Memories on it).
- `NOMENCLATURE.md`: read §1 and §24 first. Add a **Memory** row in the section that holds the **cast version** row (grep `| **cast version`), in that section's table format: names `Memory` 🚧 · *Remembers as of* · *Nothing before* · columns `character_versions.remembers_as_of_branch_id`, `remembers_as_of_year/_month/_day`, `nothing_before_year/_month/_day` (migration 0174) · `CastMemory` (`shared/lorebooks/castMemory.ts`) · `MemberAsRead.memory` · `sessions/speakerMemory.ts` · read param `speakerMemory` (panel *Read as the speaker remembers*, 🚧 ★) · the delete count fields `memoryCharacters` / `memoryLaterThanFork` / `memoryCharactersMoved`. Its **charter** (P6): **Purpose** — what a character reads when it speaks, as of its own point. **Why** — owner 2026-11-13/14 (quote the ruling above). **Owns** — the two values on a cast version and the speaker's lore read at them. **Does not own** — a list of what the member saw (the **Timeline** tab shows a member's scenes), who the member knows (the **Knows** tab: ties), the session's date (CM3), write dating, the clock. ⚠ R1/R3: *Memory* is the fold's word; in code `cast memory` / `CastMemory`; not *memory* in any other sense. Keep it to the length of comparable 🚧 rows. Then a §25 Change ledger entry, in that section's format: `### Memory: a cast member may read as of its own point — 2026-11-19 (owner rulings 2026-11-14 ★1/★13, 2026-11-18 CM1–CM5; lane cm-1)` with a few lines.

## Rules (quoted)

- STYLE-GUIDE: **Date field** — "Every story date a person types is **`StoryDateField`** … a host never adds a disabled control for the field, and never repeats the field's sentence … The field never clears the host's value by itself." **Field help** — "The one sentence under a field or a settings section is **`FieldHelp`** … What went wrong is **`InlineError`**." Absent, never disabled. Read STYLE-GUIDE's sections on folds/disclosures and buttons (tonal vs filled Save) before you write markup: `grep -n -i "fold\|details\|tonal\|filled" STYLE-GUIDE.md`.
- CLAUDE.md: "Sockets: one domain context per event family … is the only listener, and the only place that toasts; views register listeners for local state and never call `toaster`." · "`socket.off(event)` with no handler removes every listener app-wide; always pass the handler." · "`$state(new Set())` / `new Map()` is not reactive on mutation — use `SvelteSet` / `SvelteMap`." · Browser code: no `crypto.randomUUID`, no `navigator.clipboard`. · "Members never see or touch model plumbing."
- Skeleton: before using or restyling a Skeleton component, `grep -n "^# <Name>" AI-TEMP/skeleton-llms-svelte.txt` and read that section only.
- Comments state the rule, never history (no "no longer", "used to", "previously", "now"). No other product's name. It is a **session**, never a *chat*. Copy: plain words, one sentence.
- Any user-visible text beyond what is given here: stop and ask (★) in your report — the labels **Memory**, **Remembers as of**, **Nothing before**, **Clear**, **Save** are ruled/standard; the three sentences above are provisional and must be listed.

## Files owned

New `src/lib/client/lorebooks/time/CastMemory.svelte` + `src/lib/client/lorebooks/time/castMemory.dom.test.svelte.ts`; `src/lib/client/lorebooks/CastWorkspace.svelte`; `src/lib/client/lorebooks/CastWorkspaceFixture.svelte` (find its path); `docs/lorebook-cast.md`, `docs/lorebook-time.md`, `NOMENCLATURE.md`; only if the client lacks the Memory on its version rows: the version-row builder in `src/lib/server/sockets/amendments.ts` and its type in `src/lib/shared/sockets/types.ts`.

## Tests (Done means)

- New `castMemory.dom.test.svelte.ts` (follow an existing `*.dom.test.svelte.ts` in `client/lorebooks/` for the fixture and socket stub): the fold shows only with advanced controls on and a timeline; absent with either off; the line list and dates prefill from the version; Save sends `amendments:update` with `memory`; Clear clears one value; read-only shows no Save/Clear; the not-in-force sentence shows only when it should; a server refusal shows as a sentence.
- Existing cast workspace DOM tests stay green (grep `CastWorkspace` in `*.dom.test*`).

Run tests only like this, one run at a time, always naming paths (never pipe vitest into `head`); DOM tests are heavy, keep the scope capped:
```
until ! pgrep -f "^node .*vitest" >/dev/null; do sleep 5; done
flock /tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/heavy.lock systemd-run --user --scope -p MemoryMax=10G -p MemorySwapMax=0 --quiet bash -c "npx vitest run --maxWorkers=3 <paths> > plans/cm-1-w5-<n>.log 2>&1"
```
Typecheck: `NODE_OPTIONS=--max-old-space-size=10240 npx tsc --noEmit -p .` and `NODE_OPTIONS=--max-old-space-size=10240 npm run check` (report errors in your files only). `npx prettier --check` each changed file (compare with `git show :<file> | npx prettier --stdin-filepath <file>`).

## Stop and ask when

CLAUDE.md §Decisions applies; a name, label or sentence beyond those given is needed; a file outside Files owned must change; no reusable line list or present value exists on the client.

## Report

Return in your final message (no report file): changed files; the fold as built (where, when shown, labels and the three provisional sentences); Save/Clear behaviour; anything changed server-side; the rail check; docs and NOMENCLATURE rows added; tests with counts and log paths; **Noticed, not done**.
