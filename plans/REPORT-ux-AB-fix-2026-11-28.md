All nine items are done (item 9 is report-only), and the checks pass. Run 1 failed 3 tests in `startSessionAdvanced.dom.test.svelte.ts`, which my first fallback effect caused. I fixed it and reran `sessionForms/` and `src/routes/`, which passed. I did not rerun the other directories after that fix.

**Checks**
- **Run 1**, `ux-AB-fix-1.log`:
  - Paths: `generationStatus*`, `messages/`, `src/routes`, `sessionForms/`, `sidebars/`, `scripts/buildDocsOrder.test.ts` and `shared/conformance/commentHistory.test.ts`.
  - Result: 120 of 121 files passed and 3 tests failed, as above.
- **Run 2**, `ux-AB-fix-2.log`: `sessionForms/` and `src/routes` after the fix. 76 of 76 files and 801 tests passed.
- **tsc**: exit 0, log empty (`ux-AB-fix-tsc.log`).
- **Logs**: all three are in `/tmp/claude-1000/-home-jody-github-serene-pub/c4d03dff-b9b2-4178-92cd-10084eb4de8b/scratchpad/`.
- **Fixtures**: none touched.
- **Docs build**: `npm run docs:build` ran. No serene-pub `vite dev` server was up. A lone esbuild `--ping` process from serene-pub's node_modules is still running, but no vite process.

**Per fix**
1. **Members and the administrator's wording** (`src/lib/server/messages/debugMeta.ts`).
   - `withEmbeddingState` now removes `error.plainMessage` from every row it shapes, so a non-administrator never receives it.
   - Both per-recipient paths go through it. `withEmbeddingStateFor` (reload, history, `rowShownTo`) calls it for non-administrators. `broadcastToSessionUsers` in `src/lib/server/sockets/utils/broadcastHelpers.ts` (~381) calls it directly for the broadcast.
   - Administrators are unchanged. They still get `message` swapped to the plain sentence, and nothing in the client reads `plainMessage`.
   - `generationStatus.unreachable.int.test.ts` now checks owner and guest on the broadcast: no "Admin › Connections" and no `plainMessage`. It checks the same on the reload with `isAdmin: false`.
   - I found no other path that sends these rows to a browser. The sends I found all go through the two paths above. I did not audit the notification code beyond that.
2. **History comments** (`generationStatus.ts` ~39 and ~326): reworded to state the rule only.
3. **One title writer.**
   - `src/routes/admin/+page.svelte` and `src/routes/admin/[...rest]/+page.svelte` now derive the section from `page.url.pathname` while `adminRouter.path` still holds its default "/admin". Otherwise they use the router.
   - The `<svelte:head>` title blocks are removed from `rulesets/IdPage.svelte` and `session-genres/IdPage.svelte`. No other title exists under `src/lib/client/admin`.
   - `adminTitle.dom.test.svelte.ts` gains the case of address `/admin/prompts` with the router at its default, giving "Prompts — Admin — Serene Pub".
4. **Home gutter**:
   - `src/routes/+page.svelte` ~1763: the inner wrapper is `md:px-4` only.
   - `homeLayout.test.ts` asserts `md:px-4` and no `px-2` or `px-4`.
   - STYLE-GUIDE §5.3 now says an 8px gutter on a phone and 16px from `md`.
5. **Start rows**:
   - `CreationModePicker.svelte`: `aria-disabled="true"` only, so the row stays in the Tab order.
   - Click, Space and Enter do nothing on a blocked row.
   - The reason is a separate `<p class="text-xs">` below the button with id `start-mode-why-<mode>`, and the button names it in `aria-describedby`. It is no longer part of the accessible name.
   - Fallback to "new" is a guard in `StartSessionForm.svelte` (~136). The flow has no access to `sessions`, so an effect resets `flow.mode` to "new" when it is branch or next-chapter, a genre is chosen, and `followableSessions` is empty.
   - `startSessionModes.dom.test.svelte.ts` is updated: aria-disabled not `disabled`, the description, an inert click, and the proposal fallback.
6. **Help docs group** (`HelpSidebar.svelte`): the list container is always rendered with `hidden={!open}` and its rows only while open. The "Reference pages…" comment sits beside `trailing="Reference"`, and "all five" is now "all six". `helpSidebarReleaseNotes.dom.test.svelte.ts` checks the folded container is hidden and empty, then not hidden once opened.
7. **Docs**: `docs/getting-around.md`, `docs/connections.md` and `docs/characters.md` carry the queued lines, and `docs:build` ran.
8. **NOMENCLATURE**: the §27 row (~4139) and the ledger row (~2507) list six order groups, the sixth being Release notes. The two dated 2026-11-28 §25 lines (lane ux-A and lane ux-B) are appended at the end of the file, where the other dated bullets sit.
9. **Focus title, not built.** Entering Focus over another page is a shallow route (`Layout.svelte` ~1258-1310, `pushState`). The page component underneath stays mounted, so its title stays. The only global writer is `<title>Serene Pub</title>` in `src/routes/+layout.svelte:336`. A fix would need a title from `Layout.svelte` for each focused view: the Admin section, the doc title and others. That is more than a few lines and would give Admin two writers, so I left it.

**★ sentences a person can read**
- ★ "Home keeps an 8px side gutter on a phone and a 16px one from `md`…" (STYLE-GUIDE).
- ★ "After a reload the same views are open again, though not what was inside them; on a phone none of them is showing, so you land on the page you reloaded."
- ★ "…and the card names, in red with a link, a connection that fills a loadout and has stopped answering."
- ★ "…**Card**, and hovering it says what it means."
- ★ The start-row reasons are unchanged in wording, but they now sit under the row.

**Assumptions**
- The fallback effect needs `flow.genreId` set. Without that guard it cleared the prefilled next-chapter mode before genres loaded, which caused the 3 failures.
- If `sessions` arrives after the genre is chosen, a suggested follow mode falls back to "new" and does not come back. Say if you want the proposal restored.

**Noticed, not done**
- The `HelpSidebar.svelte` file already has prettier class-order warnings (`rounded-base` and `text-lead` position) that predate my edits.

**Not done**
- Nothing beyond item 9.

## Lead's change after this report (2026-11-28)
The fallback effect in `StartSessionForm.svelte` (item 5: a proposed, blocked mode resets to "new") was removed. It reset a prefilled Next chapter or Branch whenever the session list arrived after the form opened, which is a silent change of a start the person chose from a session; no core genre proposes a blocked mode. The blocked row stays selected and disabled with its reason; the test now pins that. `sessionForms/` tests: 59 files, 670 tests passed (`ux-AB-fix-3.log`).
