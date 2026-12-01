# Plugins

This page is for the person who installs and runs plugins on a pub: where a package keeps its things, and which limits you can change. For the code behind one, see the SDK's [Your first plugin](./sdk/guides/your-first-plugin.md); for components made inside the app, see [Component authoring](./component-authoring.md).

Plugins run on every pub unless the person who runs it turns them off with `SP_PLUGINS_ENABLED` (see [Feature toggles](./environment-variables.md#feature-toggles)). With it off, **Admin › Plugins** says so, plugins do nothing, and packages can't be installed. There's no switch in the app yet.

Plugins are built with the SDK, which may still change before its 1.0. The SDK guide [What the SDK promises before 1.0](./sdk/guides/stability.md) says what plugin authors can rely on meanwhile.

## Installing a package

Open **Admin › Plugins** and press **Install a package…**, then pick the `.zip`: a built package, with its files under `dist/plugin/` as `serene-pub build` writes them. Nothing is sent yet. The page shows the file's name and size with **Install** and **Cancel**, and under them a review read from the package itself: the plugin's name and version, and two lists.

- **Permissions it asks for**: each thing it wants, such as storage, the network, the lorebook or sound.
- **What it can't do**: the limits that still hold on this pub (see [What a plugin can't do](#what-a-plugin-cant-do)).

The permissions it asks for come in three groups: **In a session** (what it may do in the session it is shown in), **Outside a session — its applet** (what its own page may do with your characters, lorebooks and sessions) and **On this pub** (its own files, the network and sound). On the plugin's page each group has **Allow all** and **Deny all**, and you can still tick one permission at a time.

Under the lists it says _A permission you haven't approved before stays refused until you approve it on the plugin's page._ Press **Install**: the button counts up (**Uploading… 40%**), then reads **Installing…**. When it is done, a line counts what came in: pipelines, genres, configurations and files. A genre a package brings plays with the settings it pins, such as how far Auto-advance runs. The plugin lands switched off, and nothing it asks for works until you approve it on its page. That page shows **What it can't do** under its permissions, and the list follows your ticks as you approve them.

Two limits bound a package, both set in [Environment variables](./environment-variables.md): `SP_PLUGIN_PACKAGE_MAX_MB` (512 MB by default, counted as the files it unpacks to) and `SP_PLUGIN_FILES_MAX` (10000 files). A package over a limit is refused, and the message names the variable to raise.

A package is unpacked onto the pub's disk under the [data folder](./environment-variables.md#data-and-storage), in `plugins/<id>/<version>/`. When you install a newer version, the old one stays until the next start, then it is removed. Uninstalling a plugin removes its files.

### Installing from disk

A package of any size up to `SP_PLUGIN_PACKAGE_MAX_MB` uploads from the browser. On a machine you reach only by a terminal, install from a folder on that machine instead, with `npm run plugin:install -- <folder>`. See [Install a package from disk](./hosting.md#install-a-package-from-disk).

### What a plugin can't do

Some limits hold for every plugin, whatever its package asks for:

- It can't read your connections or API keys, or call a model itself.
- It can't see the secrets you type into its settings; its code gets a stand-in.
- It can't open files or run programs on this computer, or touch another plugin's files.
- It can't change your characters, lorebooks or sessions directly; every change goes through Serene Pub.

Others hold until you approve a permission that lifts them, and the list says which are left:

- With no network permission, it can't reach the internet or your local network. With one, it still can't reach a site it doesn't list, or this computer and your local network unless it names them. A reply bigger than 4 MB is refused; a plugin keeps bigger things in its own storage.
- Without permission to write to sessions, it can't send or draft messages as you, or change a session's stats or states. Each half needs its own permission.
- Without an event permission, it can't hear what happens in sessions that don't use it. With one, it hears that event in every session on this pub.
- Without storage, it can't keep files of its own.

What a plugin may do outside a session, with its app's permissions (reading a person's library, keeping its per-person storage), works only while its app is open: from its own screen in **Apps**, from its game screen in a session of its own, and from a press you make there. A widget it places in an ordinary session, or its page, never gets that. What it does inside a session keeps working in the background, like any session's.

## Pictures, sound and data that come with a package

A package can ship a folder of **assets**: images, audio, fonts and data files. They are kept on disk and served read-only at an address that carries the plugin's id and its version: `/plugin-assets/<id>/<version>/<path>`. Because the version is part of the address, your browser keeps each file for good, and an upgrade never shows an old file: the old address stops working and the new one starts. Ask for an address with a version that isn't installed and you get a 404. A plugin's own code can read the same files, and only those, with `ctx.package.read`, so it can ship things such as starter worlds without bundling them into its code.

A package that comes with a game of its own can also declare its **applet card**, the card the Apps view and Home show for it: a picture, an optional logo and a one-line description, under `appletCard` in its manifest. The picture and the logo are files in the package's assets folder. The picture is shown at 16:9 and cropped to fit, so 1280×720 is recommended; nothing checks its ratio. The logo is a small square mark shown over the picture's lower-left corner. The description is one short line of at most 160 characters. A card with a file that is missing, a path outside the assets folder, a description that is too long, or no game to go with it is refused when the package is checked and again when it is installed. A game with no card is still listed, with a plain ground and an icon in place of the picture.

A game's session type can declare `castFromLorebook`, so that starting it with a lorebook seats that lorebook's own people, card or not, as the session's characters (only when its switch setting, if it names one, is on; never someone drawn with a persona card). 🚧 Started from a starter lorebook, or from a lorebook that comes with a package, the session seats the people of its own copy, in its notes; people picked from that lorebook on the start screen are seated as their copies. Its `create-session` request may carry a `persona` (a name of at most 80 characters and a description of at most 2,000) that the start form offers as a new persona, made only when the person presses **Start**.

A package can also ship **lorebooks**. When the plugin is switched on and you have approved its permission to add lorebooks, Serene Pub imports each one as you, the way Lorebooks › Import would, and the plugin's page lists them with a link to each. A provided book comes in on the rules its file names when this pub has them, and on Freeform when it doesn't. Everyone on the pub can read a provided book, but nobody can change it, you included: it belongs to the plugin. 🚧 A new session on it starts on a copy of it in the session's own notes, as from a starter lorebook, with its people as cast members and no character cards. A session that already read it keeps reading it, what it writes stays in that session's own notes, and its owner can **Merge** the book into those notes. **Duplicate** makes a copy of the book that is yours to change. It imports a book once per version, and again when a reinstall at the same version ships a changed copy of the book (the server log says so). When the plugin is updated, or its copy of the book changes, the book already in your library always takes the plugin's changes, whatever its lore changes are set to: every entry, cast member and stat value the plugin's copy carries is rewritten from it, one that was deleted comes back, a new one is added, and the book's rules follow the plugin's copy when it names them. The book's name, description, calendar, clock and timeline switch follow it too, and a stat value the plugin's copy no longer carries, or one added by hand on the book or on a member or place it ships, goes. A cast member that was removed and comes back keeps its old character card. An entry or cast member the plugin's copy no longer carries, or one that was added by hand, is removed, so the book is exactly what the plugin ships. 🚧 Before that, each one a session uses (a seat, a held change, a scene's cast, a link in its notes, a widget's pick, and on a branch the changes, versions and stat values the session's own line holds for it) is copied into that session's own notes and the session points at the copy; a seat on a removed cast member keeps playing from the notes, without a character card. A row that something a session's play captured inside the book hangs on is kept: a captured scene or its cast, a presence or a tie on a branch, an entry the story filed under it, or the history day that dates a change on a branch. Each kept row is named in the server log, and an entry the story wrote is left. The plugin's page says what an update removed and how many sessions got copies. A copy you made with **Duplicate**, or a starter lorebook of your own, is yours and never changes with the plugin. When you uninstall the plugin, tick the box on its page to delete the lorebooks it provided; left unticked, they stay as ordinary lorebooks that you can change. A provided book brings its people as cast members; the character cards that came with them stay hidden from every library, picker and search, and carry the plugin's updates to those members (the **Update** offer). When an update drops a cast member, its card is removed too, unless a session still seats it: that card loses its plugin mark and appears in the enabling administrator's Characters library as an ordinary character. Starting a lorebook or session from a starter lorebook never copies a card. A provided book can't be deleted. To hide it, an administrator turns it off with its **Enabled** switch on the plugin's page and presses **Save**: it disappears from the Lorebooks list, pickers and attach menus, but is kept as it is, a session already reading it keeps reading it (and can still merge it into its notes), and updates still reach it. Switch it on again to show it. Uninstalling still asks whether to keep or delete the lorebooks.

## Languages

A package can bring its own translations as string catalogs, one `lang/<locale>.json` file per language. What the plugin's pages show in your language comes from, in order: the plugin's own catalog for your language, then the app's [automatic translations](./languages.md), then the plugin's English. So a plugin with no catalog for your language still reads in it if the pub has automatic translation on.

## The data folder and storage

A plugin keeps its own files in a place that only its own code can read. This is on for every pub. A plugin gets 64 MB unless its package asks for another size, and you can lower or raise that when you review it. Before this preview, plugin storage stayed off unless `SERENE_PUB_DATA_DIR` was set.

A package can also name some of its files to share with its own pages. Those, and only those, are readable at `/plugin-data/<id>/<path>`. Everything else stays private, and there is no listing of what is there. You see the request when you review the package. A package's own pages can read both kinds of file with a plain GET request, which is how they load data files, but they cannot reach anything else of the app that way.

A package can also ask for a folder for **each person** who uses it, with a quota of its own for every person: their saved worlds or notes, say. Only the plugin's own code reads these, always for the person who is acting at the time, and a page of the app can fetch the signed-in person's own file at `/plugin-data/<id>/me/<path>` (a sandboxed frame cannot; it asks the plugin). They are kept in `extensions_user_data` in the data folder, next to `extensions_data`. A person's files are deleted with their account. A plugin's own genre can also read one of these files while it runs (a custom world the person imported, say); that is read-only, limited to 4 MB a file, and only ever reaches that plugin's own files. When you uninstall a plugin that asks for them, its page offers to delete what it kept for each person (their files and their saved data); leave that unticked and they are kept in case you install it again.

A package can also ask to keep small saved settings for **each person**: a profile, a list of saved worlds, the kind of thing too small to be a file. Serene Pub calls this the person's **saved data**; the permission is `applet:annex:user`, and it shows in the **Outside a session — its applet** group. The plugin only ever sees the data of the person who is acting at the time, and it has no way to look at anyone else's. A person's saved data is deleted with their account. When you uninstall a plugin, the same box that offers to delete everybody's files deletes this too; leave it unticked and it is all kept in case you install the plugin again.

**Admin › Data and backups** and the support report show what each plugin takes on disk.

## Plugin actions

A package can offer **actions**: named pieces of work that run outside any session, like saving a draft world or importing a file. A plugin's page (`/x/<id>`) or one of its frames calls an action by name, and a frame gets the result back. The action runs for whoever is signed in and checks what it was given first.

Two actions the app does for a plugin are **file pick** and **file save**. A page asks for a file; the app opens its own file picker (it needs a click first), and the chosen file goes to the plugin's action. The page never sees the file's bytes. A save works the same way the other direction: the page asks the app to offer a download, and the app fetches it from the plugin's shared files or from an action's answer. Only a plugin's own pages can do either.

Both requests can carry a short **target** (up to 512 characters) that the page chooses, such as `summer/portrait`. The app does not read it; it hands it to the action, so the action knows which world a picked picture belongs to or which world to build for a download. A save action may also answer with its own file name and type. An action does not have to declare `target` in its `params` to receive it; declare it only if you want it checked.

## Events a plugin records

A package can declare its own events and record them in a session. The pages of the people in that session hear each one, and hand it to their widgets. An event recorded by a run on a channel some people can't read (the owner's Sanctum, another player's own lane) reaches only the people who can read that channel; one recorded with no run, or by a run on the main channel or on no channel, reaches everyone in the session. Keep a secret out of an event even so: a secret is state, with an audience.

## Rules in a package

A package can bring [rules](./rulesets.md). Installing it publishes them, and they appear in **Admin › Play › Rulesets** marked as the plugin's. Uninstalling retires them. A session keeps playing the version it started on until its owner chooses **Update rules** (see [Updating a session's rules](./sessions.md#rules-options)), so a new plugin version never changes a game in progress.

## Prompts in a package

A package can bring [prompts](./pipelines.md#prompts). Each lands in **Admin › Prompts** as a built-in prompt for its step, read-only. One the package files under a pipeline is offered to session owners on that pipeline's steps, and other pipelines stop offering it; one it files under no pipeline, or under a pipeline this pub doesn't have, is offered to administrators only until that pipeline is installed. A switched-off plugin's prompts are offered to nobody. To file one somewhere else, **Duplicate** it and pick the copy's **Pipeline**.

## Turn orders a plugin brings

A plugin can add a turn order to a genre it doesn't own, such as Story. In a session of that genre, **Turn order** (in **Edit session › Settings**) lists the genre's own turn orders first, then the plugin's in a group headed by the plugin's name. Nothing changes until someone picks one: a plugin never makes its turn order the genre's default, and it can't ask a model for one. Each group is only drawn when it has something in it. See [Choose how the turn order works](./group-sessions.md#choose-how-the-turn-order-works).

If the plugin names a genre that isn't installed on this pub, the install still succeeds and warns you that the turn order will be offered once that genre arrives. A plugin that names a core genre core doesn't ship is refused.

When you uninstall the plugin or switch it off, every session that had picked one of its turn orders is put back on the genre's default, and its owner, if online, sees the change at once. Switching the plugin on again, or reinstalling it, doesn't bring the choice back. With plugins switched off for the whole pub (`SP_PLUGINS_ENABLED`), switching one off takes effect at the next start. An update that drops a turn order clears the choice of the sessions that had it, and they run the genre's default.

## What a plugin's genre has

A genre has only what it registers. A plugin's genre reads replies aloud by themselves only when it declares the **Read aloud** setting and registers the speech pipeline's **Read replies aloud** action (`speakMessageSpec().actions['read-aloud-on-settle']`); without it, a line's own **Read aloud** still works. Core keeps the open scene's cast up to date from each landed line (for a genre whose scenes ask for it) only in a genre with **Scene keeping**, that is one that registers **Find where scenes begin** or **Summarize finished scenes**. A genre that writes scenes without them still lets people start and end scenes by hand, and an **End scene here** at the newest line still takes the next line.

## Warnings at install

An install lists warnings beside what it installed. Among them: a genre or a ruleset that offers a context template or variable layouts to session owners. Templates are an administrator's, so the package installs and a genre's template setting shows in **Edit session › Settings** to administrators only. A turn order for a genre that isn't installed also warns (see [Turn orders a plugin brings](#turn-orders-a-plugin-brings)).

## Sound

A plugin's page can play sound by itself only when the package asked for it and you accepted the request when you reviewed it. Without that, the browser blocks autoplay in its frames.

## Related

- [Hosting Serene Pub](./hosting.md): the limits, and installing from disk.
- [What the SDK promises before 1.0](./sdk/guides/stability.md): what plugin authors can rely on while the SDK settles.
- [Environment variables](./environment-variables.md): `SP_PLUGINS_ENABLED`, `SP_PLUGIN_PACKAGE_MAX_MB`, `SP_PLUGIN_FILES_MAX`.
- [Component authoring](./component-authoring.md): components written inside the app.
- [Frames](./sdk/guides/frames.md) and [Storage](./sdk/guides/storage.md): the SDK guides for the same features.
- [Coming from SillyTavern extensions](./sdk/guides/coming-from-sillytavern-extensions.md): for authors porting an extension to a plugin.
