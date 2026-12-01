# REPORT wk5-rulings — 2026-11-19

Saved by the lead from the worker's hand-back. Brief: `plans/briefs/BRIEF-wk5-rulings.md`. Rulings WK5A, WK5B, WK5C (owner, 2026-11-19).

- **Toasts top centre (WK5A):** `src/lib/client/utils/toaster.ts` → `createToaster({ placement: "top", offsets: "4rem" })`; one store for every route and both shells; stacking, durations, dismissal unchanged. STYLE-GUIDE §6.21 placement sentence rewritten. No other "bottom" sentence found. The `<Toast.Group>` is in `src/routes/+layout.svelte` (unchanged).
- **"Session not saved" (WK5B):** `ERROR_TITLES` in `Layout.svelte`, key `sessions:update:error`.
- **Escape and Focus (WK5C):** sentences added in `STYLE-GUIDE.md` (Escape rule) and `docs/getting-around.md` (Keyboard; Focus address paragraph).

**Overlap:** at desk the toast sits below the 3.5rem header band, over the top of the page content for 4 or 8 s. At 400px not checked: the offset is the larger of the safe-area inset and 4rem, not their sum; on a phone with a tall inset it may touch the top bar's lower edge.

**Tests:** `tsc` 0. `src/lib/shared/conformance` + `src/lib/client/utils` under the lock: 168 passed, 1 failed (`commentHistory.test.ts` on `src/lib/server/state/reading.ts:354`, lane cm-1's file). `src/lib/client/components` mounting tests not run. No test pins toast placement; `ERROR_TITLES` is not exported and has no test.

**Open:** browser check at 400px and at desk (what the toast covers; the session header's actions); the full run.
