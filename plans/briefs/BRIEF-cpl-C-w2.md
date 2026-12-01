# BRIEF cpl-C-w2 — SDK: the by-name round read `s.rounds(channel)` (CP1) — 2026-11-20

Supervisor: cpl-C. SDK repo `/home/jody/github/serene-pub-sdk` (most of it is uncommitted: never `git checkout` / `restore` / `stash` there). You edit only the files below, with the Edit tool (existing files). You run NO build; the supervisor runs `npm run sdk:build` and `npm run sdk:test` after you.

## Goal (owner ruling CP1, 2026-11-20: "The session's round stays the main channel's; a pipeline can ask for any channel's round by name")
A genre may declare several story channels (`ChannelDecl.lore: 'story'`; `main` is always story; others default to `never`; read with `channelLoreRole(shape, slug)`, `channelDecls(shape)` in `sdk/src/descriptors.ts`). Each story channel keeps its own round. `session.round` stays `main`'s and is NOT changed. Add a by-name read:

- The host publishes `session.rounds` = `{ <story channel slug>: <round in progress, from 1> }`, story channels only (the app does this; not your part). `session.rounds.main` equals `session.round`. A name that is not a story channel is absent, so a condition on it is false (`evaluateCondition` already reads a missing path as false; check it does for `gte`, `eq`).
- **Builder** in `sdk/src/conditions.ts`: `SessionHostFacts` gains
  `readonly rounds: (channel: string) => ConditionProp<number, 'number'>` and `hostFacts()` implements it as `prop(`session.rounds.${slug}`, 'number')` where `slug` is the canonical channel: `formatChannel(parseChannel(channel))` (from `./channels.js`), so `'main:1'` reads `main`. Refuse (throw, like `rules.invokable` does) when `channel` is not a non-empty string, or its canonical form contains `.` or `*` (it would break the path). Throw sentence, exactly: ``s.rounds(channel): name a channel by its slug — 'main', or one the genre declares with lore: 'story'``. JSDoc on the member (🚧, like its neighbours): ``🚧 `session.rounds.<channel>` — the round in progress on one of the genre's story channels, counted from 1 (CP1). `main`'s equals `session.round`; a channel that is not a story channel reads as absent, so a condition on it is false.`` Update the `SessionHostFacts` interface comment's list ("its turn, round and last speaker") only by adding "the round of a story channel by name" — do not reword the rest. `conditionPropsOf` walks objects only; a function member is skipped (as `rules.invokable`): confirm.
- **Warning** in `sdk/src/genres.ts` `genreWarnings(decl)`: for each registration in `genreDefaultsOf(decl)?.registrations` whose `when` (walk `on` / `all` / `any` / `not`, as `conditionPaths` in `registrations.ts` does; write a small private walker in genres.ts, do not export one) reads a path `session.rounds.<name>` where `<name>` is not a story channel of `decl.shape` (story = `channelDecls(decl.shape)` slugs whose `channelLoreRole(decl.shape, slug) === 'story'`; `main` always), push exactly:
  ``genre '‹id›': registration '‹key›' reads the round of '‹name›', which is not one of this genre's story channels (‹story slugs joined by ', '›) — it reads as absent, so the condition is false. Name a story channel, or declare '‹name›' with lore: 'story'.``
  Never a refusal. Extend the `genreWarnings` JSDoc by one sentence saying so. No new export.
- Do not reword any existing SDK sentence. No other new name.

## Tests (add to existing files)
- `sdk-tests/conditions.test.ts` (in the host facts block near `s.round`): `s.rounds('main').path === 'session.rounds.main'`, `s.rounds('main:1').path === 'session.rounds.main'`, `s.rounds('side').path === 'session.rounds.side'`; `evaluateCondition(gte(s.rounds('side'), 2), { session: { rounds: { side: 3 } } })` true; the same against `{ session: { round: 3, rounds: { main: 3 } } }` false (absent reads false); throws on `''`, on `'a.b'`, on a non-string; `conditionPropsOf(s)` lists no `rounds` entry.
- A genreWarnings test (a new `test(...)` in `sdk-tests/genreSeatChanges.test.ts` is NOT the place; put it in `sdk-tests/announce.test.ts` beside the existing `genreWarnings` use, or a new file `sdk-tests/genreRoundsWarning.test.ts`): a genre with channels `main` and `side` (`lore: 'story'`) whose defaults register something with `when: gte(sessionOf(g).rounds('side'), 2)` warns nothing about rounds; the same reading `rounds('elsewhere')` warns exactly the sentence above once. Look at how `sdk-tests/genreSeatChanges.test.ts` builds a genre with defaults and filter warnings to your sentence (other warnings, e.g. Auto-advance, exist).
- Run just your files with the SDK's own runner? NO: you run no SDK npm command. Type-check your SDK edits with `cd /home/jody/github/serene-pub-sdk/sdk && npx tsc --noEmit -p .` (read-only; if that tsconfig does not exist say so and stop there). The supervisor runs `sdk:build` + `sdk:test`.

## Docs (Edit tool, add only)
- `/home/jody/github/serene-pub-sdk/INTEGRATING.md`: in the Routines bullet (~1433, "The host emits the session moments `turn-ended`, `round-ended`…"), add one sentence: ``Each story channel (`lore: 'story'`) keeps its own turns and rounds, and `round-ended` names its `lane`; `session.round` stays `main`'s and `session.rounds.<channel>` (`sessionOf(genre).rounds('<channel>')`) reads another story channel's round by name — absent for a channel that is not one.``
- `/home/jody/github/serene-pub-sdk/guides/genres-presets-and-routines.md` ~179 paragraph "Turns and rounds": append the same fact in one sentence; do not reword the existing ones.

## Rules (quoted)
- "This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work."
- "Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`."
- "Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`."
- "Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'." (You run no `sdk:build` at all.)
- Edit tool only for existing files; Write only for a new test file. No `git checkout/restore/stash/add`. No npm in the SDK repo. No `prettier --write`.
- Comments state the rule, never history ("no longer", "used to", "previously", "now" are banned in comments). No other product's name. It is a session, never a chat.

## Stop and ask when
Any other SDK file must change (except a golden the build regenerates); a test you did not write breaks for your change; a name not given here seems needed.

## Report (final message)
Each change as file:line; the tests added (file › name); tsc result; anything you could not do.
