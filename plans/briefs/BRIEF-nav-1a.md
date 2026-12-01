# BRIEF nav-1a — line navigator: the list, the scrubber and the picker dialog — 2026-11-18

Supervisor lane, app only. Read `.claude/guides/multi-agent.md`, `plans/briefs/BRIEF-r4-common.md`, then `plans/PLAN-line-navigator-2026-11-18.md` whole — its final "Cold review corrections" rule over the text above, and define nav-1a: the slimmed read `lorebooks:lineSpans`, `LineList`, `LineDateScrubber`, `LinePickerDialog`, and the swap in `SessionLorebookReading`. Also: STYLE-GUIDE (dialogs and §6.6 long lists, lists, a11y, container queries, copy), NOMENCLATURE §1, §24, §23 and the line / time rows, `docs/lorebook-time.md`, `plans/REPORT-nav-23-2026-11-18.md` (the shared date field built today, `src/lib/client/components/inputs/StoryDateField.svelte`), and for the Tree View and Dialog: `grep -n "^# Tree" AI-TEMP/skeleton-llms-svelte.txt` / `"^# Dialog"`, reading those sections only. The approved mockups (text, not coordinates): `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/line-navigator-mockups.html` (the phone list and mockup A's side panel are this lane; the drawing is not).
Report: `plans/REPORT-nav-1a-2026-11-18.md` (if the Write tool refuses that path, return the full report in your final message).

Rulings (owner): 2026-11-16 "A visual tree that can be navigated will also help. We should have/create a universal, highly polished and beautiful component that we can reuse for tree/time navigation."; 2026-11-18 "Mockups work. Run with it". Programme 2.5: a button + dialog over the lorebook's tree that replaces the Line and Story clock rows. Extend is NOT built (with the owner).

## Goal
In a session's settings and on the start form, a person picks the line their session reads, and its date, from a real tree of the lorebook's lines in a dialog — and everything today's control does still works exactly (corrections §1: Follow, hour and minute, the stepping units, the seeding rule, clearing the year, timeline off, verbs by the form's `readOnly`).

## Files owned
`src/lib/server/sockets/lorebookStoryTime.ts` (the new read only), `src/lib/shared/sockets/types.ts` (its types only; exact-string edits), `src/lib/shared/sockets/interest.ts`, `src/lib/client/sockets/typedSocket.ts`, new `src/lib/server/sockets/lorebookStoryTime.lineSpans.int.test.ts`, new `src/lib/client/lorebooks/navigator/{LineList.svelte,LineDateScrubber.svelte,LinePickerDialog.svelte,linePicker.dom.test.svelte.ts}` and a small pure helper beside them for the tree's shape (lines as a tree by fork, each with its dated points) with its unit test, `src/lib/client/components/sessionForms/SessionLorebookReading.svelte`, `EditSessionForm.svelte` and `StartSessionForm.svelte` ONLY at the mounts of that control and only if its props change, the seven dom tests named in the corrections, `docs/lorebook-time.md`, `STYLE-GUIDE.md` (one entry for the picker), `NOMENCLATURE.md` (rows and §25).

## Out of scope
The drawing and `lineColumns.ts` (nav-1b); horizontal; Extend; the line chip and Book settings (nav-1d); played order; the cast overlay; any migration; the SDK.

## Stop and ask when
Anything today's control does cannot be kept; a second new socket event is needed; a file outside the list must change.

## Done means
The int test (owner, share recipient and administrator read; a stranger and a guest are refused; a session's notes only for the session's owner; a provided lorebook's reader may read; the whole-reply cap; own sessions only; timeline off → no points; the reply carries `lorebookId`); the unit test for the tree helper; `linePicker.dom.test.svelte.ts` (arrow keys, Home / End, the find row with N of M, Enter picks, the slider's arrows and `aria-valuetext`, focus returns to the button, Follow as its own choice, hour and minute kept, the first own clock seeded as today, clearing the year stays "own", timeline off shows the line alone and the button reads **Pick a line**, no verbs when the form is read-only); the seven existing dom tests green (updated only where the control's markup changed, never loosened); `tsc` 0; `NODE_OPTIONS=--max-old-space-size=10240 npm run check` 0 errors. List every new string in the report.
