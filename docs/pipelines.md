# Pipelines

A **pipeline** is the series of steps that produces one thing: a character's reply, a narrator's line, a summary, an image. Most pipelines gather what the model needs (the characters, the lore, the recent conversation), build a prompt, call a model, and save the result.

A pipeline says what happens, not when. Each genre lists which pipelines run, and on what: **the genre's defaults**. A **preset** is a set of changes on those defaults, and a session runs the preset it was started from. There are no separate "configurations" to pick: a pipeline's values come from one chain of layers (see [Where a value comes from](#where-a-value-comes-from)), and the pieces a step points at (prompts, context templates, variable layouts, sampling configs, loadouts) are libraries an administrator picks from.

:::tip You may never need this page
Sessions work well on the shipped presets. Come here when you want to change a prompt's wording, put a different model on one part of a turn, change what runs between turns, or find out why a reply came out the way it did.
:::

## Who can change what

What the settings show depends on your role. You only see settings your role can change somewhere.

- **A session's owner** chooses, in that session's settings, which **prompt** each model call that has a choice uses (among the prompts it offers, see [Prompts](#prompts)) and can read each one's wording, the settings a pipeline offers its sessions (the sprite choice, who may take a turn), and whether each **routine** runs **Off**, on **Review** or **Full**. That is all a non-administrator sees: no model, no sampling, no switches, and no writing or editing prompts. A guest in someone else's session sees none of this. Outside a session only an administrator sees a pipeline's settings or reads its prompts, including the pipeline settings button on a lorebook's Graphs.
- **Administrators** change everything else: in **Admin › Pipelines** the model each call uses, sampling, switches, the Advanced settings, and writing, editing and deleting prompts; in **Admin › Presets** what each preset runs. What they save on a pipeline's page is the genre's defaults for it, so it reaches every session of that genre that hasn't changed it. Sampling for one session alone, and a routine's timing in one session, are also an administrator's choice.
- **Nobody picks a connection for a session.** A session's replies use the model its pipeline names, else the [loadout](./connections.md#loadouts) the step names. To change it, an administrator changes the pipeline in Admin › Pipelines (see [Sessions → Which connection a session uses](./sessions.md#which-connection-a-session-uses)).

A preset can lock a setting so its sessions keep the preset's value: the session's owner and an administrator see a locked setting read-only with the reason (_Set by the session's preset._, or _Set by the session's genre._ when the genre locked it), and a run reads the locked value even where the session had set its own (kept, and used again if the lock is lifted). Model plumbing stays out of the owner's view, locked or not. The pipeline that created a session is the other usual case: its settings only matter while the session is being created, so afterwards its card is read-only and says _This session has been created; these settings only applied while creating it._

## What runs, and when

A pipeline runs for one of three reasons:

| Kind | It runs when | Examples |
| --- | --- | --- |
| **Event pipeline** | something it listens to happens | the reply (a message asks for an answer), creating the session, the turn order (a message lands, someone joins) |
| **Action pipeline** | a person presses its action: a composer button, a message-menu item, a slash command | Story's **Narrate**, **Look** and **Rest**; the Lair's **Nudge** |
| **Routine** | its timing says it is due: after each round, every five turns, every hour, when a scene opens | Story's **Note what changed** and **Look back over the story** |

Putting a pipeline on an event, an action or a timing is a **registration**. The genre's defaults are its list of registrations, plus the values of its settings, plus which preset is its default. A preset changes that list: it adds a registration, drops one, or changes one's values or mode. Story's **Minimal** preset is Story's defaults with the four routines dropped and the reply told not to read the scene.

**Some registrations say a genre has something.** Core reads each settled reply aloud only in a session that holds **Read replies aloud**, an action nobody presses on the speech pipeline (Story, the Guide and the Lair register it); a preset that drops it switches automatic reading off for its sessions, and the session's **Read aloud** card says so. Core keeps the open scene's cast up to date from each landed line only in a session with **Scene keeping**: one whose genre, preset or own settings register **Find where scenes begin** or **Summarize finished scenes**, whatever their mode, so a preset that drops both keeps it. An **End scene here** pressed at the newest line takes the next line in every session that places scenes.

**A pipeline must fit what starts it.** Each event hands the pipeline a few things: the session always, and sometimes the message, who is speaking, the scene or the story clock. A pipeline that reads something its event doesn't hand over can't be registered there, and the editor says why in one sentence, such as _Reply reads the speaker; Scene opened carries none._ Plugin authors can see what every event carries in [Events and what they carry](./sdk/events.md).

**An event can run several pipelines.** They run one after another, in the order their registrations give, each its own run. A registration can carry an **Only when…** condition, such as _the world · weather is storm_, and then runs only while it holds; without one it always runs. When every pipeline on an event a genre needs (the reply, say) is waiting on a condition that doesn't hold, nothing runs, and the run's report says so.

### One turn, start to finish

On Story's **Living** preset, with one person and one character:

1. You send a line. Saving it is a pipeline too, registered on the message being offered.
2. Your line asks for an answer, so the reply runs: whoever is due speaks.
3. The reply lands and the turn ends. Once everyone taking part has had a turn (everyone the turn order seats or has lined up, and every person who spoke), the round ends.
4. **Note what changed** (a routine, _After each round_) is due. It waits until the reply and anything the reply set off have finished, then reads the reply and notes what it made true: health, belongings, the place, the time.
5. Every fifth turn, **Look back over the story** (_Every 5 turns_) waits its turn the same way and files new lore and the cast.
6. The session's settings show exactly this: Story's settings, a card for each pipeline the preset runs that offers anything, and a **Routines** list with both routines and their modes. Nothing there is set twice.

## Routines

A **routine** is a pipeline that runs on its own between turns, when the events or times its timing names come round. Each routine in a session's settings shows its name, what it does, and **When it runs**:

- _After each turn_, _Every 5 turns_, _After each round_ (once everyone taking part has had a turn), _After each scene_;
- _When nobody has played for 30 minutes_;
- _On scene opened_, or another event;
- _When a value in the story says so_;
- in real time: _Every hour_, _Every 15 minutes_ (five minutes is the finest), or on a schedule such as _Daily at 09:00_ (in the session owner's time zone);
- in story time, on the session's [story clock](#the-story-clock): _Every 30 minutes of story time_, or on a schedule in the story's own calendar.

Every line on a lane is a **turn** of that lane, by its speaker; the story's lane also counts **rounds**. 🚧 A genre can declare more than one story channel (none of the shipped ones does); each keeps its own turns and rounds, while _After each turn_ and _After each round_ follow the main story and a condition can ask for another story channel's round by name. **Find where scenes begin** looks on each story channel with that channel's own rounds, and the round tick (_Each round moves the clock_) moves the clock only when the main story's round ends; a genre's own routine or event on another channel may still move it. A routine on _After each turn_ or _After each round_ offers the other of the two as **When it runs** on its row (Story's **Note what changed** runs after each round unless you switch it). A routine or action whose pipeline needs a model the pub has none of (one that draws, speaks, hears or sees) is **unavailable**: it never runs, and its row says what it needs (_Unavailable: needs a model that can draw pictures._). A preset's card on the start form says what it needs and what would make it better (_Needs: a text model · Better with: an image model_), and administrators see the same on the preset and on its notices.

Whoever can open the session's settings picks each routine's mode: **Off** (it doesn't run), **Review** (it runs, and holds what it would change for you to accept) or **Full** (it runs and applies what it changes). The preset decides the starting mode, and a routine the preset leaves **Off** is still listed so you can turn it on. A routine the preset drops isn't offered.

What every routine does, whatever its timing:

- **It waits for the story.** A routine runs only once every reply, action and event in its session has finished, and people's replies and actions reach the model before any routine does, across every session on the pub.
- **Each time it is due is its own run**, in order.
- **It acts as the session's owner**, inside that session. The run inspector shows _routine Note what changed, for Ann_.
- **What a routine writes can set off another routine, one level and no further**, so a chain cannot run away. A routine never sets off itself.
- **Real-time routines stop by themselves.** One that runs on the real clock runs only while someone is playing the session, unless the session's owner switches on **Keep running while nobody is playing**, which is off unless switched on. Playing means one of the session's people (its owner or a guest) has its tab on screen and did something in it (a click, a tap, a key, a scroll) in the last 10 minutes; that is a different test from the pause below, which counts the time since anything was last done in the session. While it is off, the routine pauses when nobody is playing (everyone left, hid the tab, locked their phone, or did nothing for 10 minutes), and it, and any routine it sets off, says once _Paused: nobody is playing this session right now._; it runs again at the next five-minute tick after someone plays. Only a session with a routine on the real clock has its page report this; the report says only whether the tab is on screen and whether the person did something, and the server keeps it in memory. Switched on, it keeps running after everyone has left, and pauses once nothing has been done in the session (no line, action, form answer or settings change) for its **For at most** time (never longer than the owner's own limit or the pub's, three days unless set lower) or after so many runs in a row (12), and its row says why: _Paused: no one has played for 3 days_ or _Paused after 12 runs in a row_. The next line, action, form answer or settings change starts it again. **Run now** is never held back. A run that such a routine starts on its own and that is still going after the routine's own run has ended counts as started by someone playing. Each person can set lower limits for their own sessions under **Settings › User › Background routines**, and an administrator sets the pub's under **Admin › General**.
- **Routines in a group run together.** A genre or preset can put routines in one **routine group**: they come due together on the group's timing, run one after another in their listed order (unless the group runs them side by side, below), and count as one, with one **Allow stacking** and one pair of limits. A routine of a group that is **Off** is skipped while the others run, and runs with them again, in step, once it is turned back on. A routine in no group counts on its own. Story, the Lair and the Dungeon Crawler ship one routine group, **Scene keeping**: **Find where scenes begin**, then **Summarize finished scenes**, every 2 rounds. Grouping them changed neither when they run nor in what order. A session that had given the two different settings (their timing, **Allow stacking** or limits) keeps those of **Find where scenes begin**, and its routine log says so once: _“Find where scenes begin” and “Summarize finished scenes” now run together, with the settings of “Find where scenes begin”._, adding _The settings of “Summarize finished scenes” were set aside._ when they differed. A preset that drops both routines, such as Story's **Minimal**, keeps the group with nothing in it, and nothing runs. The limit of runs in a row is counted for each real-time routine or group apart: two real-time routines can each run 12 times in a row before they pause. When a group pauses, it says why once.
- **Side by side.** A group can run its routines **Side by side** instead: all of them start at once, and the group is done when every one has finished or is waiting for review. Their model calls can overlap where the model server takes more than one call at a time; a local server takes one at a time unless an administrator sets more. What they write still lands in the listed order, whichever finishes first. Three things are not put in order: a routine that reads what an earlier one wrote belongs in a group that runs **One after another**; changes to stats and other state that a routine applies itself are not put in order either, so two routines that both change state belong in a group that runs one after another; and a run a routine starts on its own, such as a scene summary, is not waited for. A routine, or a run it started, that is waiting for review releases the routines after it. One routine's run failing or being stopped does not stop the others.
- **After Serene Pub restarts**, a session's real-time routines wait until someone plays in it again. Nothing missed while the app was down is run.
- **A big jump of the story clock runs each story-time routine once**, however many of its intervals the jump crossed.

The session's owner can also run a routine by hand (**Run now**): **Routines** in the composer's actions lists the session's routines that aren't Off, and picking one queues it as if it were due (_Note what changed will run once the story settles._). It still waits for the story; while one of its runs is already waiting, its item reads _— already waiting_ and is greyed. A routine of a group runs alone this way, and its group's timing doesn't move.

**For administrators**, each routine in a session's settings has a **Cadence** fold with its timing's own settings (such as **Every how many turns**, or **Skip when the clock jumps more than …** for a story-time routine), **Allow stacking**, and, for a real-time routine, its own two limits, which can't exceed the owner's or the pub's. A routine in a routine group has none of these: the routine group is one row holding its routines, with **When it runs** for the owner and, for administrators, a **How they run** fold holding its timing's settings, **Allow stacking**, the two limits (real-time only) and **Run its routines** (_One after another_ or _Side by side_); each routine in it keeps only its mode. A routine group whose routines are all **Off** shows no row: its routines are listed on their own, so they can be turned on. **Allow stacking** is off unless a preset turns it on: while a routine already has a run waiting, another one that comes due is skipped (the inspector says _Skipped: already waiting_). Turned on, every one queues, which is what a routine that reacts to each person's change needs.

What ran, what it wrote and what it skipped is in the **While you were away** widget, which any session can add from its layout (see [Session layout](./session-layout.md#the-widgets)).

Every run of one session, not only its routines', is listed for administrators in the **Runs** widget (also from the layout's tray) and in the **Runs** tab of the session's details in the Sessions view: what started each run, its pipeline, how it ended and where it stopped, how long it took, its steps, and a way into the run inspector. A routine's skip, pause or note is listed there too, in the words **While you were away** uses (_Skipped: …_, _Paused: …_, or the note's sentence), never as **Stopped**. The **Runs** tab of a pipeline in the Pipelines view lists that pipeline's runs across every session.

## Summaries and the lorebook

A summarizer registers three ways: on an **action** (a summary you ask for), on an **event** (a scene ending, say) and as a **routine** (on a cadence). Each registration has its own values, so one summarizer can run on a cadence with a minimum age of 20 messages and again on [Close out](./sessions.md#close-out) with none. The host refuses a run whose span is younger than its registration's minimum age. A routine's minimum is 20; an action's or an event's is 0. The exception is **Summarize finished scenes**: its minimum is 0, and its age guard is its own, a scene that ended at least 6 rounds ago (see [Summarization](./summarization.md#finished-scenes-summarized-by-themselves)). See [Summarization](./summarization.md#which-summarizer-runs).

Lore outlets carry **sources**: the ids of the messages a write was generated from.

- A write **with** sources is committed. It moves the session's settle line to the newest of them, and from there [Back](./sessions.md#back-and-forward) stops at that line. The exception is a session whose scenes end by themselves: its write doesn't move the line. Under **Full** on your own lorebook the write lands at once, and when a scene closes the line moves to the end of the scene before it; otherwise the write waits in Session notes, and the line moves when it is applied to the lorebook.
- A write **without** sources is a change, taken back with its turn.
- Core's own generated writes (summaries, scene summaries, compile, the graph build) always pass sources.

A lore write that creates an entry can **match** an entry already there, by its id, its name or one of its keys, and update that one instead; two candidates are refused, naming both. A write that also says which entries its model was shown (**Entries the lines name**, a query that finds the entries named in the lines a step read) reads a name match the way Story's sweep and Chat's **Remember things** do: an entry it was shown is rewritten and keeps its name, one it wasn't shown gets a new paragraph, a key alone is no match, and two of the name write nothing and say so in the run's record (see [When a session writes about something that already has an entry](./lorebooks.md#when-a-session-writes-about-something-that-already-has-an-entry)). It can also **bind** a new entry to a character, so that it is that character's lore.

**Scenes first.** Pipelines put story events into scenes first; history is compiled from scenes by a person's press of **Compile** (see [Compiling scenes into a history entry](./summarization.md#compiling-scenes-into-a-history-entry)).

- **Note it in the scene** adds a note to the session's open scene on the run's channel, or to a named scene. It adds no message and never writes history. Retaking, regenerating or deleting the turn takes the note back; **Forward** puts it back. It is refused, in words, for a note with no text (*a note needs text.*), a genre that keeps no scenes (*this genre keeps no scenes.*), lore writes **Off**, a scene that doesn't exist, a scene of another session (*that scene belongs to another session.*), no scene open (*no scene is open to note; open one first (propose-scene-cue@1).*) and a run with no session. Notes are read with the scene when it is summarized and compiled.
- **Note who knows an entry** states that one cast member came to know one lorebook entry, by being told or by having been there, or that they no longer do. No shipped genre uses it; it is for pipelines you write. It never sets the lorebook owner's own *Knows* or *Kept from*: when one is set for that member and entry it writes nothing and its record says so. A repeat writes nothing, and ending it ends only what a pipeline noted. When the session's owner owns the lorebook and lore writes are **Full**, it lands in the lorebook, on the session's line and dated at the story's day; otherwise it is kept in the session's notes and offered in Apply (see [Bringing a session's changes into the lorebook](./lorebooks.md#bringing-a-sessions-changes-into-the-lorebook)); a tie on an entry the session made in its notes goes with that entry. **Back** or a swipe takes it back with the reply until it is applied. A tie for a member who is only in the session's cast is never offered. It never changes an entry's **not common knowledge** mark.
- **A pipeline's history write** (a lore entry of type history) files onto the day's entry, adding its text as a new paragraph; when the day's entry already existed, its receipt says *filed onto ‹date›'s entry*. Retaking the turn takes the paragraph back, and removes the entry if the write made it. With no date in its fields it uses the session's story day (its story clock, as it stands). A month or day without a year is refused: *‹step›: a history date needs a year. Give this write a year in its fields, or leave the date out to use the story's day.* With no date and no story date at all: *‹step›: history needs a date. Give this write a year in its fields, or give the story a dated history entry first.* On a branch session's line, a date on or before the fork is refused with the fork rule's sentence (see [Forking](./lorebook-time.md#forking)): compile changes that day by amendment instead. Re-dating a history entry in a pipeline gets the same date, line and one-per-date checks (see [History entries and scenes](./lorebook-time.md#history-entries-and-scenes)).
- **Lore writes on a lorebook that keeps a timeline carry the story's date.** A pipeline's new entry that begins when it is made, and its change to an entry of the attached lorebook, are dated at the story's day (see [What a session's pipelines date](./lorebook-time.md#what-a-sessions-pipelines-date)). An older lorebook that was never dated, with no clock, writes undated, as before. If such a write reaches the lorebook without a date while the story has one, it is refused and nothing is written: 🚧 *‹step›: This lorebook keeps a timeline, so this write needs the story's date, and it arrived without one. Nothing was written.*
- The chat tool **write_entry** refuses history: *History comes from scenes: capture the moment and compile it, or write world lore.*
- **Change a cast member** can set a member's **Status in world** (active, deceased, missing, departed) and visibility (normal, legendary, hidden), dated and taken back with its turn like its other changes.
- **Bench or bring back a seat** puts a seat out of the turns, or back in them. It names the seat (a character seat or a player seat) and whether it is benched. **Back**, retaking, regenerating or deleting the turn puts the seat back as it was, and **Forward** does it again; if a person benched or brought back the same seat afterwards, theirs wins. A seat already that way is left as it is, and an envoy or a removed seat is refused. A genre must opt in with `writes.seats: true` (left out, it is off, unlike lore and scenes, which are on); without it the write is refused in words: *This session's genre ('‹name›') does not bench or bring back seats.* A person's own **Bench** and drag in **Participants** are never held back by it. See [Bench a seat](./group-sessions.md#bench-a-seat).

A channel says what it carries for lore: **story**, **aside** or **never**. A genre can also declare that its history settles as it is written: every turn is kept as it is played and Back is refused. A preset cannot loosen that.

Plugin authors: see the SDK guide [Writing lore from a pipeline](./sdk/guides/writing-lore-from-a-pipeline.md).

## Presets

A **preset** belongs to one genre and is a set of changes on the genre's defaults. The genre's **default** preset is the one new sessions start from. Presets live in **Admin › Presets**, and a genre's page in **Admin › Genres** lists its own.

A preset's page shows, from the top:

- **The genre's defaults**: what every preset of the genre starts from, read-only.
- **What this preset runs**: each registration as _when → which pipeline_ (_After each round → Note what changed_, _Rest → Rest_), marked **The genre's**, **Changed here** or **Added here**. Change a routine's **Mode**, its timing's settings and **Allow stacking**, give any registration an **Only when…** condition picked from the properties the genre declares (or **Always run**), **Drop** one of the genre's (and **Restore** it), or **Remove** one you added. A routine group is one block holding its routines: change its timing's settings, **Allow stacking**, its two limits (real-time only) and **Run its routines**, and put its routines in order with **Move up** and **Move down**; a routine inside it has no **Allow stacking** or limits of its own. Where there is a routine group, each routine has a **Routine group** choice that puts it in one or takes it out (_None_). A preset can't remove the genre's routine groups; switch their routines **Off** instead. **Add a pipeline** asks what starts it (an event, an action or a routine and its timing) and then lists the pipelines that fit it; one that doesn't fit is shown greyed, with the reason.
- **Settings**: each of the genre's settings, with the genre's value beside it. **Set it for this preset** gives the preset its own value; **Lock** keeps sessions from changing it (every setting but **Rules**: a preset's rules are only the start form's first choice, and rules the genre can't play are never offered); **Ask at start** puts it on the start screen under **Before you start**; **Use the genre's** goes back.
- **Variable layouts**: how this preset's sessions write out a variable, where it differs from the pub's choice. Empty, it reads _Uses the pub's layout for every variable._ **Change a variable's layout** asks for a variable (only those this preset's pipelines write out) and then a layout, each previewed against its example. Each row shows _(pub's: ‹name›)_ and **Remove**, which goes back to the pub's. Changes show _Waiting for Save_ (or _Removed — waiting for Save_, with **Put back**) and take effect on **Save**. A layout with no reference yet asks for one first (**Give it a reference**). On a shipped preset the rows are words only: _This preset ships with Serene Pub or a plugin, and updates replace it. Clone it to change its variable layouts._ A row whose layout is gone (its plugin was removed) says the pub's layout is used instead, and the presets list marks the preset _Variable layout missing_. See [Context templates → Variable layouts](./context-templates.md#variable-layouts-where-the-headings-and-fences-come-from).

For example, on a **Small models** preset: **Change a variable's layout** → _Characters_ → a _Prose_ layout you wrote, the same for _Personas_, then **Save**. Sessions on that preset write those two as prose. Every other preset keeps the pub's layout, no template was copied, and the Characters page in **Admin › Variable layouts** shows _Chosen by the Small models preset_.

The presets Serene Pub ships are read-only: only whether they are offered can change. **Clone this preset** makes an editable copy with a new title and description; a preset never builds on another, so a clone is a copy of the changes, not a link to them. A preset marked _Hidden_ isn't offered when someone starts a session; only administrators see it. An administrator changes a genre's default with **Default preset** on its page in **Admin › Genres**.

For an administrator, each preset card on the start screen and in a session's settings says what a turn costs (_2 calls per turn_), worked out from what it runs. Members see the preset's name and description only.

### Where a plugin's pipelines appear

A pipeline that is not Serene Pub's own comes from a plugin. A plugin that adds a genre ships that genre's defaults and at least one preset for it, and a plugin missing one is refused at install with a sentence saying so. A plugin can also ship a preset for another genre, Story's say, that runs its own pipelines beside Story's; such a preset names the plugins it builds on, and while one of them is missing, switched off or the wrong version, the preset is withdrawn from the start screen. Sessions already on it keep everything and say what is missing; nothing is deleted. A plugin's pipelines appear under its genre and presets, and in **Admin › Pipelines**.

## Where a value comes from

Every setting of a pipeline takes its value from the nearest layer that sets one:

1. **The session**, for what the pipeline offers its sessions (and everything, for an administrator, except the model a session never names). The session keeps each value once: its **Pipelines** card and its **Settings** show and change the same value, and a run uses the value they show.
2. **The preset's changes.**
3. **The genre's defaults**, which is what an administrator saves on the pipeline's page in Admin › Pipelines.
4. **The pipeline's values on this pub**: what an administrator saves on the page of a pipeline no genre runs by itself (a character's **Portrait**, its **Likeness**), and where a pipeline's pub-wide configuration from an earlier pre-release went.
5. **The pipeline's own default.**

Summaries (of the world, a character, a scene, the history) run where every pipeline does: each genre's defaults register them, so their values come from the same layers, though they still start from the summarize buttons and a scene's close.

The genre's own settings (Story's **Tone**, **Auto-advance**) follow the same order: the session, the preset, the genre's defaults, then the setting's own default. Any layer can **lock** a value, and then nothing below it changes it, in the session's settings and when a run reads it. The limits on real-time routines go the other way: the pub's are the most, each person's can only be lower, and one routine's lower still.

A setting fixed for the life of a session, such as which rules it plays, is settled when the session starts: the start screen asks for it when you may choose it, and otherwise it comes from the preset. Afterwards it is read-only.

On the pipeline's page in Admin, a muted line under each setting says where its value comes from (_From the genre's defaults_, _Set for this pipeline on this pub_, _The pipeline's default_), and in a session _Set for this session_, _From the preset_ or _From the genre's defaults_. A session's settings remember values per pipeline: when a preset change stops a pipeline running, its values stay, unused, and come back if it returns.

## The canvas

The pipeline's page has a **Canvas** tab that draws the pipeline as the line it runs along. On the left, a **minimap** shows every step as a dot and every clause as a square with a row per branch, so even the Lair's reply fits beside the page; click anything on it to go there. In the middle, the **line**: one card per step, showing its name and nothing else, with a clause (a gather, a for-each, a loop, a junction) as a container you open in place to see its branches side by side. Selecting a step inside a closed clause opens the way to it.

Everything about the selected step is in the **drawer** along the bottom, in tabs:

- **Node** or **Clause**: the step's type, its kind, where it sits, and for a clause its rule and each branch's condition.
- **In ports**: what the step receives and where each value comes from — another step's output, a setting, or a value written into the pipeline.
- **Out ports**: what it sends on, and which steps read it.
- **Settings**: the same editor as **Configure**. A change here goes into the same save row.
- **Last run**: that step's rows from a receipt, when **Last run** is on above.

The bar above the line colours it one of three ways. **Structure** colours by kind. **Last run** colours by a receipt — green ran, amber halted, red failed, gold a dry write, grey not reached — with a picker for the last ten runs. **Changes** marks what moved since the version before: added, changed, removed.

### Editing on the canvas

**Edit** starts a draft: your own working copy of the published version, kept on the server until you publish or discard it. A pipeline Serene Pub or a plugin ships cannot be edited in place; **Copy and edit…** asks for a name and a label, publishes the copy as its first version and opens it. It also asks for an owner slug (`acme.lab`) the first time anything is copied or made on the pub; the pub stores it, and after that the dialog shows it as a line, changed in **Admin › General** (see [Owner slug](./system-settings.md#owner-slug)). Every id you make lives under it, and a copy never sits under a plugin's owner slug. The copy keeps the events the original was made for but not its contributed actions, whose slash names belong to the original. A copy runs nowhere until a preset registers it: add it to one in **Admin › Presets**.

In a draft the drawer is the editor. Select a step and the actions row offers **Add after…**, which turns the drawer into the catalogue of every step this pub has (search, filter by kind; a tile shows its type id, because the type is what you are choosing), **Add clause after…**, **Move up / down**, **Rename…** and **Remove…**, which says first what would lose a source. A clause adds **Add node in branch…** and **Add branch…**, and its branches can be renamed or removed from the Clause tab. **In ports** becomes a picker per port: another step's output, a setting, or a literal. Every edit is checked by the server at once; the **Notices** tab lists what is wrong, with the fix, and the bar says _valid_ or _N notices · publish blocked_. **Changes** colours the draft against the published version.

### Composite steps and script steps

Two kinds of custom step need no plugin.

A **composite step** is a run of steps saved to the library as one. Select the first step of the run, choose **Save as step…**, pick where the run ends, give it a name and a label, and it is saved under the pub's owner slug (`acme.lab:composite/retrieval`; the bar asks for the slug only while the pub has none). The catalogue lists it under **composite**; inserting it lays its steps out under one key (`retrieval.lore`, `retrieval.rank`, …) with the wiring between them kept and the wiring to the outside listed for you to connect. It is inlined, so a published pipeline never depends on the library row; changing the saved step changes nothing already published.

A **script step** is the catalogue's **Run a script** (`core:task/run-script@1`): it passes its input through, and the scripts attached after its `main` port transform it. Those are ordinary scripts of the **Transform data** kind — the script is handed `value` and whatever it returns is the new value, any JSON — written in Admin › Scripts and attached on the step's **Advanced** fold like any seam, so which script runs is a setting like any other. They run in the same sandbox as every other script: QuickJS, no storage, no network, a time limit. The step's **Script time limit (ms)** sets that limit for each of its scripts (250 ms unless changed, up to 1000); a script that runs longer is stopped, and the step halts with the reason, which the run's receipt shows.

Anything that reads storage, calls out, or writes is a plugin node, and the catalogue only offers what this pub has installed.

**Publish…** proposes the next patch version and shows, before anything is written, which stored values would lose an address that no longer exists and which would gain a default. Publishing writes the new version, makes it active, carries every stored value across (one at an address that is gone becomes a notice on Configure), checks again that everything registering the pipeline still fits it, and ends the draft. The version it replaces stays for its receipts. Settings belong to a published version, so the drawer's Settings tab waits until the draft is published.

## Agents

A pipeline can call a model more than once. Story on the Living preset replies, then reckons what the reply changed; the Dungeon Crawler plans, narrates and keeps the record: four calls a turn. Each call is an **agent**, with its own prompt, model and sampling, so you could give the planner a small fast model and the narrator a large one. You rarely need to: anything you leave alone follows the call's [loadout](./connections.md#loadouts).

The settings show one block per agent, in the order they run, then **Whole pipeline** for what serves the whole turn (which lore sources it reads, the context budget). A pipeline with a single model call shows one block with no heading. Each block has:

- its name, such as _Planner_, _Narrator_ or _Voices_, and one sentence on what it does;
- an **On/Off** switch beside the name when that call can be skipped (the reply's can't). A block that is off says _Off: this part does not run._;
- its main choices: **Loadout** first, then **Prompt**, **Model** and **Sampling** (in **Whole pipeline**, a switch for each lore source);
- one **Advanced** fold with the rest.
- on the administrator's pipeline page, a **Receives** card and a **Carries out** card for the agent, or for the step you select: what comes in (_the conversation_, _world lore, a share of the context_, _the cast_, _plan_ from the Planner), what goes on to the next step, and what it writes to the session (_writes the reply_, _sets the turn order_, _records an event_). An agent's cards leave out what passes between its own steps.

## Model and sampling

**Loadout** comes first in each agent's block. A [loadout](./connections.md#loadouts) is a named choice of model and sampling that many steps can share: Serene Pub's summaries all name _Extraction_, every reply names _Reply_. The picker shows the loadout's name and where it really resolves, such as _Extraction → Reply (unfilled)_ when Extraction has no model yet and so runs on the pub default. Each row in its list says what a run on it would do differently, in the same words a receipt uses: _JSON by instruction (no schema door)_, _tools by instruction (no native tool calls)_, _references dropped_. It never grades a loadout. **Change…** opens that loadout's sheet in the Loadouts view, where its model is chosen; changing it there changes every step that names it.

Under the picker, one line says what this step **Needs**, worked out from how it is wired (_Chat · a structured answer_, _Image generation · reference pictures_), and what it is **Best with**, as its author suggested (_Extraction sampling · fast_). The line is left out when there is nothing to say.

**Model** and **Sampling** below it are overrides for this one step. Each says where its value comes from: _set here_, _from the Extraction loadout_, or _from the default_. **Use loadout's** on a value set here clears it, so the step follows its loadout again. "The Reply loadout, but temperature 0.3 here" is one override, not a second loadout.

A session never picks a loadout; only an administrator does, on the pipeline's page.

**Model** is one choice: the list is grouped by connection, and each row is one of that connection's models, so picking a row picks both. A model that can't do what this call needs is still listed, greyed, with the reason (_Can't do image output._), and so is one that is switched off or no longer offered by its service.

**Sampling** lists your [sampling configs](./connections.md#sampling-configs), narrowed to the ones this call can use.

When nothing is chosen, the first entry in either list says what you get instead, and choosing it is the same as **Reset**:

| Where you are | The first entry reads |
| --- | --- |
| In a session, when the pipeline sets a value | _As configured — Nemo 12B · KoboldCPP_ |
| On the pipeline's page, when the pipeline ships a value | _Pipeline default — Background_ |
| Anywhere, when nothing else names one | _From the Reply loadout — Nemo 12B · KoboldCPP_ on the pipeline's page (the default [loadout](./connections.md#loadouts), from **Admin › Models › Loadouts**); _Pub default — …_ in a session |
| When not even the pub has one | _No model set_ |

**A muted line under each setting** says where its value comes from: _Set for this session_ (with **Reset**, and a dot marking the change), _From the preset_, _From the genre's defaults_, _Pipeline default_, _From the Reply loadout_ (on the pipeline's page) or _Pub default_ (in a session). A value you can't change here shows its name with _Set by an administrator_ under it. An administrator inside a session sees **Model** that way, because a session never names a model.

## Advanced settings

**Advanced** is everything in an agent, or in **Whole pipeline**, that isn't one of its main choices: the context template and how each value is laid out, tuning numbers, lore shares, review switches, scripts. Each block has its own fold, summarised as, for example, _Advanced · 19 settings · 2 changed_, so a change is never hidden. Inside, each step has its own box. Session settings show no Advanced; administrators reach it in **Admin › Pipelines**.

**Scripts.** A step's script lists are in its Advanced box, one list for each **seam**, the place in the step where scripts may run. Each list's label says where: _Scripts · before text_, _Scripts · after text_, _Scripts · at each draft_. The box lists them in the order the step runs them, and the **Scripts** tab on the pipeline's Admin page shows every seam in the pipeline in one map. See [Scripts](./scripts.md).

## Prompts

A **prompt** is the written instructions a step sends: a name plus a few text fields, such as a **System prompt** and **Post-history instructions** on a reply step, and a **Narrator name** too on a narrator step. A summary's drafting, merging and naming steps each have their own. A prompt belongs to a kind of step. One written from a pipeline's own settings records that pipeline and is offered on that pipeline's calls; one that records no pipeline is offered on the calls of any pipeline with that kind of step, to administrators only.

Story's reply starts on **Roleplay - Living Scene**, which carries the scene on from where it stands rather than answering each message as a request. Three more ship beside it: **Roleplay - Plain**, two sentences for small models and for cards that carry their own instructions; **Roleplay - Brief**, short dialogue-led turns; and **Writer**, which continues the story as an author rather than as one character. A pipeline or a session that already picked a prompt keeps it, including a prompt an earlier version shipped and this one doesn't: that prompt stays on your pub as an ordinary prompt you can edit or delete.

Which prompt a step uses is chosen on the step. In **Admin › Pipelines** an administrator can also write a new one there; shipped prompts are read-only, so clone one to make a version you can edit. Everyone else picks in their session's settings, among the prompts an administrator has not hidden. Every model call that has a choice of prompt shows it there as a **Prompt** row named after the call, on the pipeline's card, and the same choice is the **Prompt** row of the **Pipelines** card. A call offers the prompts made for its pipeline, except one that another call of the same pipeline starts on, plus its own default and the one it uses now; a prompt made for another pipeline is not offered. A prompt that records no pipeline (a copy made with **Add prompt** and left on **No pipeline**, a plugin's prompt its package files under none) is offered to administrators only, unless it is a call's default or already in use. A prompt hidden in **Admin › Prompts**, or one from a plugin that is switched off, is offered to administrators only, marked *(hidden from owners)* or *(its plugin is switched off)*; a session that already uses one keeps it listed. Nobody but an administrator edits a prompt's text. In **Admin › Prompts**, select prompts and choose **Hide selected prompts from session owners** (or **Offer…** to undo); the **Owners** column and filter show which are hidden. A hidden prompt a session already uses keeps running. **Admin › Prompts** lists every prompt with the step it serves. Filter it by **Genre**, **Pipeline** or **Step** to see exactly the prompts one of them can use: a prompt fits a pipeline when one of the pipeline's steps can pick it, and a genre through the pipelines its presets run. The **Use** filter shows which prompts a pipeline picks today. **Add prompt** starts a new one as a copy of an existing prompt for the same step, filed under the **Pipeline** you pick, or **No pipeline**. **New prompt** in a pipeline's own settings in **Admin › Pipelines** records that pipeline. A prompt your pub owns (a copy, or one made in **Admin › Prompts**) has the same **Pipeline** choice on its page: session owners are offered it on that pipeline's steps, and other pipelines stop offering it. The list holds only pipelines with a step that can use the prompt, each with the genres that run it; **No pipeline** keeps it for administrators. A prompt Serene Pub or a plugin ships shows the pipeline its source filed it under, read-only, and its source files it again on every start or update: **Duplicate** it to file a copy under another pipeline.

**A name you already used.** If you named a prompt or template the same as one an update ships, yours keeps its name and the shipped one appears as _‹name› (Built-in)_. Once you rename or delete yours, it takes its plain name back.

The fields are plain text with a few names filled in before sending: `{{char}}` is the character whose turn it is, `{{characterNames}}` and `{{personaNames}}` list every character and persona in the session, and `{{narratorName}}` is the narrator prompt's own name. Where the post-history instructions go, and how long a session must be before they are added, are numbers on the assembly step (**Post-history depth** and **Post-history token trigger**), not part of the prompt. See [Context templates → The postHistory object](./context-templates.md#the-posthistory-object).

## Values store only what you changed

A setting you have never touched has nothing stored: it reads its value from the layer below every time it runs (see [Where a value comes from](#where-a-value-comes-from)). Three useful things follow.

- **You can see what you changed.** A changed setting has a dot beside it (a prompt or sampling the pipeline ships with is its default, so it has none until somebody picks another), and the **Changes** tab on the pipeline's Admin page lists every one: the agent, the step, the setting, and its old value beside its new one. An untouched pipeline shows an empty list.
- **Shipped defaults keep improving.** When an update corrects a default, every genre, preset and session that hadn't changed that setting picks up the new value. Only what you set stays where you put it.
- **Reset really resets.** **Reset** removes your stored value, so the setting follows the layer below again, including future changes to it. Setting a value back to the default by hand does the same: nothing is stored.

On the pipeline's Admin page, edits wait for the save row at the foot of the page. **Review** opens the Changes tab, **Discard** drops them, and **Save** sends them and waits for the server to accept each before it says _Saved_; a refused change is named at the top of the page and kept. What you save there is the genre's defaults for the pipeline, for every genre that runs it; a box at the top of the page says which. A pipeline nothing registers yet keeps the pub's own values for it until a preset does.

**"The default" is what the layer below would give.** Usually that is the pipeline's own value. Where the pipeline ships its own default for a step, that wins. For example, reply pipelines ship their **Post-history token trigger** at 3000 although the step's own value is 0, so a pipeline nobody touched gets 3000. Setting it to 0 there is a change: it is stored, shown in Changes, and kept.

### What always keeps a stored value

Some settings are a pick from a list rather than a number or a switch: which prompt, context template, model or sampling config. The pick is stored, and it shows in Changes with only the new side filled in. **Reset** still works: the step goes back to what Serene Pub ships for it.

A step that renders a context template may accept more than one template language. The prompt-building step accepts Handlebars and Liquid, so its template picker lists both, with each row's language beside it, and its `+` button splits into one per language. See [Context templates → Choosing the language](./context-templates.md#choosing-the-language).

### Upgrading from 0.5

A 0.5 pub's prompt, narrator, summarizer and graph-build configs carry their **prompt text only**, as prompts of the steps they fed. Their post-history placement and trigger, their own connection and sampling, and their other settings are not carried; **Admin › History** lists the configs that had set them, so you can set them again here. Each person's active pick in 0.5 becomes the value of the sessions they own, and a session that ran on 0.5's built-in reply prompt keeps it; a pick made for the whole pub becomes the genre's default; a config nobody had picked becomes a hidden preset of its genre, named after it, so nothing you wrote is lost. A 0.5 session's own connection is not carried either: its replies use the pipeline's model or the pub default. See [Upgrading from 0.5](./upgrading-from-0.5.md).

The same happens to configurations made on an earlier 0.6 pre-release: one a preset used becomes that preset's changes, one a session picked becomes that session's values, one picked for the whole pub becomes the genre's default (and the pipeline's values on this pub, which matters for a pipeline no genre runs, such as a portrait), and one nobody picked becomes a hidden preset named after it. Nothing reads a configuration any more.

## Prompt blocks

**Prompt blocks** are the sections a prompt is built from: the instructions, the character cards, the personas, the scenario, world lore, history, earlier in the story, relationships. Which are included, and in what order, is the **Prompt blocks** setting on the pipeline's prompt-building step. Like any setting it is the genre's default unless a preset or a session changes it.

🚧 **Earlier in the story** (the summaries of scenes whose lines are no longer in the prompt; see [Context templates → Earlier in the story](./context-templates.md#earlier-in-the-story)) sits after **History**. A step whose blocks were left in the shipped order gets it in that place. One whose blocks you reordered or switched off before it existed doesn't get it by itself: add **Earlier in the story** under **Prompt blocks**.

Drag a row, or use its arrows, to move it. Switch a block off to leave it out but keep its place, or remove it to forget where it sat. Like any setting it shows a dot when changed, resets, and appears in Changes.

It never refuses a turn. A block the selected context template doesn't render is ignored, and the run's report says which. It leaves a context template you wrote alone until you change the order, and where your template has text between two blocks, the order isn't applied and the report says why.

## Where the weights live

Each lore source carries its own **share** of the context window: **Share — world lore** on the world-lore step, **Share — conversation** on the history step, **Share — relationships** on the relationships step, each with a **Most entries** limit and a **Priority**. Shares are relative: raising one takes room from the others, and a share of zero leaves that source out. The conversation also has **Always keep at least**, a minimum it always gets. The narrator pipelines find all their lore with one step, which carries **Share — world lore**, **Share — character lore** and **Share — history** side by side.

A priority of **always** puts every entry from that source in ahead of the rest, up to its **Most entries** limit. Only a pinned entry goes past that limit.

🚧 **Share — earlier scenes**, on the **Earlier scenes** step, is not relative: it is the most of the window the summaries of earlier scenes may take (0.15 by default), and the oldest are left out first when they don't fit.

A source that found nothing this turn still reserves its share and hands what it didn't use to the others. A source added by a plugin takes part the same way, with its own share and limit, and the run's report lists which shares came from a step's own settings and which were the shipped defaults.

An entry's **Decay** doesn't change what recall picks; to make living entries fade, see the SDK guide [Make living entries fade in recall](./sdk/guides/time.md#make-living-entries-fade-in-recall).

## A source's band in the context template

Each source's entries arrive in the prompt as a **band** with a name a context template uses, such as `worldLore`, `characterLore` or `history`. A plugin can add its own: Twenty Questions adds `secretEntry` (the thing the character is thinking of) and `briefing`, and its template places them with `{{{secretEntry}}}` and `{{{briefing}}}`.

- **A template renders only the bands it names.** If you pick a different context template for a plugin's pipeline, place its bands yourself. If a band's entries were chosen but the template never places them, the run's report says so.
- **How a band looks is its variable layout.** Each band has its own row on **Admin › Variable layouts**, beside world lore and history, where an administrator chooses how it is written out (such as prose instead of JSON) for the whole pub. A [preset](#presets) may differ, and the step's settings link there with **Change layouts**.
- **A name means one thing in one prompt.** Two plugins may each have a band called `clue`, or a plugin may use a name core uses, as long as the two never meet in the same pipeline. A pipeline where they do is refused, with both sources named. A pipeline that feeds the prompt-building step its own data under a core name says so, and that name is then written out by the plugin's variable layouts.
- **A template must fit the step.** Choosing a template that uses a name the step doesn't supply is refused, with the name it probably meant. A choice made earlier that no longer fits is kept and shows a notice on the pipeline's page until it is fixed. See [Context templates → Templates are checked when you save them](./context-templates.md#templates-are-checked-when-you-save-them).

## An envoy's prompts are settings

A genre can bring a speaker of its own, an **envoy**, such as the Guide's Serene (see [Envoys](./genres.md#envoys)). Its instructions are the genre's words, shown as the **System prompt** and **Post-history instructions** of the agent that speaks for it. Editing them stores a change like any other setting; clearing a field brings back the genre's words. They appear only on the pipeline that uses them, such as the Guide's reply.

## Pipelines that use tools

A step can be given **tools**: read-only lookups the model may ask for mid-turn instead of guessing. Serene Pub ships four: search the session's lorebook, read one entry in full, find where a phrase was said in the conversation, and read what has already been summarised. Plugins can add more.

The step asks the model, runs whatever tool it asked for, shows it the answer, and asks again, until it answers or reaches the step's **maximum passes**. Set that maximum with care: it is what stops a model that keeps asking from making a turn that never ends. The run's report says what ended it, how many passes there were and what each tool returned. Tools only read; nothing they do changes your data.

A worked example of a tool loop ships with the SDK for plugin authors (see [For plugin authors](#for-plugin-authors)). It isn't one of the pub's pipelines: earlier versions listed it as **Tool loop (reference)**, and it leaves the list when you update.

## When a preset's pipeline is missing

If a pipeline a preset runs stops being available or stops fitting what starts it (a plugin that shipped it was removed or updated, or an import brought the preset without it), sessions on that preset keep working: the change is set aside, and the genre's defaults answer that event instead. The preset's page says _Something this preset runs is not available on this pub._, the session's header shows a one-line notice, and the run's report names the pipeline that actually ran. The check runs at every start and whenever a plugin or a pipeline changes, so reinstalling the pipeline clears it by itself.

## Every reply is one run

Each reply is one **run** of its pipeline, from start to finish. The run makes the reply's message early (a **placeholder**, the row you watch fill in), gathers lore and history, builds the prompt, calls the model, and finishes by saving the text into that message. Regenerating, swiping or extending a message runs the pipeline that made it again, on the same message.

**A run says what it is doing.** While it works, the reply, the progress card above the composer and the session's row in the Sessions view show a short status in your language (the card leaves it to the reply's row while that row is being written): _Jasmine is thinking_ while lore is gathered, _Jasmine is composing_ while the prompt is built, _Jasmine is typing_ once the model is called, _Jasmine is reasoning_ while a model that reasons first is doing so, _waiting for the model_ or _loading the model_ when the model is busy or starting. Multi-step genres name their steps, such as _Planning the turn_ or _Keeping the record_.

**Only the writing streams.** One step's text streams into the message as it is written: the narrator's or the character's. A planner's or state keeper's work shows as steps on the progress card, never as text in the message.

**Stop ends the run.** **Stop** is on the composer (**Send** becomes **Stop**), on the reply's own row when no composer shows Send, in the message's ⋮ menu, and on the progress card while no row is being written. Each cuts off the model and stops every later step. The message keeps whatever had arrived. Anything earlier steps already saved stays saved. A run that fails after making its message marks that message with the reason, so nothing is left spinning.

**Folded sections.** Some replies carry working a reader might want to see, such as the model's **Reasoning** or the Lair planner's beats, folded above the text. Folds are never sent back to the model: the next turn reads only the reply itself.

**Review is off unless you turn it on** (except **Portrait**, which shows its prompt first). An administrator can switch on **Review** for a step that saves or reaches outside, in **Admin › Pipelines**. A reviewed reply pauses at the save, after the model has answered, so the reviewer sees the text. Approving saves it; rejecting ends the run and marks the message with the reason. The **Image** action no longer asks for its prompt twice: the prompt typed in its form goes straight to the render, and on an upgraded pub it follows this new setting unless an administrator changed it.

Review on the reply's **placeholder** step instead (the empty message made before the model writes) pauses before anything is generated: the card says so, and approving it starts the reply. To read a reply's words before they are saved, review the step that saves the finished message. The review card opens in plain words: what is about to happen and what **Approve** does (_The AI wants to generate an image. Approve to make it, or change the prompt first._). **Details** under it names the pipeline and the step. When more than one is waiting it shows where you are (_1 of 3_, _2 more after this one_).

**A preview saves nothing, and never asks for review.** The token estimate under the composer runs the pipeline up to the model call and stops, so it measures exactly what the next turn will send without leaving anything behind. A step set to review that the preview passes is approved for the preview alone; nothing is written, and no card appears.

**The context window is worked out once.** The budget the prompt is sized to, the window the connection is told about, and the token figure shown beside a share all come from the same two facts: the call's sampling config and the model's own context window where the connection reports one.

**A character's reply ends by choosing its face.** After saving, every reply pipeline has a sprite step: one step is handed the reply's text and who said it and picks the closest sprite, if the speaker has any, and the next records it on the line. Both are ordinary steps you can see in the pipeline. The pick uses the active embedding connection; like the semantic search, it has no connection of its own to choose. A sprite you chose yourself with **Change sprite** is never replaced, and a step that picks nothing leaves the line's face as it was. See [Sessions → Sprites](./sessions.md#sprites).

## What changed since the last reply

Deleting, hiding, editing, swiping, branching and stopping are each recorded as a change to the session. The next reply's run receives the list of changes since the last reply (what was deleted, what an edit replaced, which alternative a swipe left behind), so a pipeline can tell the model that something it remembers was rewritten. The shipped pipelines don't put the list in the prompt yet; a pipeline of your own can, and the run's report shows the list.

Each change reaches one reply only. A reply that fails before saving leaves the list for the next one, and the token estimate reads it without using it up. At most the newest fifty changes are passed on. See [Floors, built-ins and what each action emits](./session-actions.md#floors-built-ins-and-what-each-action-emits) for which actions a genre may switch off.

## Forms, and when pipelines set each other off

A message can carry a **form**: a question with options, addressed to one participant, such as the Lair's **Roll**. If a person plays that participant, the form waits for their click. If the AI does — only in a genre that opts in; elsewhere the AI does not answer, the form is the owner's, and the answer pipeline's run in the runs list says why — Serene Pub runs an **answer** pipeline that reads the participant's card and the conversation, picks an option, and presses it exactly as a click would. A form is answered once, and every screen greys it afterwards.

Pipelines can set each other off this way, so there are limits. A chain of pipelines answering one another may go four deep and sixteen runs wide; a pipeline that writes a message each time a message completes pauses after four in a row. When a chain reaches a limit, it pauses and the session owner sees **Keep going?**, which says how many more requests the chain is about to make (_The AI is about to make 3 more requests in a chain._); **Details** names the pipelines so far. **Continue** allows one more round of the same size; **Stop here** ends it and keeps what is done. With nobody there it simply waits, and a restart ends it.

While any run in the chain is waiting for review, the rest of the session is not held up. While a run is going (an action, a routine or a reply) the session's swipe, regenerate, **Regenerate the last turn**, **Back** and delete wait for it, and say *Wait for ‹name› to finish, or stop it first.*; a run waiting for review holds none of them. Anyone in the session can stop an action, a routine or a waiting reply; only the person who started a spoken line stops that one; administrators stop anything.

## The cast a pipeline reads

A pipeline sees every live seat in the session's cast, benched ones included; each carries whether it is enabled (not benched), on player seats as well as character seats. Turn-taking, `{{characterNames}}`, the `characters` variable and the speaker pickers leave out benched seats, so a benched seat is out of the prompt. Card detail for non-speakers follows the session's **Character detail** setting where the genre has one (see [Character detail](./group-sessions.md#character-detail)).

## What a character was there for

⏳ This rule, by who spoke, is transitional: the rule below, by who the scene lists, is the one every shipped reply now uses. 🚧 A reply reads the whole session unless its pipeline asks for less. A pipeline can ask that a character, on its own turn, is not shown what it was not there for: its **Session history**, **Earlier scenes** and **History entries** steps then leave those lines, scene summaries and days out of that character's prompt. No shipped pipeline does this yet; a pipeline author switches it on step by step (see the SDK guide [What a character was there for](./sdk/guides/genres-presets-and-routines.md#what-a-character-was-there-for)).

- **By scene.** A character was there for a scene when it spoke at least once in it. Hidden lines, lines taken **Back** and swiped-away replies don't count. Its own lines are always kept, lines in no scene are kept, and the scene still going counts as the speaker's.
- **By place**, when the pipeline names a stat the genre keeps on each cast member, such as a location: a line counts when the character's value at that line matches the speaker's. Only places set during this session count. Where either has no value, the scene rule decides. So a character that spoke in a scene and then left the room misses what was said after it left.
- **Summaries** under *Earlier in the story*: kept when the character was there for the scene's last line or for more than half of its lines. A scene whose lines are all gone is kept only when the scene's own list of who took part holds the character.
- **History entries.** A day's history entry is left out of the character's prompt when the character missed at least one of this session's scenes that were compiled into it, by the rules above. An entry with no scene of this session behind it, such as another session's day or a day a person wrote, always stays. In a pipeline that passes the History read's exclusions to its eligibility step, as every shipped reply does, the entry stays out however the reply finds it (by keywords, by name, by meaning), and the run's ranking record says why.
- **Bench** doesn't make a character absent: a benched character that spoke in a scene was there for it.
- **A narrator reads everything.** On a narrator's or an envoy's turn, or a step that writes for several characters, nothing is left out.
- A character seat with no card is filtered the same way.

The run's report says what was left out, in that step's **Notes**: *12 messages left out: Mira was not there*, *1 scene summary left out: Mira was not there*, *1 history entry left out: Mira was not there for all of its scenes*, or *Reads everything: not one cast member's turn* (see [Inspecting a run](#inspecting-a-run)). It shapes one character's prompt only: nobody's screen loses a message.

Limits: a scene that never ends counts whole for anyone who spoke once in it, unless a place narrows it; a genre that runs no scenes gets the place rule only; a summary is never cut in two; a day's entry can't be cut in two either, so leaving it out also leaves out everything else that day holds, other sessions' scenes and anything a person added; a character that missed one scene of a day loses that day's entry, apart from its own lines still in the history; a scene whose lines are all gone (deleted, hidden or taken **Back**) counts for the characters its stored cast lists as taking part, and for nobody else; the history is read before it is filtered, so a character that missed a lot reads fewer lines than the window could hold; a pipeline that does not pass the History read's exclusions on to its eligibility step leaves nothing out, whatever the read's notes say (the pipeline check warns); a step that reads lore through the triggers read (narration, **Look**) is not filtered; and with **Follow keyword chains this deep** above 0, a left-out history entry can still bring in other entries its text names.

A genre can keep its own rule instead, with a script; the SDK guide has one that keeps what the character said or was named in.

## Only the scenes a character was in

🚧 On a character's own turn, a reply no longer shows what happened in scenes whose cast does not list that character. It is a switch called **Only scenes the speaker was in**, on by default, carried by every step that reads lore or history (**Earlier scenes**, **History entries**, the lore lanes, the keyword, meaning, entity and link searches, the listings); nothing is placed or wired for it. A pipeline author who wants a step to read everything sets it off on that step (`speakerInCast: false` in the step's params: the pipeline's declared defaults or a preset; never on the node itself); to read everything on a whole run, set it off on every such step, which the settings switch below does in one go.

- **Who the speaker is.** The character the run speaks as, a card-less seat as well. A turn that is not one character's (the narrator, a routine, an action, an envoy, a step writing for several characters), or a card that sits in no seat, reads everything.
- **In a scene's cast.** A scene keeps a list of who was in it. Core lists whoever spoke in it at least once (a character the narrator speaks for, by a speech tag in the narrator's line, counts), minus anyone whose own place ruled them out while they spoke (see [Who a scene lists](./summarization.md#processing-a-scene)); a genre or plugin may list it differently. This switch only reads the list.
- **A scene is kept** for the character when it is in the scene's cast, when it is the scene still going, or when its cast was never worked out or lists nobody. Any other scene is left out.
- **Earlier in the story.** A summary shows only for a kept scene.
- **History.** A day is a history entry with at least one scene of this session compiled into it. A day whose scenes are all kept shows its whole text, including what scenes of other sessions on a shared lorebook compiled into it: those are not judged. A day with some scenes left out shows instead the summaries of the scenes the character was in, in story order, under the day's own date; every one of those summaries is kept, whatever their length. A replaced day whose summaries are too long for the history part of the prompt is left out whole, never shortened; the ranking's receipt for that row says how many tokens it needed and how many its share had left. A day the character was in none of, or whose kept scenes have no usable summary, is left out. A day with none of this session's scenes behind it, such as another session's day or a day a person wrote, is never judged.
- **Left out for good.** The judgement is made once, in the lore read itself, so it holds however the reply finds the day: the History step's keywords, search by meaning, entity search, the triggers read (**Look**, narration, a side character's turn), keyword chains followed from other text, a link's far end, the core tools. A day the character missed part of reads as the summaries of the scenes it was in, on every one of those paths; a day it was in none of is left out of the read itself, so nothing can bring it back. Each of those reads takes the switch from its own step, so the switch has to be off on all of them for a run to read everything; the core tools carry no settings of their own and follow the default, on.
- **Together with the rule above.** When a step has both, the rule by who spoke runs first and this one runs on what is left.
- 🚧 **One switch in the settings.** A pipeline's settings (and an administrator's session settings) show one **Only scenes the speaker was in** switch, under **Advanced** on the first step that carries it (**Earlier scenes** on Story's reply); changing or resetting it sets every step of that pipeline that carries it at once, as **Only what the speaker knows** does (below). Switched off, the whole run reads the day's own text again, however search by meaning, a keyword or a link found it.

The step's **Notes** say what happened: *1 scene summary left out: Mira is not in its cast*, *No scene summaries left out: Mira is in the cast of every one*, *History for Mira: 2 days shown as the scenes Mira was in, 1 left out*, *No history entries changed for Mira*, or *Reads everything: not one cast member's turn*. It shapes one character's prompt only: nobody's screen loses a message.

## What a character does not know

🚧 Every entry is common knowledge unless its lorebook's owner marks it **not common knowledge** (see [Lorebooks](./lorebooks.md#what-a-character-knows)). Every step that reads lore carries a switch, **Only what the speaker knows**, on by default: on a character's own turn it leaves out of that character's prompt the entries the character does not know. A pipeline author places nothing and wires nothing for it (see the SDK guide [What a character does not know](./sdk/guides/genres-presets-and-routines.md#what-a-character-does-not-know)).

- **Which steps.** The three lore lanes (**World lore**, **Character lore**, **History entries**), the lorebook triggers read, the lorebook entries read (the place listing and its ways), vector search, entity search, entity link, the relationship search's link hop, and **Entries the lines name**. Pinned entries come from the same read, so they are left out too. An entry left out neither triggers nor is scanned for names in recursion, and a hit with nothing left to show is withheld. The lore tools the AI can call during a reply (search the lorebook, read an entry, read summaries) leave out the same entries.
- **Who the speaker is.** The step's own speaker when one is wired in, otherwise the character the run speaks as (a card-less seat as well). A run that speaks as nobody (the narrator's turn, a routine, an action, an envoy, a step writing for several characters) reads everything, and so does a card that sits in no seat. Chat's assistant and the Guide's envoy are not cast members, so they read everything.
- **Any tie counts as knowing.** A link from the character to the entry ("member of → The Guild") is enough, and so are *was told*, *knows* and *has been there*.
- **Kept from** leaves an entry out of that character's prompt whether or not it is marked.
- **The place it stands in counts as known.** The place entry the speaker is standing in (its own location value, else the session's world location, given as an entry or as a name that matches a place entry) is always read, even when it is marked or a *kept from* tie wins for it.
- **Dates and lines.** A tie counts on the session's line from its date on (undated ties always count). A tie you set by hand (*Knows* or *Kept from* in **Known by**, undated and on every line) always wins for its member and entry; of two, the nearer wins (the session's notes, then the line's steps), then the newest. With no hand tie, when a knowing tie and a *kept from* tie both count, the later one wins; on the same date, the one on the nearer line; then *kept from*. With the lorebook's **Timeline** off, dates play no part.
- **Every lorebook the session reads** is judged, and ties kept in the session's notes count.

The entry is simply absent: the model is never told what the character does not know. The step's **Notes** say what was left out, such as *3 entries left out: not known by Mira*, *No entries left out for Mira*, or, when nothing marked is in play, *No entries left out: nothing here is marked not common knowledge or kept from anyone*. On a turn no one character speaks it says *Reads everything: not one cast member's turn*.

**Switching it off.** A modder building a custom pipeline who wants a step to read everything sets **Only what the speaker knows** off on that step (`knownToSpeaker: false` in the step's params: the pipeline's declared defaults or a preset; never on the node itself). No shipped pipeline does.

🚧 **One switch in the settings.** In a pipeline's settings (and an administrator's session settings) the reads share one **Only what the speaker knows** switch, under **Advanced** on the step that holds the lore scan settings (**World lore** on Story's reply and the Lair's), or on the first such read where there are no lore lanes. Changing it sets every read of the pipeline at once; **Reset** returns them all to the default. A pipeline with only one such read shows that read's own switch. When a custom pipeline sets its reads differently, the switch shows what most of them hold and says *Set differently on ‹n› of this pipeline's reads*; changing it sets them all alike.

🚧 **Read as the speaker remembers.** A third switch of the same kind, on by default, carried by the same steps and gathered into one switch the same way (under **Advanced** on the first step that carries it). On a character's own turn, a character whose cast version has a Memory reads lore as of it, is told only of the relationships and the links between entries that stood by its *Remembers as of*, and **Earlier scenes** leaves out the scenes before its *Nothing before*; the Memory is set on a cast member (see [Lorebook cast](./lorebook-cast.md#memory)). Switched off, the speaker reads as the session does. **Relationships: their perspective** and **Relationships: how others see them** carry the switch too (Off: they read the ties as the session does). The steps' **Notes** say what the Memory did; a tie dated by a History day this session lived stays told, as lore does.

Limits: the **Turn plan** step's passage about the room the party are heading into is not judged (it keeps no entry beside the prose); the cast-to-cast relationship reads carry no entry, so nothing there is judged; **Mention spans** returns text from messages; the session's history, earlier scenes and recalled lines are not judged for knowledge (what a character was there for, above, is a separate rule). Names held in stats (an item someone carries, where someone is, what lies in a place) still reach a character's prompt by name (the Lair's party summary, for one). A seat with no character card reads everything through the lore tools.

## Attachments in a prompt

A pipeline sends the files on its messages only if it has a **Place attachments** step, between the transcript and the prompt. The shipped replies (Chat, Guide, Story's narrator and voices, every Lair voice) have one, and so do the actions that write with a model (Chat's Narrate and Side character; Story's Look, Ask, Rest and Time passes; the Lair's Build room, Trigger trap, Reveal and drafted rooms) and the form answers. A pipeline without one sends no files; when nothing in the session places a kind, the composer says it can't be attached. The summarize pipelines name each file in their batches instead (`[image: cat.png]`), through the **Batch messages** step's attachments. The step is judged on the model of the step it writes for, so in Story the Narrator may see an image while the Planner does not. Its two settings are **Media lookback** (how many recent messages send their images, PDFs and sounds; older ones are sent as names, 10 by default) and **Text file budget** (how much of each text file goes in, 4,000 tokens by default). What a model sees is in [Sessions → What the model sees](./sessions.md#what-the-model-sees).

The shipped replies (Chat, Guide, Story's narrator and voices) also have a **Transcribe audio** step just before **Place attachments**. It hears the voice notes the reply's model can't, on the **Transcription** loadout's model, and keeps the words on the file so each recording is heard once; the receipt says what it heard and, when no model is set up to hear, that the notes went as names. When there is no audio to hear, or the reply's model hears it itself, it sends nothing. Its own settings are **Media lookback** (match the placement step's) and **Language**. Every **Generate reply** step has an **Outputs** setting (text, unless it asks for audio too — a spoken reply, on a model that **Speaks**) and a **Speech sampling** for the voice, used only then.

## The image step

The step that draws a picture (**Generate image**) sends its prompt to the model its loadout names (**Images**, unless the step names another) and saves what comes back. When that model is on ComfyUI, the loadout also names the [ComfyUI workflow](./connections.md#comfyui) it draws with, and the step's **Workflow** setting, shown only then, can name a different one. A few of its settings decide what it asks for:

- **Orientation**: **As set** keeps the width and height from the sampling config; **Portrait**, **Landscape** and **Square** turn that size the way you pick.
- **Transparent background**: **Off** keeps the background the model draws. **Transparent when possible** asks a model that can draw one for it, and otherwise marks the picture so its background is cut out afterwards. **Transparent from the model** only runs on a model that draws transparency itself.
- **Reference images**: a pipeline can hand the step pictures the result should look like, such as a character's likeness. With **Preferred** (the default), a model that can't take a reference image still draws, from the prompt alone, and the action's form says so before you start. With **Required**, the step refuses that model and names what it needs.
- **Seed**: **As set** (the default) uses the sampling config's seed, so a random seed stays random for every picture. **Same for every picture** picks one seed per run, so a set of pictures looks alike.

One step can ask for several pictures at once, such as one per sprite label. Serene Pub decides how many requests that takes from what the model can do: one request for several identical pictures when the model can return them together, one request per picture otherwise. Each picture is labelled with what it was drawn for, a picture that didn't come back is reported by name, and **Inspecting a run** shows the requests that were made and what each one could not honour.

The picture pipelines are **Generate image** (the composer's **Image** action), **Illustrate scene** (the composer's **Scene** action and the Backdrop widget's **Illustrate**: a short description written from the last messages and everyone's likeness, then a wide picture; its **Placement** step decides whether the picture is posted, set as the backdrop or both; see [Sessions → Scene](./sessions.md#scene)), **Fill sprites** (a character's **Fill empty sprites**, which runs on the card with no session; see [Characters → Fill empty sprites](./characters.md#fill-empty-sprites)) and **Portrait** (a character's **Generate portrait**, also on the card with no session; see [Characters → Generate a portrait](./characters.md#generate-a-portrait)). Portrait shows its prompt for review before drawing unless an administrator switches **Review** off on its picture step in **Admin › Pipelines**, and its two prompts, **Portrait, tags** and **Portrait, prose**, are the dialog's **Style** choice. Illustrate scene writes on the **Scene prompt** loadout and draws on **Scene**; the others draw on **Images**. How a person gets pictures working, without any of this, is in [Images](./images.md).

Some models ignore some sampling parameters. In **Sampling**, an image sampling config greys the parameters that the model set for images ignores, and leaves them out of the count of what is sent.

## The story clock

Every session has a **story clock**: its own "now". A session that reads no shared lorebook keeps its clock in its Session notes, unset until a person or a pipeline sets one. Until it is set or moved, a session that reads a lorebook follows the present of that lorebook (see [Sessions → Where the session reads its lorebook](./sessions.md#where-the-session-reads-its-lorebook)). Moving it changes what the session reads: lore dated after it, and dated changes that haven't happened yet, are left out.

The **Advance story clock** step moves it by a whole number (**By**, negative to go back) of minutes, hours, days, months or years (**Unit**). To move the clock once per reply, put the step in a pipeline that runs after each reply. It follows the lorebook's calendar, carrying minutes into hours and days into months; in a free-form lorebook only the part named moves. It moves only this session's clock, never the lorebook's or another session's. When it can't move the clock, for example when the result isn't a real date in that calendar, it stops with a sentence saying why and changes nothing.

## A pipeline's own session state: the annex

A pipeline or plugin often needs to remember something between turns that isn't a message: a score, a clock, a secret. Each session keeps these in its **annex**, a small store with one section per owner (`core`, or a plugin's name). Every value in it is declared in advance by its owner, with the shape it must have and **who may see it**:

| Seen by | Means |
| --- | --- |
| nobody (the default) | pipelines only, so a secret is never shown by accident |
| everyone | everyone in the session, and the model |
| every person | every human in the session |
| the AI | the model's prompt only |
| one person or one character | that person, or whoever plays that character, and that speaker's prompt |

Pipelines always read the whole annex. People only ever see the values meant for them, and so do the widgets on their screen. A context template can read declared values as `annex.<owner>.<key>` when the pipeline is set up to pass them (see [Context templates → The annex](./context-templates.md#the-annex-annex)). Some plugins let a widget save a value directly, such as a dice roll; those appear as actions the session owner can switch off. Writing a value that changed records an **Annex changed** event, which other pipelines can answer. A run on a lorebook with no session behind it has no genre, so it may write any lorebook-level value a package declares, whichever genre the value is meant for; a session writes only the values for its own genre.

Plugin authors declare annex values as described in the SDK's [Storage](./sdk/guides/storage.md) and [Events](./sdk/guides/events.md) guides.

## Inspecting a run

Every run leaves a report, and the **run inspector** reads it. **Only administrators see run reports**, because a report records everything the run touched, including what a pipeline keeps hidden from the people in a session. Open it with **Inspect run** in a reply's **⋮** menu or on the turn line above the composer, **Inspect** on the progress card once a run finishes, or the pipeline's **Runs** tab in Admin. Opened from a failed reply, it also says why the reply failed: the connection, the model and what the service said, even when no run is recorded.

It opens on one sentence: _Ran all 27 nodes_, _Stopped at generate on request while Jasmine is typing_, or _Halted at keeperWrite_ with the pipeline's reason. Beside it are the pipeline and its version (marked _superseded_ when the pipeline has changed since), the time, the token count, what started the run and what it left behind. A routine's run says so: _routine Note what changed, for Ann_, with _(Run now)_ when someone ran it by hand; a routine that was skipped or paused says why (_Skipped: already waiting_, _Paused after 12 runs in a row_). On a session turn, **Portrayed by** lists who played each participant for that turn (_Tom · AI_, _Elara · you_); see [Who portrays a participant this turn](./session-actions.md#who-portrays-a-participant-this-turn).

Each step has a time limit. A step that runs out of time is marked _timed out_, and when its pipeline lets it fail and carry on, as the lore reads do, a warning under the sentence names it with its limit: _1 step ran out of time and added nothing to this run: worldLore (2 s)._ That step's lore is missing from the reply. See [Lore is missing from a reply](./troubleshooting.md#lore-is-missing-from-a-reply).

To find out whether a time limit is what stops a step, an administrator can turn the limits off for a while under **Admin › Diagnostics › Turn off step time limits**. Runs that start while it is on give their steps no time limit, so a stuck step waits until someone presses **Stop**; script and plugin limits, extension tools' limits and the model connection's ten-minute silence check stay on. See [Turn off step time limits](./system-settings.md#turn-off-step-time-limits).

On the left is every step in the order it ran, with how long it took and a marker on the ones that called a model. Select one to see:

- **Prompt**: what the step sent. Lore and history are a table showing each item's source, token cost, whether it made it in, and why. The messages follow as readable text. A prompt-building step also says what happened to the post-history reminder: _included at message 12_, or _suppressed, 278 tokens is below the 3000 trigger_. Under it, **Variable layouts** lists each value the template placed, the layout it rendered through (_Titled JSON block (Serene Pub's)_, _(from a plugin)_, _(made here)_, or _built-in default_ when no layout exists for it), which variable it held, such as `core:var/world-lore@1` for core's own world lore, and why that layout: _named by the template_, _leftover pick_, _the preset's_, _the pub's_, _the pipeline's choice for this step_, _the variable's default_, _automatic_, or _no layout for it_. A layout a template named that wasn't found reads _named core/prose@1, which wasn't found; used Titled JSON block_.
- **Output**: what the step produced.
- **Wire**, on a step that called a model: the address, the exact request (with **Copy request**) and the raw response, plus every stop sequence and whether it was sent. This is where you see which sampling settings a service actually received.
- **Notes**: anything the step recorded about itself.

A step that ran scripts also has a **Scripts** block: each script, the seam it ran at, whether it came from the pipeline's settings or the connection, what it did, and, for stop scripts, which one cut the reply. See [Scripts → Seeing what ran](./scripts.md#seeing-what-ran).

## What a ranker decided is recorded

When a run chooses which lore and history go into a prompt, each candidate's verdict is kept: whether it went in, why, its score and tokens, and which keywords matched where. Nothing needs switching on. A session keeps its newest 200 of these rankings. The lorebook reads these records to show, for each entry, whether it went in on recent turns and why.

## How updates to shipped pipelines reach you

Serene Pub identifies each shipped pipeline by its content, not just its version number. When an update changes a pipeline, the new one is filed beside the old and becomes current at the next start, so updates always arrive. Nothing old is deleted: a run report still opens the exact pipeline it used, marked _superseded_ when it has since changed.

A step a pipeline uses can also become unavailable, for example when the plugin that provided it is removed. The pipeline's page then shows a _cannot run_ notice on that step, and a run that reaches it stops with a sentence rather than failing silently.

## A plugin's settings

A plugin's settings are on its own page: open the plugin from **Admin › Extensions › Plugins** and fill in its **Settings** card, which is saved with the rest of the page by **Save** in the save row at the bottom. Only the fields you change are sent. A setting the plugin marks as personal can also be changed by each person for themselves, on the **Extension settings** card in **Settings › User**. Their own value wins, then the administrator's, then the plugin's default. Nobody sees another person's values, and uninstalling the plugin removes them.

## Turning a plugin off

Switching a plugin off in **Admin › Plugins** removes everything it provides from every list and picker: its genres, pipelines, presets, actions, prompts, templates, scripts, widgets and styles. Nobody can start a new session in its genre. Nothing is deleted, and switching it back on restores it all. A session already running on something it provided keeps running, but the plugin's actions aren't offered while it is off.

## The pipeline library

**Library**, at the top of **Admin › Pipelines**, opens the pipeline library: everything the pipelines are built from, and what uses each piece. Its tabs are **Pipelines**, **Prompts**, **Context templates** and **Variable layouts**.

- **Pipelines** lists every pipeline with its version and number of steps; each opens its page in Admin.
- **Prompts** and **Context templates** are grouped by the step that uses them, not by pipeline, because a step and its prompts are shared by every pipeline that reuses it. **Variable layouts** are grouped by variable and language. Each can be edited, duplicated or deleted here, and each group has **New** to write another. A group with nothing written yet uses its step's built-in default.
- On the **Variable layouts** tab, a layout's _Used by_ names everything that uses it: _This pub's layout_ when the pub writes its variable out with it, _Preset ‹name›_ for each preset that chooses it, _Named by ‹template›_ for each context template that names it, and the pipelines whose steps still hold a pick from before layouts moved. Which layout is in use, and what writes the variable out with another, is on the variable's page in **Admin › Variable layouts**. Deleting a layout here is refused the same way as there.

Every row says what uses it (_Used by …_) or _Not used by any pipeline_, so you know before deleting whether anything depends on it. Deleting something still in use names what holds it, and is refused until those point somewhere else.

## Recent runs

Under the list in **Admin › Pipelines**, **Recent runs** shows the newest runs across every pipeline: a green dot for a run that ended _ok_ and an amber one for any other outcome, the pipeline and its genre, the outcome when it wasn't _ok_, and when it ran. The count beside the title says how many of the recent runs ended _ok_ (_281 of 300 ok_). **Failed only** narrows the list to failures, and the **Needs you** item about failed runs opens it that way. Select a run to open its pipeline's page, whose **Runs** tab has the full report (see [Inspecting a run](#inspecting-a-run)). The list's **Last runs** column shows each pipeline's last five outcomes the same way.

## The events page

**Admin › Pipelines › Events** lists every event the pub knows and what answers it. An **event** is something that happened (a message saved, a session created) or a request to run something (an action). Filter the list by family, by who declared it (core or a plugin), by genre, or by whether a preset runs anything on it. The list is read-only: events arrive with core and plugins.

Open an event to see what causes it, which genres list it (and whether each requires it), which presets run which pipeline on it, and, for a plugin's event, which pipelines may record it. To change what runs on an event, open the preset in **Admin › Presets**.

At the foot of an event's page, the **event map** draws events, pipelines and listeners as boxes joined by **binds** (a pipeline runs on the event), **causes** (running it records the event) and **listens** (a listener hears it), with the event you opened highlighted. It opens on the event's first genre (Chat if it has none); pick another genre, a preset, or add `?session=<id>` to the address to see what one session runs. Click a box to open it: another event opens its page, a pipeline its workspace.

## For plugin authors

This page is for people setting up what is installed. If you are writing a pipeline or a plugin (shipping a genre and its defaults, a preset or a routine, declaring actions and forms, recording events, keeping state in the annex, adding a lore source or a ranker, choosing which step streams), start with the SDK guides: [Your first plugin](./sdk/guides/your-first-plugin.md), [Genres, presets and routines](./sdk/guides/genres-presets-and-routines.md), [Forms and effects](./sdk/guides/forms-and-effects.md), [Events](./sdk/guides/events.md) and [Storage](./sdk/guides/storage.md). [Events and what they carry](./sdk/events.md) lists what each event, action and routine hands a pipeline. A pipeline should put story events into scenes, not write history: see [Story events: scenes first](./sdk/guides/writing-lore-from-a-pipeline.md#story-events-scenes-first). The packager warns `W_WRITES_HISTORY` on a pipeline that writes history directly (a pipeline started by `summarize-request@1` is exempt, because its save is previewed), and conformance law **C40** checks that no pipeline the shipped catalogue holds writes history directly.

## Related

- [Context templates](./context-templates.md): the structure a prompt is built from, chosen on the prompt-building step.
- [Connections](./connections.md): where models run, and sampling configs.
- [Pub settings](./system-settings.md): the pub's defaults underneath all of this.
