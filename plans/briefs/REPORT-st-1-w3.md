# REPORT st-1-w3

Status question: none relayed.

## Changes
- docs/install.md:93 — "nothing opened" bullet links the new section, says the page shows what start-up is doing.
- docs/install.md:111-121 — new `### While Serene Pub starts` before `### Updating to a new version` (launcher: window opens when ready, **Open Browser** from tray menu; terminal: tab after a second, `AUTO_OPEN_CLIENT=0`; stopped page; log place).
- docs/install.md (~Updating, engine paragraph) — "a page with the step it is on" -> start-up page with the step of the move, linked.
- docs/install.md (Running without the launcher) — false "nothing opens by itself" fixed: tab opens after a second unless `AUTO_OPEN_CLIENT` is `0` or in a container (scripts/customize-build.js 154-181).
- docs/updating.md:36 — tray sentence kept; added the start-up page sentence and link.
- docs/upgrading-from-0.5.md:14 and :23 — step 2 now lists the four items; warning quotes "Serene Pub could not finish starting." / "Converting your 0.5 data did not finish."; "The start-up log says why (the page says where it is)".
- docs/troubleshooting.md:14-15 — first-start bullet mentions the page; new "could not finish starting" bullet. Engine "What you see" now names the start-up page with **Moving your pub to a newer database engine** running.
- NOMENCLATURE.md §19: two rows after `SERENE_PUB_DEV_ENGINE_CONVERSION`; **engine conversion** row amended (converting detail phrase); §25 line appended.

## UI strings quoted, all in src/lib/server/startup/statusPage.ts or progress.ts
"Serene Pub is starting." (statusPage 114), "This page refreshes by itself." (116), "Not started" (74), Done/Waiting/Stopped/"Running for" (stateWords, runningFor), "Serene Pub could not finish starting." (141), "did not finish." (133), "Serene Pub does not try again by itself." (143), "The start-up log says why" (137, 138), **View Logs** (137); the six item words and "Getting things ready (N of M)" are STARTUP_STEP_LABELS (progress.ts) / stepWords. "Service Unavailable" is the existing docs phrase for the bare 503, unchanged. Code names verified by grep (all progress.ts exports, `renderEngineConvertingDetail`, `engineConversionStageText`, `startupStep`/`attention` in controlRoutes.ts).

## Prettier
All five files fail `prettier --check` both now and at HEAD (pre-existing; markdown is not prettier-formatted here). Not fixed.

## Noticed, not done
- docs/troubleshooting.md:15 and :118/:120/:134 still say "startup log" (no hyphen); only the lines I touched use "start-up log".
- Tray menu item for watching start-up is **Open Browser** (named in install.md); with the window default, a tray click also opens, but the launcher only opens when ready (st-2's area), described as is.
- No tests run (none required).
