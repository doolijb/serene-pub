# BRIEF walk 22 — browser walk of checkpoint 13's build — 2026-11-21

Read-only on the repository: you edit NO file under `src`, `docs`, `drizzle`, the SDK or the plugin repos, run no build, no tests, no git command that changes anything. You drive a browser against an isolated instance of the build that already exists (`build/index.js`, checkpoint 13) and report what you see. Return the full report in your final message (you cannot write report files).

## Instance (exactly this; nothing else)
- Scratch: `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/walk22/` (create it; data in `walk22/data`).
- Start from the app root, in the background: `AUTO_OPEN_CLIENT=false SERENE_PUB_DATA_DIR=<scratch>/data PORT=5222 HOST=127.0.0.1 ORIGIN=http://localhost:5222 node build/index.js > <scratch>/server.log 2>&1`. Wait for it to answer on `http://localhost:5222`. Check `server.log` for migration or boot errors (the build adds migration 0177) and report any.
- **Never** touch the process on port 3000 (the owner's installed app) or any browser tab you did not open. Open your own tab(s); close them at the end.
- Stop with SIGTERM only (`kill <pid>`; never `-9`), wait until the process is gone, then delete `<scratch>/data`. Do this even if the walk fails.
- No model is connected and none may be. Where a step needs a reply, stop where the app asks for a model and report what it says.
- Then START THE SERVER A SECOND TIME on the same data before deleting it (item 12), and stop it the same way.

## Setup (as walk 21 found it)
A fresh instance starts in single-user mode signed in as the administrator; the first-run step "Choose an AI" has no skip: leave it by URL. Create two characters. Turn on Admin › General › User accounts (it asks for a passphrase) and add a member "mia" in Admin › Users; use a second browser context for her.

## What to check (PASS / FAIL / COULD NOT CHECK, exact wording quoted)
**A. Who may see what**
1. Lair session (owner + one character); add mia as a guest; she takes a seat. The Lair has an owner-only channel (the Sanctum / Planner). As the owner, send a line that makes a run start (it will fail for want of a model). While/after: on mia's session page and in her Sessions list, nothing names the hidden channel, its speaker or a status about it. If a neutral line appears, quote it (expected wording: *Something is happening elsewhere.*). Her composer is not left stuck busy afterwards.
2. As the owner, attach an image to a message on the owner-only channel if the UI offers a way to write there (the Planner / Sanctum composer); note the image's URL (`/media/<id>`). In mia's context, open that URL directly: expected a not-found page, identical to a made-up id (`/media/999999`). An image attached on `main` opens for mia.
3. An attachment added to mia's composer tray but not sent: its URL, opened in the OWNER's context: expected not found.
4. As mia (member, guest in the session): the session's Runs / Activity surfaces show no run details from the hidden channel and no model plumbing. As the administrator in the admin area (Admin › Pipelines runs): the runs are all there.
**B. Admin**
5. Admin › Sessions: the Kind filter offers **One character**, **Group**, **No character**; a session with no character (create one: a Chat/Guide session with no character if the form allows) falls under **No character**; the row's name carries no extra suffix for it.
**C. Lorebooks and lines**
6. A dated lorebook: the timeline / navigator renders with main only; no console error. If you can make a fork at a date (lorebook timeline: branch / fork affordance; or a session started with "Branch off at a point"), look at the navigator: the fork leaves main at its date, labels read left to right, nothing overlaps. Report what you could and could not produce.
7. An undated lorebook (timeline off): opens, lists entries, no "Undated" confusion; quote any sentence about dates on its empty state.
**D. Settle, scenes, Close out (main-only genres must be unchanged)**
8. Story session: send two lines (no model: the replies fail). Mark a scene, try Summarize (refused for want of a model: quote), then Close out from the session's options: it completes; the "In the lorebook up to here" marker shows on the right line; Back / delete on a line above the marker is refused in words (quote), on a line below it works.
9. Dungeon Crawler session: opens; the table channel (the session's table lines) still shows where it did; session settings show *Keep every turn* and the two Players settings.
**E. General**
10. Create and open one session of each core genre (Chat, Story, the Lair, Dungeon Crawler, Guide): each opens with no console error and its composer works.
11. Console errors and failed (non-2xx/3xx) requests across the walk, each once with the page. Any raw id, raw error text, the word "chat" used for a session, or model plumbing visible to mia.
12. **Second boot:** stop the server (SIGTERM), start it again on the same data, check `server.log` of the second start for migration activity or errors (expected: nothing migrates), and that a session from the first run opens with its lines and marker intact.
13. At 400 px: the session page and Admin › Sessions have no sideways page scroll.

## Report
Per numbered item: result, what you did, what you saw (quoted wording). Then: defects with steps; wording worth the owner's eye; console/network list; both boots' log findings; confirmation that the server exited on SIGTERM both times and the data directory is deleted. No text beyond the test data you typed.
