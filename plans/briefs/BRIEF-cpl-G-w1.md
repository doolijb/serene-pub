# BRIEF cpl-G-w1 — the table channel in the SDK (Build 5) — 2026-11-21

Supervisor: cpl-G. Return your report as your final message (no report file).

This is an implementation task. Answer any relayed status question in one line in your report, and still do all the work.

Never run `git stash` in any form, including `--keep-index` or to probe prettier; it stashes every other lane's uncommitted work. Use `npx prettier --check <file>`.

Never commit. Never `npm test` or `npm run build` at the SDK root. Delete only the `/tmp/serene-pub-vitest-*` dirs your own tests made, by name; never a glob over `/tmp/serene-pub-*`.

Before any `sdk:build`, check `pgrep -af "vite dev"` for a serene-pub server. If one is up, don't build; report 'blocked on your dev server'. (You do NOT run `sdk:build` or `sdk:test` at all in this brief: the supervisor runs both.)

Also: never `git checkout` / `restore` / `clean` in `/home/jody/github/serene-pub-sdk` (most of it is uncommitted). Edit only with the Edit/Write tools, never sed/python rewrites, never `prettier --write`. Never `kill -9`.

## Goal

Core writes its table lines on a slug it hardcodes (`table`). Move the table channel's identity into the SDK as a declaration marker, so core reads which channel is the table from the shape.

## Files owned (the only files you edit)

- `/home/jody/github/serene-pub-sdk/sdk/src/descriptors.ts`
- `/home/jody/github/serene-pub-sdk/core-catalog/src/shared/ui/conversation/tableChannel.ts`
- `/home/jody/github/serene-pub-sdk/sdk/src/widgets.ts` — only the `say` doc comment at ~1879–1887
- new `/home/jody/github/serene-pub-sdk/sdk-tests/tableChannel.test.ts`

## Files readable

`sdk/src/index.ts` (it does `export * from './descriptors.js'`, so new exports there are published with no index edit — confirm, do not edit index), `sdk-tests/channels.test.ts` (style: `node:test` + `node:assert/strict`), `core-catalog/src/registry/genres.ts` ~1713, `core-catalog/src/shared/ui/conversation/index.ts` ~31, `core-catalog/src/index.ts`, `core-catalog/src/genres/dungeon-crawler/{story,rest}.ts` (import `TABLE_CHANNEL` from the catalogue file: must keep working).

## Build

1. In `descriptors.ts`, on `interface ChannelDecl` (~1350), add after `lore?`:
   ```ts
   /**
    * 🚧 This channel is the session's **table channel**: the voiceless folio its rules'
    * outcomes are written to (rolls, checks, totals) and where the host writes a widget's
    * `say` line. One per shape, declared `voice: 'none'` — refused otherwise
    * (`assertChannelDecls`). Read it with `tableChannelOf`. ⚠ Not a database table.
    * @experimental
    */
   table?: true
   ```
2. `channelDecls` (~1492) carries it: in `resolve`, add `...(decl.table === true ? { table: true as const } : {})` (only `=== true` counts).
3. Move the constants into `descriptors.ts` (near `CHANNEL_VOICES`, after `ChannelDecl` is declared), keeping the catalogue file's doc comment content in the SDK doc:
   ```ts
   /** 🚧 The table channel's slug, as core's catalogue declares it. @experimental */
   export const TABLE_CHANNEL = 'table'
   /** 🚧 The table channel's declaration, as a genre lists it in `SessionShape.channels`. @experimental */
   export const TABLE_CHANNEL_DECL = Object.freeze({
   	slug: TABLE_CHANNEL,
   	label: { en: 'Dice' },
   	role: 'folio',
   	voice: 'none',
   	table: true,
   } as const) satisfies ChannelDecl
   ```
   Same values and same key order as today's catalogue constant, plus `table: true` last.
4. Add after `channelLoreRole`:
   ```ts
   export function tableChannelOf(shape: unknown): string | undefined
   ```
   Doc: 🚧 the slug of the shape's table channel — the one declaration marked `table: true` with voice `none`; ⏳ a shape with none marked answers an unmarked `table` channel declared `role: 'folio'`, `voice: 'none'` (bundles built before the marker); undefined when the shape keeps no table, when two channels are marked, or when the marked one has a voice — the declaration refuses those, and a read never guesses. `@experimental`. Never throws (a stored shape is data). Implement over `channelDecls(shape)`:
   - marked = decls with `table === true`. `marked.length > 1` → undefined. `marked.length === 1` → its slug if its resolved `voice === 'none'`, else undefined.
   - `marked.length === 0` → the decl with `slug === TABLE_CHANNEL`, `role === 'folio'`, `voice === 'none'` → `TABLE_CHANNEL`; else undefined.
5. `assertChannelDecls` (~1588): two refusals, exact sentences (provisional, the supervisor lists them as ★):
   - Two marked: `` `${who} marks two table channels, '${first}' and '${slug}'. A session keeps one table, where the host writes its table lines: mark one.` `` (`first` = the first marked slug seen; thrown when the second is reached).
   - Marked without `voice: 'none'` (the channel's own declared voice; the genre's voice is never `none`): `` `${at} is marked the table channel without voice 'none'. The table is written in no voice and nobody speaks in it: declare voice 'none'.` ``
   Also add `table?` to the two key-list sentences there (`{ slug, role?, voice?, messageVerbs?, label?, turnControls?, lanes?, audience?, lore? }` → `…, lore?, table? }`). Check with grep whether any SDK test or app test matches those key-list sentences literally; if one does, report it (do not edit tests outside your files).
6. `core-catalog/src/shared/ui/conversation/tableChannel.ts` becomes a re-export: keep a short doc comment (what the table channel is, that the SDK owns the declaration now — state the rule, no history words), then `export { TABLE_CHANNEL, TABLE_CHANNEL_DECL } from '@serene-pub/sdk'`. Nothing published is removed; the catalogue keeps exporting both names.
7. `widgets.ts` ~1884: `(`TABLE_CHANNEL`)` → name the marker: a channel declared `table: true` (`tableChannelOf`).
8. `sdk-tests/tableChannel.test.ts` (new, `node:test`), import from `@serene-pub/sdk` (and the catalogue name from wherever `core-catalog` exposes `shared/ui/conversation` — find it; if it is not reachable from a test, skip that case and say so):
   - `TABLE_CHANNEL === 'table'`; `TABLE_CHANNEL_DECL` deep-equals `{ slug: 'table', label: { en: 'Dice' }, role: 'folio', voice: 'none', table: true }` and is frozen; the catalogue's `TABLE_CHANNEL_DECL` is the same object (`strictEqual`).
   - `tableChannelOf`: `{ channels: [TABLE_CHANNEL_DECL] }` → `'table'`; a marked channel with another slug (`{ slug: 'dice', role: 'folio', voice: 'none', table: true }`) → `'dice'`; a marked `dice` beside an unmarked folio `table` → `'dice'`; ⏳ an unmarked `{ slug: 'table', role: 'folio', voice: 'none' }` → `'table'`; an unmarked `table` that is a conversation, or folio with voice `narrator` → undefined; two marked → undefined; a marked one with voice `narrator` → undefined; `{}`, `null`, `'x'`, `{ channels: 'x' }` → undefined.
   - `channelDecls` carries `table: true` for a marked channel and leaves the key absent otherwise (also for `table: false` from untyped data).
   - `assertChannelDecls`: `{ channels: [TABLE_CHANNEL_DECL] }` passes; two marked throws matching `/marks two table channels/`; marked with voice absent and with `narrator` both throw matching `/without voice 'none'/`.
   Pass type checks: the suite runs `tsc --noEmit` first, so cast deliberately-wrong declarations (`as any`).

## Out of scope

Anything in `/home/jody/github/serene-pub` (the app), hash pins in any test (they will move; the supervisor re-pins), `guides/channels.md`, INTEGRATING, NOMENCLATURE, `core-catalog/src/registry/genres.ts` (it spreads `TABLE_CHANNEL_DECL`, which picks up the marker by itself).

## Stop and ask (in your report, and stop that part) when

A name not given here is needed; a file outside Files owned must change; a refusal would break a shipped declaration (grep `core-catalog/src` and `sdk/src` for channel declarations with slug `table` or the marker).

## Done means

The edits above; `npx prettier --check` on each touched file (report the result, fix nothing beyond your lines); `cd /home/jody/github/serene-pub-sdk/sdk-tests && npx tsc --noEmit -p .` clean for your file (report other errors without fixing). Do not run the suite: the supervisor runs `npm run sdk:test` from the app root after `sdk:build`.

## Report (final message)

Each change with file:line; the grep results asked for in 5 and Stop-and-ask; prettier/tsc results; anything noticed and not done.
