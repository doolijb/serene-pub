# UX review, second pass — 2026-11-28

Asked by the owner: "Do another pass".

**Findings only. Nothing was changed.** Every proposal is marked ★ and waits for a ruling.

## How it was done

- The build of 2026-11-28 (with the first pass's fixes), on scratch data, at 1440 wide and partly at 400.
- This pass covered what the first could not: real replies and the controls around them, session settings and layout, the character wizard, user accounts, the member view, and Document View.
- Replies came from a small stand-in model server written for the walk (canned prose over the same wire the local model server speaks). The owner's model server and GPU were not used. The stand-in answers every structured request with an empty object, so anything a reply would have written to the world (stats, lore, scene changes) was not seen.

**Not covered:** world state filling in, summaries, speech, images, plugins and Apps, invites, a guest, two people in one session, the launcher and Android shells, light theme.

**What is sound:** sending, streaming, Stop, Regenerate, Back and Forward all worked with no toast and no console error. Back says plainly what it will do ("1 message ahead will be replaced if you write now"). Turning accounts on is well explained, and the sign-in page afterwards says why it appeared. The member's rail shows no model plumbing. Document View has no small targets and no sideways scroll.

## Findings, most serious first

### 1. A member opening Session settings gets an error toast

As a member, **Settings** on a session raises "That didn't work. An error occurred while processing your request. An administrator can see the details." The form asks for the user list (`users:list`), which only an administrator may read (`EditSessionForm.svelte`). The settings themselves open and work.

★ The form does not ask for the user list unless the viewer may read it. If a member needs to add people to a session, that needs its own narrow request; say which.

### 2. Admin keeps saying the model is not answering after it has answered twenty times

After the connection was pointed back at a working server, replies worked at once, but Admin › Overview and the Admin rail kept "Ollama is not answering … its last model sync failed" through 28 successful runs. It cleared only when Connections was opened (which re-syncs). This is the other half of open question UX9: the error is neither raised by a failed reply nor cleared by a successful one.

★ Settle with UX9: whatever tells the connections module about a failure also tells it about a success.

Screenshot: none (text only; see the walk record).

### 3. A member who opens a plumbing address sees the wrong page under that page's title

Signed in as a member, `/connections`, `/models`, `/sampling` and `/loadouts` keep the address and the tab title ("Connections — Serene Pub") and show whatever panel was open before (here, Lorebooks). `/admin` goes Home. Nothing says the page is not available.

★ One behaviour for all five: the not-found page ("This page isn't available"), with its own title.

Screenshot: [r12-member_connections.png](review-ux-2026-11-28/pass2/r12-member_connections.png)

### 4. While a reply is written, the same things are said twice

During streaming the screen shows "Nell Haverly is typing" in the message and again in a bar above the composer, a **Stop** in the message and another in the composer, and the bar reads "Respond · 1/2", which is a pipeline step name and count.

★ One "is typing", one Stop. The bar says what a person is waiting for ("Writing the reply", then "Updating the world"), or shows only for administrators with advanced controls on.

Screenshot: [r-1-streaming.png](review-ux-2026-11-28/pass2/r-1-streaming.png)

### 5. Swipes do not say how many there are or which one is showing

After **Regenerate** the reply shows one small arrow beside the time. There is no "2 of 2" and no arrow back was visible (the one control is named "Next swipe"). A person cannot tell that the earlier version was kept. I did not press the arrow.

★ Show "2 / 2" between a back and a forward arrow whenever a reply has more than one version.

Screenshot: [r2-msgmenu.png](review-ux-2026-11-28/pass2/r2-msgmenu.png)

### 6. The Actions row repeats controls that are already on screen

**Actions** opens ten chips in two rows (four rows on a phone): Continue, Pick who speaks, Regenerate, Routines, Look, Narrator, Rest, Side character, Time passes…, More, and a help button. "Pick who speaks" is the **Pick** button directly above it; "Regenerate" is the icon on the newest reply. "More" carries an orange dot with no explanation. The composer's own "⋮" menu holds one item, "What can be attached".

★ Drop the two duplicates from the row. Give the dot a title or remove it. Replace the one-item menu with the item itself (a help link beside the paperclip).

Screenshots: [r2-actions.png](review-ux-2026-11-28/pass2/r2-actions.png), [r14-phone-actions.png](review-ux-2026-11-28/pass2/r14-phone-actions.png)

### 7. The character wizard is from an older app

"Write a character" opens a five-step modal that looks and reads unlike everything around it: a blurred backdrop where the rest of the app docks panels, Title Case headings ("Create Character", "Example & Guidelines"), "conversations" where the app says sessions.

- A character cannot be made with a name alone: Description is required. Onboarding's "Create one: a name, a picture and a personality" suggests otherwise.
- The description step says "Avoid: Personality traits (save for the next step)" and then gives an example that reads "He's practical, loyal, and brave".
- The avatar step states the accepted formats twice, in two orders.
- Small icons beside "Name" and "Nickname" have no visible meaning.

★ Reword to the house style (sentence case, sessions), make Description optional or say why it is needed, fix the example, state the formats once. Whether the wizard should become a docked form like the rest is a larger question for you.

Screenshots: [r6-wiz-empty-next.png](review-ux-2026-11-28/pass2/r6-wiz-empty-next.png), [r7-wiz-3.png](review-ux-2026-11-28/pass2/r7-wiz-3.png)

### 8. Session settings speak in pipeline terms, to members too

The session's Settings tab, as a member sees it, opens with "Everything marked 'Applies at once' — the genre's settings, each pipeline's and the routines — changes the session as you set it", lists presets by "1 call per turn / 2 calls per turn", says "Each is another model call" twice, "This session's rules declare no attributes", and offers "Stickiness" and "Minimum similarity" for sprites. None of it is a connection, model, sampler or loadout, so the standing ruling is not broken, but a player is being asked to reason about calls and pipelines.

★ For you to settle: is "calls per turn" something a member should see? My pick: members see what a preset does in story terms ("Living: the world keeps track of itself"), and the cost line shows to administrators. The opening sentence loses "each pipeline's".

Screenshot: [r3-settings.png](review-ux-2026-11-28/pass2/r3-settings.png)

### 9. The session's side tabs on a new session

- **Lore** (right): "Search 0 entries", four filter chips and a Sort menu over an empty list, with no line saying this session has no notes yet.
- **Characters** (middle): each person is a wide card holding one oversized, clipped initial and "Inventory: none".
- **Scenario** (left): two **Save** buttons in a faded colour that reads as disabled, and under them "Last reply: nothing added — the note was empty." The same Scenario field is also in Settings.
- Above the composer, "Writing to Main" appears when the Story tab is not the one showing. "Main" is not explained anywhere on the page.

★ Lore hides its filters and Sort until there is an entry and says "No notes yet". The initial fits its box. Save looks disabled only when there is nothing to save. "Writing to Main" becomes "Writing to the story" or goes when there is only one place to write. The empty-panel hint itself is open question UX7.

Screenshot: [r3-tab-Lore.png](review-ux-2026-11-28/pass2/r3-tab-Lore.png)

### 10. Smaller things

- **A retried reply keeps the time of the failure.** The reply written at 5:50 is stamped 4:09, the time the failed attempt was made. ★ Stamp when it was written.
- **Sign-in failure says "Invalid credentials".** ★ "That username and passphrase don't match."
- **"Passphrase" with password rules.** The requirement list asks for an uppercase letter and a special character. ★ Either call it a password or drop the character rules for length.
- **Admin › General's opening sentence** reads "What this pub is called in, who may sign in to it…". ★ "The language this pub speaks, who may sign in to it…".
- **Characters card line:** "In Session with Nell Haverly's notes". ★ "In the session 'Session with Nell Haverly'".
- **Document View's Home** still says "Let's get your account set up. Complete each step below" when every step is ticked, and says "conversations". ★ Collapse the list when done; sessions.
- **On a phone the turn line is cut:** "Waiting for a message — or pick who spea…". ★ Shorter line at that width ("Your move, or pick who speaks").
- **Connections showed "9 models"** after being pointed at a server that lists one. Not looked into; it may be models from the old address staying listed.
- **Settings › User** has "Lorebook writes from sessions" and "Library write mode" one after the other, with the same three choices and near-identical explanations. ★ One heading, two rows, one explanation.

## Suggested order

1 and 3 are defects a member meets on day one. 2 belongs with UX9. 4, 5 and 6 are the controls a person uses on every turn. 7 and 8 need your call before any building.
