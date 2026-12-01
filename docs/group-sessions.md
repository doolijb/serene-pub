# Group sessions

A group session has more than one character, and its turn order decides who speaks after each of your messages.

:::tip What it's for
- Scenes with a whole cast: a tavern, a party, a family dinner.
- Controlling who talks when: let everyone answer in turn, pick the next speaker yourself, or let the model decide.
:::

Group sessions are a feature of the **Story** genre. In [the Lair](./genre-lair.md) and [Dungeon Crawler](./genre-dungeon-crawler.md) a planner decides who speaks, so most of this page doesn't apply there; the parts that do (the *ready to continue* line, **Continue**, **Pick who speaks**) are noted as they come up.

In the Lair, a guest takes a seat by naming the character they'll play (or bringing a persona), and that delver's turns wait for them. The session's owner is the game master and never takes a seat. See [Playing with friends](./genre-lair.md#playing-with-friends).

In [Dungeon Crawler](./genre-dungeon-crawler.md) each person at the table plays one seat, and a guest needs no persona: the Planner's interview names their character on their own Planner tab. Until that character is made, their Story composer and **Continue** are greyed with what they wait on (*Waiting: Make your character on the Planner tab first.*), never *add a persona first*. See [Rounds with friends](./genre-dungeon-crawler.md#rounds-with-friends).

A person who holds several seats picks which one they write as from the composer (see [Switch which persona you write as](./sessions.md#switch-which-persona-you-write-as)).

A cast member seated with no character card takes turns like any character: **Continue**, **Pick who speaks** and the turn order name it, and its reply is its own, not the narrator's.

## The basics

Guests play; the session's settings and its prompts are the owner's, and in **Edit session** a guest sees only the participants list (see [Guests](./sessions.md#guests)). **Prompt details** on a reply, and the token count, are an administrator's who is in the session; an administrator who is a guest in someone else's session is a guest there, except that they also get them.

A session's owner adds guests with **Add guests** in **Edit session › Participants**. An administrator picks from every account on the pub; anyone else picks from the people they can already message, so it needs the pub's **Messages between people** switch on: with it off, the button is not there and the pub refuses the add (*Messages between people are turned off on this pub.*).

The session's notes (its own lorebook) are the owner's: a guest doesn't open or change them, and a guest's turns still write to them. On the session page a guest sees a scene's name, a date or a place's name as plain text, and the controls that open the notes (the scene name, **Start a new entry**, date markers, **Open in lorebook**, **Open entry**, **Select for summary**) are not there. What a guest may seat is up to the owner: two switches under **Guests** in **Edit session › Participants**, both on until switched off. **Guests can bring their own characters** lets a guest add, remove and bench characters and personas they own, and name a seat as in the Lair; it also lets a guest pick a character someone shared with them, which joins as a copy in the session's notes, with no link back to the original. **Guests can take cast members** lets a guest take the seat of a cast member with no character card whom nobody plays: one with no seat, or one the owner seated (a benched seat still counts as taken). Switching one off keeps guests' seats of that kind as they are; nobody is unseated. The owner can hand a seat to a guest with **Played by**: a character or a persona seated with the owner's own card, a cast member with no card, or a seat with a name but no card. The owner can also move a seat between a person's personas and the characters the story plays, both ways, with **Played by**; a guest's own card moves only between the story and that guest, and earlier lines stay as they were (see [Participants](./sessions.md#participants)). In a guest's group under **Personas** the owner can also add one of their own cards, a cast member with no card, or a new seat by name, for that guest. A guest who plays one of the owner's cards writes as it and takes its turns; the card stays the owner's (the guest can't open or change it), and only the owner changes its sheet; changes the model proposes to that character's sheet wait for the owner too. A guest's own card stays theirs. See [What guests may seat](./sessions.md#what-guests-may-seat).

Add more than one character when you start a session, or later in **Edit session › Participants**. That's all it takes to make a group session. (A Story on the **Minimal** preset can also start with nobody at all: add characters whenever you like.)

After you send a message, the characters answer in turn: by default each character in play speaks once, in the order they're listed, and then it's your turn again. Drag the characters in **Participants** to change that order.

:::tip You should see
After the last character has spoken, the turn line above the composer reads *Your turn*. If you'd rather have someone speak again, press **Continue** or **Pick who speaks**.
:::

## Who is due next

The right half of the **turn line**, just above the composer, shows whose turn it is, as the turn order worked it out:

- *Wren is ready to continue*, with **Continue** to let them speak;
- *Narrator is ready to continue* in a narrated genre (*Castellan* in the Lair), also with **Continue**;
- *Your turn* when it's yours, or *Sable's turn* for someone else's persona. A person's turn is taken by writing, so there's no Continue;
- *Waiting for Maren* in the Lair, when the Castellan's plan has reached a seated player's delver. The game master also gets **Continue** there, with *Continue moves past Maren: their turn is skipped this round.*;
- *Waiting for a message — or pick who speaks next* when nobody is lined up because the round is over (on a phone: *Your move, or pick who speaks*);
- *This genre sets no turn order. Pick who speaks, or press Continue.* in a genre that registers no turn order, to the session's owner (see [Genres](./genres.md#how-a-genre-plays-its-turns)).

It hides while you have a draft or while you're editing a message. While a reply is being written, **Stop** stands in its place, and **Try again** after a reply fails. After a reply it waits until the turn order has worked out who's next, so the one who just spoke isn't offered again. **Someone else** (or **Pick**) beside it opens *Who speaks next?*, listing everyone who can speak, with the next one marked. Who else is typing shows beside it too.

When it's your turn, you also get a notification in [Activity](./getting-around.md#activity), such as *Your turn in The Guard Room*, so you know even when the session isn't open. It clears once you take your turn.

In the **Turn line** widget's settings, **Who is due next** chooses how much the line shows: **Who speaks next** (the default), **Who speaks next and after them** (adds *Then Mira, Tobin*), or **Nothing**, which hides that half of the turn line. Who is typing still shows. See [The Composer and the Turn line](./session-layout.md#the-composer-and-the-turn-line).

To see the whole order at once, add the **Turn order** widget from the layout tray: the same line, then everyone lined up after it, with **Continue** and **Pick who speaks**. Unlike the turn line, it stays up while you write. See [Session layout](./session-layout.md#the-widgets).

## Continue and Pick who speaks

Both live in the **Actions** row above the composer, as turn controls:

- **Continue** (`/advance`) lets whoever is next in the turn order speak. With nothing lined up, it says *Nothing is prepared to take a turn.* In the Lair, the session's owner gets a narrator turn instead, which carries the story on with no new direction; and when the plan is waiting for a seated player, the owner's Continue moves past them to the next delver.
- **Pick who speaks** (`/pick-speaker`) lets you choose who speaks next, whatever the turn order says. Search by name, nickname, description or creator notes. In Story, the narrator is pinned at the top of the list and opens [Narrator Response](#narrator-response); in the Lair, it gives the narrator the turn.

Neither starts anything by itself: each press is one turn.

## Choose how the turn order works

The session's owner picks the turn order in **Edit session › Settings**: **Turn order**, in the genre's settings, above **Auto-advance**. It appears when the genre offers two or more, which today means Story. It applies at once, not with **Save**. **Round robin** is what you get if you change nothing; picking it again, or **Reset**, goes back to it. Each option keeps its own **Characters**, **Personas**, **Envoys** and **Messages scanned** settings (see [Pipeline settings in a session](./sessions.md#pipeline-settings-in-a-session)). A turn order a plugin adds is listed under the plugin's name, and one an administrator's preset added under **Made on this pub**, after the genre's own. A genre made on this pub lists its turn orders as any genre does, under no heading.

- **Round robin**: after each of your messages, every character in play speaks once, in the order they're listed. The default.
- **Round robin by user**: the characters belonging to whoever sent the last message go first. Only useful with several people in one session; alone, it's the same as round robin.
- **Model decides who speaks**: see [Let the model decide](#let-the-model-decide).
- **Narrator replies**: a narrator answers each of your messages instead of a character.
- **Random**: one character who hasn't spoken since your last message is picked at random.

Chat, the Guide, the Lair and Dungeon Crawler offer one turn order each, so there is nothing to choose. A plugin's genre can offer its own.

Who may take a turn at all, and how far back a mention moves someone up, are the option's own settings: **Characters** (active ones, all, or none; a benched character is out of the turns whichever is picked), **Personas**, **Envoys** and **Messages scanned**.

### Let the model decide

With **Model decides who speaks**, each time the order is worked out, the model reads the recent conversation and orders who speaks next among those who haven't spoken since your last message, so a round still ends. It costs one extra model call each time. If the model's answer names nobody who can speak, round robin decides instead.

### How round robin counts

Round robin is **once per message of yours**. A character who has spoken since your last message isn't due again until you write again; when everyone has spoken, it's your turn. Sending twice in a row starts a fresh round.

It's worked out from the conversation itself each time, so nothing gets stuck: picking a character out of turn simply counts as their turn for the round. Hidden messages and narrator responses don't count. Greetings do: a new session whose characters greeted you starts on your turn.

## Auto-advance

**Auto-advance** (in **Genre settings**, for the session's owner) is one switch: *After you send, the next reply starts by itself. Off: nothing starts until you press Continue.* Off is how you decide when anyone speaks; nothing replies until you press **Continue** or pick someone.

When it is on, how far it goes depends on the genre. Story shows **Auto-advance runs** under the switch, only while the switch is on:

- **Next turn**: the next character in line speaks once.
- **Whole round**: Story's default. The next character speaks, then the next, until the round is over, it reaches a person's turn, or it has run 12 turns for your one message.

The other genres run one turn and show no choice. A genre that never declared the switch reads as off, and the turn line tells the session's owner so.

Only your own message starts this. Editing or deleting a message, or changing settings, works out the order again but makes nobody speak. **Stop ends the round**: a reply you stop doesn't hand on to the next character.

The Lair has no Auto-advance setting: each message you send gets one turn, and in the Lair each delver the Castellan named follows by themselves.

## Bench a seat

Each saved seat in **Edit session › Participants** has a **Bench** button (envoys keep their switch). A benched seat stays in the session and keeps its lines, but it is out of the turns: it stops speaking, drops out of the list of character names the model sees, isn't offered as a choice, and its character's private lore goes to the narrator, as a background member's does. Benched seats wait in the **Benched** section, under **Characters** and **Players**. Press **Bring back**, or drag the row up to the seated list, to return one to the end of its list; dragging a seated row down benches it. Changes wait for **Save**. A guest can bench and bring back their own seats.

Nothing about a benched seat is lost. **Remove**, in a benched row's **⋯** menu, appears only on a seat with no lines; one with lines stays benched.

A benched seat leaves the **Scene Portraits** widget too. The **Turn order** widget can list benched characters under the order: turn on **Show benched characters** in its settings (see [Session layout](./session-layout.md#the-widgets)).

Serene Pub never benches a seat by itself: a person does, or a genre that opts in (the Dungeon Crawler benches a companion who dies in the story).

## Character detail

**Character detail** (in **Genre settings**, in Story) decides how much the model is told about each character **who isn't the one speaking**:

- **Everything** (the default): name, nickname, description and personality.
- **Name and description**: who they are, not how they behave.
- **Only whoever is speaking**: nobody else's card is sent, and the list of character names is empty.

The speaker's own card is always sent in full. Less detail leaves more room for the conversation in sessions with many characters; it never changes who can speak.

## Narrator Response

A **Narrator Response** is a message from the world itself rather than any character: weather, scenery, a shopkeeper, a monster. You ask for one; it never happens by itself and never counts as anyone's turn. It's offered in Story. (There, **Narrator's turn** can give the narrator a turn of its own every round or two: see [What runs between turns](./genre-story.md#what-runs-between-turns).)

### Ask for one

Press **Narrate** in the **Actions** row, or the narrator row at the top of **Pick who speaks**. A window titled **Narrate** asks:

1. **Who speaks**: the narrator, or a side character you name (anyone, in the cast or not).
2. For the narrator, **What should happen next?** (for example, *The storm breaks over the harbour.*). Leave it empty and the narrator decides. For a side character, **Extra instructions (optional)**.

Confirm, and the message starts writing straight away. What you typed is kept with the message and shown with it.

**From the composer**, type `/narrate the storm breaks` and the narrator writes it at once, with no window. `/narrate` alone opens the window. The **Side character** action opens the same window on a side character.

Only the session's owner can ask for a Narrator Response. It's refused, with a reason, while another reply is being written, or when the direction is longer than 300 characters. Nothing you typed is lost.

### On the message

A Narrator Response shows an icon and the narrator's name: **Narrator**, unless an administrator gave the narrator another name in the pipeline's prompt settings. Each message keeps the name it was written with.

Edit, Branch, Hide, Delete, Regenerate, Extend and Swipe work on it as on any reply, but only for the session's owner. Regenerating or swiping one you gave a direction to sends that direction again.

## Related

- [Sessions](./sessions.md): the session screen and everything you can do with a message.
- [Genres](./genres.md): Story and the other kinds of session.
- [Session actions](./session-actions.md): how actions, turn controls and slash commands are declared, for power users.
- [Characters](./characters.md): the cards the model reads.
