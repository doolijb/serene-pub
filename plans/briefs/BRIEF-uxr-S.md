# BRIEF uxr-S — session lists and session settings (UX4, UX13) — 2026-11-30

One lane-worker. Go: owner's answers of 2026-11-30 (`plans/RULINGS-ux-2026-11-30.md`). Rules: `plans/briefs/BRIEF-uxr-RULES.md` (part of this brief; read it whole first).

## Goal
Plan `plans/PLAN-ux-rulings-2026-11-30.md`, lane uxr-S, as amended by its Challenger round point 3:
- **UX4.** Sessions opens as **cards at Half and Focus**, like Characters: the *default* display changes (`src/lib/client/components/sidebars/SessionsSidebar.svelte:120` against `CharactersSidebar.svelte:103-106`; `fillWidth` at `SessionsSidebar.svelte:1019`). A person's stored pick still wins at every width (`src/lib/client/utils/viewMode.svelte.ts:13-50`: read, do not change its rule). The width rule (STYLE-GUIDE §5.2, L7) is untouched; Lorebooks is untouched. Read STYLE-GUIDE §5.2 and §6.4 first; queue the §6.4 line for the lead with exact text (you do not edit STYLE-GUIDE.md). Check the cards at the narrow tier still fall back as Characters does.
- **UX13.** A session's owner who is not an administrator can add guests, picking from the people they can already message. `src/lib/client/components/sessionForms/EditSessionForm.svelte`: both gates change (the **Add guests** button ~3216-3223 and the modal mount ~3973-3985): administrators keep `UserSelectModal` with `users:list`; a non-administrator owner gets `source="conversations:people"` (`modals/UserSelectModal.svelte:32, 140-146`) and only while the pub's Messages are on (the client check used elsewhere: `Layout.svelte:976`, `settings?.messagingEnabled !== false`; find how the form can read it without a new request). With Messages off the button is not drawn for a member. Server (P1, "With Messages off for the pub, a member still cannot add guests"): in the `sessions:addGuest` handler (`src/lib/server/sockets/sessions.ts` ~1280-1300), for a non-administrator, apply the existing `assertMessagingOn` (`src/lib/server/conversations/store.ts:96-107`); administrators unchanged; ownership check unchanged. Edit only that handler in `sockets/sessions.ts`. A member opening Session settings must still raise no toast (the defect fixed on 2026-11-29: `conversations:people` throws when Messages are off, `store.ts:1108-1125`, so never ask for it then). Check what `conversations:people` returns is what the modal needs, and that a person picked there can be added (the server refuses nobody it should accept). The refusal sentence a member would get from the server with Messages off: report it ★.
- Docs: `docs/group-sessions.md` (who may add guests); queue any `docs/sessions.md` line for the lead.

## Files owned
`src/lib/client/components/sidebars/SessionsSidebar.svelte`, `src/lib/client/components/sessionForms/EditSessionForm.svelte`, `src/lib/client/components/modals/UserSelectModal.svelte`, the `sessions:addGuest` handler in `src/lib/server/sockets/sessions.ts`, tests beside these (existing: `sessionForms/editSessionSeatGroups…` takes `admin?: boolean`), `docs/group-sessions.md`.

## Out of scope
`viewMode.svelte.ts`'s rule, Characters and Lorebooks lists, STYLE-GUIDE.md, NOMENCLATURE.md, `docs/sessions.md`, `src/lib/server/sockets/connections.ts` and Admin (lane uxr-P, running now).

## Done means
Targeted tests green (a test that a member owner sees Add guests with Messages on and not with Messages off; a server test that `sessions:addGuest` refuses a member when Messages are off and accepts when on); tsc clean in your files. Report as the rules say.
