# Rulings UX1–UX13 — owner, 2026-11-30

Answered on the questions page and pasted into the session. Option text is the page's (version 146). These are rulings on the ★ proposals of `plans/REVIEW-ux-2026-11-28.md` and `plans/REVIEW-ux-pass2-2026-11-28.md`.

| Id | Question | Ruling (owner's pick, verbatim label) | What the option said it means |
|---|---|---|---|
| UX1 | Portraits for the shipped character and the default persona? | No option picked. Note: **"Remove the shipped character"** | A new direction, not one of the three options. The default persona's portrait is not answered. |
| UX2 | The genre named "Chat" | **Keep "Chat" as the genre's name; fix only the onboarding sentence** | The genre name is the one ruled exception. Onboarding says "a plain conversation with the model". |
| UX3 | Move the version number to 0.6.0-pr-9 now? | **Yes, bump it now** | Change the version and run the checks that depend on it. |
| UX4 | "One width for list pages" against the 2026-10-24 rule | **Sessions opens as cards at Half and Focus, like Characters** | One default changes; the width rule (L7) stays. Lorebooks stays a narrow row list. |
| UX5 | Raw service text under a failed reply, for administrators | **Move it off the message into Inspect run** | The message carries only the plain sentence for everyone; an administrator opens Inspect run for the raw text. |
| UX6 | The failed line above the composer | **Keep the turn line; the pill just says "Last run failed"** | The reason goes in the pill's tooltip. Try again stays. |
| UX7 | One-line hints in empty side panels, against R10 | **R10 stands; drop this point** | Nothing changes. Also closes "No notes yet" (Lore) and "Inventory: none". |
| UX8 | Preselect the Recommended model in onboarding? | **Preselect the Recommended one when there is one** | The list opens scrolled to it; the reason describes the selected row. With no mark, the first stays preselected. |
| UX9 | After a failed reply, should Admin name the unreachable connection straight away? | **Admin › Overview re-checks when it is opened** | Opening Overview runs the check Connections already runs, for the connections this pub's loadouts use. The reply path is not touched; nothing new runs in the background. |
| UX10 | "Passphrase" with password rules | **Keep "passphrase"; length only** | Drop the three character rules; at least 12 characters (today 10). Existing passphrases keep working; only new ones are checked. |
| UX11 | Regenerate keeps no earlier version: say so on the arrow? | **Give the arrow a title** | "Write another version; this one is kept". |
| UX12 | The time on a reply that was retried | **Store when the reply was written, and show that** | The finishing write records the time on the message (no migration; older messages show their creation time). The docs sentence is corrected. |
| UX13 | Should a member be able to add guests to their own session? | **Yes: pick from the people they can already message** | The picker uses the list Messages already gives a member. No new request. With Messages off for the pub, a member still cannot add guests. |

## Rulings UXR1–UXR4 — owner, 2026-11-30 (later the same day)

| Id | Question | Ruling | Done |
|---|---|---|---|
| UXR1 | Re-record the reply-end reference fixture for the new written time? | **Yes, add the key to the fixture** | `fixtures/replyEndReference.json`: 16 added lines (`"replyWrittenAt"`), one per scenario, nothing else moved (diff against a copy taken before); the cause is in the test's header. |
| UXR2 | Should Overview say that it just re-checked? | **One line on the Models card** | `models.checkedAt` (the oldest sync among the connections that fill a loadout) on the existing `admin:overview` answer; the card says _Connections last checked ‹ago›_, and _Checked when you opened this page, ‹ago›_ once the check this opening asked for has answered (`overview/checkedLine.ts`). The re-check marks the overview stale when it ends so the time shows even when no connection changed state. |
| UXR3 | The passphrase hint's second sentence | **Keep both sentences** | As built. |
| UXR4 | Onboarding with no ready-made character | **Yes, as built** | As built. |
