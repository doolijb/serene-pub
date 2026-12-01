# Story

Story is the genre for playing with characters: your characters and personas in a room with you, from a quiet conversation with one companion to a living world that keeps itself as you play. It is the everyday genre, and the one a new pub starts you in.

:::tip What it's for
- Talking with one or more characters, as yourself or as a persona.
- Stories where the world keeps itself: time passes, places change, stats and belongings move, and the lorebook fills in behind you.
- Games played by rules, with dice or without, when you choose some.
:::

## The basics

Pick **Story** on the start screen, then a **preset**. The preset is the one choice that decides what a turn costs and what runs on its own between turns; everything else is optional.

| Preset | What it does | Model calls per turn |
| --- | --- | --- |
| **Minimal** | One reply per turn. On a lorebook with a timeline, the clock moves on a few minutes each round; nothing else changes unless you change it. Nobody is required: start with no characters and no persona if you like. | 1 |
| **Living** (the default) | The world keeps itself, in words. After each round one more call reads what happened and writes it down: time, place, health, belongings, conditions. Every five turns a batched call looks back over the story and files lore and the cast. | 2, plus one look back every five turns |
| **Rule Based** | The session's rules decide, in words where they have nothing to say. The same two calls as Living; the rules resolve what they can for free, and **How strict** stays at **The rules decide**. With no rules chosen it plays as Living, and the form says so. | 2, plus one look back every five turns |

Each card says its number, worked out from what the preset runs. A preset may ask a question or two before you start (**Before you start**) when an administrator set one of Story's settings, such as **Tone**, to **Ask at start** on it (none of the built-in presets does). You can switch presets later under **Edit session › Settings › Preset**; it applies at once.

### Who is in it

- **Characters**: none, one or many. With several, the turn order decides who speaks: see [Group sessions](./group-sessions.md). With nobody seated at all — no character and no persona — there is no one to reply, so the composer stays closed and says so (*No one is here to reply yet*) until someone is added.
- **You**: write as yourself, under your own name, or pick a persona. No persona is chosen for you.
- **A lorebook**, if you like: the world's places, people, history and rules live there, and on Living and Rule Based the session writes back into it. On every preset, a session's own notes start without a timeline (see [A timeline for a new session](./sessions.md#a-timeline-for-a-new-session) and [A lorebook's timeline](./lorebook-time.md#a-lorebooks-timeline)).
- **Rules**, if you like: **Freeform** (no numbers, words only) is the default. Pick other rules and the form rates how well they fit Story: **Perfect**, **Great**, **Good**, **Ok**, **Poor** or **Incompatible**, with a line saying why. An administrator can open **Why?** beside a choice to see the whole examination.

### What it keeps

Story keeps no stats of its own: the session's **rules** say what its characters, world and places carry (see [Stats and states](./stats-and-states.md)). Story **plays best with** a health-like number, a mood word, what ails someone and somewhere to keep what they carry; rules without some of them play those in words, and the Rules card says which and why. Under **Freeform** the sheet draws nothing, and the prompt carries no health or mood line at all. Serene Pub itself keeps **where the scene is** and the **story clock**: a **Where and when** row on the sheet, read by the model as place and time. It also keeps **what someone carries** (each character's **Inventory**, what lies about in the world and in each place) as a list under the sheet, where **Note what changed** hands out the lorebook's items; it is never one of the rules' attributes.

On **Living** and **Rule Based**, Story also starts a new session with a scene (placed a couple of rounds in, by **Find where scenes begin**) and keeps the open scene's cast up to date as new people speak; under **Manual** scenes it does neither (see [When a new scene begins](./sessions.md#when-a-new-scene-begins)). **Minimal** gets no first scene by itself.

Story ships three layouts: the default (the story in the middle, the cast and the **Scenario** on the left, the world and the lore on the right, and the last character and persona who spoke at the foot of each side) **World** (the world's stats over the story, the **Chronicle** and **Lore entries** on the left) and **Visual novel** (the scene fills the screen and the story reads one line at a time in a box at its foot). See [Layouts](./session-layout.md#layouts).

## What runs between turns

Besides the reply, Story has six **routines**: pipelines that run on their own between turns. Open **Edit session › Settings › Routines** to see them. Each says what it does and **When it runs**, and has three modes: **Off** (it doesn't run), **Review** (it runs, and what it would change waits for you to accept) and **Full** (it runs and its changes apply).

| Routine | When it runs | On Living and Rule Based | On Minimal |
| --- | --- | --- | --- |
| **Note what changed** | After each round: once everyone has had their turn (in a session with one character, after each reply). Its **When it runs** can be switched to **After each turn**. | Full | not run |
| **Look back over the story** | Every 5 turns | Full | not run |
| **Picture each new scene** | When a scene opens | Off | not run |
| **Find where scenes begin** | Every 2 rounds | Full | not run |
| **Summarize finished scenes** | Every 2 rounds | Full | not run |
| **After a rest** | When the session's rules' own **Rest** is taken | Full | Full |

**Find where scenes begin** and **Summarize finished scenes** form one routine group, **Scene keeping**: one row under **Routines**, every 2 rounds, the first then the second on the same rounds, each with its own mode (see [Pipelines › Routines](./pipelines.md#routines)). Scene keeping also keeps the open scene's cast up to date as lines land, so it follows who speaks in it. Every Story preset keeps that, **Minimal** included, even with both routines dropped or **Off**.

Story also registers **Read replies aloud**, so the session's **Read aloud** setting reads its replies by themselves (see [Sessions › Read aloud](./sessions.md#read-aloud)).

Each routine waits until the reply and everything it set off have finished, so it never slows the reply down. The session's owner can run one by hand: pick it under **Routines** in the composer's actions. See [Pipelines › Routines](./pipelines.md#routines) for what every routine shares.

What each one does, and the switches it offers in its own card in the same Settings tab:

- **Note what changed** reads the finished reply and notes what it made true, in the session's rules' own terms: a value or a kind of entry the rules keep (a pool, a condition, something carried) goes through the rules, and the place is written in words. It never rolls anything: the reply has already said how things went. Its switches: **Keep the sheets** (whatever the rules keep, belongings and the place), **Track conditions** (hurt, tired, poisoned, inspired), **Move the clock** (by as much time as the story took; off on every preset), **Describe new places** (files the place the story moved to, with its ways out to places the lorebook knows) and **End what runs out** (ends conditions and effects when their time is up; off, nothing timed counts down). On **Review**, every change, belongings and conditions included, waits for you as a proposal. An item the lorebook keeps as one-of-a-kind is never handed out twice.
- **Look back over the story** files what is worth keeping, in one batched call. Its switches: **Add to the lore**, **Note new people**, **Keep the world** and **Notice when the scene moves on** (on; it looks over the lines since the last look for where the story moved on to a new scene, and suggests one there — or starts it, when this session’s scenes are Automatic: see [How scenes begin](./sessions.md#scenes-start-and-end-them)), and **Track relationships** (proposes how the characters stand, on the lorebook's **Graph** review screen, for you to look over; only characters the graph already knows are linked), **File the places**, **Track goals** (a checklist: a goal is ticked when the story reaches it) and **Mark goals reached** (says so in the story and tells everyone in the session), which are off unless you switch them on. **Add to the lore** and **Note new people** are first shown the entries the story names that the session already keeps, so they update an entry instead of writing a second one (see [When a session writes about something that already has an entry](./lorebooks.md#when-a-session-writes-about-something-that-already-has-an-entry)); **File the places** isn't.
  It writes no history entry: a lorebook's history comes from the session's scenes (see [History entries and scenes](./lorebook-time.md#history-entries-and-scenes)).
- **After a rest** moves the story clock on by the rest the session's rules say was taken, after their own **Rest** (see [Actions](#actions)). It makes no model call, and does nothing under rules with no **Rest** of their own.
- **Find where scenes begin** begins the story's scenes with no model call: it reads lines at least 2 rounds old and, by the session's **Scenes** setting, starts a scene where the day or the place changed, which is **Automatic** unless you change it. Each scene it begins says why on its divider. See [When a new scene begins](./sessions.md#when-a-new-scene-begins).
- **Summarize finished scenes** summarizes each scene a few rounds after it ends, with Story's own **Summarize scene** pipeline: it asks no model itself. Each run takes the oldest finished scene with no summary that ended at least 6 rounds ago. On **Full** it saves the summary, and the scene's name if it still has its automatic one, by itself; on **Review** it waits for you. A summary saved by itself does not yet fix the story for **Back**, and becomes yours when you save it. Living and Rule Based set summaries through this routine's mode; **Minimal** does not run it and keeps the **Summaries** setting under **Scenes**. See [Summarization](./summarization.md#finished-scenes-summarized-by-themselves).
- 🚧 **Earlier in the story**: once a finished scene's lines no longer fit in the prompt, the reply, **Narrate** and a side character's turn read its saved summary in their place, on every preset (on **Minimal**, only scenes you summarized yourself). It costs no model call. See [Context templates → Earlier in the story](./context-templates.md#earlier-in-the-story).
- **Picture each new scene** turns the last few lines into a picture when a scene opens. It needs a model that draws: on a pub without one it never runs, and its row says _Unavailable: needs a model that can draw pictures._ until an administrator sets one.

**Each round moves the clock.** On every preset, when a round ends, the story clock moves on by the session's **Minutes each round moves the clock** (5 by default), with no model. It isn't a routine, so it isn't on the **Routines** card, and it has no card of its own: the amount is a setting, under **Turns** in Story's settings (0 turns it off). It moves only a story whose clock is set, the session's own or the one set on its lorebook's line; a story with no clock set is left alone and gets no line. 🚧 On a lorebook with no [timeline](./lorebook-time.md#a-lorebooks-timeline) no clock moves at all: not the round's, **Note what changed**'s, **After a rest**'s or **Time passes…**'s. The move shows under the line that ended the round and goes back if you delete that line, but not if you swipe or regenerate it (see [The story clock](./lorebook-time.md#the-story-clock)). **Note what changed**'s **Move the clock** switch ships off on every preset; switched on, both moves happen: the round's minutes, and the time the routine judges the story took (set the round's minutes to 0 for only the routine's).

**Without a timeline.** A session on undated notes shows each message's real time, and no story time moves: no round's clock, **Note what changed**'s or **After a rest**'s, and **Time passes…** is refused with *This lorebook has no timeline, so its story time doesn't move.* No history day is kept (*This lorebook has no timeline, so no history is kept.*), and the Chronicle shows scenes only (*This lorebook keeps no timeline, so there are no story dates here.*). Scenes are still kept. To keep story time, switch **Keep a timeline** on when you start the session, switch the notes' **Timeline** on in Book settings, or start the session on a lorebook that keeps one (see [What you won't see](./lorebook-time.md#what-you-wont-see)).

**When it runs.** **Note what changed** runs after each round unless you pick **After each turn** on its row in **Settings › Routines**: after each round notes a whole exchange at once; after each turn notes every line, which costs a model call per line.

**Turns and rounds.** Every line in the story is a turn, by whoever said it: you, another person, a character or the narrator. A round ends once everyone taking part has had a turn: everyone the turn order seats or has lined up, and every person who spoke. In a session with one person and one character, that is every exchange.

The reply has switches of its own, in its card (**What the reply reads**): **Read the lorebook** (off, no lorebook entry reaches the reply) and **Read the scene** (the place the story is in, what it is like and the ways out, when the world's location names a place in the lorebook). Both cost nothing extra. A session without a lorebook skips everything that writes to one, whatever the mode. On a character's own turn the reply also leaves out what that character does not know (an entry marked not common knowledge that it is not tied to; see [What a character does not know](./pipelines.md#what-a-character-does-not-know)); the narrator reads everything.

**Replies carry changes** (off) is the reply's third switch. On, the reply answers with its words and, beside them, what the scene changed (a value up or down, something gained or lost, how one person now feels about another on their side of a tie), and the rules apply those changes straight away: the switch is the reply's own, so they no longer wait on how **Note what changed** is set. While it is on, **Note what changed** leaves **Keep the sheets** and **Track conditions** to the reply, so nothing is counted twice (the run's record says _off: replies carry changes_ beside each); **Move the clock**, **Describe new places** and **End what runs out** carry on as set. Only what the session's [rules](./rulesets.md#replies-that-carry-changes) track can change; anything else is refused and named. The reply's words don't stream while it is on: they arrive whole. On or off, the same steps save the reply, choose its sprite and move the clock, so each shows once in the session's settings. Swiping, regenerating or deleting the reply takes its changes back with it (see [Regenerate, Extend and Swipe](./sessions.md#regenerate-extend-and-swipe)).

**Extra voices** are Story settings: after everyone has had their turn, **Let others speak up** lets one more character speak (one who did not speak last), and **Narrator's turn** lets the narrator add a line of its own. Narrator's turn is **Off**, **Every round**, **Every 2nd round** or **Every 3rd round**, counted from the narrator's last line, and each one is another model call. Each adds at most one reply a round, and only with **Auto-advance** on **Whole round** do these voices speak by themselves; on **Next turn** their turn waits at the head of the order for a **Continue**, so a line you send never brings two replies. The session's owner also finds **Narrator's turn** in **Someone else**, under the narrator's row. A line the narrator writes on its own turn says so in its header, *Narrator's turn (every 2nd round)*; pressing that opens **Someone else**, where the session's owner changes how often.

An administrator can also change when a routine runs in one session (such as **Every how many turns**, under its **Cadence** fold), or for every session on a preset in **Admin › Presets**.

## Actions

Story's composer offers **Narrate** (a narrator describes what happens next), **Side character** (someone you name speaks a line), **Image** (a picture, when an image model is set up), **Look**, **Rest**, and **Time passes…**. A preset may leave some out; see **Edit session › Settings › Actions**. What you press is your own decision: **Rest**'s changes apply at once, whatever **Note what changed** is set to. **Rest** asks what resting brings back; when the session's rules say what a rest restores (an **Energy** or a **Nerve** they mark so), it names those. **Image** and **Scene** need a model that draws; without one they are unavailable and say so. Rules with actions of their own (a card game's **Draw**) add them here. When the rules have a **Rest** of their own, the composer offers theirs in place of Story's, so there is never a second **Rest** button; the rules' actions always apply. After the rules' **Rest**, the story clock moves on by the rest they say it takes (a night's sleep, an hour's breather) and the change shows under the message; rules that keep no rest, or one with no length, leave the clock where it is. This is the routine **After a rest**, listed under **Routines**.

**Stop** works on a reply that hasn't started yet and on an action on its way. Anyone in the session can stop a reply; an action (**Rest**, **Image**) is stopped by whoever pressed it or by the session's owner, and nothing is posted.

**Prompt.** The reply's card in **Settings** lets you choose which prompt the reply writes from, among the ones an administrator offers. You choose the prompt, never edit its text.

## Story settings

**Auto-advance**, **Who speaks next is decided by** and **Character detail** are explained in [Group sessions](./group-sessions.md); the **Author's note** in [Sessions](./sessions.md#authors-note). **Tone** and **Difficulty** sit under **Advanced**: the first colours how the narrator writes, the second how hard the world pushes back when the rules resolve a check. **Minutes each round moves the clock** (under **Turns**) is explained under [What runs between turns](#what-runs-between-turns). **Let others speak up** and **Narrator's turn** are above, under [What runs between turns](#what-runs-between-turns).

## Running it cheaply

Minimal costs exactly what [Chat](./genres.md#chat) costs: one call per turn. Living adds one a round. If a model is slow, set **Note what changed** to **Off** and let **Look back over the story** catch up every few turns, or ask an administrator to run it less often.

## Related

- [Genres](./genres.md): the five kinds of session.
- [Group sessions](./group-sessions.md): several characters at once.
- [Stats and states](./stats-and-states.md): the sheet, the ledger and proposals you can accept or refuse.
- [Lorebooks](./lorebooks.md): the world the session reads and writes.
