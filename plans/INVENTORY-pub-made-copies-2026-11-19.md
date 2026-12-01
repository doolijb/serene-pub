# INVENTORY — how copies made on a pub are named — 2026-11-19

Saved by the lead from a read-only fact-finding pass (owner's note on PGN1: "Should ask whether or not to duplicate the pipelines to. Copies of external plugin items should never take the source name. Might be a good idea to add an admin system setting for what name to use for items built-in app in the pub.").

## Standing ruling
NOMENCLATURE 2976, **owner slug** (ruled 2026-10-12): "the namespace an admin picks once when first copying or creating in-app content … ids under it are final from the first save and export rewrites nothing." `docs/genres.md:79`: "You pick an owner slug once (`acme.lab`) … it never changes."

## What exists
- **No stored owner slug.** It is typed on each form (genre, pipeline fork, ruleset); nothing in `system_settings`. The ruleset form suggests one only when exactly one pub owner already exists; the variable layout form takes the newest non-core owner.
- **Ids of copies.** Genre `<owner>:genre/<name>` (`pubGenres.ts:334`), its pipelines `<owner>:spec/<name>-<source tail>` (376–386); pipeline fork `<owner>:spec/<name>` (`pipelineDrafts.ts:548`); ruleset `<owner>:ruleset/<name>@1` (`pubRulesets.ts:968`). Presets, prompts, templates: numeric ids, `seedKey` / `ownerPluginId` not copied.
- **Who may be an owner.** Genre and ruleset forms refuse `core` and any installed plugin id (`pubGenres.ts` 318–329; `pubRulesets.ts` 960). **The pipeline fork refuses only `core`** (`pipelineDrafts.ts:521`): a copy of a plugin's pipeline can be saved under that plugin's own owner slug.
- **Display names.** Presets "‹name› copy"; prompts, templates, scripts, sampling "‹name› (copy)" (numbered within the pool); completion template key `<source>-copy`. Genre: its pipelines are named with the source genre's name replaced by the new label where it appears, otherwise "‹label› · ‹source pipeline name›" (`pubGenres.ts` 394–400); its preset keeps the source preset's description (571–574); its layout keeps the source's name and description (602–603). Fork: label prefilled "‹name› (copy)". Two genres, pipelines, presets or rulesets may share a display name.
- **What of the source survives on a copy.** `derived_from_spec_version_id`; a ruleset's `based_on` and its page line "Made on this pub, copied from ‹name› (‹id›)"; borrowed ruleset slots stay under the source owner; a fork's document keeps `input` and `presets[].owner`; copied documents keep references to the plugin's node definitions; **`duplicateLorebookRows` copies `extraJson` and strips only the timeline mark, so the `provided` mark may survive a lorebook duplicate** (the starter-kit path strips it; whether `lorebooks:duplicate` refuses kits was not checked).
- **The genre copy form already asks** (`session-genres/NewPage.svelte` 277–296), default Everything: "Everything — ‹source›'s create, reply, turn order, answer form and action pipelines." / "The create pipeline only — Every other event is yours to bind."
- **Export.** Slug = the genre id's owner segment; the package name = the plugin's name, else the genre label, else the id; the manifest has no author field; export requires owner == slug.

## Against PGN1
PGN1: "anything not copied keeps using the source's pipeline". The form's second choice says "Every other event is yours to bind.", and `pubGenres.ts:470` says a source pipeline left behind answers for the source genre alone. The ruling replaces both.
