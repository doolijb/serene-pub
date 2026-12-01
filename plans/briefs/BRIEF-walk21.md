# BRIEF walk 21 — browser walk of checkpoint 12's build — 2026-11-21

Read-only on the repository: you edit NO file under `src`, `docs`, `drizzle`, the SDK or the plugin repos, run no build, no tests, no git command that changes anything. You drive a browser against an isolated instance of the build that already exists (`build/index.js`, built from checkpoint 12) and report what you see. Return the full report in your final message (you cannot write report files).

## Instance (exactly this; nothing else)
- Scratch: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk21/` (create it; data in `walk21/data`).
- Start from the app root, in the background: `AUTO_OPEN_CLIENT=false SERENE_PUB_DATA_DIR=<scratch>/data PORT=5221 HOST=127.0.0.1 ORIGIN=http://localhost:5221 node build/index.js > <scratch>/server.log 2>&1`. Wait for it to answer on `http://localhost:5221`.
- **Never** touch the process on port 3000 (the owner's installed app, `/home/jody/Serene Pub/…`) or any browser tab you did not open. Open your own tab; close it at the end.
- Stop with SIGTERM only (`kill <pid>`; never `-9`), wait until the process is gone, then delete `<scratch>/data`. Do this even if the walk fails. Another lane is waiting for this server to exit: finish within the walk, do not leave it up.
- No model is connected and none may be: no connection to any local model server, no GPU. Where a step needs a reply, stop at the point the app asks for a model and report what it says.
- Phone and LAN rule: also look at 400 px width where a step says so.

## Setup
First-run: create the administrator account; skip or dismiss the model step in whatever way the app offers (report the wording). Create a second account (a member) and a guest where a step needs one (use a second browser context for the other person). Create two characters.

## What to check (report each as PASS / FAIL / COULD NOT CHECK with what you saw, exact wording quoted)
**A. Walk 20 fixes**
1. Lair: the owner creates a Lair session with one character; a guest (or second member) joins and sits. Then the OWNER types a line and sends. Expected: the line is sent as the owner's own seat (or the app says in words why not); never sent as the other person's character, never a raw error.
2. `/sessions/new` and `/sessions/abc` typed into the address bar: a "not found" page in words, no blank page, no console error loop. Then navigate to a real session and back: the page still works.
3. A dated lorebook's story date field: type a fractional year (e.g. `12.5`). Expected sentence: *A date needs a whole year.*
4. The timeline (session navigator / lorebook timeline) with at least one fork: labels read left to right and do not overlap the fork lines; on an undated lorebook the branch chip shows no "moment" sentence.
5. Session preset editor: the Scenario field sits inside a section named "Creation defaults" (closed by default). Open it and confirm.
6. New-session form, Lair: the scenario/“It appears once…” behaviour: the Scenario field appears once genre, preset and the one character are chosen.

**B. cpl-D2 (scenes, summaries, close out)**
7. Story session: open the scenes / summaries surface. Press Summarize (one scene and *Summarize all* if offered) with no model: the refusal is a sentence a member can read (quote it); nothing raw, no stack, no id.
8. Close out (ending a session / closing the open scene): what the dialog says, what it offers, and that with no model it either completes without a summary or refuses in words.
9. A routine or trigger editor that asks for a month (a calendar trigger): the empty state reads *Choose a month*; the trigger has a readable label.

**C. cpl-H1 (play rules unchanged for shipped genres)**
10. Dungeon Crawler session: session settings show *Keep every turn*; with it on, deleting the latest turn is refused in words (quote); with it off the owner can delete the latest turn. (Without a model there may be no generated turn: then report what the delete affordance shows on the owner's own line and stop.)
11. Story, Lair, Dungeon Crawler: sheet latitude and item-move settings appear where they did (owner and player); Chat shows neither. Quote the labels.
12. Chat (assistant family) session settings: the tools field (web tools) is present; Story has none. Changing a session's preset resets nothing a person did not ask for (change preset, confirm the tools value shown).

**D. General**
13. Console errors and failed network requests during the whole walk (list each once with the page). Any raw id, raw error text, the word "chat" used for a session, or model plumbing visible to the member account: list with the screen.
14. At 400 px: the session page, the new-session form and the preset editor have no sideways scroll and no covered action.

## Report
Per numbered item: PASS / FAIL / COULD NOT CHECK, what you did, what you saw (quoted wording). Then: defects (with steps to reproduce), wording worth the owner's eye, console/network list, and confirmation that the server exited on SIGTERM and the data directory is deleted. No character, message or lorebook text beyond the test data you typed.
