# Sessions

A session is one story or conversation: your characters, the persona you play, and every message between you.

:::tip What it's for
- Talking with a character, or playing out a scene with a whole cast.
- Keeping each story separate, with its own setting, lorebook and history.
- Going back: rewriting a reply, trying another version, or branching the story from any message.
:::

## The basics

### Start a session

1. Open **Sessions** on the rail and press **New** (or **New session** on the home screen). The **Start a session** screen opens.
2. Optionally give the session a **Name**, at the top. Left empty, it's named after its cast, such as *Session with Wren* (the box shows the name it will get). A game's start that brings your persona names it after your persona and the lorebook instead, such as *Mia in Porto Alto*.
3. Pick the **Genre**: the kind of session. **Story** is the everyday one, and one is already chosen for you. Each genre is a row with a line saying what it is; the chosen row also says who it takes (_characters · a character you play · lorebook optional_), and **More** unfolds the rest in place. See [Genres](./genres.md). Press the star on a row to make that genre your usual start: it is chosen for you next time (point at the star to read this). Press it again to unstar it.
4. A **Preset** row appears only when the genre has more than one preset to start from (Story, Chat and the Lair do). It shows the genre's default (or the one you starred); press **Change** to see them all. The preset is a starting recipe: each card says what a turn costs (worked out from what it runs), whether anybody is required, and which models it needs and which would make it better (_Needs: a text model · Better with: an image model_); a card says so only when the pub lacks a model the preset needs; a model that would merely make it better is named and nothing more. The default is fine; star one to have it chosen for you. A preset may ask something first, under **Before you start**, when an administrator set one of the genre's settings to **Ask at start** on it (none of the built-in presets does): pick an answer or leave it as it is. One that says *Can't be changed after the session starts.* is settled for good when you press **Start**.
5. Under **Who is in it**, choose who the session voices and who you play:
   - **Characters** lists the ones you've chosen, in cast order: the order they take turns in a group session. Press **Add characters** to open a picker, search it, tick everyone you want, and press **Add**. They join the end of the list in the order you ticked them. Use **↑** and **↓** on a row to change the order, and **×** to take someone out. Once you've picked a lorebook for the session, the picker lists that lorebook's cast first, under its name: one row per character, whether or not they have a character card (a cast member and their card are the same row). Your characters who aren't in the cast come next, under **Your other characters**: _Picking one adds someone new to the story._ Tick them all the same way. A cast member with no card speaks as itself, with its own words, its own private lore and its own sheet. A **New world** start lists only your characters. If the genre takes only so many characters, **Add characters** turns grey once the cast is full and says why.
   - **Who you play as** shows the persona you'll write as. Nobody is chosen for you: with no persona you write under your own name. Press **Choose who you play as** to pick one, or **Change** to pick another; the **×** beside it takes it off. The picker shows your personas first; turn on **Show all characters** to play any character.

   Nobody can be on both sides: the character you play as isn't offered for the cast, and a character in the cast isn't offered to play as.
6. If the genre reads a lorebook and plays by rules (Story and the Lair do), one card, **Lorebook and rules**, picks both. It appears once the genre, the preset and the cast are chosen (the Lair needs its one character first). Every row says how well its rules fit the genre (**Perfect · Great · Good · Ok · Poor · Incompatible**) and is starred when the genre recommends them. Chat and Guide play by no rules: they show the plain **Lorebook** card with **None**. The Dungeon Crawler has no lorebook step: it shows **Rules** alone, then **How strict**. The card has these kinds of row:
   - **Your lorebooks.** A lorebook brings its world, and its rules unless it is on **Freeform**, which brings none: choose a Freeform lorebook and **Play it with** unfolds under it. A genre that plays only its own rules greys a lorebook on other rules and says why, and every genre greys one whose rules it can't play (**Incompatible**), with the reason. To make one now, press **Create a lorebook**, name it and press **Create**: it's chosen for you.
     - A lorebook you shared from a session lists here too. Choose it and **How it starts** unfolds: **Continue the latest line** picks up the line played most recently, where the story stands now; **Branch off at a point** lets you pick a line and a date, and the first time the new session writes to the lorebook, a new line forks there, carrying the session's scenes not yet compiled. On a lorebook that keeps a timeline the line always forks at a date, and the write is refused while the story has none (see [Which line a session reads](./lorebook-time.md#which-line-a-session-reads)).
   - **Comes with ‹plugin›.** Lorebooks a plugin (or Serene Pub itself) provides, one group per plugin. You read them directly, like your own.
   - **Shared by ‹name›.** Lorebooks people shared from their sessions, one group per person. The new session starts on a copy; theirs stays as it is.
   - **Start blank.** The session's lorebook is [its own notes](./lorebooks.md#your-sessions-own-notes), where it keeps its world, playing the rules you pick, best fit first; **Incompatible** rules are greyed with the reason. A New world start needs a lorebook or a starter lorebook, so it isn't offered there.
   - **Start from a starter lorebook.** When the pub has [starter lorebooks](./lorebooks.md#starter-lorebooks), pick one and the session starts with its world, cast and rules copied into its own notes (one on rules the genre can't play is greyed, as above). To keep that world as a lorebook later, use **Share as a lorebook** in the session's settings. A Freeform one unfolds **Play it with** too.

   With [advanced controls](./themes-and-settings.md#show-advanced-controls) off, **Play it with** under a Freeform lorebook, a starter lorebook's rules choice, the whole **Start blank** group with its rules list, the list of what the rules tell in words, **How strict** and a genre's separate **Rules** card are hidden; the session preset, the lorebook choice, starter lorebooks, the creation modes and the start asks stay, and the sentence saying which rules the session adopts stays as plain text. A Freeform lorebook then plays the rules the preset suggests, or else the genre's usual rules.

   Leave the card alone and the session starts blank (in [its own notes](./lorebooks.md#your-sessions-own-notes)) on the rules the preset suggests, or else the genre's usual rules; a preset only suggests the rules, so you can always pick others the genre can play. **How strict** is **Words only**, **Rules** or **The rules decide**, with the genre's default already chosen. Rules that decide nothing themselves (**Freeform**) play **Words only**, so with Freeform chosen the form doesn't ask, and a preset that sets it (Story's **Rule Based**) doesn't either. The rules can't be changed after the session starts; **How strict** can, in the session's settings, unless the preset locks it.
7. Press **Start**.

:::tip You should see
The session opens. In a Story session, each character's greeting from their card is already there, and the composer at the bottom reads *Write as* followed by your name or your persona's.
:::

:::warning If this didn't work
- **Start stays grey**: a required answer is missing, and the line under **Start** says which, such as *Add at least one character.* or *Choose who you play as.*
- **"No preset is available for this genre"**: an administrator hasn't enabled a preset for it. Pick another genre, or ask them. Administrators get a link straight to **Admin › Play › Presets**.
:::

### A timeline for a new session

🚧 Whether story time moves is the lorebook's [timeline](./lorebook-time.md#a-lorebooks-timeline), and the lorebook alone decides. The preset only picks the default for a session that starts on [its own notes](./lorebooks.md#your-sessions-own-notes): those start with a timeline when the preset's default is one. Story's presets, Chat and Guide start without, so messages show their real time; the Lair and Dungeon Crawler always start with one (see [Genres](./genres.md#the-basics)). 🚧 To keep story time in a Story session, switch **Keep a timeline** on the start screen (it shows when you start with no lorebook: **None**, **Start blank**, or none of your own yet; it is off unless the preset's default is a timeline), or switch the notes' **Timeline** on later in Book settings and then set its story clock, or start the session on a lorebook that keeps one. The Lair shows no switch and says *Lair always keeps story time, so this session's notes keep a timeline.* Dungeon Crawler has no lorebook step on its start screen, so it says nothing there; its notes always keep a timeline. A lorebook you attach, a copy (**New world**, a shared or starter lorebook), the next chapter and a branch keep their own switch. A session or lorebook that already exists keeps its switch: a Story session started before this keeps the switch it had.

The offer below shows only for a preset whose default is a timeline (today none of Story's; the Lair and Dungeon Crawler). When the preset plays best with a timeline and the lorebook you chose keeps none, a line under its row says *This lorebook keeps no timeline. ‹Preset name› plays best with one.* Then:

- **Your own lorebook, attached directly:** a **Switch the timeline on** button switches it on, and the line goes.
- **A copy (New world, or any shared lorebook):** *You can switch it on in the copy's Book settings.*
- **A lorebook that comes with a plugin, or one you can only read:** *Story time won't move in this session.*

You can always press **Start** without switching it. Nothing is shown the other way round: a preset with no timeline on a lorebook that has one plays as it does today. **Create a lorebook** on this screen asks **Keep a timeline**, off by default; that switch is for the new lorebook it makes, while the start screen's **Keep a timeline** is for the session's own notes.

### When the story begins

🚧 A new session on a lorebook that keeps a timeline always starts with a date:

- **The lorebook has a present** (its story clock, or its newest history entry): the session follows it and stores no clock of its own.
- **No present, but something on the line is dated** (a dated change, a cast member's dated version, an entry's Beginning, an arrival): the session's own clock starts at the latest of those dates.
- **Nothing on the line is dated**, which includes a session that starts on [its own notes](./lorebooks.md#your-sessions-own-notes): the session's own clock starts at **today's real date**, in the time zone of the session's owner (else the pub's), with no time of day. New notes and new lorebooks with a timeline use [The real calendar](./lorebook-time.md#the-calendar), so today reads as it does on your wall calendar.
- **Today doesn't fit the lorebook's calendar** (a calendar of its own with fewer months or shorter ones): you choose the date, and the session isn't started without one.

The genre's start can still set its own time: the Dungeon Crawler sets the clock to 08:00 on that first day. A session or lorebook made before this keeps what it had: nothing dates it for you.

When you choose a lorebook that keeps a timeline, the start screen says the date under it: *The story begins on ‹date›, where ‹lorebook› last was.* or *The story begins today, ‹date›.* **Change** opens the lorebook's **Pick a line and date** picker: choose a line in the tree, then follow its present or type your own date. When today doesn't fit the lorebook's calendar, the screen says *Today's date doesn't fit this lorebook's calendar, so choose the date the story begins on.* and **Start** stays grey, with *Choose the date the story begins on.* under it, until the **Story clock** holds a date the calendar has. Nothing is shown for a lorebook with no timeline or a starter lorebook. With no lorebook chosen and story time on, the screen says *The story begins today, ‹date›.* with **Change** to pick another day (**Year**, **Month**, **Day**) on [The real calendar](./lorebook-time.md#the-calendar); with story time off it shows nothing, and a picked date is never kept.

### How it starts

Under the genre, **How it starts** offers four ways to begin, each with its line:

- **New session**: a fresh story on the lorebook you choose. The world carries over; this session's own state starts empty.
- **New world**: copies the lorebook (or a starter lorebook) first, so this story changes its own copy of the world.
- **Branch**: picks up another session's history in a new session. The original stays exactly as it was.
- **Next chapter**: follows a session you're done with: it's closed out, and what its rules carry forward starts this one. Its messages stay behind.

A genre may suggest one; the row says **Suggested**, and you can pick another. **Branch** and **Next chapter** ask which session, from your own sessions of that genre. While you have none of that genre, both rows stay listed but greyed, and each says why: *You have no Story sessions to branch yet.* or *You have no Story sessions to follow yet.*

A genre's suggestion is already picked when the form opens, and you can change it. A genre never refuses a mode it didn't suggest.

**Next chapter** starts the new session's story clock at the old session's own clock; when the old session had no clock of its own (it followed its line's present), the new one follows the present too. It starts the new session with **Chapter begins.** as its first line (you can hide it like any line). What the old session's rules mark as carrying over comes with it: your seat's name and portrait, the stats those rules say follow the player, and any saved genre notes marked the same way. Nothing else is copied: no messages, scenes or history. Unless it is archived, the old session is [closed out](#close-out) first: what was played since its last scene becomes a closing scene, summarized for you to review. If it can't be (a reply is still being written, say), the next chapter isn't started and the form says why. Nothing else in the old session changes. If the old session's lorebook is its own **Session notes**, they become a shared lorebook first (what **Share as a lorebook** does), and both sessions read it. Its owner can also start a new session on it directly (continue the latest line, or branch off at a point); a lorebook someone else shared with you starts on a copy.

A **persona** is a character you play: see [Personas](./personas.md). You can play any of your characters, and one you pick becomes one of your personas.

### Send a message

Write in the composer and press **Enter**, or **Send**. Use **Shift+Enter** for a new line. On a phone, or when the conversation is narrow, Enter always adds a new line and you send with **Send**. While a reply is being written, or an action such as **Rest** is still on its way, **Send** becomes **Stop**. Anyone in the session can stop a reply that is still waiting, an action or a routine; only the person who started a line being spoken stops that one; administrators can stop anything. Stopping takes back nothing that already landed.

:::tip You should see
The character's name shows a small dot and a status, *Wren is thinking*, then *Wren is typing*, while the reply streams in below. A model that reasons first shows *Wren is reasoning* until its reply starts.
:::

While a reply streams, each update carries only the reply's text and reasoning so far. The whole message is sent once when it starts to arrive, and again when it finishes, is stopped or fails, so what you see at the end is exactly the saved message. A reply on a genre's channel where each person has their own lane streams only to that lane's person and the session's owner, as the finished message does.

Your draft is saved as you type, so it's still there if you reload the page or come back later.

If a message can't be sent — the session can't take it right now, or it waited too long for an answer — a short note says why and your text goes back in the composer, ahead of anything you typed since. Nothing you wrote is lost: the saved draft is only cleared once the message is in the conversation.

A genre can **close the composer** on a channel while it waits for something, for everyone or only for you: Dungeon Crawler closes **Story** for each player until their character is made. A closed composer is greyed, with the genre's actions under it, and says what it's waiting on in place of *Write as…*, such as *Waiting: Make your character on the Planner tab first.* (an [archived session's](#archive-and-unarchive) composer reads its sentence alone, without *Waiting:*). If a send gets through anyway, it's refused with the same reason and your text comes back. The turn controls (**Continue**) aren't the composer's and stay as they are. Only the genre opens it again; the owner is closed too.

### Attach images and files

Press **Attach** (the paperclip) in the composer's footer to pick files, drag files onto the composer, or paste a screenshot into it. Each file starts uploading at once and shows as a tile under where you write, with a bar while it uploads. Press a tile's **✕** to take it off. Then write your message (or don't: files alone can be sent) and press **Send**. If a file is still uploading, Send says *Uploading 1 of 2… Sends when done.* and sends by itself when it finishes.

What you can attach depends on the models that would read your message. To see what, open **More** (⋮) in the composer's footer and choose **What can be attached** (or press the question mark beside **Attach**, when the composer has no panels): it says, for example, **This reply can read: images · text files**, lists every kind with the reason a kind can't be attached, and closes with **Esc**. Hovering **Attach** says the same in short. When more than one model call reads the conversation, it lists each call and what it reads: the reply's (Story's Narrator, for example), then the session's actions that write with a model, by name (**Look**, **Build room**…), and **Form answers** (a character answering a question put to them). A kind can be attached when at least one of them reads it. A call that can't read a kind sees the file's name in its place, such as `[image: cat.png]`. Administrators also see which model each call runs on.

| Kind | Formats | Largest file |
|---|---|---|
| Images | PNG, JPEG, WebP, GIF | 20 MB |
| Text files | .txt, .md | 1 MB |
| PDFs | .pdf | 32 MB |
| Audio | MP3, WAV, OGG, FLAC, M4A | 25 MB |
| Video | MP4, WebM, MOV | 50 MB |

A message can carry up to 10 files. A file that can't be attached (an SVG, a kind nothing in this reply reads, one too big) is never uploaded: a tile says why, and clears itself after a few seconds. Location and camera details are removed from photos when they upload.

Files you haven't sent yet are still there when you reload the page. Unsent files are removed after 24 hours.

A sound you attach shows a player on its tile once it has uploaded, so you can listen to it before you send. Sent sounds and videos play where they were sent, under the message.

Sent files show under the message (see [Images and files on a message](#images-and-files-on-a-message)). To take one off a message you wrote, press **Edit** on the message and then the file's **✕**. To add a file, send a new message.

#### What the model sees

Each file goes to the model with the message it belongs to, not only with the newest one. So in a group session, an image Mara shared three messages ago still sits on Mara's line.

- **Images and PDFs** the model can read are sent to it as files, on their own message's turn. Only the last 10 messages send their images this way. Older ones are sent as their names, such as `[image: cat.png]`, so a long session doesn't resend every picture on every reply.
- **Text files** are put into the prompt as text, under the file's name, for every model. A long file is cut to about 4,000 tokens, and the prompt says it was cut.
- **Audio** goes to a model that can hear it (OpenAI's audio models, for example) as sound, WAV or MP3, within the same last 10 messages. A model that can't hear it is sent what it says instead: when an administrator has filled the **Transcription** loadout, the reply first writes down what the recording says, once, and the model sees `[audio: note.mp3 — "Meet me at noon."]`. With no Transcription model, it sees the name, `[audio: note.mp3]`, and the prompt details say why.
- **Video** can be attached and plays under the message, but no model is sent one yet: every model sees its name.
- **Anything a model can't read** is sent as its name, with the description you gave it, such as `[image: cat.png — a grey cat]`. A model that can't see images still knows one was shared.
- **Files that don't fit.** Pictures and sounds count toward the model's context window like text does. When the prompt with them is too big, the oldest ones are sent as their names first, before any of the conversation is left out, and the prompt details say how many.

An image on a character's line, such as a generated picture, is sent with the next message from you, because models accept images only on your turns. A character's earlier **spoken reply** goes back to the model as the words it said, not as sound.

The same goes for every action that writes with a model and reads the conversation: Story's **Look**, **Rest** and **Time passes**, the Lair's **Build room**, **Trigger trap**, **Reveal** and the rooms the Castellan drafts, the tool loop, and a character answering a form. Each judges by its own model, so a Look on a model that sees images gets the picture even when the reply's model gets its name.

A **summary** reads your files as names: each file is written after its message's text, as `[image: cat.png — a grey cat]` or `[file: notes.txt]`, so a message that is only a picture is summarized as that picture, not skipped. See [Summarization](./summarization.md).

Both numbers are settings of each pipeline that places files: **Media lookback** (how many recent messages send their images) and **Text file budget**, on its **Place attachments** step. A context template written without `{{{attachments}}}` in its message loop sends no files, and the prompt details say so.

### Try another reply

Not happy with a reply? Hover it (or tap it on a touch screen) and press **Regenerate** to have it written again, or use the arrows beside its time to **swipe**: the right arrow on the newest version writes a new one (on a reply with one version, pointing at it says *Write another version; this one is kept*), and the left arrow steps back through earlier versions. Each version keeps its own spoken audio: stepping to a version that was never read aloud shows no audio for it, and stepping back shows that version's own. See [The message menu](#the-message-menu).

## The session screen

The bar across the top shows the session's name, the faces of its cast (a dot marks whoever is up next), and its genre.

On a phone (or any bar narrower than about 640px) the name comes first and keeps its room: the genre steps out, the faces give way before the name does, and **Back**, **Forward**, **Settings** and **Layout** move into one **⋯** menu (*More actions for* the session) at the right of the bar.

If the session's preset runs a pipeline that is no longer available, one line under the bar says the session is running the genre's default pipeline instead; administrators also get a button that opens the preset to fix it. Its **✕** hides it until you next open the session.

Want the room? The small double arrow at the bar's top right (**Hide the session header**) rolls the bar up, along with any strip your layout has across the top. A small tab at the middle of the top edge (**Show the session header**) brings it back; while the bar is hidden, the Jump search pill steps out too (Ctrl K still opens Jump). This browser remembers your choice.

Below it is the conversation, and at the foot, the **composer** where you write. Its footer holds, left to right:

- **Your persona**: the face and name you're writing as. When more than one of your personas is in the session, click it to switch (see below).
- **Attach** (the paperclip): adds images and files to your message (see [Attach images and files](#attach-images-and-files)).
- **Preview** (the eye): shows your draft formatted as it will appear. Press it again to go back to writing.
- **More** (⋮): the composer's panels: **Lore** and **Statistics** (see [The composer's panels](#the-composers-panels)), and **What can be attached** (see [Attach images and files](#attach-images-and-files)). When you have no panels, More would hold only **What can be attached**, so that is its own button (the question mark) instead.
- **Send**, or **Stop** while a reply is being written or an action is on its way (a waiting reply, an action or a routine: anyone in the session; speaking a line: whoever started it; administrators: anything).

The first time you focus the composer on a computer, a hint under it says *Enter sends. Shift Enter for a new line.* once.

Just above the composer runs the **turn line**: one row saying who is next, and what is happening.

- On the left, what needs saying: the pill *Last run failed* (point at it for the reason) with **Try again** beside it, and **Review 2 changes** when the AI has proposed changes that wait for you. While a reply is being written the left side says nothing about it: the reply's own row says *Wren is typing* beside the name, and the card above the composer names what you are waiting for (*The reply*). Once the reply is written, the card says what the run is still doing, such as *Looking back over the story*. Once a reply is written it stays quiet: the newest reply's **⋮** menu says how long it took (*Replied · 6.2 s*, for replies written while you were watching), and administrators find **Inspect run** there, as on every reply (see [Inspecting a run](./pipelines.md#inspecting-a-run)).
- Beside it, the session's **background runs** in progress, one item each: the name (*Note what changed*, *Summarizing Scene 3*), what it is doing (*working* when it says nothing more), how long it has run (*12 s*, *3 min*), and **Stop** when you may stop it (your own runs, an administrator's any; a routine or action can be stopped by anyone in the session). A run a reply caused says so (*reading Wren's reply*); a run waiting for your review reads *waiting for review* and has no Stop. Past three, the rest are behind a count (*2 more*) you open in place. A run that ends stays for a moment (*Note what changed finished*) and then goes. Speaking one line shows on that line only. Nothing here toasts, and writing a line is never held by background work.
- On the right, who is due next, with **Someone else** (which also holds the session's **Narrator's turn** for its owner: see [What runs between turns](./genre-story.md#what-runs-between-turns)) and **Continue** (see [Who is due next](./group-sessions.md#who-is-due-next)), and who else is typing. When nobody is lined up it reads *Waiting for a message — or pick who speaks next*, with **Pick**; on a phone, *Your move, or pick who speaks*. While a reply is being written it offers **Stop** (unless the composer under it shows its own Send and Stop: see the Composer's **Show the Send button** in [Session layout](./session-layout.md#the-composer-and-the-turn-line)); after one fails, **Try again**. In the Lair, when the plan waits for a seated player it reads *Waiting for Maren*, and the session's owner also gets **Continue**, which moves past them: *Continue moves past Maren: their turn is skipped this round.*

**What waits while something runs.** While an action, a routine or a reply is running, **swipe**, **Regenerate**, **Regenerate the last turn**, **Back** and **delete** wait: their buttons are greyed and the server refuses them with *Wait for ‹name› to finish, or stop it first.* Stop the run (see above) to go on; nothing is stopped or taken back for you. An action or routine that holds them is listed on the turn line from its start to its end, so a greyed button names a run you can see and stop. Pressed just after a turn, they first give that turn's own background work a few seconds to finish. **Edit**, **Forward**, sending a line and **Continue** never wait. A run that is waiting for your review holds nothing, and neither does speaking a single line.

A message taller than most of the screen shows an arrow at its foot (**Back to the start of this message**), which scrolls the conversation up to where the message begins.

Clicking a message's picture opens a gallery of that character's or persona's images. Clicking their name opens them as this story knows them: their [cast member](./lorebook-cast.md)'s page in the Lorebooks panel, in whichever lorebook the member lives (the session's own Session notes included, for the session's owner), with **Edit the card** there when the card is yours. A guest who can read the host's lorebook gets the same page read-only (never the session's own Session notes: for a cast member of those a guest gets the read-only sheet below); when the member is played with the guest's own card, a line says so (_Bianca lives in Hana's lorebook Porto Alto; your card seeds them._) with **Edit my card**. A guest who can't open that lorebook gets a read-only sheet in the Sessions panel instead: the member's name, face and the parts they tell in their own words. Someone whose seat has no cast member yet opens their card in the [Characters](./characters.md) view. Either way you keep your place. Pressing a persona in the **Who's here** widget does the same.

You can move the conversation and add other widgets around it: see [Session layout](./session-layout.md). Story and Lair sessions start with some placed for you, such as the party's stats and, in a Lair, the dungeon's rooms (see [Layouts](./session-layout.md#layouts)).

Some genres keep more than one channel. A Messages widget shows each channel it holds as a [tab](./session-layout.md#channel-tabs) above its log (the Lair's *Story* and *Sanctum*), and a layout can give a channel its own panel instead: the *Manuscript* of the Writing Room (a genre that comes from a plugin), which reads as one block of prose (the Messages widget's [Folio](./session-layout.md#what-the-messages-widget-offers) presentation) rather than as rows of messages.

A channel can belong to the session's owner alone. The Lair's Sanctum is one: guests never see its messages or its tab, and can't write there. A guest's first visit to a Lair opens its **Party** layout, which has no Sanctum (see [The Lair](./genre-lair.md#whats-on-the-screen)).

While something runs on a channel you can't read (a reply on the owner's Sanctum, or on another player's own lane), you are told only that the session is busy: *Something is happening elsewhere.* shows where runs in progress show, with no name, no channel and no **Stop**, and the session's row in your session list says the same. A run that holds nothing (one waiting for a review, or speaking a line) is not mentioned to you at all. Until it finishes your composer waits, as it does for any reply, and a swipe, regenerate or delete is refused with *The session is busy.* A plugin's events from that run reach only the people who can read the channel (see [Plugins](./plugins.md#events-a-plugin-records)).

### Images and files on a message

Images and files on a message (a generated image, or a file sent with it) show as a row of square tiles below the message, outside its card or bubble. Every image is a square thumbnail, even when there is only one, and past six the rest fold into a count such as **+3**. A file is a tile of the same size with its name and size: click it to download it. If a file was deleted from **Settings → Media**, its place says *File no longer available*.

Click an image to open it full size. With more than one, use the arrow keys, the arrows at its sides, or swipe on a phone to go through the message's images; the counter says which one you are on. **Download** saves the file, **Info** shows what is known about it — for a generated image its prompt, seed and model, for any file its name, type and size — and **Esc** closes it.

An image or file follows its message: you can open it, by its link too, only if you can read a message that carries it. A picture on the owner's Sanctum is the owner's, and one on a player's own lane is that player's and the owner's; a picture carried on a channel everyone reads is everyone's, wherever else it also appears. A file you attached in the composer and haven't sent yet is yours alone, the session owner included. A picture that belongs to the session but is on no message (the backdrop, a generated picture before it lands) is everyone's in the session. Whoever uploaded a file can always open it, and a character's pictures follow the character. A file you may not open answers as if it didn't exist.

To find a picture again without scrolling, add the **Album** widget: it gathers every picture in the session, newest first (see [Session layout](./session-layout.md)).

A session can also have a **backdrop**: one picture that sets the scene, shown by the **Backdrop** widget. The [Scene](#scene) action or you can set it; the session's owner changes or clears it from the widget, and everyone in the session sees the same one (see [Session layout](./session-layout.md)).

### Switch which persona you write as

If you hold two or more seats in the session, the name in the composer's footer has a chevron. Click it (**Switch persona**): it lists every seat you hold here, each persona with a card and each seat with a name but no card. Pick who to write as next. A benched seat isn't listed. The choice lasts while the page is open; after a reload you start from your first seat.

A guest who has no persona in the session yet sees *Add a persona to this session to send messages.* with an **Add your persona** button instead. A guest whose seat has a name but no card (a genre that names your seat, like Dungeon Crawler) writes as that name instead — no persona needed. In the Lair, a guest's story composer starts as **Take a seat**: name the character you'll play, or press **Play one of your personas instead**. A seated player's lines are their character's turns, never the game master's direction. Naming your character also creates a cast member for them in the session's lorebook, one per named seat (a new character after a death gets its own).

If nobody is chosen for you to play as and you press **Send**, the **Choose who you play as** picker opens instead of sending. Your message stays in the box: pick someone, then press **Send** again.

## Actions

In the composer's bottom row, beside who you write as, is **Actions**. Click it to open one row of buttons for this session above the text box, all alike:

- first, the **turn controls**: **Continue**, **Pick who speaks** and, in Story, **Regenerate** for the last reply (see [Group sessions](./group-sessions.md#continue-and-pick-who-speaks)). Each one steps out of the row only while the same button is on screen: **Continue** while a turn line is placed in the layout for this channel and offers it, **Pick who speaks** while that line offers **Someone else** beside a next speaker on this channel, or **Pick** when nobody is lined up, and **Regenerate** while the newest reply shows its own. With no turn line placed, after a failed reply (the line then offers **Try again**), or while the round waits for someone (the line then says *Waiting for* and a name), the buttons stay here. In the Lair and the Dungeon Crawler, **Regenerate the last turn** is not here: it is the third press in the session header (see [Back and Forward](#back-and-forward));
- then what the genre offers: in Story, **Narrate**, **Side character**, **Image**, **Scene**, **Look**, **Rest** and **Time passes…**; in the Lair, **Nudge**, **Whisper**, **Trigger trap**, **Reveal**, **Roll** and **Build room** (the session's owner's, by preset);
- **Routines**, for the session's owner: the session's [routines](#routines) that aren't Off; pick one to run it now;
- then **More**, which lists every action, including ones without a button of their own.

Hover any button to see what it does. **What do these do?** (the **?** at the end of the row) lists every action the session offers you right now, with a sentence each. A greyed button says why in its tooltip, such as *wait for the reply to finish*.

An action that needs words from you opens a small window asking for them.

### Image

**Image** asks *What should the image show?*, draws what you describe and posts it in the session as a message. It draws with the pub's **Images** [loadout](./connections.md#loadouts) (the model on a connection that pictures run on); while it is empty, the run ends with a sentence saying an administrator has to choose one (see [Images](./images.md#when-it-says-no-model-is-set)).

### Scene

**Scene** draws the scene as it stands, with one press and no window. Story sessions offer it. It reads the last few messages (six by default) and how everyone in the session looks (each character's and persona's likeness, from the **Likeness** tab of their card), asks the model for a picture description, then draws a wide picture. Each person's likeness image is sent along so the picture can resemble them, when the image model can take reference pictures; someone with no likeness image sends the face the lorebook's cast gives them, else their avatar. A character whose card changes later in the story (a dated card in the lorebook's cast) is drawn with the card they have at the session's point in time.

By default the picture is both posted in the session as a message and set as the session's **backdrop**. An administrator can change that in **Admin › Pipelines**, on the **Illustrate scene** pipeline's **Placement** step: **Post it**, **Backdrop** or **Both**. The **Backdrop** widget's **Illustrate** button runs the same action but only sets the backdrop, and posts nothing.

Scene is offered in Story sessions. Getting pictures working, and giving characters a likeness, is in [Images](./images.md). For administrators: the description runs on the **Scene prompt** [loadout](./connections.md#loadouts) and the picture on the **Scene** loadout; one left unfilled runs on **Reply** or **Images** instead.

### Time passes…

**Time passes…** moves the session's [story clock](./lorebook-time.md#the-story-clock) on, or back, by as much as you choose: a number, a unit (minutes, hours, days, months or years) and **Forward** or **Back**. It opens at one hour forward. Nothing is posted in the conversation and no model is asked; the next line carries the new time. Chat and the Lair offer it, and Story's **Time passes…** does the same after its state-keeper has said what the world does over that span (see [Story](./genre-story.md#actions)). 🚧 On an older story with no date at all it is refused with *This story has no date yet, so its clock can't move. Set the story clock in the lorebook's Book settings first.* Pressed before the session has any line at all, the move shows at the head of the conversation. The move shows under the message as *Time passes: 1 hour (…)*, and deleting that message takes it back (see [The story clock](./lorebook-time.md#the-story-clock)). Moving the clock this way can [suggest a new scene](#when-a-new-scene-begins) at the next line. 🚧 **Back** past dated things this session has written is refused, and sends you to **Move the clock…** in the Chronicle, which asks what happens (see [On revision](#on-revision)). On a lorebook with no [timeline](./lorebook-time.md#a-lorebooks-timeline) it is refused, and the clock stays where it is.

### Slash commands

Type `/` at the start of an empty draft to open a list of every action, by its slash name. Keep typing to filter it (`/nar` narrows to Narrate and Side character), use **↑** and **↓** to move, **Enter** to run, **Tab** to complete the name, and **Escape** to close the list. A name typed in full, such as `/narrate`, runs when you press Enter: an action that needs nothing more, or whose text is optional, runs at once (`/narrator` narrates straight away; `/room` lets the model describe the room), and only one that must have text, or must know who hears it, opens its window first. Running a command never sends your draft as a message.

**Add text after the name** for an action that asks for it: `/narrate the storm breaks` runs Narrate with *the storm breaks* as its direction. The list shows what each command takes, such as `/nudge <direction the party should feel>`, with square brackets when the text is optional. A line under the composer says what Enter will do.

- `/nudge` alone opens the action's window, as its button does.
- An action that also asks *who*, such as the Lair's `/whisper hold the line`, opens its window with your text filled in.
- An action that takes no text refuses extra words: *`/advance` takes no text*. Nothing runs, and your draft stays.
- A command that runs clears the composer straight away. If the run is refused or fails, your text comes back (unless you've started typing something else), so you can try again.
- On a phone, press **Send** to run a command.

Serene Pub's own commands have short names (`/narrate`, `/advance`, `/retry`); a plugin's start with the plugin's name (`/acme.roll`), and the list completes them for you.

## The message menu

Each message has a **⋮** menu on the right of its name row. Hovering (or tapping) a message also shows two quick buttons, **Regenerate** and **Edit**. While the newest reply is being written, its **Stop** is the composer's (**Send** becomes **Stop**) while a composer in the layout writes to this log and shows Send; otherwise (no composer placed, one writing to another log, **Show the Send button** off) or when it is not the newest, the message shows a **Stop** button of its own.

| Action | What it does | Where it works |
| --- | --- | --- |
| **Stop generating** | Stops the reply being written, keeping what arrived. | The message being written |
| **Regenerate** | Writes the reply again, in place. | The newest reply |
| **Extend** | Carries on writing the reply from where it stopped. | The newest reply |
| **Swipe** (the ‹ n / m › arrows) | Steps between versions of the reply, or writes a new one. | The newest reply, and greetings |
| **Edit** | Rewrite the message in place, then **Save** or **Cancel**. | Any message, while nothing is being written |
| **Hide** / **Unhide** | The message is *hidden from the story*: it stays on screen, dimmed, and the characters no longer read it. What it changed stays. | Any message |
| **Delete** | Removes the message for good, after you confirm. Off unless the session's genre (or an administrator) adds it: see [Deleting a message](#deleting-a-message). | Where the genre offers it |
| **Branch from here** | Starts a copy of the session ending at this message. | Any message (owner only; needs [advanced controls](./themes-and-settings.md#show-advanced-controls)) |
| **Select for summary** | Starts choosing messages to summarize into the lorebook. | When the genre keeps lore |
| **Start scene here** | Starts a scene at this line; an open scene ends at the line before. See [Scenes](#scenes-start-and-end-them). | Sessions you own, where the genre keeps scenes |
| **End scene here** | Ends the open scene at this line; what follows depends on [how scenes begin](#when-a-new-scene-begins). | Lines of the open scene, as above |
| **Change sprite** | Picks the face shown with this line. | Characters with [sprites](#sprites) |
| **Inspect run** | Shows every step of the run that wrote this reply and, on a failed reply, why it failed. | Administrators |
| **Prompt details** | Shows the prompt this reply was written from. | An administrator who is in the session (as its owner or as a guest), with context debugging on |

Genres and plugins can add their own entries, such as the Lair's **File as a room**. Who may use each action on whose message is set out in [Who may change a message](./session-actions.md#who-may-change-a-message): in short, your own persona's lines are yours, and a character's replies are the session owner's or the character's owner's.

Small marks in the name row tell you more: a handshake for a **greeting**, a ghost and *Hidden from the story* for a **hidden** message, and **Stopped** for a reply you stopped. A message **in a scene** sits under that scene's divider, which names it; some message styles also edge it in the scene's colour. The time shown is when the message was written; for a reply, when it last finished being written (a retry, a regenerate or a new version moves it; an edit does not). Older replies show when they were first written.

### Back and Forward

To take back what just happened, use **Back** (the curved arrow pointing left) in the session's header, at the top right beside **Settings** and **Layout** (on a phone, the first item of the header's **⋯** menu). In **Story**, each press of Back takes one message, the newest, with any line filed on it (*Time passes*, a note), and the button reads **Back one message**. That holds for any message: a character's greeting, and a reply written before you have said anything, can be taken back too, down to a session with no messages. In the other genres (the Lair, the Dungeon Crawler, …) it takes the last turn: your line and every reply that answered it (at a table of several players, the whole round). What that message or turn changed goes back with it: stats, items, a side of a tie, moves of the story clock, the scenes it began or ended, and what it wrote in the session's own notes. What it wrote in your lorebook goes back too while the lorebook still says exactly what it wrote; if it was changed since, it stays and says so (see [Changes from a replaced reply](./lorebooks.md#changes-from-a-replaced-reply)). What a button you pressed changed in the session's data goes back with Back past it. Three things stay: a value that lives on your own lorebook, which is the book's (see [Your session's own notes](./lorebooks.md#your-sessions-own-notes)); the stats recorded onto the lorebook when you captured or ended a scene; and a lorebook row a button filed on its own, such as **File as a room**, along with a value you set yourself on a widget. The characters no longer read it, and the conversation shows the story as it stood before. Press **Back** again to go back further. Point at **Back** to see what it will take (*Back: the newest message (Ash)* in Story, *Back: your line and 2 replies (Ash, Birch)*, and at a table *Back: 2 lines and 3 replies (Ash, Birch)*).

**Forward** (the arrow beside it) brings the last turn you took back into the story again, with everything it changed (in Story, the last message: **Forward one message**). Point at it to see how many are ahead (*2 turns ahead*, or *2 messages ahead* in Story).

**When Serene drafts a character or a lorebook.** In a Guide session, ask Serene to make a character or a lorebook and she drafts one. By default it is added to your library at once. Your **Library write mode** (Settings › User) can change that: **Review** keeps it in the session as a proposal with **Accept** and **Reject**, and nothing is added until you accept; **Off** adds nothing, and the session says so beside the reply (*Drafted a character, not added: …*). Either way, **Back** takes it back: a character or lorebook made by that turn is removed from your library, and **Forward** puts it back.

While you're back, the composer says so: *2 turns ahead will be replaced if you write now.* (*2 messages ahead…* in Story), with **Forward** beside it. Writing anything new (a line, **Continue**, **Regenerate**, an action) replaces the turns ahead: they're deleted for good and the story goes on from where you are. That's the one way messages are deleted unless the genre offers **Delete**.

- Only the session's owner presses Back and Forward. Everyone else sees the note in their composer while the owner is back.
- Back and Forward wait while a reply or an action is still running, not only while the reply's text arrives: they stay grey, with *Wait for the reply to finish.*, until the reply has finished filing its notes too.
- They work on the story itself, not on side channels: private messages stay as they are. 🚧 In a genre that declares more than one story channel (none of the shipped ones does), Back takes the newest turn of the story channel you are writing on, and leaves newer lines on the others as they are; from a side channel it takes the main story's. Forward brings back what Back took last, whichever channel it was on, and writing on any channel replaces the turns ahead.
- In the genres that take a whole turn (the Lair, the Dungeon Crawler), the opening stays: Back goes back to your first line, no further. In Story, Back keeps going, one message at a time, greetings included. Taking back a greeting does not undo anything else that starting the session set up.
- In a [branch](#branch-from-here), Back goes back to where the branch began. To go further, open the session it was branched from. A branch is the way to keep both versions of a story.
- The turns ahead are kept when you leave and come back.
- Back refuses to go below what is in the lorebook. A summary you applied, or a scene's applied summary, fixes everything up to the newest line it was written from, and so does applying a session's changes to the lorebook, up to the newest turn whose change was applied, and, under **Full** on your own lorebook, a scene closing, up to the end of the scene before it, so the scene that just closed can still be walked back into (never past a turn whose change still waits; see [Bringing a session's changes into the lorebook](./lorebooks.md#bringing-a-sessions-changes-into-the-lorebook)). Back there says *This part of the story is in the lorebook now.* In the conversation, a quiet mark after the newest such line reads *In the lorebook up to here*. A summary the genre's routine saved by itself does not count: Back can go into that scene, which clears the summary until the routine writes it again (see [Summarization](./summarization.md#finished-scenes-summarized-by-themselves)). 🚧 In a genre that declares more than one story channel (none of the shipped ones does), each story channel keeps its own point: a summary or a scene closing fixes only its own channel's lines, so Back on another channel can still go back past it. Lines on a channel that is not a story channel go with the main story's, and the conversation draws each channel's mark at its own point. See [Summarization](./summarization.md#what-an-applied-summary-fixes).
- In a genre that keeps every turn as it is played, Back refuses outright: *This story keeps every turn as it is played, so there is no going back.*
- While the session is [archived](#archive-and-unarchive), Back, Forward and Regenerate the last turn are all greyed with *This session is archived. Its owner can unarchive it to play on.*

#### Regenerate the last turn

In the Lair and the Dungeon Crawler the header has a third press after Back and Forward: **Regenerate the last turn** (the circular arrow; on a phone, the third item of the **⋯** menu). Like Back and Forward it is the session owner's only, and it is shown only where the genre offers it; Story has no such press.

It takes the whole turn after your line, every reply of it, as Back does, and plays the turn again from its start. It asks first with **Regenerate the last turn?** and names what goes, for example *This deletes and rewrites: Narrator.* The box has **Don't ask again for this session**, then **Cancel** and **Regenerate**. Under [**On revision: Branch**](#on-revision) it branches first and plays the turn on the new branch, and the box adds *This will branch here; the old turns stay on the old branch.*

When the press is grey, its tooltip gives the first reason that holds: a reply or an action is still running (*Wait for the reply to finish.*); the reason the session's [action list](./session-actions.md#why-a-button-is-grey) gives; or the reason the session gives, such as *Nothing has been written yet, so there is no turn to regenerate.*, *Your line is the newest. Press Continue.*, or the lorebook and every-turn-kept sentences above.

### Hide or Back?

**Hide** keeps a message in the story's record but stops the characters reading it. It takes nothing back: what that message changed stays changed. **Back** takes the turn out of the story and takes back what it changed, and **Forward** can bring it back until you write something new.

### Deleting a message

Deleting is **off** in every genre Serene Pub ships. Hide a message, or use Back, instead. A genre from a plugin, or an administrator, can turn Delete on by adding a pipeline that carries out the deletion (see [Session actions](./session-actions.md#deleting-a-message-needs-a-pipeline)). Where it's on, **Delete** removes the message after you confirm and takes back everything it changed, like Back does, but for good.

### Regenerate, Extend and Swipe

These work only on the **newest** reply, never on your own lines (edit those instead).

- **Regenerate** replaces the reply with a fresh one.
- **Extend** keeps the reply and writes more onto the end: useful when it was cut off.
- **Swipe** keeps every version. The arrows show *2 / 3* and so on; on the newest version, the right arrow writes a new one. On a reply with one version, pointing at the right arrow says *Write another version; this one is kept*.

A regenerate, or a swipe that writes a new version, takes back everything the old reply changed before the new one is written: its stats, its suggestions, its moves of the story clock, the scenes it began or ended, what the rules moved for it (who holds what, a side of a tie and the words the tie shows on the lorebook), and what it wrote in your lorebook and in the session's own data, and the cards it drew from a deck. If two turns drew from one deck and you take back the earlier, its cards stay spent: the later cards were dealt from where the earlier draw left the deck. One move of the clock stays: a round's move, because the new reply keeps the same message and does not end the round again (see [The story clock](./lorebook-time.md#the-story-clock)). A genre may also keep its plan across a new telling, so the new reply tells the same turn again from the same plan; the Dungeon Crawler does (see [The Dungeon Crawler](./genre-dungeon-crawler.md)). Every open tab shows it straight away, and the new reply then makes its own changes. If the new version fails, the old reply's changes all come back.

**Back** takes back the same things, a whole turn at a time, and **Forward** puts them back (see [Back and Forward](#back-and-forward)). The one difference: Back, and Delete, also take the round's move of the clock and a genre's kept plan; **Delete**, where the genre offers it, takes them back for good. **Edit** changes only the words: what the reply changed stays as it is.

Your lorebook is never rewritten behind your back. Something the reply wrote there that someone changed since (by hand, or a later reply) stays as it is now, and the entry says *Written by a reply that was since replaced*, with **Revert** to put back what it held before and **Keep** to leave it. See [Changes from a replaced reply](./lorebooks.md#changes-from-a-replaced-reply). The session's own notes always go back.

A **greeting** is a character's opening line from their card, marked with a handshake. Swiping a greeting steps through the greetings written on the card; it never writes a new one.

### Branch from here

**Branch from here** asks for a title, then makes a new session holding every message up to and including this one, and takes you there. The original is left as it was. Leave the title empty to keep the original's name. Only the session's owner can branch, and only with [advanced controls](./themes-and-settings.md#show-advanced-controls) on: with them off, **Branch from here** isn't in the message menu. The branch's [story clock](./lorebook-time.md#the-story-clock) stands where it stood at that message. So do its decks, its rules' version and who is on the bench: they stand as they were at that message, whatever the original did afterwards. What a branch copies is listed in [Session actions](./session-actions.md#what-a-branch-copies).

### Select messages for a summary

**Select for summary** turns the conversation into a checklist. Tick messages (or use **Select all above** / **Select all below** on a message), then choose where the summary goes: **Scene**, **World lore** or **Character lore**. Messages already in a scene can't be picked again. See [Summarization](./summarization.md).

Where you can start scenes (see [Scenes](#scenes-start-and-end-them)), the bar offers **Mark as scene** first: the lines from the first you ticked to the last become one finished scene, with nothing summarized yet. Any run that's in no scene can be marked, an earlier stretch of the story too; a run that starts after the open scene began ends that scene at the line before. **Scene summary**, beside it, is the older way: the ticked lines become a scene and are summarized at once. Lines inside a scene, the open one included, can't be ticked.

### When a reply goes wrong

- **It's slow to start**: the status reads *waiting for the model* (another reply is ahead of it) or *loading the model* (the model is starting up).
- **It fails**: the message says in plain words what went wrong, with a **Retry** button. When the model can't be reached it says *Could not reach the model. It may not be running.*: an administrator is pointed to **Admin › Connections**, and anyone else is asked to let whoever runs the pub know. An administrator reads which connection and model failed, and what the service said, in **Inspect run** in the failed reply's **⋮** menu (see [Inspecting a run](./pipelines.md#inspecting-a-run)).
- **The server restarted mid-reply**: the reply keeps the text that had arrived and says *The server restarted before this reply finished.* Regenerate, Extend and Swipe work again straight away.

**Rolls under the fold.** A genre that keeps a table channel (the Dungeon Crawler's rolls, stakes and rests) draws each table line under the message it belongs to, folded to one line — *⚄ Attack 17 vs AC 14 · hit, 6 slashing* — that opens into the whole trace. A Messages copy's **Interleaved lines read as** setting shows them open instead, and a copy pinned to the table channel itself is the full log.

**Roll forms and outcomes.** In the Lair, the Oracle asks the game master to call a roll with a small form in the story (**Check**, **Difficulty**, then **Roll** or **No check**) and reports each result as a framed outcome line: what was checked, what it came to, what it was set against and how it came out. Lines like these are drawn as the rules speaking, quieter than the party's lines. The Lair's **Show outcomes** setting decides whether the AI party read the numbers or only how things went; the lines stay in the story either way. See [Rolls](./genre-lair.md#rolls).

Some models show their reasoning: it appears folded under **Reasoning** above the reply, filling in while the model reasons, and the reply starts below it once the model starts answering. The status says *Wren is reasoning* during that part. Reasoning is never sent back to the model. If a reply opens with the character's own name, like `Wren:` or `**Wren:**`, the label is taken off.

## Find your sessions

The **Sessions** view lists every session you own or were invited to, grouped under **Your turn** (the last message wasn't yours), **Recent** (the last seven days), **Older** and, last, **Archived**. An [archived session](#archive-and-unarchive) is never under **Your turn**, however it ended. The session you have open sits at the top.

Each row shows up to three faces from the cast (with *+2* and so on when there are more), the session's name, and one line under it: the last line said, then the genre when your pub has more than one, then when it last moved. Which sessions wait on you is said by the **Your turn** heading above them. While a reply is being written, the line starts with a small pulsing orange dot and the reply's status (*Jasmine is typing*). **Shared with you** marks a session someone invited you to.

Above the list:

- **New** starts a session.
- The filter box searches by session name, persona, character or tag. A character or persona is found by the name the session shows them by too: their cast member's own name or nickname in the session's lorebook. **Filter sessions** narrows to one genre or tag.
- **List view** and **Card view** switch between rows and cards. A card shows the lead character's picture, the cast's faces, the session's name and genre, whether it's your turn, and its last line. Until you choose, the list shows rows when it is docked beside a page and cards when it has half the window or more. The view remembers your choice in this browser.
- **All**, **Your turn** and **Favorites** switch between all sessions, those waiting on you, and those you've starred.

Clicking a session opens its details, at any width: its cast, last line, scenario, lorebook and who it's shared with. **Open session** at the top takes you into it, and **Edit** beside it opens its settings. An administrator sees two tabs there, **Details** and **Runs**: **Runs** lists the session's pipeline runs, newest first, with each run's steps and a way into the run inspector (the same list as the [Runs widget](./session-layout.md#the-widgets), a routine's skip, pause or note in its own words, never as **Stopped**). Picking a session in Jump (**Ctrl K**) goes straight into it.

With room for the details beside the list (at Half or in Focus on a wide screen), the view shows the session you have open in the story, with its row marked, until you pick another. With no session open and nothing picked, the list sits in the middle of the view.

Each row's menu offers **View**, **Edit**, **Star** / **Unstar** and **Delete**.

Opening the sessions list from a character's details, or from a character on the home screen, shows only sessions with that character, with a chip you can dismiss to see all. A session counts whether the model plays the character or a person does, so your own persona lists the sessions you play it in.

A plugin's game opens from the **Apps** view, not from this list; see [Apps](./getting-around.md#apps). From the game, **Load** opens this list showing only the game's sessions, with a chip you can dismiss to see all. Each save is an ordinary session, listed here with the rest. A game's New game makes your persona only when you press **Start**, and the world's own people join when the game says so.

### Delete a session

Choose **Delete** in a session's menu and confirm. The session and all its messages are removed for good. Scenes it saved to a lorebook stay there, with their name, summary and cast. Its **Session notes** go with it, unless a branch of it still reads them; they then stay, hidden, until the last such branch is deleted.

### Archive and Unarchive

The session's owner can **Archive** a session from the **⋯** menu of its details in the Sessions view. It asks first. When the session's genre has a [Close out](#close-out), the box reads *Archive this session? It becomes read-only until you unarchive it. Anything played since its last scene is summarized as a closing scene for you to review.* Otherwise it reads *Archive this session? It becomes read-only until you unarchive it.*

An archived session is read-only, and says so:

- The composer reads *This session is archived. Its owner can unarchive it to play on.*
- **Back**, **Forward** and **Regenerate the last turn** are greyed with *This session is archived. Its owner can unarchive it to play on.*, and so is every [action](./session-actions.md#why-a-button-is-grey).
- Its [routines](#routines) stop.
- The turn line (who is ready to continue) is hidden.
- An **Archived** mark sits beside the genre in the session's header, and the session moves to the **Archived** group in the Sessions view.

**Unarchive**, in the same menu, puts the session back as it was. Nothing was removed: an archived session is a session you have put down, not one you have deleted. An archived session is not an archived lorebook entry; the two have nothing to do with each other.

### Close out

**Close out** is in the same **⋯** menu, for the session's owner, and appears only when the session's genre offers it. It asks *Close out this session? What was played since its last scene becomes a closing scene, summarized for you to review before it goes into the lorebook.* Once it starts, it says how many closing scenes are being summarized for you to review. Nothing goes into the lorebook until you review the summary (see [Summarization](./summarization.md#close-out-and-the-catch-up-offer)). Three other things run it, each once, when the genre offers it: **Archive** (see above); **Catch up on ‹session›** in a newer session's header (see [Catching up on an older session](#catching-up-on-an-older-session)); and starting a **Next chapter** from the session, unless it is archived already (see [How it starts](#how-it-starts)). If everything played is in a scene already, it says so and does nothing. 🚧 In a genre that declares more than one story channel (none of the shipped ones does), each story channel's open scene is closed, and what was played on it filed as its own closing scene, on that channel; the summaries are written one after another, and the session keeps one *In the lorebook up to here* line for all its channels. When the session's close-out is switched off (its session preset drops it), Close out says *This session's close-out is switched off.* and files nothing.

### Catching up on an older session

When you start a session on the same lorebook line as an older session of yours whose last lines never reached the lorebook, the new session's header says so in one line, such as *Old Keep has 12 lines the lorebook doesn't have yet.*, with a button **Catch up on Old Keep**. Pressing it closes the older session out, held for your review as above. It asks nothing first, and you can dismiss the line instead.

### Every session on the pub

Administrators also have **Admin › Play › Sessions**: every session on the pub, whoever owns it, with its owner, genre, preset, number of messages and members, and when it last changed. Filter by owner, genre, preset or kind (_One character_ or _Group_), or search by name, owner, genre or preset. A session's preset links to that preset's page. The list is read-only: sessions belong to the people who made them, so there is nothing to add, edit or delete there.

## Session settings

Open a session's settings with **Settings** at the top of the session itself (on a phone, in the header's **⋯** menu; it opens straight on the **Settings** tab), or with **Edit** in the Sessions view: in a row's menu, or beside **Open session** in its details. A guest's button reads **Participants** and opens the participants list (see [Guests](#guests)). The owner's form has three tabs, and **Save** at the top. A dot on a tab means something there still needs an answer. Closing with unsaved changes asks before throwing them away.

Above the tabs:

- **Session name**: what the session is called in the Sessions view. It waits for **Save**.
- **Genre**, with **Upgrade to version 2** (or whichever version is newer), shown only when a newer version of the session's genre is installed. A session keeps its genre for life; upgrading moves it to the newer version and keeps the session and its settings. It happens at once.

### Participants

A guest sees every seat and who plays it, read-only except their own seats, which they change as [What guests may seat](#what-guests-may-seat) says.

*Changes here wait for Save — adding, benching, bringing back and reordering. Reassigning a benched seat's lines happens at once.* Someone added but not saved yet shows **Ready to add**, with a Remove ×; closing without saving drops it all. A saved seat is benched, never removed outright; only a benched seat with no lines can be removed for good. On the first start of this version, seats you had removed that have lines become benched, and removed seats that never spoke stay removed; sessions imported from 0.5.3 follow the same rule.

- **Characters**: the characters seated in the session, in cast order, with **Add a character** and the same picker as the start form. The picker lists the lorebook's cast first, under its name (**Session notes** when the session's lorebook is its own notes), then your other characters. A cast member with no character card is listed and handled like the others. Each saved row has a **Bench** button. A character someone plays says whose it is on its second line (*Mara's character*, *Your character*); one nobody plays (the owner seated it, so the story plays it) says nothing about a person. On a seat in play holding one of the owner's own cards, or a cast member with no card, the owner has **Played by**: **No one** (the story plays it) or a guest who plays, who then acts for it (sends as it, takes its turns); a seat holding the owner's card stays the owner's to change on its sheet. A character a guest brought, their own card, stays theirs. Removing a guest hands the seats they seated that hold the owner's card or a cast member with no card back to the owner; a seat whose person has left shows **Played by** with nothing picked, and picking **No one** returns it to the story. On the same seats, **Played by** also offers **You as a persona** or **‹Name› as a persona** (each guest who plays), which moves the seat out of the characters the story plays and into that person's personas; a character holding a guest's own card can only go back to that guest, as **‹Guest› as a persona**, and never to anyone else. Picking one shows a sentence in the row, *‹Name› moves to ‹Person›'s personas when you save. Its earlier lines stay as they are.*, with **Move** and **Cancel**; after **Move** the row says *Moves on Save*, and nothing changes until **Save**. After the move that person writes as it and takes its turns, and a question put to it waits for them to answer.
- **Personas**: who people write as, in one group per person (the owner, then each saved guest), headed by their name (**You** for your own), each holding the seats that person plays; your own group has **Add a persona**. The owner also sees a group for every guest who plays, even an empty one, and in each group they see has **Add a persona** (one of the owner's own cards, which stays linked), **Add a cast member** (one with no card) and a new seat's name with **Add a seat**; each joins on **Save**. Reordering (the arrows, or dragging) stays inside a group; a seat dropped into another person's group returns to where it was. Dragging a persona to **Benched** and back works for every group. A seat with a name but no card (Dungeon Crawler) is listed by its name: rename it in the box or bench it. The owner hands such a seat, or a persona with one of the owner's own cards, to someone else with **Played by** (**You**, or a guest who plays): that person writes as it and takes its turns, and the card stays the owner's. A guest's own persona stays with them, except that you can give any persona that has a card or a cast member to the story: **Played by** › **No one** moves it to **Characters**, with the same sentence, **Move** and **Cancel** (*‹Name› moves to the characters the story plays when you save. Its earlier lines stay as they are.*), and it waits for **Save**. After the move its person no longer writes as it in this session, and a question put to it is yours to answer. Whatever a move does, earlier lines stay exactly as they were: a person's typed lines stay theirs to edit, and the story's lines stay the story's. A move is not offered for a seat with a name but no card or cast member, or for a card or cast member that already has a seat of the other kind; it is refused, in words, during that seat's turn, while a reply is being written, and when the genre has no seats of that kind. Only the owner moves seats. A guest can change only their own. Adding a persona that is benched in the session brings its seat back.
- **Envoys**: characters this genre brings along, such as a narrator or the Lair's Castellan. Switch one on to include it; a guest sees them as *In this session* / *Not in this session*. An envoy is never benched. See [Envoys](./genres.md#envoys).
- **Benched**: once the session has any saved seat, this section lists the seats that are in the session but out of the turns: *In the session, out of the turns. Their lines stay theirs.* Its two lists, **Characters** and **Players**, hold the benched seats, each row saying whose it is. **Bring back** (or dragging the row up to the seated list) returns a seat to the end of its list; dragging a seated row down benches it. A row's **⋯** menu (*More actions for ‹name›*) has **Reassign…**, which hands the seat's lines to someone else at once, and **Remove**, which asks first and appears only on a benched seat with no lines. A seat whose story ended (a Dungeon Crawler death, or a genre's bench) shows a skull and *Fell in the story*; moving one back says *They come back as they are; their story still says deceased until you change it.*, with a link to open it in the lorebook when it has one. If Save refuses a change, a toast says *Seat not benched or brought back*.
- **Guests**: other people invited to the session (see [Guests](#guests)). Only the owner can add or remove them; a guest sees the guests' names and nothing to add or remove. A genre that is yours alone (the Guide, Chat) has no Guests card. Under the list, once the session has a guest (one added and waiting for **Save** counts), the owner has two switches, both on until switched off, and each waits for **Save**: **Guests can bring their own characters** and **Guests can take cast members** (see [What guests may seat](#what-guests-may-seat)). Only the switches for the seats the genre has are shown.

### Settings

The story, what your lines are called and the tags wait for **Save**. Everything marked **Applies at once** (the genre's settings and the routines, the stats, **Preset**, **Actions**, **Pipelines**, **Rules options**) changes the session as you set it. Every control stays usable while a change saves; if you change one twice, your last choice is the one kept, and a change the server refuses goes back to what was saved, with the reason under it. A setting that depends on another, such as **Auto-advance runs** under **Auto-advance**, shows or hides as soon as you flip the one it depends on.

With [advanced controls](./themes-and-settings.md#show-advanced-controls) off, **Actions**, **How replies are made**, **On revision**, **Rules options**, **Pipelines**, the **Ask before regenerating a turn** setting and **Session data** are hidden; they keep their values and the session keeps using them. A line at the foot, *Some controls are hidden.*, turns them on. The name, the story, **Preset**, the genre's settings (with their **Advanced** fold), routines, stats, what your lines are called, tags, and the whole Participants and Privacy tabs stay.

From the top:

- **The story**: the **Scenario** and the **Lorebook**. The scenario is a few lines describing the setting or situation; the model reads it on every reply. Scenario appears when the session's genre has one (Chat, Story and the Lair do), or when the session already holds scenario text; the same goes for **Add a scenario** when you start a session. Once a lorebook is chosen, **Scenes**: where a new scene begins while you play, and when its summary is written (see [When a new scene begins](#when-a-new-scene-begins)).
- **Line** (which version of the lorebook this session reads) and **Story clock** (the in-story date), once a lorebook is chosen (see [The session's lorebook](#the-sessions-lorebook)); one button, **Pick a line and date** (**Pick a line** when the lorebook has no timeline), opens the line picker. Choose a line, then press **Follow the line's present**, or type a date (or slide to one of the line's dated points) and press **Use this date**; with no timeline press **Use this line**. Nothing changes until one of these is pressed, and **Cancel** closes without changing anything. A form you can only read has no button. With advanced controls off they are read-only: the owner reads *Turn on advanced controls to change them.*, and they still name the branch and the clock in the book's calendar.
- The session's stats, when the genre has them. These save as you change them.
- **Actions**: which actions the session offers, each with a line on what it does. Untick one to switch it off in this session. Actions the genre offers but the preset leaves out are listed under **Not in this preset**; an administrator can add one to this session.
- **Preset**, when the genre has more than one (Story, Chat, the Lair): which preset the session runs, with what a turn costs. Pick another and it applies at once. In Chat, change the **Tools** the preset picked and it reads **Custom**, with **Back to** the preset beside it.
- **The genre's settings**, headed by the genre's name (*Story settings*): whatever the genre offers, such as Story's **Auto-advance** and **Author's note**, **Minutes each round moves the clock** in Story and the Lair, Chat's **Tools**, and **How strict** where the genre plays by rules. Rarely-touched ones, and any a genre or plugin hasn't described, sit under a closed **Advanced** fold at the end of the block; a block with none shows no fold. A setting the preset or the genre locked shows read-only, with the reason, to the owner and to an administrator alike. See [Settings you can change, and why some are locked](#settings-you-can-change-and-why-some-are-locked).
  A setting that holds JSON (a genre or plugin can declare one) is a code field over the formatted JSON. Leave the field and text that is valid JSON is saved as that JSON, not as text; text that isn't valid JSON is not saved, and the field says what is wrong with it. A JSON setting has a size limit (16 KB unless its author sets another, never more than 256 KB), and may have a shape its value must fit; if the text is over the limit or doesn't fit, nothing is saved and you are told why. A JSON setting you can't change is shown as formatted JSON, read-only.
  Under *Turns*, the owner sets how turns start:
  - **Turn order**: *Who is prepared to speak next, and in what order.* A single choice among the genre's turn orders, shown only when the genre offers two or more. Story offers five (see [Group sessions](./group-sessions.md#choose-how-the-turn-order-works)); Chat, the Guide, the Lair and Dungeon Crawler offer one, so their sessions show no **Turn order**. It sits above **Auto-advance**, applies at once and shows no toast. Picking the genre's default clears the session's own choice, and so does **Reset**. The genre's own turn orders come first, under no heading, whoever made the genre (a genre made on this pub included); a plugin's sit under the plugin's name, and those an administrator's preset added under **Made on this pub**.
  - **Auto-advance**: *After you send, the next reply starts by itself. Off: nothing starts until you press Continue.* One on / off switch. A session from an earlier 0.6 pre-release that was on *Manual* turns under a preset or genre that locks **Auto-advance** on auto-advances after the upgrade, and a note in **Admin › History** names it. A session, or a session preset, that ran **Auto-advance** for the whole round in a genre that only offers the next turn runs to the next turn after the upgrade, and a note names each.
  - **Auto-advance runs** (Story): **Next turn** or **Whole round**, *How far it goes before waiting for you.* It shows only while **Auto-advance** is on. The other genres run one turn and show no control.
  When nothing will start by itself, the turn line tells the owner why; see [Nobody replies after I send](#troubleshooting).
- **A card for each pipeline the session runs** that offers something to set: the reply (Story's **What the reply reads**, the sprite choice), the turn order the session runs (who may take a turn; only its card shows), and each routine's own switches (**Note what changed**). Each card also holds a **Prompt** row for each model call that has a choice of prompt, named after the call. Only what your role can change is there.
- **Routines**: what runs on its own between turns, each **Off**, **Review** or **Full** (see [Routines](#routines)).
- **On revision**: what deleting or regenerating the latest turn does, and moving the story clock back past what the session wrote (see [On revision](#on-revision)).
- **Rules options**: how the session's rules play, when its rules offer choices (see [Rules options](#rules-options)).
- **Pipelines**: which prompt each model call uses, and for administrators the model and sampling (see [Pipeline settings in a session](#pipeline-settings-in-a-session)).
- **Tags**, which the Sessions view's search reads. See [Tags](./tags.md).
- **Session data** (below).

### Routines

A **routine** is a pipeline that runs on its own between turns: Story's **Note what changed** after each round, **Look back over the story** every five turns, **Summarize finished scenes** (a few rounds after a scene ends), Chat's **Remember things**. The **Routines** card lists the session's routines, each with what it does, **When it runs**, and three modes:

- **Off**: it doesn't run.
- **Review**: it runs, and holds what it would change for you to accept.
- **Full**: it runs and applies what it changes.

Anyone who can open the session's settings picks the mode; it applies at once, and **Reset** goes back to the preset's. A routine the preset leaves Off is listed, so you can turn it on. A line under a routine says when it is doing something: *Waiting to run*, *Running now*, *Needs a story clock* (a story-time routine in a session without one), *Unavailable: needs a model that can draw pictures.* (a routine whose model the pub doesn't have: it never runs until an administrator sets one), or why it has paused.

**When it runs.** A routine that runs after each turn or after each round (Story's **Note what changed**) has a **When it runs** choice on its row: **After each turn** or **After each round**. A **turn** is any line in the story, whoever says it; a **round** ends once everyone taking part has had a turn.

**Run now.** The session's owner can run a routine straight away: **Routines** in the composer's actions lists the ones that aren't Off; pick one and the line under it says *‹name› will run once the story settles.* A run started by hand still waits for the reply and anything else in progress to finish, and while the routine already has a run waiting, its item reads *— already waiting* and is greyed. Running one counts as something done in the session, so it also restarts routines that had paused for the three-day limit.

**When routines run.** A routine never runs beside a reply: it waits until every reply, action and event in the session has finished, and people's replies reach the model before any routine does, in every session on the pub. A routine acts as the session's owner.

**Routine groups.** Routines a genre or preset puts in one routine group come due together and count as one, and the card shows them as one row holding them: the routine group's name, *These routines come due together and count as one.*, **When it runs**, then its routines, each with its own mode. A routine group whose routines are all **Off** shows no row; its routines are listed on their own, so you can turn them on.

**Routines on the real clock** (every hour, daily at nine) run only while someone is playing the session, unless you switch on **Keep running while nobody is playing** at the foot of the card, with **For at most (minutes)** under it; it is off in every session until its owner switches it on, it is there only when the session has a routine on the real clock, and it is yours whether or not advanced controls are on. Switching it on sets the time to your own limit (or the pub's, if lower). Playing means you or a guest has the session's tab on screen and did something in it (a click, a tap, a key, a scroll) in the last 10 minutes; that is a different test from the three-day pause further down, which counts the time since anything was last done in the session. While it is off, such a routine pauses when nobody is playing (everyone left, hid the tab, locked their phone, or did nothing for 10 minutes) and says once *Paused: nobody is playing this session right now.*; it runs again within five minutes of someone playing. A page that was already open when the session gained its first routine on the real clock starts reporting at that routine's first pause, so the routine may say the pause once and run again five minutes later. Switched on, they keep running after everyone has left, and pause by themselves when nothing has been done in the session for that long (no line, action, form answer or settings change, whether or not anyone had it open), or after so many runs in a row, and the routine says why: *Paused: no one has played for 3 days*, *Paused after 12 runs in a row*. The next line, action, form answer or settings change starts them again. Set lower limits for your own sessions under **Settings › User › Background routines** (the pub's limits, shown there, are the most you can set). After Serene Pub restarts, they wait until someone does something in the session again (a line, an action, a form answer or a settings change), and nothing missed while it was down is run.

Administrators also get a **Cadence** fold on each routine: its timing's own settings (**Every how many turns**, or **Skip when the clock jumps more than …** for one on the story clock), **Allow stacking** (off: while a run is already waiting, another that comes due is skipped), and a real-time routine's own two limits. A routine in a routine group has no such fold; the routine group's row has one instead, **How they run**, with the same settings for the routine group and **Run its routines**: *One after another* (each routine finishes, or waits for review, before the next starts) or *Side by side* (all start at once, faster only where the model server takes more than one call at a time; two routines that both change state belong one after another).

What ran while you were away, what it wrote and what it skipped is in the **While you were away** widget, which you can add from the layout editor (see [Session layout](./session-layout.md#the-widgets)).

### Settings you can change, and why some are locked

A session's owner sees the settings the genre and its pipelines open to them; an administrator who owns the session sees them all; in someone else's session an administrator is a guest and sees none. A setting's value comes from the nearest of: this session, the preset, the genre's defaults, the setting's own default. A preset can **lock** a setting (a genre can too), and then the session keeps that value: the session's owner (an administrator who owns the session too) sees it read-only, with the reason, *Set by the session's preset.* or *Set by the session's genre.*, and changing it is refused with the same words. The lock also holds when the session plays: a value the session set before the lock is kept but not used, and comes back if the lock is lifted. The preset editor offers **Lock** on the genre's settings; a pipeline's own setting is locked where the genre's defaults, a preset's values for that pipeline or the pipeline's values on this pub lock it. A setting that can't change after the session starts is read-only afterwards. The model, sampling, loadouts and prompts' wording are never a member's to change; only administrators see the model, sampling and loadouts, and a session's owner may read its prompts' wording. See [Pipelines › Where a value comes from](./pipelines.md#where-a-value-comes-from).

### On revision

Every session has an **On revision** setting, whatever its genre. It decides what happens when you delete or regenerate the latest turn and play resumes from an earlier point (and, below, when you move the story clock back past what the session wrote):

- **Overwrite** (the default): the old turn is gone. For **Regenerate the last turn** that is exactly what [Back](#back-and-forward) does to it, whole turn and every reply, before the turn is played again. Everything it changed (stats, the story clock, what it wrote in the session's own notes, and what it wrote in your lorebook unless someone has changed that since) is taken back, and play goes on in the same session.
- **Branch**: the session is branched just before that turn. The old turn stays in the original session, untouched, and the screen moves to the branch (for **Regenerate** too: the turn is played again there, and a note says so), named after the session with its number (*Drowned King · branch 2*). The session's own notes are copied into the branch up to that point. In the session list the branch reads *Your turn*: nobody is waiting on the model. The branch's header and its session panel say *Branch of Drowned King*, and its world notes (the planner's notes, a crawl's leads) stand where they stood before the revised turn. The same is true when the turn is overwritten instead.

A branch made this way can be kept or deleted like any other. The delete confirmation says in one sentence which of the two will happen: *This will overwrite the last 3 turns. There is no undo.* or *This will branch here; the old turns stay on the old branch.* The **Regenerate the last turn?** box says *This will branch here; the old turns stay on the old branch.* under Branch, and adds nothing under Overwrite.

[Back and Forward](#back-and-forward) aren't a revision: nothing is lost until you write something new, and then the turns ahead are replaced in this session, whatever On revision says. To keep them, branch first.

🚧 **Moving the story clock back is a revision too** when it goes back past dated things this session has already written into its lorebook: a version of an entry, a cast member's version, a scene, a tie dated by its history entry. Moving it back past nothing the session wrote, moving it forward, and a lorebook with no [timeline](./lorebook-time.md#a-lorebooks-timeline) go ahead as before. Otherwise **Move the clock…** and **Follow the line's present** in the Chronicle, and the **Story clock** in the session's settings, ask first with **Move the story back?**, a sentence saying what happens, and the mode in force:

- **Overwrite**: nothing is taken back. The clock moves back in this session and play goes on at the earlier date; what the session wrote at later dates stays in the lorebook and reads again when the story reaches those dates. *This moves the story back before 3 things this session has written, the latest dated ‹date›. They stay in the lorebook and read again from their dates.* (Unlike a turn, where Overwrite takes the turn's changes back.)
- **Branch**: the session is branched at its newest message, the branch's clock is moved back, and the screen moves to the branch. The original session and its clock are left as they were. *This branches the session here and moves the branch's story back to ‹date›. What this session has written dated after that stays on the line it leaves.* The branch reads the lorebook's line up to the date it moved to; at its first write to the lorebook it gets its own line, forked at that date (move its clock again before that first write and the fork moves with it; on a lorebook that keeps a timeline the fork always has a date, see [Which line a session reads](./lorebook-time.md#which-line-a-session-reads)). Entries with no date (perpetual entries) and ties with no date read on both lines.

**Cancel** moves nothing. Things another session wrote never count. **Time passes…** with **Back** can't stop to ask, so a step back past this session's writes is refused with *This would move the story back before things this session has written. Use Move the clock… to choose what happens.*, and the line under the message says so; a pipeline or routine never moves the clock back past them on its own.

### Rules options

When a session's rules offer choices (Vis Itineris does; Story offers none), **Rules options** lists them, each with its choices and a line on what the chosen one does. Vis Itineris's are **Degrees of success**, **Actions a turn**, **Bonuses**, **At zero health**, **Holding a spell** and **Casting** (spell slots or spell points). A row of presets sets them all in one click: **Vis Itineris** (the rules as designed) or **Classic** (the reference rules as printed); a session whose choices match no preset says **Custom**.

A change applies at once, from the next turn, without **Save**. Only the session's owner can change them; everyone else in the session sees them. Each session keeps its own choices, and a session that changes its rules and changes back finds its earlier choices again.

When a session's rules have a newer version, its owner sees **Update rules to v…** under **Rules version** in the session's settings; the confirm lists what changes (the rules' own notes) before anything moves. Back undoes it. Until then the session keeps playing the version it started on: the pub keeps every published version of a ruleset, so an upgrade (or a newer publish) never changes the attributes or values of a game in progress, and a value you change meanwhile is kept when you do update.
A genre may update its sessions' rules by itself when they open; the session then says *The rules were updated from v… to v… when this session opened.* in one line at the top, which you can dismiss. The confirm ends *Back undoes this.*: Back puts the old rules version and the stats' values back together.

### Author's note

A Story session has an **Author's note**: your own note to the model for this session, such as what is true right now or where you want the story to go. Edit it under **Genre settings**, or in the **Author's note** widget beside the conversation: Story's default layout puts it on the left, as the **Scenario** and the note in a panel beside the stats (on a phone, under **Left**). A session whose layout you changed, or one opened before the widget was in the default, can add it from the tray (see [Session layout](./session-layout.md#the-widgets)).

- **Note**: the text. Leave it empty to send nothing. `{{char}}` and `{{user}}` work in it.
- **Messages from the end**: how far back it goes. **0** (the default) puts it at the end, right after the newest message and before the reply; **4** puts it four messages earlier. A session that already had a number saved keeps it, and so does a session imported from SillyTavern.

  At the end, the rest of the prompt stays the same from one reply to the next, so a model server that reuses its previous work (KoboldCPP, for example) only has to read the newest lines again. A note placed further back moves with every new message, and everything after it is read again.
- **Every how many replies**: **1** adds it to every reply; **3** adds it to every third one, counting the AI's lines so far (greetings included).
- **Sent as** (under **Advanced** in the widget): **System**, **User** or **Assistant**.

With [advanced controls](./themes-and-settings.md#show-advanced-controls) off, the widget shows the note only: **Messages from the end**, **Every how many replies**, their help sentence and **Sent as** are hidden, and saving keeps the stored numbers. The same settings stay in the session's **Story settings** in both modes.

It isn't the prompt's **Post-history instructions**. Those come with the pipeline and the character card, say how to reply, and wait until the conversation is long enough. The author's note is yours, and goes in from the first reply. When both land in the same place, the author's note comes first and the post-history instructions stay closest to the reply.

Only the session's owner can change it; guests can read it. Saving the session's settings only changes the genre settings you changed there, so a note you saved from the widget while the settings were open stays. If the note wasn't touched in the settings, they show the newer note, and the widget shows a note saved in the settings or in another tab straight away (if you were editing it there, your edit stays). To check whether a reply carried it, open the widget (its last line says what the newest reply did) or the run in the [run inspector](./pipelines.md).

Chat, the Lair and the Guide don't have an author's note.

### Privacy

What this session shows of your own characters and data, and to whom. It's read-only. A guest sees it at the foot of the participants list.

### Session data

At the foot of the Settings tab, for the session's owner. It lists what pipelines keep for this session: for Serene Pub and each plugin, every declared value and any value no one declared, what it is, who can see and change it, and its current value. Press **Refresh** to read it again after a turn.

A value declared as JSON is shown as formatted JSON and its shape reads *JSON*. A text value you're allowed to change has an **Edit** button. That's how you correct something no widget shows, such as the Lair Castellan's scratchpad. A value marked secret is never shown.

To keep a value on screen beside the story, add an **Annex** widget and set its **Key** to the value's owner and key with a dot between, such as `core.retake-quietly` (see [the widgets](./session-layout.md#the-widgets)). It shows only what the person looking may see.

## The session's lorebook

A session reads one [lorebook](./lorebooks.md): its world lore, character lore and history. It is chosen when the session starts, on the **Lorebook** card, and the session keeps it: the settings show it under **The story** as a line, not a choice (*This session reads ‹book› and keeps it. Share its notes to ‹book›, or merge ‹book› into its notes to make the story its own.*, or for a session whose lorebook is its own notes, *This session's lorebook is its own notes, and a session keeps the lorebook it started with. Share them as a lorebook to build on them in other sessions.*). A session that reads a book can **Merge ‹book› into these notes** to make the story the session's own (see [Bringing a session's changes into the lorebook](./lorebooks.md#bringing-a-sessions-changes-into-the-lorebook)). 🚧 What the session keeps for the book reaches it only when the book is its owner's to change: on a lorebook you don't own (one a plugin provides, say), the changes stay in the session's notes, and merging is the way to keep them as the session's story. To play the same world in another session, start a new one on the book; to build on a session's notes elsewhere, **Share as a lorebook** turns them into a lorebook of yours, and another session starts from a copy of it (the start screen lists a lorebook someone shared from their session under *Shared by* their name). A session started from a [starter lorebook](./lorebooks.md#starter-lorebooks) has its world in its notes from the first line; 🚧 so does one started on a lorebook that comes with Serene Pub or a plugin, which starts on a copy of it in its notes. See [Reading a book into a session](./lorebooks.md#reading-a-book-into-a-session). Under the lorebook, **Lorebook writes** says how much the session may write to it: the stricter of your own setting and the book's, and which of the two is holding it back when they differ (see [What a session may write](./lorebooks.md#what-a-session-may-write)).

Every session also owns a lorebook of its own, its **Session notes**, from the moment it is made (also when you import a session, and when you branch). It is born with the Gregorian calendar and no clock set. A session whose lorebook is its notes keeps its clock, scenes and summaries there; one that does read a book keeps there what waits for that book. You never pick it in a list: the Lorebooks view has a **Session notes** section for these books. See [Your session's own notes](./lorebooks.md#your-sessions-own-notes).

Once the session has a clock and scenes, the conversation shows the story's days and scenes. A date marks the first line of each new day in the story (the [story clock](./lorebook-time.md#the-story-clock) when the line was written); click it to open that day's history entry (in a session whose lorebook is its own notes, a guest's click opens nothing: the notes are the session owner's). Dates are written in the lorebook's [calendar](./lorebook-time.md#calendar-and-clock), with its month names (*5 Bloom, Year 412*); a lorebook without one writes them plainly (*Year 412, Mo. 3, Day 5*). A **scene divider** marks where a scene begins: its colour, its name, the day it began and how many lines it holds; point at the count to see who is in it (its cast; on a guest's screen, who speaks in it). The scene still going reads *since* its day and is marked **open**. A scene that began by itself (under **Automatic**, below) says why under its name — *Began by itself: the day changed* — and pointing at that says how to choose scenes yourself instead; a scene you started says nothing there. While the genre keeps the open scene's cast up to date, pointing at the count also says so, and how to stop it. Scenes summarized the older way, by picking lines, show their history entry's date above them instead. When such a history entry is finished, the line after it reads *Next: ‹date›* if a later entry exists; if none does, **Start a new entry** is in the **⋯** menu of the entry's last scene, for anyone who can open the lorebook (never a guest, in a session whose lorebook is its notes).

On a session you own, click a divider's name to rename it. Its **⋯** menu has:

- **End scene** (the open scene, at its newest line) or **Summarize** (a finished scene, in the same review as below; not offered when the session's summaries are **Never**, in a session that does not run **Summarize finished scenes**; a session that does always offers it). While a summary waits for your review it reads **Review summary** and opens that review;
- **Open in lorebook**;
- **Move start up one line** and **Move start down one line**, to nudge where the scene begins. You can also drag the divider by its grip and drop it between two lines: the scene then starts at the line below the drop;
- **Reopen scene**, on a finished scene with nothing after it on its channel: it runs on to the newest line again;
- **Remove boundary**, which asks first. A scene with another before it on its channel **joins** that one: its lines become the earlier scene's, its own summary goes, and the earlier scene's summary is kept but marked out of date. The first scene on a channel has nothing to join: its lines stay in the conversation, outside any scene, and the scene leaves the lorebook with its summary.

A finished summary waits for you: the divider says **Ready to review** until you apply or discard it; click it to open the review (see [Summarization](./summarization.md#processing-a-scene)). When a scene's boundaries move, its summary no longer matches its lines. The summary is kept, and the divider says **Summary out of date** until you summarize it again. A refusal (a scene can't overlap another, say) is said under the divider, not as a pop-up. A guest's click on the name opens the scene in the lorebook, except in a session whose lorebook is its own notes: there nothing opens, since the notes are the session owner's. **Show scenes and dates** in the Messages widget's settings hides the dates, dividers and suggestions.

### Scenes: start and end them

A scene runs from the line it starts at to the line it ends at, on one channel. Use **Start scene here** and **End scene here** in a message's menu. Starting a scene while another is open ends that one at the line before. **End scene here** follows **How scenes begin** (below): under **Automatic** the next scene starts at the line after; under **Suggested** a *New scene? — the last scene ended* suggestion waits there; under **Manual** the scene just ends. Ending at the newest line, the next line you write takes its place. They're offered on sessions you own, when the genre keeps scenes, and only where they'd work: not inside a finished scene, and not before the open one. A new scene is kept in the lorebook the session reads or else its **Session notes**, and makes no history entry: it's *not yet compiled* until a history entry of its day is compiled (see [History entries and scenes](./lorebook-time.md#history-entries-and-scenes)). Starting or ending a scene isn't a lorebook write, so it doesn't fork a branch session's line (see [Which line a session reads](./lorebook-time.md#which-line-a-session-reads)). It's named *Scene 3* and so on (with the place, in a genre that keeps one: *Scene 3 · the Crypt*), and its cast is proposed from who speaks in it; nothing here asks the model. In a genre that keeps the open scene's cast up to date ([Story](./genre-story.md) does), new people who speak while it's open join it, under **Suggested** and **Automatic** only: set **How scenes begin** to **Manual** to stop it. Summarize it from its divider when you like. The number is where the scene starts among the scenes on its channel, and it follows the order: a scene marked before the others is *Scene 1* and the ones after it count on from there; when a scene is deleted, the ones after it count down by one. A scene you've renamed keeps your name and is never renumbered; clear the name to give it back its numbered one.

### When a new scene begins

Under **The story** in the session's settings, **Scenes** decides what happens when a new scene might begin. Its default is the genre's; change it for one session and **Use the genre's settings** puts it back.

- **Who begins them**: core doesn't watch each message for scene boundaries. A genre that wants scenes handled registers the routine **Find where scenes begin**: code only, no model. [Story](./genre-story.md) (its **Living** and **Rule Based** presets), the [Lair](./genre-lair.md) and the [Dungeon Crawler](./genre-dungeon-crawler.md) do, and it runs **Every few rounds** (every 2). Story's **Minimal** preset drops it, as it drops the other routines; Chat and the Guide never had it. It is listed under **Edit session › Settings › Routines**, in the **Scene keeping** row with **Summarize finished scenes** (the two run on the same rounds, this one first), where you can switch it **Off**. It reads the genre's story channels, each with its own rounds (the main channel alone, in every shipped genre): on any other channel, scenes begin only when someone starts one. Scenes, suggestions and open-scene details on a channel you can't read never reach you: a guest in a [Lair](./genre-lair.md) session sees nothing of a scene its owner starts on the Sanctum. In a session that doesn't run it, scenes begin only when someone starts one, and the **Scenes** settings say so; the mode and the moments below still show, because they are what the routine reads. A session that never saved its own **Scenes** setting follows its genre, so an older Story (Living, Rule Based), Lair or Dungeon Crawler session now begins scenes by itself; one that saved its own setting keeps it. Suggestions already waiting stay.
- **A couple of rounds late**: each run reads only lines at least 2 rounds old. A round is as the turn order counts it: everyone seated has had a turn (in a one-to-one session, your line and the reply). A line's age is how many rounds have begun since its own round: after your line and the reply, then another pair, the first pair is 2 rounds old. A new scene still begins **at the line** where the day or the place changed, but it appears a couple of rounds later. A line you swipe, retake, delete or take **Back** before then is never read; a line brought **Forward** is read on the next run. Nothing is placed in what was already played: the routine starts after the session's latest scene boundary or scene suggestion (a session with neither looks back only over the last couple of rounds, and a branch starts after the lines it copied).
- **How scenes begin**: **Automatic** (the default in those genres) lets the routine start the scene at the line itself; you can move or remove the boundary afterwards. **Suggested** has it put a quiet *New scene? — the day changed* in the conversation, just above the line, with **Yes** (start a scene there; an open scene ends at the line before) and **Not here** (it isn't offered at that line again); one at a time: the next waits until you answer, and the routine carries on from there on its next run. **Manual** leaves every scene to **Start scene here** and **End scene here**: the routine does nothing. Your own **Start scene here**, **End scene here** and **Mark as scene** stay immediate under every mode.
- **Why it began**: a scene the routine began says why on its divider, in the moment's words (*the day changed*, *the place changed*, *time passed*, *the story began*); the divider's **Remove boundary** undoes it. Nothing pops up for it.
- **The first scene**: in a genre that starts the story with a scene ([Story](./genre-story.md) does, on **Living** and **Rule Based**), the routine places *Scene 1* at a new session's first line on the main channel (the greeting, when there is one) on its first run, after the second round: begun there under **Automatic**, offered as *New scene? — the story began* under **Suggested**; **Manual** leaves it to you. It is placed once: a session that already has lines doesn't get one, and a first scene you remove or set aside isn't placed again.
- **Suggest a new scene when** (or **Begin a new scene when**, under Automatic): **The story's day changes** (the [story clock](./lorebook-time.md#the-story-clock) on a line is a later day than on the line before; always counts), **Time passes** (**Time passes…**, you moved the clock, you accepted a suggestion that time passed, or Story's **Note what changed** moved the clock with **Move the clock** on and the routine on **Full** (see [What runs between turns](./genre-story.md#what-runs-between-turns)), since the line before; the reply's own clock tick and the round's don't count; the marker waits on the next line and the routine begins the scene there when it reaches it), **The place changes** (only in a genre that keeps a place, as [Story](./genre-story.md) and the [Lair](./genre-lair.md) keep the party's **Location**; it counts only if the story is still somewhere other than where that scene began: out to the courtyard and back to the hall is no new scene, hall to courtyard to the gate is two), and, off unless you tick them, **A narrator line is posted**, **The scene reaches** a number of lines, and **A pause in play of more than** a number of real hours. The first three are on by default. A genre can add moments of its own, listed after these and on by default; the suggestion then says it in the same words. Two boundaries found in one run are placed in line order.
- **Notice when the scene moves on** is one of Story's **Look back over the story** switches (see [What runs between turns](./genre-story.md#what-runs-between-turns)), on by default. It adds one question to that routine's call, so no model is asked for it alone, and it follows how scenes begin. Under **Suggested** the conversation shows the *New scene?* suggestion at the line where the story moved on, with the model's reason after the dash (*the story moved on* when it gave none). Under **Automatic** the new scene begins there. Under **Manual** nothing happens. When the routine is on **Review**, it always asks, even under **Automatic**. It is asked only when all of these hold: the genre keeps scenes and the session may write to its lorebook; the scene mode isn't **Manual**; the open scene holds at least 6 lines (or, with none open, at least 6 lines have come since the last scene ended); there are lines the routine hasn't looked at yet; none of the other triggers above fired in those lines; no suggestion is already waiting; and you haven't just set aside its last suggestion with **Not here**.
- **Summaries**: in a session that runs the routine below, there is no **Summaries** setting; the line reads *Summaries are written by the Summarize finished scenes routine (Full).* (or Review, or Off), with *Change it under Routines.* for the owner. The routine's mode alone decides what is summarized by itself: **Full** saves, **Review** waits for you, **Off** runs nothing by itself. A scene's close drafts nothing, and **Summarize**, **Summarize all (N)** and **Close and summarize** are always offered to the owner. In a session without the routine, **On request** (the default) summarizes a scene when you ask, from its divider or the [Chronicle](./session-layout.md#the-widgets); **On close** writes each scene's summary in the background as the scene ends, ready for review in the activity list; **Never** offers no **Summarize** in this session. A session that had saved **Never** and runs the routine has the routine set to **Off**, and one that had saved **On close** has it set to **Review**, once, at the next start of the app or when its preset changes to one that runs the routine; a routine mode you had chosen is kept.
- **Summarizing finished scenes**: the same genres register a second routine, **Summarize finished scenes** (every 2 rounds), that summarizes the oldest finished scene with no summary once it ended at least 6 rounds ago, with the genre's own scene summarizer. Under **Full** it saves the summary by itself; under **Review** it waits for you. It is listed under **Routines** with the others and can be switched **Off**, which stops only the automatic run: **Summarize**, **Summarize all** and **Close and summarize** stay. See [Summarization](./summarization.md#finished-scenes-summarized-by-themselves).
- **What the model sees of a finished scene**: 🚧 while its lines are in the prompt, the lines; once some of them no longer fit, its saved summary as well, under *Earlier in the story* (Story and the Dungeon Crawler). See [Context templates → Earlier in the story](./context-templates.md#earlier-in-the-story).
- **What each character was there for**: 🚧 a pipeline can leave out of a character's prompt, on its own turn, the scenes it never spoke in (and, where the genre keeps a place for each character, the lines said where it wasn't), with their summaries. No shipped pipeline does yet. Being on the bench doesn't make a character absent, and a narrator reads everything. Only that character's prompt changes; the conversation on screen stays whole. See [Pipelines → What a character was there for](./pipelines.md#what-a-character-was-there-for).

None of these asks the model: each is read off what the story already holds. The one exception is **Notice when the scene moves on**, above. The suggestions only appear for the session's owner.

### Where the session reads its lorebook

A lorebook can have [branches](./lorebook-time.md#branches) (lines of the story that part from the main one) and a [calendar](./lorebook-time.md#calendar-and-clock). For a session that reads a lorebook, two settings appear under it:

- **Line**: which version of the lorebook this session reads. **Main** is the original; the others are the lorebook's branches.
- **Story clock**: the in-story date, where this session's story stands in time. It follows the line's present, or is the session's own date (a year, and optionally a month, a day and a time of day).

One button, **Pick a line and date** (**Pick a line** when the lorebook has no timeline), opens the line picker. Choose a line, then press **Follow the line's present**, or type a date (or slide to one of the line's dated points) and press **Use this date**; with no timeline press **Use this line**. Nothing changes until one of these is pressed, and **Cancel** closes without changing anything. A form you can only read has no button. On a wide screen, **Show the drawing** draws the lorebook's lines against their dates; **Top to bottom** and **Left to right** above it turn the drawing, and this browser remembers your choice. Drawn left to right, each line's name stays in view as you scroll sideways, and one upright rule marks the date you're choosing on every line at once, so dates on different lines can be compared by eye.

🚧 With the drawing showing, **Played order** (above it, beside the direction buttons; only when this session has a message with a story date) draws the dates this session actually played, in the order it played them: each run of messages on one day is one numbered played date, so a jump back in time shows as a number out of date order. The numbers sit on the line the session reads now, even if earlier messages were played on another line, and a list under the drawing says so and names each one in words (*3 · ‹date› · ‹scene› · 12 messages*); choosing a number or a row picks it in both. Only the story's own channel counts (dice, planner and other side channels don't, unless the genre counts them as story), and only the messages you can read. The newest 200 are shown; messages with no story date are left out and counted. With the lorebook's timeline off there is nothing to draw. It's off each time the picker opens and changes nothing. It is in the picker of the session's edit form (advanced controls on), never on the start screen. With no timeline, while the line you're looking at is the one in use, the lone **Cancel** reads **Close**.

Under **Full** on your own lorebook, a change a session makes to an entry already in the lorebook is written into the entry at once and goes with its turn. Under **Review changes** and **Off**, on a lorebook someone else owns, and in the cases that wait under **Full** (a session that plays at a story date, a branch's change to the line it was branched from, a change on top of one already waiting), it is kept in its Session notes until the lorebook's owner applies it; see [Bringing a session's changes into the lorebook](./lorebooks.md#bringing-a-sessions-changes-into-the-lorebook).

A new session starts on the lorebook's most recently played line, following its present. It gets a clock of its own when you choose one or step it here, or when a pipeline moves the story's time on. 🚧 When that line has no present yet (no story clock and no dated history entry) but holds dated things (a dated change to an entry, a cast member's dated version, an entry's Beginning, an arrival), the new session starts with a clock of its own at the latest of them, so it reads every one of them. A line with nothing dated at all still starts with no clock; a genre's create step may set one (Dungeon Crawler sets 08:00), and its date wins.

**The clock is the session's own.** Moving it never moves the lorebook's present or any other session's clock, so two sessions on one lorebook can stand years apart. In the picker, **Step by** minutes, hours, days, months or years, **Forward** or **Back**. A date the lorebook's calendar can't place is refused with the reason, such as *There is no month 13: this calendar has 12.*

In Story and the Lair, each round also moves the clock on, once everyone taking part has had a turn, by the session's **Minutes each round moves the clock** (5 by default; 0 turns it off), but only when the session's clock is set (its own, or the one set on its lorebook's line): a story with no clock set is never given one this way, and no line is written. The amount is **Minutes each round moves the clock** in the genre's settings block (Story's under **Turns**, the Lair's under **Lair**); **Reset** puts back what the preset says. The move shows under the line that ended the round and goes back if you delete that line (see [What moves a session's clock](./lorebook-time.md#the-story-clock)).

The line and clock decide what the session reads: the lore on its line, history dated up to its clock, the lorebook's dated changes that have happened by then, and the stats recorded so far. On a branch, the lines it came from count only up to where it forked.

🚧 On a lorebook with no [timeline](./lorebook-time.md#a-lorebooks-timeline), the session reads the lorebook as it stands now: its **Story clock** is kept but not read, nothing it writes is dated, and moving the clock is refused with *This lorebook has no timeline, so its story time doesn't move.* Its **Line** works as before, and is all the settings show of the reading, read-only: *The line is which version of the lorebook this session reads; Main is the original.* then *Turn on advanced controls to change it.* (or *The session owner chooses it.*). A session whose lorebook is its own notes still shows the clock here for now. Each message shows its real time, **Summarize** on a scene asks for no **History entry** and files the scene under none, and the page notices at once when the lorebook's switch flips.

If the line a session reads is deleted, the session moves to the line it forked from, and a clock later than the fork goes back to it. Guests can't change the session's line or clock, its own notes' included, and Edit session doesn't show them to a guest.

🚧 If the lorebook is a plugin's, an update of the plugin can remove entries and cast members it no longer ships. Whatever your session uses of those (a seat, a held change, a scene's cast, a link in its notes, a widget's pick, and on a branch the changes, versions and stat values your session's own line holds for them) is copied into the session's own notes first, and the session carries on from the copies. A seat on a removed cast member keeps playing from the notes, without a character card. Scenes, presences and ties the session captured are never deleted by an update: the entry or cast member they hang on is kept, and so is an entry the story filed under it and the history day that dates a change on a branch. The server log names each one kept.

## Which connection a session uses

A session never picks a connection or a model itself. Each reply runs on the model its pipeline names, or on its [loadout](./connections.md#loadouts) (the **Reply** loadout, for replies) when it names none. To run sessions on a different model, an administrator changes the pipeline's model in **Admin › Pipelines** (for every session of the genre) or a preset's values (for the sessions on that preset). See [Connections](./connections.md#choosing-a-pair) and [Pipelines](./pipelines.md).

While the **Reply** loadout has no model, a session can't reply, and one line above the composer says so, to everyone in it. A member's line reads _No model is set up to reply. Ask your administrator._; an administrator's reads _The Reply loadout has no model._ with **Fill the Reply loadout**, which opens that loadout's sheet in the **Loadouts** view. The line goes as soon as the Reply loadout has a model.

## Pipeline settings in a session

Every reply and action is run by a [pipeline](./pipelines.md). The **Pipelines** section of the Settings tab is the session owner's: it has a card for each pipeline the session runs, the reply first (*Reply*), then each action. A guest has no Pipelines section. Changes here apply to this session only and save as you make them.

Each card is grouped by **model call**: a block per call, with its name, a sentence on what it does, and its choices:

- **Prompt**: which prompt it sends. The eye button beside it opens every prompt that call offers, with what each one tells the model; pick one to read it, and **Use** to choose it for this session. A read-only prompt has **Read the wording** instead, which opens the same list without **Use**. You choose among the prompts an administrator offers (one hidden in **Admin › Prompts** isn't listed for you); you never edit a prompt's text here. A call offers the prompts made for its pipeline, plus its own default, and the one it uses now; a prompt made for no pipeline is offered to administrators only. Every model call that has a choice also shows it in the derived **Settings**, as a prompt row named after the call on the pipeline's card (*Reply · prose prompt*, *Generate image prompt*); it has **Read the wording** too, which opens the same list (with **Use** where you may change it). It is the same choice, so changing it in one place changes it in the other.
- **Model**: which model it runs on. Shown to administrators only, read-only, with **Change in Pipelines**.
- **Sampling**: how the model writes (administrators only). The first entry says what you get with nothing chosen; **Reset** goes back to it. This is the only place a session's own sampling is set; a session that had its own sampling config in 0.5 has it here.
- An **On/Off** switch, for a call that can be skipped (administrators only).

You only see what your role can change: the session's owner sees prompts and nothing else, and a pipeline with nothing for you has no card. A setting you could normally change but that's locked right now stays visible, read-only, with a line saying why.

The last card is the pipeline that created the session. Its settings only mattered while creating it, so it's read-only afterwards: *This session has been created; these settings only applied while creating it.*

Everything else about a pipeline (its context template, budgets and retrieval) is set by administrators through **More settings in Pipelines** at the foot of each card. See [Pipelines › Agents](./pipelines.md#agents).

The settings a pipeline opens to its sessions, whoever owns them, are in that pipeline's own card above **Routines**: the sprite choice (**Choose sprites**, **Stickiness**, **Minimum similarity**), and the settings of the turn order the session runs (only its card shows; Story has five turn orders, and each keeps its own values when you switch and has them back when you switch back; the choice among them is **Turn order** in the genre's settings above): who may take a turn (**Characters**, **Personas**, **Envoys**) and how far back a mention counts (**Messages scanned**). Each applies at once; **Reset** goes back to what the preset says. A model, connection, sampling or loadout never appears there.

## Guests

When accounts are on, a session's owner can invite other people: **Add guests** in **Edit session › Participants**, then **Save**. An administrator picks from every account; anyone else picks from the people they can already message, so it needs Messages between people turned on (see [Group sessions](./group-sessions.md#the-basics)). A guest sees the session, writes as their own persona, and can:

- edit and hide their own persona's lines, and delete them where the genre offers Delete;
- attach images and files to their own lines, and take them off again;
- regenerate, extend or swipe replies from characters they own, and from cast members they seated (a member with no card has no owner, so the person who seated it and the session's owner change its lines);
- add their own characters and personas, take a cast member who has no card and whom nobody plays, and bench and bring back their own seats, while the owner's switches allow it (see [What guests may seat](#what-guests-may-seat); removing a guest benches their player seats);
- press **Continue** when someone's turn is lined up, and take a turn lined up for their own character;
- select messages for a summary, when the session's lorebook is one they may open (a guest doesn't open or change the session's own notes, so in a session whose lorebook is its notes a guest can't summarize; their turns still write to the notes).

Only the owner can change the session's settings, branch it, ask for a Narrator Response, use **Pick who speaks** out of turn, or open the composer's panels. A guest sees a greyed button with the reason rather than nothing. In **Edit session** a guest sees only the participants list: every seat and who plays it, the guests' names, and what the session shows of their own data; nothing else of the session's settings. A guest doesn't see the session's pipeline settings and can't read its prompts there; **Prompt details** on a reply is the owner's, and an administrator's who is a guest of the session, and the token counts, in the composer's statistics and in a reply's prompt details, are an administrator's who is in the session; a person who isn't one is shown no count. An administrator who is a guest in someone else's session is a guest there like anyone, except that they also get **Prompt details** and the token counts, on the lines they can read. The session's **Runs** list (the Runs widget, and the **Runs** tab of its details) shows such an administrator only the runs that wrote on a channel they can read, and the runs that wrote no message. That is how the session page presents it, not a lock: an administrator still reaches every run of the pub in **Admin › Pipelines**. A guest whose only seat is benched sees *You're on the bench — the owner can bring you back.* where the composer was; the owner in the same position sees *You're on the bench — bring yourself back in Participants.* and keeps the turn controls. See [Users and accounts](./users-and-accounts.md) and, for the exact rules, [Session actions](./session-actions.md#who-may-use-it).

### What guests may seat

Two switches in **Edit session › Participants**, under **Guests**, are the owner's. Both start on.

- **Guests can bring their own characters**: a guest adds, removes and benches the characters and personas they own, and can name a seat (the Lair's **Take a seat**, a Dungeon Crawler character). A guest can also pick a character someone shared with them, under **Shared with you** in the **Add a character** or **Add a persona** picker: on **Save** a copy of it joins the session's notes as a cast member with no character card, and the guest plays it (a persona) or seated it (a character). The copy has the character's words, pictures, sprites and stats, belongs to the session's owner, and never changes with the original, nor the original with it. The session's owner's own pickers don't list shared characters. A guest brings each shared character once: once a copy of it is in the session (in its notes, or for a branch the notes it reads from where it branched), it is no longer listed under **Shared with you**, and picking it again is refused (*You already brought ‹name› into this session.*). One character can't be picked as both a character and a persona in one save. If the session's owner removes the copy from the cast, the character is listed again. Leaving the copy's seat keeps the copy in the cast, where it can be taken back.
- **Guests can take cast members**: a guest takes the seat of a cast member who has no character card and whom nobody plays, from the session's notes or its lorebook, and can leave it again. Nobody plays a member who has no seat yet (pick it under **Add a character**) or one the owner seated that is in play (on its row, **Played by** › **You** takes it, and **No one** hands it back to the story). A benched seat still counts as taken. A cast member with a card is seated by the owner.

Switching one off keeps guests' seats of that kind as they are: nobody is unseated, and a guest can no longer add, remove, bench or bring back one. Their controls for it are gone, and a line says *The session's owner has switched off bringing your own characters. Ask them to change your seats.* (or *…taking cast members…*). A guest can still rename a seat they hold. The owner's own seat changes are never limited by either switch. Whatever the switches say, a seat of a kind the genre doesn't have (a persona in a genre without personas, say) can't be added, by the owner either.

To see who else has the session open, and who is typing, add the **Who's here** widget (see [Session layout](./session-layout.md)).

### Who changes what by hand

Changing a value on a sheet yourself (a bar, a chip, a list) is a **hand edit**. Who may make one is decided in one place, the same way for the sheet and for the server, so the sheet never offers an edit that is then refused. A stat you may not change shows a small lock, and its label says why.

- **Whose a value is.** A player's own are the characters whose cards they own and their own seat without a card. 🚧 A seat without a card is theirs when they made it (a seat they named, or their copy of a shared character); a cast member they took from the lorebook or the notes, or a seat the owner named for them, stays the owner's to change: _‹Name› is not a seat you made, so only the session's owner changes its sheet._ A seat made before this was recorded stays its player's. The world, its places and the people nobody plays are the session owner's, and so are the owner's own characters, even one a guest plays (the guest writes as it and takes its turns, but only the owner changes its sheet: _‹Name› is the session owner's card, so only they change its sheet._). Somebody **watching** the session (a guest who doesn't play) changes nothing: _You're watching this session; only its players and owner change sheets._
- **How far each one may go** is four settings under **Players** in the session's settings, where the genre offers them: **Session owner edits sheets**, **Players edit sheets**, **Session owner moves items** and **Players move items**. A genre can also set one for you without showing it.
  - **Edits sheets**: _As the rules say_ (the default: the owner changes anyone's values as the game master, a player their own; each stat's rules say who may change it, so a stat the rules keep for themselves is changed by the rules, never by hand), _No editing by hand_, _Everything on their own characters_, or _Everything on anyone's_ (the world and places too). The last two set the rules' say aside.
  - **Moves items** (give, drop, pick up): _Follow sheet editing_ (the default: a move is judged as an edit of each side), _No moving by hand_, _Their own items_, or _Anyone's_. Giving judges both sides: from a sheet you may move from, to a sheet you may move to; when the other sheet isn't yours, it becomes an **offer** its player accepts or turns down. Dropping at a place judges only your side, and picking up only the side you put it on.
- **What no level gets past.** A stat its owner **locks** (_People_) is locked to players at every level; a stat locked for _All_ is locked to everyone until it is unlocked. Only the session's owner locks or unlocks a stat, or changes how one is set up. A value you don't hear (a whisper) is never yours to change.
- **What each genre does.** **Story** and the **Lair** let the session's owner change everything on anyone's sheet; players change their own as the rules say. The **Dungeon Crawler** has players change no sheet by hand but hand over their own items, and its owner, like Story's and the Lair's, changes everything on anyone's sheet. Chat and the Guide keep the defaults.
- **The model, the rules and pipelines** are never held back by any of this: a model's changes wait for you as proposals (accepted by the session's owner or the player whose sheet it is), and a pipeline's changes apply as its run's.

See [Stats and states › Who can change one](./stats-and-states.md#who-can-change-one) and [Dungeon Crawler](./genre-dungeon-crawler.md).

## The composer's panels

The composer's **More** menu opens a panel in place of the text box, with **Back to compose** to return. Guests don't get these.

### Lore

Offered when the session reads a lorebook. Test what the next reply would pull in from the lorebook for the message you're writing, and see which entries have come up in this session so far.

The session's history and scenes are in the **Chronicle** widget (see [Session layout](./session-layout.md#the-widgets)): where the story stands, the history entry the session is in with its scenes, **Start new history entry**, **Summarize scene**, **Extend graph** and the earlier entries. Under the history entry, the Chronicle lists the session's scenes **not yet compiled**, by day (scenes with no story date are under *Undated*). The lorebook's owner sees a **Compile** on each day: it compiles that day's scenes on the session's line, from every session on that line, into the history entry of that date, and makes the entry if there is none. No window opens. The run and its review appear in the activity list, the same as any compile, and if the compile is refused, the Chronicle says why in place. The lorebook's History lens has the same **Compile** per day in its *Not yet compiled* group.

To show a character's picture beside the conversation, use the **Scene Portraits** widget: its **Picture** setting can show an image chosen from the character's gallery (see [Session layout](./session-layout.md#scene-portraits)). Pictures you pinned in an earlier version move into Scene Portraits the first time you open the session.

### Statistics

Offered when an administrator has turned on context debugging (in [Admin › Pub › Diagnostics](./system-settings.md#diagnostics)), and only to an administrator who is in the session: nobody else is shown a token count. It shows how many tokens your draft's prompt uses and how many messages fit, with **Details** to open **Prompt Details**:

- **Token budget**: the total against the limit, and why anything was cut.
- **Messages**: which messages were included and which left out.
- **Retrieval**: every piece of lore considered, kept or left out, and why.
- **Sources**: which characters, personas and scenario went in.
- **Prompt preview**: the prompt itself.

**Details** and everything in it belong to an administrator who is in the session, as its owner or as a guest. Everyone else, the owner included when they are not an administrator, sees the token total and limit and nothing more (no lore, no sources, no prompt).

With context debugging on, a thin bar along the top of the composer fills as the prompt nears the limit. Past it, a line says *This draft pushes the prompt past the context limit. Older turns will be trimmed.*

## Sprites

When a character has [sprites](./characters.md#sprites) (faces for different moods), a session can show the face that fits each line.

- **Chosen automatically.** After a character's reply is saved, Serene Pub compares the reply's text with the character's sprite labels and picks the closest. Every genre's reply does this, the Lair's delvers included; a narrator's line has no face to choose. This uses the model in the **Embeddings** loadout, not the reply's model: on this device for a local model, or one request per reply to an online one. With the Embeddings loadout empty, or when nothing fits, the line keeps the face it had.
- **Settings.** The choice has three settings on the reply pipeline's sprite step: **Choose sprites** turns it off (no embedding request is made then), **Stickiness** sets how much better a new face must fit before it replaces the last one, and **Minimum similarity** how close a line must be to any face. The session's owner changes them for one session under **Step settings** in its settings (they apply at once); an administrator sets them for everyone in **Admin › Pipelines**.
- **Pick one yourself.** **Change sprite** in a message's menu lets anyone who can edit that line pick its face, or none. The automatic choice never overrides yours.
- **Swipes.** Each version of a message keeps its own face.

Faces show in the **Scene Portraits** widget (with **Picture** set to **Current sprite**, its default), beside each line in the **Messages** widget when **Face beside each line** is set to the line's sprite, and in the session's header. When the layout has a [Dialogue box](./session-layout.md#the-dialogue-box), the faces on the stage follow the line it shows rather than the newest one.

**Another outfit for this session.** On a Scene Portraits face, the sprite-set menu shows the character in another of their card's sets, for this session only. It's there when the card has more than one set, for the session's owner and the character's owner.

## Read aloud

A session can speak its lines. It uses the pub's [speech setup](./connections.md#speech): a speaking model in the **Narration** loadout, and the named voices in **Loadouts → Voices**.

[audio.cpp, run by Serene Pub](./connections.md#audiocpp-run-by-serene-pub) is the route that needs no graphics card: it speaks on the processor alone.

The session's settings have a **Read aloud** card. **Read replies aloud** is a three-way switch, and a line under it says what the choice does:

- **Off** (the default): replies stay text.
- **Make audio**: each reply gets audio once it has landed, with a play button under it. Speech is its own job after the reply: the next reply never waits for it, and the composer stays free. Making audio is another call to a speech service per reply.
- **Make and play**: the same, and the newest reply plays by itself, all of its audio in order. Browsers sometimes refuse a sound nobody asked for; then you press the play button on the line's player once.

The switch's value comes from the session, else its preset, else the genre: a preset that sets **Make and play** plays the newest reply by itself just as the session's own choice would. Each person's own **Settings → Spoken lines** still decides how lines play for them.

Replies are read by themselves only where the session's genre has it: Story, the Guide and the Lair register **Read replies aloud** (an action nobody presses), and a session preset can leave it out. Where it is left out, the card says so under the switch: _Replies are not read aloud by themselves in this session. Read aloud on a message still works._ An administrator is also told where to switch it back on (the preset's **Actions**). A line's own **Read aloud** works either way, and its audio does not play by itself there.

The session's owner changes these. They decide whether audio is **made**. Two other switches decide whether it is **heard**:

- Each character's card has **Spoken aloud** on its Speech tab. Off, that character's lines stay text in every session, whatever Read aloud says.
- Your own **Settings → Spoken lines** decides how spoken lines play for you: **Play as they arrive**, **Play when I press**, or **No player**. It changes nothing for anyone else and never stops audio being made. The rest of the card:

- **What is read** (a select): **As the pipeline says** (the default: the reply's own choice, which reads the whole line), **Whole line** (dialogue and narration, as written), **Dialogue only** (only what the characters say), or **Narration only**. Words between asterisks inside a quote are the speaker's own emphasis and stay with the line; asterisks outside a quote mark an action, which is read by the narrator or kept silent. A fragment of one or two words joins the words before or after it in the same voice rather than being spoken alone, and a stretch of audio that runs far past its words is cut short, since a voice model given almost nothing to say tends to fill the time with noise.
- **Narrator voice**: the voice that reads narration, and any line whose speaker has no voice of their own and no pick below. Blank follows the pub: it reads _Narration's voice (Bruno)_ (members see _Pub narrator (Bruno)_), the **Voice** of the Narration loadout (see [Voices](./connections.md#loadouts)); pick one from the voicebank to override it for this session.
- **Envoy voices** (the session's owner): a compact list, one row per envoy of the genre seated in this session, with the envoy's face, name and a voice picker. Blank gets the pub's automatic choice, and the row says which: _Auto: Mira — avoids the narrator_, _Auto: same as the narrator — add a second voice to Narration_ (administrators only; members see the first part), or _Other speakers: Mira_ when an administrator pinned one. Pick a voice in the row to override it. A **Details** fold on each row holds **Voice** (blank is **Auto**) and **Narration voice** (blank is **Session narrator**). There is nothing to write: voices are picked, never described. A character's card has no narration prose either; see [A character's Speech tab](#a-characters-speech-tab).

The card ends with **Language** and then **Spoken lines** with **Clear** (see [Where the audio goes](#where-the-audio-goes)).

**While a line is being spoken** it shows **Speaking…** and a **Stop**; stopping ends only that line's audio. Speaking shows only on that line: the composer's **Stop**, the line above the composer and the progress card stay about replies, and you can keep writing while a line is read. Changing a line yourself does not read it again; use **Say it again** in its ⋮ › Speech popout.

**Which voice reads a piece.** The first of these that is set and usable (a voice that is off or gone is skipped), then the model's own voice. Dialogue with a speaker: the character's **Voice**, the envoy's, **Other speakers** when an administrator pinned one, **Auto**, then the narrator's voice. Narration inside a character's or envoy's line: their **Narrator** override, the envoy's narration voice, then the narrator's voice. The narrator's voice is the session's **Narrator voice**, else the Narration loadout's **Voice**, else its first voice, else the loadout's own voice setting, else the service's default. A description is only ever the character's own (for their dialogue) and the chosen voicebank voice's own.
- **Language**: the language the session is spoken in, as a two-letter code such as _en_ or _fr_. Empty uses the pub's default.

**Which language a line is spoken in.** The first of these that says: the line itself, the writing in it (Japanese, Korean, Chinese, Greek, Hebrew, Thai, Georgian, Armenian and Hindi are recognised; Latin letters never are, since English, French and Spanish share them), the character's own language, the session's **Language**, then the pub's default language.

Any line can also be read on demand: its heading has one speech icon (**Read aloud** until the line has audio, then press it to play and again to stop), and its ⋮ menu lists **Read aloud** (**Say it again**), **Say it as…** and, while it is spoken, **Stop speaking this line**, with a **Speech** popout holding the full player (see [Spoken lines](./session-layout.md#spoken-lines)). While a line is being spoken, the line above the message box says so: *Mira is speaking…*. Only one sound plays at a time: starting a line stops the one that was playing, wherever it was started, and a voice's **Try this voice** clip and a line pause each other.

### A character's Speech tab

A character's card has a **Speech** tab (the **Voice** tab is how they write). It reads top to bottom:

- **Spoken aloud** is first. It is on by default; off, the character is never spoken, and that travels with the card.
- **Voice** is how this character speaks. An administrator picks a voice from the pub's voices as the base (blank is **Auto**: the pub gives them one, see [Read aloud](#read-aloud)); then anyone who can edit the card can change how they sound over it: **Description** (a few words, _low, tired, a little amused_), **Language** (a two-letter code), **Speed**, a **Seed** and any dials the model offers. **Try** speaks a line with it before you save. These settings apply to what the character says.
- **Narrator** is who reads the prose around their lines. **Override narrator** is a pick from the pub's voices only (there is nothing to write). Blank is **Session narrator**: the session's narrator, then the Narration loadout's **Voice**. A narrator voice is read with its own settings. Administrators pick; **Try** is theirs too.
- Members see which voices were picked, never the loadouts behind them. If a voice a card names is later turned off, or its loadout loses its model, the lines are spoken in the next voice that fits. Exporting a card keeps the description, language, speed and seed; the voice picks belong to this pub and are left out. An older card's narration description is dropped when it is imported.

**Try the voice** hears a line before you save. Anyone who can edit the card sees it. There is one try-out, and each block's **Try this voice** points it at that voice (it reads _Try the voice_ or _Try the narrator_). With a wide window it has two columns; with a narrow one they stack.

- Type a **Line** (a sample is filled in) and press **Try**. A small player appears: **Play the clip** or **Pause the clip**, a position bar, the time, and a chip with the voice.
- It uses the block's **Description**, **Language**, **Speed** and dials. For an administrator it also uses the picked voice; a member's try uses the pub's default voice. Members see the picked voice as a plain label.
- If the speaking model takes direction in words, the moods show as chips to pick from, with **None** to clear the choice.
- Nothing a try speaks is kept. One try runs at a time, and it gives up after a minute; a refusal shows right under **Try**.

Administrators also see the voice's **person**: a chip such as _person #355260212_ with **Copy** (it reads **Copied** for a moment) and **Change**, which opens the number to type one in, and **Re-roll** (a dice). On a model that designs its voice from the description, that number picks which person the description becomes: press **Re-roll** until you like one, and the voice then stays the same in every line. A blank seed still gives one steady voice for the same description. The seed is saved with the card's normal **Save** and travels with the card; a card's seed wins over the voicebank voice's.

### Where the audio goes

Spoken audio is stored with the session and you can play it again any time. A line spoken in one voice is one file; a line where the voice or the mood changes (a character's words and the narration around them, say) is one file for each stretch, in order, with the pause between them (the speak step's **Pause between parts**) at the end of each file but the last. The line plays them one after another as one line, and pressing **Read aloud** or **Say it again** replaces them all at once. A file that cannot be played is skipped and the line says *A part of this line could not be played.*; when none of them can, it reads *Not spoken yet*. Lines spoken before this change keep their single file and play as they always did. It is not part of anyone's media list: the session's **Read aloud** card ends with one **Spoken lines** row (how many files, a line counting each of its files, and how much space) and a **Clear** button, and **Admin › Data** has the same row for the whole pub. **Clear** deletes the audio files only; the lines stay, read *Not spoken yet*, and can be spoken again.

Only the session's owner sees or clears a session's spoken audio from inside it; an administrator manages the whole pub's from **Admin › Data**. An administrator also sets **Keep spoken audio** in **Admin › General**: *Forever*, *Until the session is archived*, or a number of days, after which older audio is swept away.

## Search by meaning notice

When an [embedding model](./embeddings-and-rag.md) is set up, a quiet line can appear in the composer's bottom row in a longer session, saying the session's lorebook isn't fully indexed for **Search by meaning** yet. It shows as a line the first time you open the session; after that it's a small warning icon beside **Attach** (press it to read the line again), and **×** on the line turns it into the icon at once. An administrator can press **Re-index now** when the entries need re-indexing, or **Prioritize in queue** to move this session to the front; **Hide for this session** hides it for everyone (owner only). It goes by itself once every entry is indexed. See [Understanding indexing notices](./embeddings-and-rag.md#understanding-indexing-notices).

## Troubleshooting

:::warning Nobody replies after I send
- The **Reply** loadout may have no model yet. Then one line sits above the composer: _Sessions can't reply yet. No model is set up to reply. Ask your administrator._ An administrator sees _The Reply loadout has no model._ and **Fill the Reply loadout** there instead, which opens that loadout's sheet in **Loadouts** (see [Connect a model](./connect-a-model.md)).
- In a group session, **Auto-advance** may be off. Press **Continue** or **Pick who speaks**. See [Group sessions](./group-sessions.md#auto-advance).
- The turn line tells the session's owner when nothing will start by itself: *This genre sets no turn order. Pick who speaks, or press Continue.*; *This genre sets no Auto-advance, so nothing starts by itself. Press Continue.*; or *Auto-advance is on, but this genre does not say how far it runs, so nothing starts by itself. Press Continue.* A genre from a package can leave these out; **Continue** and **Pick who speaks** still work. See [Genres](./genres.md#how-a-genre-plays-its-turns).
- The *ready to continue* line hides while you have a draft or are editing a message.
- The session may have no seat in play: check **Benched** under **Participants**.
:::

:::warning I can't regenerate, extend or swipe
These work on the newest reply only, never on your own line, and not while anything is being written. As a guest, only on characters you own. A greyed button's tooltip says which.
:::

:::warning I can't attach an image, a PDF or a sound
**What can be attached** in the composer (under **More** (⋮), or the question mark beside **Attach**) says why, and a file you drop or paste that can't be attached says why on its own tile. Usually the reply's model can't read that kind of file. An administrator can:
- switch on **Vision** for the model, under **Advanced and notes › What this connection can do** in its connection's Settings tab, if the model really can read images. It turns on by itself when the model's host says it can see, or when a KoboldCPP run by Serene Pub has a vision projector set for it (see [Connections](./connections.md#images-and-files));
- switch the connection to **Chat messages**: a text completion carries no images;
- use a connection type that sends files. Some types don't send images to their model yet, and **What can be attached** says so.

If you send a file anyway and the reply's connection has no code to send it, your message stays, with its file, and the reply fails with *This session can't send attached files. Remove them and try again.* An administrator reads which connection and model failed, and what the service said, in **Inspect run** in the failed reply's **⋮** menu (see [Inspecting a run](./pipelines.md#inspecting-a-run)).
:::

:::warning The model ignores an image I sent
Open the reply's prompt details. If the image shows as `[image: …]` instead of a file:
- it may be older than the media lookback (the last 10 messages, by default);
- the model may not read images: see the warning above;
- your context template may not render attachments. It needs `{{{attachments}}}` after `{{{message}}}` in its message loop; the shipped template has it.

A local model also needs its vision part loaded: for llama.cpp, start the server with `--mmproj`; for a KoboldCPP run by Serene Pub, set the model's **Vision projector**; for one you run yourself, load the model's mmproj file. See also [Troubleshooting](./troubleshooting.md#my-model-ignores-images).
:::

:::warning "This session may have been deleted or you don't have access to it."
The session was deleted, or you aren't its owner or a guest. Ask the owner to invite you.
:::

:::warning Older messages are missing
Long sessions load 25 messages at a time for each channel, so a story beside a busy dice log or a Planner channel still opens on its own newest 25. Scroll to the top of a log to load more of the channel it shows.
:::

## Related

- [Group sessions](./group-sessions.md): turn order, Continue and the narrator.
- [Genres](./genres.md): Chat, Story, the Lair, Dungeon Crawler and the Guide.
- [Characters](./characters.md) and [Personas](./personas.md): who takes part.
- [Lorebooks](./lorebooks.md): the world a session reads.
- [Session layout](./session-layout.md): arranging the session screen.
- [Images](./images.md): the Image and Scene actions, and backdrops.
- [Session actions](./session-actions.md): how actions and permissions work, for power users.
