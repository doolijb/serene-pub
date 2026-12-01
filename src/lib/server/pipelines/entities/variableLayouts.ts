/**
 * What core's shipped variable layouts are, and how one gets rendered.
 *
 * Deliberately free of any database import. The node that renders these is a
 * Task, and a Task is handed no services (F11) — a module it imports reaching
 * the schema would compile and run and still be the wrong shape. The seeding
 * half lives in `seedVariableTemplates.ts`, which reads from here.
 *
 * ## Every source here is a byte-parity constant
 *
 * Each one reproduces, in template source, exactly what 0.5 put in a prompt —
 * indentation, headings and fences included. That is the whole gate on this
 * feature: the layouts become configurable and *nothing changes* until somebody
 * deliberately changes one. `variableTemplates.parity.test.ts` asserts source
 * and `codeDefault` produce identical output, so the two cannot drift apart in
 * a way that only shows up in someone's prompt.
 *
 * ## The constant is the output; the source is laid out to be read
 *
 * Until 2026-10-13 these were one-liners. They are now one tag or one JSON key
 * per line, indented by nesting, and Handlebars' own whitespace rules keep that
 * layout out of the prompt:
 *
 * - A block tag alone on its line (`{{#each …}}`, `{{/if}}`) takes the whole
 *   line with it, line break included — Handlebars' *standalone* rule. It is
 *   what lets the indented JSON layouts read like the JSON they produce.
 * - Where the output has no line break at all — minified JSON, the date — a
 *   `~` faces every line break in the source: `{{~#each x~}}` eats the
 *   whitespace on both sides, `{{~else}}` the break before it, `}~}}` the one
 *   after a value. A line that begins with `{{~` continues the previous one.
 * - A tag that shares its line with content keeps its neighbours' whitespace,
 *   which is how `{{#unless @last}},{{/unless}}` stays glued to its brace.
 *
 * Two traps the layouts are written around. A standalone *open* tag also eats
 * the line break that starts its body, so a body that must begin with one
 * (` "key": …` under a `{`) puts the break at the END of the previous line
 * instead. And a standalone *close* tag eats the line break after it — the
 * wrapper's `\n` before its closing fence included — so no source ends with a
 * close tag alone on its last line: the last line is content (`]`, `}`) or the
 * one-line `{{~else}}[]{{/if}}`. The parity test is what proves each of these
 * holds; the layout convention is why they hold.
 *
 * ## Why JSON is the default and stays the default
 *
 * The obvious reading of "characters are stringified JSON in a prompt" is that
 * somebody took a shortcut. It is the opposite: the JSON shape was A/B tested
 * against prose before 0.1.0 and measurably improved how reliably models hold a
 * character. So prose is a supported choice, never an accidental one — which is
 * why the shipped rows are immutable and reaching prose means duplicating.
 *
 * ## Two rows per variable, because the heading moved
 *
 * Through 0.5 the headings and fences lived in the context template —
 * `Assistant Characters (AI-controlled):` and a ` ```json ` fence were typed
 * into `DEFAULT_CONTEXT_TEMPLATE` around `{{{characters}}}`. They belong here
 * instead: the template's job is message blocks, placement and loops, with no
 * opinion on how the data is presented, and "wrap this in a fence" is
 * presentation.
 *
 * So each wrapped variable ships **two** immutable rows — the titled block
 * (what a fresh install selects, reproducing 0.5 byte for byte) and the bare
 * content. The bare row is not vestigial: a context template that writes its
 * own headings needs a layout that does not, or the prompt gets both. That is
 * what `migrateContextWrappers` pins for anyone whose template is their own.
 */

import {
	renderTemplate,
	type RenderRun
} from "$lib/server/pipelines/prompt/renderers"
import Handlebars from "handlebars"
import { strokeList } from "$lib/shared/utils/strokeList"
import { getVariable, VARIABLE_LAYOUT_HELPER, type VarField } from "@serene-pub/sdk"
import {
	storyDateDeltaText,
	storyDateText
} from "$lib/shared/lorebooks/storyDateText"
import { variableLayoutCalls } from "@serene-pub/sdk/template-check"
import {
	LAYOUT_RENDERS_CONTEXT_KEY,
	layoutRenderKey
} from "$lib/shared/utils/contextHandlebarsHelpers"
import { CONTEXT_TEMPLATE_CHECK } from "$lib/shared/utils/templateCheckOptions"
import {
	CORE_LIQUID_ENGINE,
	CORE_TEMPLATE_ENGINE as CORE_HANDLEBARS_ENGINE
} from "$lib/shared/pipelines/templateEngines"
import { STROKES_ENABLED } from "$lib/shared/characters/strokesFlag"

/**
 * A heading and delimiters, applied to a body.
 *
 * The same function produces the row's `source` (applied to the content
 * template's source) and its `codeDefault` (applied to the content expression's
 * output), so a row and its floor cannot disagree about where a newline goes.
 * Writing the two out separately is exactly the transcription error the whole
 * parity gate exists to catch, and there is no reason to make it possible.
 */
export type Wrap = (body: string) => string

/**
 * A shipped row's structural identity: does it add the heading and fence, or
 * is it the bare value? There are only ever these two, and which one a row is
 * cannot change without it becoming a different row — which is exactly the
 * property a seed key needs and a display name does not have.
 */
export type VariantKind = "wrapped" | "content"

export interface ShippedVariableTemplate {
	variableId: string
	/** The key this renders under — also how the template's scope is keyed. */
	key: string
	name: string
	/**
	 * Which of the two rows this is — the structural identity `seedKeyFor`
	 * keys on, so `name` stays free to change.
	 */
	variant: VariantKind
	source: string
	/** The in-code expression this row reproduces, byte for byte. */
	codeDefault: (value: unknown) => string
	/**
	 * This layout names the keys the variable declares, rather than handing the
	 * whole value to `JSON.stringify`.
	 *
	 * Recorded rather than inferred from the source because it changes what the
	 * row *promises*: an explicit layout reproduces the code default for every
	 * value of the declared shape, and renders the declared shape and nothing
	 * else for anything outside it. A passthrough promises the stronger thing —
	 * identical bytes for any value at all — and the parity test has to hold
	 * each of them to its own contract.
	 */
	explicit: boolean
	/** The row a fresh install points at, and whose expression is the floor. */
	isDefault: boolean
}

/**
 * What every passthrough did before this feature existed: nothing.
 *
 * Coerces the way Handlebars' `{{{x}}}` does — nullish becomes empty, anything
 * else becomes `String(v)` — rather than the narrower `typeof v === 'string'`
 * this started as. Every value that reaches these keys today is already a
 * string (`interpolate()` and `joinWithAnd()` both guarantee one), so the two
 * are indistinguishable in practice and the narrow version passed every
 * realistic test. It was still wrong: the floor and the shipped layout would
 * have disagreed on an array or a number, which is a divergence waiting for
 * whoever changes what an upstream node emits. Found by feeding both an array.
 */
const asWritten = (v: unknown): string => (v == null ? "" : String(v))

/**
 * The code floor for `currentDate`, from its date value.
 *
 * Every layout keeps its in-code expression so a dangling template reference or
 * a failed seed still emits today's bytes. It has to agree with the shipped
 * source character for character — `variableTemplates.parity.test` renders one
 * against the other. A named year prints the calendar's spelling
 * (`storyDateText`); otherwise the year's number, then `-MM`, `-DD` and ` HH:MM`
 * for the parts that are present.
 */
const asCurrentDate = (v: unknown): string => {
	if (v == null) return ""
	const d = v as {
		year?: { number?: number; name?: string } | null
		month?: { number?: number } | null
		day?: { number?: number } | null
		time?: { hour?: number; minute?: number } | null
	}
	if (d.year?.name) return storyDateText(d)
	const pad = (n: unknown) => (n == null ? "" : String(n).padStart(2, "0"))
	let out = asWritten(d.year?.number)
	if (d.month) out += `-${pad(d.month.number)}`
	if (d.day) out += `-${pad(d.day.number)}`
	if (d.time) out += ` ${pad(d.time.hour)}:${pad(d.time.minute)}`
	return out
}

/** `JSON.stringify(x, null, 2)`, which is what the JSON layouts replaced. */
const asIndentedJson = (v: unknown): string => {
	const out = JSON.stringify(v, null, 2)
	return out === undefined ? "" : out
}

/**
 * The characters floor: `asIndentedJson` of the cards, with a stroked card's
 * `description` / `personality` as the list of its strokes and its `strokes`
 * array left out — what the shipped "JSON" row renders, through the same
 * `strokeList`. A card with no `strokes` key is passed through untouched, so
 * every prompt written before strokes is byte for byte what it was.
 */
const asCharacterCards = (v: unknown): string => {
	if (!Array.isArray(v)) return asIndentedJson(v)
	return asIndentedJson(
		v.map((card) => {
			if (!card || typeof card !== "object" || !("strokes" in card))
				return card
			const { strokes, ...rest } = card as Record<string, unknown>
			for (const kind of ["description", "personality"] as const)
				if (rest[kind] !== undefined)
					rest[kind] = strokeList(strokes, kind) ?? rest[kind]
			return rest
		})
	)
}

/**
 * `JSON.stringify(x)` — no indent, which is what Assemble's two produced.
 *
 * Empty becomes `""` rather than `undefined`, and the difference is worth being
 * sure about rather than assuming: the builders return `undefined` for an empty
 * set precisely so `{{#if worldLore}}` stays falsy, and `""` is falsy to
 * Handlebars in exactly the same way. `{{{worldLore}}}` renders nothing for
 * both. So the prompt is unchanged, and the value is now always the string the
 * layout produced rather than sometimes a layout and sometimes an absence.
 */
const asMinifiedJson = (v: unknown): string => {
	const out = JSON.stringify(v)
	return out === undefined ? "" : out
}

/**
 * Recalled lines, one per line — the floor the shipped "Lines" layout
 * reproduces byte for byte. A missing part renders empty, as Handlebars'
 * `{{{x}}}` renders `undefined` and `null`.
 */
const asRecalledLines = (v: unknown): string => {
	if (!Array.isArray(v)) return ""
	const part = (x: unknown) => (x == null ? "" : String(x))
	return v
		.map((l: { turn?: unknown; speaker?: unknown; text?: unknown }) =>
			`Earlier (turn ${part(l?.turn)}) — ${part(l?.speaker)}: ${part(l?.text)}`
		)
		.join("\n")
}

/**
 * A list of objects, rendered key by key instead of handed to `JSON.stringify`.
 *
 * This is slice 4's whole point: the shipped default stops being an opaque
 * `{{{json characters 2}}}` and becomes something an admin can edit. "Drop
 * `personality`" is now a deletion and "rename `nickname` to `alias`" is a
 * rename — both of which used to be code changes, which is the exact inversion
 * the variable-layout feature was supposed to end.
 *
 * ## Byte parity, and the two places it is easy to lose
 *
 * The output must equal `JSON.stringify(value, null, 2)` exactly. Two traps:
 *
 * **Presence, not truthiness.** `{{#if description}}` drops an empty-string
 * description, and `JSON.stringify` keeps it — `"description": ""`. It also
 * drops a `null`, which personas really do carry (`resolveContextInput` builds
 * them by hand and nothing strips a null the way `compileCharacter` does). So
 * every optional key is guarded on `(ne x undefined)`, which is the only test
 * that means "this key is absent from the object".
 *
 * **The first key carries no comma.** `name` is always present, so every later
 * key can emit its own leading `,\n` inside its own guard. Trying to put the
 * comma *after* each field needs to know whether anything follows it, which
 * Handlebars cannot answer without listing the combinations.
 *
 * ## The shape on the page
 *
 * ```
 * {{#if characters.length}}
 * [
 * {{#each characters}}
 *   {
 *     "name": {{{jsonValue name}}}
 *     {{~#if (ne nickname undefined)}},
 *     "nickname": {{{jsonValue nickname}}}{{/if}}
 *   }{{#unless @last}},{{/unless}}
 * {{/each}}
 * ]
 * {{~else}}[]{{/if}}
 * ```
 *
 * Each optional key is a two-line unit: the guard opens with `{{~#if`, which
 * joins it to the line before, writes the comma, and the key sits on the next
 * line exactly as it will in the output. The structural tags stand alone on
 * their lines and vanish with them. `{{~else}}[]{{/if}}` is one line on
 * purpose: a close tag alone on the last line would also eat the line break
 * the wrapper puts before its closing fence (see the module header).
 *
 * ## What this does not do
 *
 * It renders the keys the variable *declares* and no others. A node that puts
 * an extra field on a character is already outside the shape its slot promised
 * (`renders: { characters: 'core:var/characters@1' }`), but the field will now
 * be dropped rather than passed through — so that case is asserted in the
 * parity test rather than left to be discovered. `{{{json characters 2}}}` is
 * still a valid layout for anyone who wants the old passthrough.
 */
const objectList = (
	key: string,
	fields: readonly string[],
	/**
	 * A field's value expression in place of its bare path — what the
	 * characters layout uses to render a stroke list where the card has one.
	 * The presence guard stays on the field itself.
	 */
	valueOf: Readonly<Record<string, string>> = {}
): string => {
	const [first, ...rest] = fields
	// A value that can be nested (a stroke list, a keyed field) renders its own
	// lines at the depth of a key two levels in — indent 4. A bare path to a
	// string never needs one.
	const value = (f: string): string =>
		`{{{jsonValue ${valueOf[f] ?? path(f)}${valueOf[f] || f.includes(" ") ? " 4" : ""}}}}`
	return [
		`{{#if ${key}.length}}`,
		`[`,
		`{{#each ${key}}}`,
		`  {`,
		`    ${json(first!)}: {{{jsonValue ${path(first!)}}}}`,
		...rest.flatMap((f) => [
			`    {{~#if (ne ${path(f)} undefined)}},`,
			`    ${json(f)}: ${value(f)}{{/if}}`
		]),
		`  }{{#unless @last}},{{/unless}}`,
		`{{/each}}`,
		`]`,
		`{{~else}}[]{{/if}}`
	].join("\n")
}

/** A key with a space is not a bare Handlebars path; `this.[a key]` is. */
const path = (field: string): string =>
	/^[A-Za-z_$][\w$]*$/.test(field) ? field : `this.[${field}]`

/** The key as it appears in the JSON, quoted and escaped the same way. */
const json = (field: string): string => JSON.stringify(field)

/**
 * A record, rendered entry by entry instead of handed to `JSON.stringify`.
 *
 * A record's *keys* come from the data — a lorebook entry's name, a history
 * entry's date — but its *shape* does not, and that was the distinction worth
 * getting right: "there is no fixed key list" is not the same as "there is
 * nothing to make explicit". The structure here is `key: value, key: value`,
 * and putting it in the template is what lets an admin render world lore as
 * prose, change the separator, or drop the fences, none of which was reachable
 * while the whole object went to one stringify call.
 *
 * ## The shape on the page
 *
 * ```
 * {
 *   {{~#each worldLore~}}
 *     {{{jsonValue @key indent=0}}}:{{{jsonValue this indent=0}}}{{#unless @last}},{{/unless}}
 *   {{~/each~}}
 * }
 * ```
 *
 * The output is minified, so a `~` eats every line break here and the
 * indentation reaches nothing. The break after the opening brace also does a
 * second job: `{` directly followed by `{{#each` is a parse error, because
 * Handlebars reads the three braces as a triple-stash. (The one-line form kept
 * them apart with a space and a `~`.)
 *
 * No `{{#if}}` around it: `{{#each}}` over nothing renders nothing, so an
 * absent, null or empty record all come out as `{}` — exactly what the guarded
 * form produced, with one less thing to read.
 */
const recordEntries = (key: string): string =>
	[
		`{`,
		`  {{~#each ${key}~}}`,
		`    {{{jsonValue @key indent=0}}}:{{{jsonValue this indent=0}}}{{#unless @last}},{{/unless}}`,
		`  {{~/each~}}`,
		`}`
	].join("\n")

/**
 * History's rows as minified JSON, newest first (the value's order): a list of
 * `{"date", "dateDelta"?, "content"}` objects, one per row.
 *
 * ```
 * [
 *   {{~#each history~}}
 *     {"date":{{{jsonValue (formatDate date) indent=0}}}{{#if dateDelta}},"dateDelta":"{{{formatDateDelta dateDelta}}}"{{/if}},"content":{{{jsonValue content indent=0}~}}
 *     }{{#unless @last}},{{/unless}}
 *   {{~/each~}}
 * ]
 * ```
 *
 * The date text goes through `jsonValue`, so a calendar name holding `"` or
 * `\` prints as valid JSON. A row is its own object: two rows on one date are
 * two objects. `dateDelta` is printed as its text and only when the row has
 * one; a row with no date prints `"date":""`. The line breaks follow
 * `earlierSceneEntries`, for the same reason.
 */
const historyEntries = [
	`[`,
	`  {{~#each history~}}`,
	`    {"date":{{{jsonValue (formatDate date) indent=0}}}{{#if dateDelta}},"dateDelta":"{{{formatDateDelta dateDelta}}}"{{/if}},"content":{{{jsonValue content indent=0}~}}`,
	`    }{{#unless @last}},{{/unless}}`,
	`  {{~/each~}}`,
	`]`
].join("\n")

/**
 * What `historyEntries` writes, in code. `""` for anything but a non-empty
 * list (the absence rule: a heading must not print over nothing).
 */
const historyJson = (v: unknown): string => {
	if (!Array.isArray(v) || v.length === 0) return ""
	return JSON.stringify(
		v.map((r: { date?: unknown; dateDelta?: unknown; content?: unknown }) => ({
			date: storyDateText(r?.date),
			...(r?.dateDelta ? { dateDelta: storyDateDeltaText(r.dateDelta) } : {}),
			content: r?.content
		}))
	)
}

/**
 * A list of `{ title, castMember?, content }`, entry by entry — minified JSON,
 * byte for byte `JSON.stringify` of the list.
 *
 * ```
 * [
 *   {{~#each characterLore~}}
 *     {"title":{{{jsonValue title indent=0}}}
 *     {{~#if (ne castMember undefined)~}}
 *       ,"castMember":{{{jsonValue castMember indent=0}}}
 *     {{~/if~}}
 *     ,"content":{{{jsonValue content indent=0}~}}
 *     }{{#unless @last}},{{/unless}}
 *   {{~/each~}}
 * ]
 * ```
 *
 * Minified like `recordEntries`, so a `~` faces every line break. The object's
 * closing brace has a line of its own for the lexer's sake: a triple-stash
 * directly followed by a brace (`}}}}`) reads as a raw-block close, so the
 * value's tag closes with `}~}}` and the tilde eats the break that keeps the
 * two apart. No `{{#if}}`, for the reason `recordEntries` gives: an empty,
 * absent or null list is `[]` either way.
 */
const anchoredEntries = (key: string): string =>
	[
		`[`,
		`  {{~#each ${key}~}}`,
		`    {"title":{{{jsonValue title indent=0}}}`,
		`    {{~#if (ne castMember undefined)~}}`,
		`      ,"castMember":{{{jsonValue castMember indent=0}}}`,
		`    {{~/if~}}`,
		`    ,"content":{{{jsonValue content indent=0}~}}`,
		`    }{{#unless @last}},{{/unless}}`,
		`  {{~/each~}}`,
		`]`
	].join("\n")

/**
 * The story calendar's parts, one line per part present, joined by a line
 * break and nothing after the last:
 *
 * ```
 * Months: Thaw (30 days), Bloom (31 days)
 * Weekdays: Moonday, Tirsday
 * Leap day: every 4 years, in month 2; not in years divisible by 100; again in years divisible by 400. The last of these that fits a year decides.
 * Eras: BR, counting down; AR from year 1
 * ```
 *
 * A one-level leap rule prints `Leap day: every 4 years, in month 2` alone.
 * Each entry of `leap.furtherLevels` adds `; not in years divisible by N`
 * (`addsLeapDay` false) or `; again in years divisible by N` (true); any
 * further level brings the one closing sentence.
 *
 * Each optional line opens with the break that precedes it, inside its `{{#if}}`
 * (a tag alone on a line would take its break with it).
 */
const storyCalendarParts = [
	"Months: {{#each storyCalendar.months}}{{{name}}} ({{{days}}} days){{#unless @last}}, {{/unless}}{{/each}}{{#if storyCalendar.weekdays.length}}",
	"Weekdays: {{#each storyCalendar.weekdays}}{{{this}}}{{#unless @last}}, {{/unless}}{{/each}}{{/if}}{{#if storyCalendar.leap}}",
	"Leap day: every {{{storyCalendar.leap.every}}} years, in month {{{storyCalendar.leap.month}}}{{#if storyCalendar.leap.furtherLevels.length}}{{#each storyCalendar.leap.furtherLevels}}; {{#if addsLeapDay}}again{{else}}not{{/if}} in years divisible by {{{every}}}{{/each}}. The last of these that fits a year decides.{{/if}}{{/if}}{{#if storyCalendar.eras.length}}",
	"Eras: {{#each storyCalendar.eras}}{{{name}}}{{#if (isSet start)}} from year {{{start}}}{{/if}}{{#if backwards}}, counting down{{/if}}{{#unless @last}}; {{/unless}}{{/each}}{{/if}}"
].join("\n")

/** What `storyCalendarParts` writes, in code. `""` for anything but an object. */
const asStoryCalendarParts = (v: unknown): string => {
	if (!v || typeof v !== "object" || Array.isArray(v)) return ""
	const c = v as {
		months?: { name?: unknown; days?: unknown }[]
		weekdays?: unknown[]
		leap?: {
			every?: unknown
			month?: unknown
			furtherLevels?: { every?: unknown; addsLeapDay?: unknown }[]
		} | null
		eras?: { name?: unknown; start?: unknown; backwards?: unknown }[]
	}
	const part = (x: unknown) => (x == null ? "" : String(x))
	const lines = [
		`Months: ${(Array.isArray(c.months) ? c.months : []).map((m) => `${part(m?.name)} (${part(m?.days)} days)`).join(", ")}`
	]
	if (Array.isArray(c.weekdays) && c.weekdays.length)
		lines.push(`Weekdays: ${c.weekdays.map(part).join(", ")}`)
	if (c.leap) {
		const further = Array.isArray(c.leap.furtherLevels) ? c.leap.furtherLevels : []
		lines.push(
			`Leap day: every ${part(c.leap.every)} years, in month ${part(c.leap.month)}` +
				further
					.map(
						(l) =>
							`; ${l?.addsLeapDay ? "again" : "not"} in years divisible by ${part(l?.every)}`
					)
					.join("") +
				(further.length ? ". The last of these that fits a year decides." : "")
		)
	}
	if (Array.isArray(c.eras) && c.eras.length)
		lines.push(
			`Eras: ${c.eras
				.map(
					(e) =>
						`${part(e?.name)}${e?.start != null ? ` from year ${part(e.start)}` : ""}${e?.backwards ? ", counting down" : ""}`
				)
				.join("; ")}`
		)
	return lines.join("\n")
}

/**
 * 🚧 The earlier scenes — oldest first — as one heading over minified JSON,
 * byte for byte `JSON.stringify` of the list mapped to `{ name, dateDelta?,
 * summary }`; the delta is printed as its text, and only when the row has one.
 * A row's `date` is not printed (an automatic scene name already carries its
 * date); it is there for a custom layout.
 *
 * ```
 * [
 *   {{~#each earlierScenes~}}
 *     {"name":{{{jsonValue name indent=0}}}{{#if dateDelta}},"dateDelta":"{{{formatDateDelta dateDelta}}}"{{/if}},"summary":{{{jsonValue summary indent=0}~}}
 *     }{{#unless @last}},{{/unless}}
 *   {{~/each~}}
 * ]
 * ```
 *
 * No `{{#if}}`, for the reason `recordEntries` gives; an empty list is
 * `renderVariable`'s absence rule (`render` returns `""`), which drops the
 * heading too, so the layout never has to.
 */
const earlierSceneEntries = (key: string): string =>
	[
		`[`,
		`  {{~#each ${key}~}}`,
		`    {"name":{{{jsonValue name indent=0}}}{{#if dateDelta}},"dateDelta":"{{{formatDateDelta dateDelta}}}"{{/if}},"summary":{{{jsonValue summary indent=0}~}}`,
		`    }{{#unless @last}},{{/unless}}`,
		`  {{~/each~}}`,
		`]`
	].join("\n")

/**
 * `JSON.stringify(x, null, 1)`, which is what the narrative graph produced.
 *
 * One space, not two, and the difference reached every prompt that had a
 * relationship in it — `buildGraphContextData`'s caller has always stringified
 * at indent 1.
 */
const asGraphJson = (v: unknown): string => {
	if (v == null) return ""
	const out = JSON.stringify(v, null, 1)
	return out === undefined ? "" : out
}

/**
 * An object with a known, fixed set of optional sections.
 *
 * The narrative graph's sections are each conditional, and none of them is
 * guaranteed present — so the "first key always exists" trick that makes
 * `objectList` readable does not apply here. Instead each section emits a
 * trailing comma when *something after it* is present, which is knowable
 * because the section list is fixed and short. That is the whole reason this is
 * a different function rather than a parameter on the other one.
 *
 * ## The shape on the page
 *
 * ```
 * {{#if (or relationshipsKnown.howOthersRegardYou relationshipsKnown.legendaryFigures)}}
 * {
 * {{#with relationshipsKnown}}
 * {{#if howOthersRegardYou}}
 *  "howOthersRegardYou": {{{jsonValue howOthersRegardYou indent=1 offset=1}}}{{#if legendaryFigures}},{{/if}}
 * {{/if}}
 * {{#if legendaryFigures}}
 *  "legendaryFigures": {{{jsonValue legendaryFigures indent=1 offset=1}}}
 * {{/if}}
 * {{/with}}
 * }
 * {{~else}}{}{{/if}}
 * ```
 *
 * Every tag stands alone on its line, so the only whitespace that reaches the
 * prompt is the one-space indent in front of each key and the line break that
 * ENDS its line. The break is at the end rather than the start because a
 * standalone open tag eats the first break of its body: a section written as
 * "`{{#if}}`, newline, key" would lose the newline that separates it from the
 * brace above. The `(or …)` at the top spells out full paths because it sits
 * outside the `{{#with}}` — and it has to, so that the `{}` for an empty object
 * can share the last line with the close tag (see the module header).
 */
const optionalSections = (key: string, sections: readonly string[]): string => {
	// `(or a (or b c))` — the helper takes two, so more than two nests.
	const anyOf = (names: readonly string[]): string =>
		names
			.slice(0, -1)
			.reduceRight((acc, name) => `(or ${name} ${acc})`, names.at(-1)!)

	const lines = sections.flatMap((name, i) => {
		const after = sections.slice(i + 1)
		const comma = after.length ? `{{#if ${anyOf(after)}}},{{/if}}` : ""
		return [
			`{{#if ${name}}}`,
			` ${json(name)}: {{{jsonValue ${name} indent=1 offset=1}}}${comma}`,
			`{{/if}}`
		]
	})

	return [
		`{{#if ${anyOf(sections.map((s) => `${key}.${s}`))}}}`,
		`{`,
		`{{#with ${key}}}`,
		...lines,
		`{{/with}}`,
		`}`,
		`{{~else}}{}{{/if}}`
	].join("\n")
}

/** `Title:` above a ` ```json ` fence — what the cast and lore blobs sat in. */
const jsonBlock =
	(title: string): Wrap =>
	(body) =>
		`${title}\n\`\`\`json\n${body}\n\`\`\``

/** `Title:` above a `"""` fence — what the free-form text blocks sat in. */
const quotedBlock =
	(title: string): Wrap =>
	(body) =>
		`${title}\n"""\n${body}\n"""`

/** One variable: how its content renders, and what 0.5 wrapped it in. */
interface VariableDefinition {
	variableId: string
	key: string
	/**
	 * The value and nothing else.
	 *
	 * Doubles as the **absence rule**. `renderVariable` renders nothing at all
	 * when this comes back empty, which is what keeps a heading from appearing
	 * above nothing now that the heading is no longer inside the template's
	 * `{{#if}}`. It has to be decided here rather than by an `{{#if}}` inside
	 * the layout: Handlebars calls an empty array empty, and an empty cast has
	 * always rendered a literal `[]` inside its fence.
	 */
	content: {
		name: string
		source: string
		render: (v: unknown) => string
		/** See `ShippedVariableTemplate.explicit`. */
		explicit?: boolean
	}
	/** The heading and fence 0.5's context template wrote around it. */
	wrapper?: { name: string; wrap: Wrap }
	/**
	 * A **declared band** core ships a layout for (typed templates P2): a
	 * source definition's `bands` names this variable, so Assemble exposes the
	 * key at the top level like any declared band — the layout here is what
	 * the picker offers for it. Core's three lore bands are not marked: they
	 * are Assemble's own and rendered by name.
	 */
	band?: true
}

/**
 * One entry per key any node declares in a `variables` slot.
 *
 * The `{{{` triple stash is not stylistic — escaping is on in the render path,
 * and a double stash would turn every quote in the JSON into `&quot;`. It
 * matters more now than it did: a wrapped value carries the fence's own `"""`
 * characters, so a context template that reads one of these through a double
 * stash gets `&quot;&quot;&quot;` in the prompt.
 */
const VARIABLES: VariableDefinition[] = [
	{
		variableId: "core:var/instructions@1",
		key: "instructions",
		content: {
			name: "As written",
			source: "{{{instructions}}}",
			render: asWritten
		},
		wrapper: { name: "Titled block", wrap: quotedBlock("Instructions:") }
	},
	{
		variableId: "core:var/characters@1",
		key: "characters",
		content: {
			name: "JSON",
			// The field list *is* the shape `core:var/characters@1`
			// declares, in the order `compileCharacter` builds the card —
			// `JSON.stringify` writes keys in insertion order, so the order
			// here is a parity constant and not a preference.
			//
			// A card painted in strokes (DESIGN-card-strokes A.4) renders
			// `description` / `personality` as the LIST of its strokes —
			// `"Eyes": "green"` items for labelled ones — rather than the
			// joined string: facts kept apart, which is why the card is JSON.
			// Same keys, same order; a card with no strokes of a kind renders
			// that field's string exactly as before. The card's `strokes`
			// array itself is not rendered here — a template may address it.
			//
			// Strokes paused (`STROKES_ENABLED` off): the pre-strokes layout
			// and floor, byte for byte — `{{{jsonValue description}}}`.
			source: objectList(
				"characters",
				["name", "nickname", "description", "personality"],
				STROKES_ENABLED
					? {
							description:
								'(or (strokeList strokes "description") description)',
							personality:
								'(or (strokeList strokes "personality") personality)'
						}
					: {}
			),
			render: STROKES_ENABLED ? asCharacterCards : asIndentedJson,
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("Assistant Characters (AI-controlled):")
		}
	},
	{
		variableId: "core:var/personas@1",
		key: "personas",
		content: {
			name: "JSON",
			// `description` is optional here for a different reason than a
			// character's: personas skip `compileCharacter`, so nothing strips
			// a null and the key arrives present-and-null. Guarding on
			// presence rather than truthiness is what keeps that byte-identical.
			source: objectList("personas", ["name", "description"]),
			render: asIndentedJson,
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("User Characters (player-controlled):")
		}
	},
	{
		variableId: "core:var/scenario@1",
		key: "scenario",
		content: {
			name: "As written",
			source: "{{{scenario}}}",
			render: asWritten
		},
		wrapper: { name: "Titled block", wrap: quotedBlock("Scenario:") }
	},
	{
		variableId: "core:var/example-dialogue@1",
		key: "exampleDialogue",
		content: {
			name: "As written",
			source: "{{{exampleDialogue}}}",
			render: asWritten
		}
		// No wrapper: the default template renders example dialogue inside the
		// post-history reminder, off `postHistory.exampleDialogue` — a
		// different value with a different heading, which this variable does
		// not reach.
	},
	{
		variableId: "core:var/post-history-instructions@1",
		key: "postHistoryInstructions",
		content: {
			name: "As written",
			source: "{{{postHistoryInstructions}}}",
			render: asWritten
		}
	},
	{
		variableId: "core:var/character-names@1",
		key: "characterNames",
		content: {
			name: "As written",
			// Already joined into one string upstream (`joinWithAnd`), so this
			// is a passthrough and not a list rendering. A layout wanting the
			// names one per line has to change the producing node, not this.
			source: "{{{characterNames}}}",
			render: asWritten
		}
	},
	{
		variableId: "core:var/persona-names@1",
		key: "personaNames",
		content: {
			name: "As written",
			source: "{{{personaNames}}}",
			render: asWritten
		}
	},
	// ── Assemble's own ──────────────────────────────────────────────────
	//
	// Minified, unlike the cast blobs — `JSON.stringify(obj)` with no indent
	// argument, which is what these two were. Do not "tidy" the OUTPUT to match
	// the others: its whitespace is prompt content, and the legacy engines
	// produced exactly this. The source is one entry per line with a `~` at
	// every line break, so the reader gets the lines and the prompt does not.
	{
		variableId: "core:var/world-lore@1",
		key: "worldLore",
		content: {
			name: "JSON",
			source: recordEntries("worldLore"),
			render: asMinifiedJson,
			explicit: true
		},
		// The trailing space after the colon is a byte that reached every 0.5
		// prompt. It looks like a typo and is not safe to tidy inside a parity
		// constant; change it deliberately, in its own commit, or not at all.
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("World lore: ")
		}
	},
	/**
	 * Lore bound to a cast member, admitted by the budget: one object per
	 * entry — `title`, `castMember` when it is bound to one, `content` — in
	 * rank order, minified like the other lore. The cast member's name is in
	 * the value because a template places this block apart from the cards, so
	 * each entry has to say whose it is.
	 */
	{
		variableId: "core:var/character-lore@1",
		key: "characterLore",
		content: {
			name: "JSON",
			source: anchoredEntries("characterLore"),
			render: asMinifiedJson,
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("Character lore:")
		}
	},
	/**
	 * The docs-search band (2026-09-27): the guide's documentation excerpts,
	 * keyed "Page › Section", each value starting with the page's path.
	 * Minified JSON like the lore it replaced, and no wrapper: the guide's
	 * template writes the framing around it, because the framing is the
	 * instruction ("these are the only docs you have") and belongs with the
	 * `{{else}}` that says none matched.
	 */
	{
		variableId: "core:var/docs-excerpts@1",
		key: "docsExcerpts",
		band: true,
		content: {
			name: "JSON",
			source: recordEntries("docsExcerpts"),
			render: asMinifiedJson,
			explicit: true
		}
	},
	/**
	 * The recalled-lines band (2026-09-27): older transcript lines
	 * entity-search found again, oldest first, one per line —
	 * `Earlier (turn 12) — Mira: …`. The turn is what tells the model these
	 * are not the conversation's latest lines, which is the whole difference
	 * between a recalled line and the transcript. No wrapper: a template that
	 * places `{{{recalledLines}}}` writes its own framing around it.
	 */
	{
		variableId: "core:var/recalled-lines@1",
		key: "recalledLines",
		band: true,
		content: {
			name: "Lines",
			// One line per recalled line, with a line break between them and
			// none after the last. The `{{#unless @last}}` holds the break: it
			// opens at the end of the text, so the break inside it is content.
			// (`{{#unless @first}}` with the break on its own line would render
			// nothing — a tag alone on a line takes that line break with it.)
			source:
				"{{#each recalledLines}}\n" +
				"Earlier (turn {{{turn}}}) — {{{speaker}}}: {{{text}}}{{#unless @last}}\n" +
				"{{/unless}}\n" +
				"{{/each}}",
			render: asRecalledLines,
			explicit: true
		}
	},
	{
		variableId: "core:var/history@1",
		key: "history",
		content: {
			name: "JSON",
			source: historyEntries,
			render: historyJson,
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("Story history:")
		}
	},
	/**
	 * 🚧 *Earlier in the story*: one heading, then per scene its name and
	 * summary, oldest first. An empty list renders nothing, heading included.
	 */
	{
		variableId: "core:var/earlier-scenes@1",
		key: "earlierScenes",
		content: {
			name: "JSON",
			source: earlierSceneEntries("earlierScenes"),
			render: (v: unknown): string => {
				if (!Array.isArray(v) || v.length === 0) return ""
				return JSON.stringify(
					v.map(
						(s: { name: unknown; dateDelta?: unknown; summary: unknown }) => ({
							name: s.name,
							...(s.dateDelta
								? { dateDelta: storyDateDeltaText(s.dateDelta) }
								: {}),
							summary: s.summary
						})
					)
				)
			},
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("Earlier in the story:")
		}
	},
	/**
	 * ⚠ These two were one layout on `core:var/speaker-relationships@1`, whose
	 * source was `optionalSections(…, ['yourRelationships',
	 * 'howOthersRegardYou', 'legendaryFigures'])` under a single
	 * `Your relationships:` heading.
	 *
	 * That is the one place 0.6 deliberately changes 0.5's prompt bytes.
	 * Everything else in this file moved a wrapper without altering it —
	 * `contextTemplateWrappers.test.ts` proves it by rebuilding 0.5's template
	 * from 0.6's — and this block is the recorded exception. The reason is that
	 * what the speaker thinks of Brannoc and what Rell thinks of the speaker
	 * are opposite claims, and one heading over both invited the model to read
	 * them as one list.
	 */
	{
		variableId: "core:var/relationships-perspectives@1",
		key: "relationshipsPerspectives",
		content: {
			// A flat record keyed by the other character's name, so the whole
			// value renders at once — no section guards, because there are no
			// sections any more. Indent 1, which is what the graph has always
			// stringified at and what the other half still uses.
			name: "JSON",
			source: "{{{json relationshipsPerspectives 1}}}",
			render: asGraphJson,
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("Your relationships:")
		}
	},
	{
		variableId: "core:var/relationships-known@1",
		key: "relationshipsKnown",
		content: {
			name: "JSON",
			// Still two optional sections — an install with no legendary
			// figures has no key at all — so this half keeps the guards.
			source: optionalSections("relationshipsKnown", [
				"howOthersRegardYou",
				"legendaryFigures"
			]),
			render: asGraphJson,
			explicit: true
		},
		wrapper: {
			name: "Titled JSON block",
			wrap: jsonBlock("How others regard you:")
		}
	},
	{
		variableId: "core:var/current-date@1",
		key: "currentDate",
		content: {
			// A named year prints the calendar's spelling (`formatDate`); an
			// unnamed one prints the number, then `-MM`, `-DD` and ` HH:MM` for
			// the parts present (the year alone is the bare number; `formatDate`'s
			// `Year N` is for rows). One part per line; the output has no line
			// breaks, so a `~` faces each one. Triple stashes throughout: a
			// calendar's names are free text and the floor never escaped.
			name: "Numeric",
			source:
				"{{#if currentDate.year.name~}}\n" +
				"  {{{formatDate currentDate}}}\n" +
				"{{~else~}}\n" +
				"  {{{currentDate.year.number}}}\n" +
				"  {{~#if currentDate.month}}-{{{pad currentDate.month.number 2}}}{{/if}}\n" +
				"  {{~#if currentDate.day}}-{{{pad currentDate.day.number 2}}}{{/if}}\n" +
				"  {{~#if currentDate.time}} {{{pad currentDate.time.hour 2}}}:{{{pad currentDate.time.minute 2}}}{{/if}}\n" +
				"{{~/if}}",
			render: asCurrentDate,
			// Explicit: this source names the fields it renders, so the parity
			// test has to feed it dates rather than strings. Without the flag
			// it fell through to the string cases and was **vacuous** — the
			// `isSet` guard could be swapped for a bare `{{#if}}`, which drops
			// a zeroth month, and every test stayed green.
			explicit: true
		},
		// Not a heading and a fence, but the same thing in kind: wording the
		// template supplied around a value. A user who wants the date stated
		// differently — or as a bare date — changes it here.
		wrapper: {
			name: "Sentence",
			wrap: (body) => `The current date in the story is ${body}.`
		}
	},
	/**
	 * 🚧 The session's calendar, one line per part present: its months, its
	 * weekdays, its leap rule (with its exceptions, from `leap.furtherLevels`),
	 * its eras. Absent for a free-form book.
	 */
	{
		variableId: "core:var/story-calendar@1",
		key: "storyCalendar",
		content: {
			name: "Parts",
			source: storyCalendarParts,
			render: asStoryCalendarParts,
			explicit: true
		}
	}
]

const definitionByKey = new Map(VARIABLES.map((v) => [v.key, v]))

/**
 * The same definitions, by **what they render** (owner ruling 2026-10-13).
 *
 * A key is a local name; a variable id is what the value is. A plugin node
 * may render `characterLore` as a variable of its own, and a spec may say
 * that Assemble's `characterLore` means one (`renders` on the node), so the
 * absence rule and the floor are looked up by the variable the key resolved
 * to — never by the key string, which would hand core's character-lore rules
 * to a value of some other shape.
 */
const definitionByVariable = new Map(VARIABLES.map((v) => [v.variableId, v]))

/** Every row core seeds, default first within each variable. */
export const SHIPPED_VARIABLE_TEMPLATES: ShippedVariableTemplate[] =
	VARIABLES.flatMap((v) => {
		const content: ShippedVariableTemplate = {
			variableId: v.variableId,
			key: v.key,
			name: v.content.name,
			variant: "content",
			source: v.content.source,
			codeDefault: (value) => v.content.render(value),
			explicit: v.content.explicit ?? false,
			isDefault: !v.wrapper
		}
		if (!v.wrapper) return [content]
		const wrapped: ShippedVariableTemplate = {
			variableId: v.variableId,
			key: v.key,
			name: v.wrapper.name,
			variant: "wrapped",
			source: v.wrapper.wrap(v.content.source),
			codeDefault: (value) => {
				const body = v.content.render(value)
				// Nothing to wrap is nothing at all. Through 0.5 the whole
				// block sat inside `{{#if worldLore}}`, so an absent value
				// produced no heading and no fence; that has to stay true now
				// that the heading has moved inside the value.
				return body === "" ? "" : v.wrapper!.wrap(body)
			},
			explicit: v.content.explicit ?? false,
			isDefault: true
		}
		return [wrapped, content]
	})

/** The row a fresh install selects for a key, and the floor for that key. */
export const shippedByKey = new Map(
	SHIPPED_VARIABLE_TEMPLATES.filter((t) => t.isDefault).map((t) => [t.key, t])
)

/** The row a fresh install selects for a variable, and the floor for it. */
export const shippedByVariable = new Map(
	SHIPPED_VARIABLE_TEMPLATES.filter((t) => t.isDefault).map((t) => [
		t.variableId,
		t
	])
)

/** Whether core ships the hand-written layouts for this variable. */
export const isShippedVariable = (variableId: string | undefined): boolean =>
	variableId !== undefined && definitionByVariable.has(variableId)

/**
 * The keys core ships a layout for that are **declared bands** — exposed by
 * Assemble at the top level like a plugin's, not rendered by name.
 */
export const SHIPPED_BAND_KEYS: ReadonlySet<string> = new Set(
	VARIABLES.filter((v) => v.band).map((v) => v.key)
)

/** Every row core ships for a key, default first. */
export const shippedRowsByKey = new Map<string, ShippedVariableTemplate[]>(
	VARIABLES.map((v) => [
		v.key,
		SHIPPED_VARIABLE_TEMPLATES.filter((t) => t.key === v.key)
	])
)

/**
 * The heading and fence 0.5 wrote around a variable, if it wrote one.
 *
 * Exported so a template written against 0.5 can be reconstructed from a 0.6
 * one — which is what the parity corpus needs to keep comparing the two
 * releases rather than comparing 0.6 against itself.
 */
export const wrapFor = (key: string): Wrap | undefined =>
	definitionByKey.get(key)?.wrapper?.wrap

/**
 * A shipped row's stable identity.
 *
 * Keyed on `variant` rather than `name`. It was the name, which meant renaming
 * a shipped layout minted a *different* key: the seeder found nothing to update,
 * inserted a second row, and left the original orphaned — still in the picker,
 * still selected by anyone who had chosen it, and now diverging from the code
 * that was supposed to define it. A variable has exactly one wrapped row and one
 * bare one, and no rename changes which is which.
 *
 * Migration `0113` re-keyed the rows seeded under the old scheme.
 */
export const seedKeyFor = (t: {
	variableId: string
	variant: VariantKind
}): string => `pipeline-variable-template:${t.variableId}:${t.variant}`

/**
 * What the `variables` slot resolves to, per key, once dereferenced.
 *
 * `engine` is required and non-null. It used to be `string | null | undefined`,
 * which read as "core's default if absent" — and since `renderVariable` passes
 * it straight to `renderTemplate`, that absence was a layout being rendered in
 * whatever core ships rather than in what it was written in. The row's column
 * is NOT NULL now, so every path that builds one of these has a real engine to
 * hand; requiring it here is what makes a path that *doesn't* fail to compile
 * rather than fail silently at render time.
 *
 * `variableId` is **what the key renders** (owner ruling 2026-10-13): the
 * variable the slot declares for the key, or the one the spec's `renders`
 * names for it. The pipeline layer always sets it (`applyPipelineLayer`), even
 * when no row resolved, so the render can take the floor and the absence rule
 * from the right variable. Absent only where a caller builds layouts by hand —
 * a test, a fixture — and then the key is read as core's variable of that
 * name, which is what it has always meant.
 */
export type ResolvedLayouts = Record<
	string,
	| {
			variableId?: string
			engine: string
			source?: string
			/** The row's display name, for the receipt. Absent with no row. */
			name?: string
			/** Whose row it is, for the receipt (`LayoutOrigin`). */
			origin?: LayoutOrigin
			/** Why this layout (or the floor) is the one — for the receipt. */
			reason?: LayoutReason
			/**
			 * 🚧 The layouts a context template at this step names by reference
			 * (`layout <key> "<reference>"`), resolved ahead of the render by
			 * `world.ts` — by reference, within this variable. Absent when no
			 * template at the step names one.
			 */
			references?: Record<string, ReferencedLayout>
	  }
	| undefined
>

/** One layout a template names by reference, as the render needs it. */
export interface ReferencedLayout {
	engine: string
	source: string
	name: string
	origin: LayoutOrigin
}

/**
 * Whose layout row rendered a key: one Serene Pub ships, one a package ships
 * (for its own variable or, ★4, for someone else's), or one somebody on this
 * instance wrote.
 */
export type LayoutOrigin = "shipped" | "package" | "own"

/**
 * 🚧 Why a value was written out with the layout it used (PLAN
 * variable-layouts 2026-11-10, Render item 5), for the run inspector:
 *
 *  · `leftover` — ⏳ a per-step pick the 0.6 upgrade kept (leftover pick);
 *  · `preset` — the session's preset's variable layout;
 *  · `pub` — the pub's layout;
 *  · `template` — the context template named it (`layout key "ref"`);
 *  · `authored` — the layout the pipeline's author named for this step;
 *  · `default` — the variable's own default row, when it is not the automatic one;
 *  · `automatic` — that default row is the variable's automatic object layout;
 *  · `no-layout` — no row at all: the variable's in-code default wrote it.
 *
 * Words are the client's; this is the fact.
 */
export type LayoutReason =
	| "leftover"
	| "preset"
	| "pub"
	| "template"
	| "authored"
	| "default"
	| "automatic"
	| "no-layout"

/**
 * What one key rendered through, as the receipt says it (owner ruling
 * 2026-10-13, P5): the variable the key meant, and the row — or `null` when
 * no row's source arrived and the variable's floor rendered it.
 */
export interface LayoutUse {
	key: string
	variableId: string | null
	layout: string | null
	origin: LayoutOrigin | null
	/** Why that layout: what the inspector says beside it. Null for a hand-built set. */
	reason: LayoutReason | null
	/**
	 * 🚧 Set on a call's line when the template named a layout reference that
	 * no row answers at run time: `layout` and `reason` are then the layout the
	 * variable was in fact written out with (its in-use one), and this is the
	 * reference that was asked for. Absent otherwise.
	 */
	missingReference?: string
}

/** The receipt line for one key. */
export function layoutUseOf(
	layouts: ResolvedLayouts | undefined,
	key: string
): LayoutUse {
	const chosen = layouts?.[key]
	const row = chosen?.source ? chosen : undefined
	return {
		key,
		variableId: variableOfKey(layouts, key) ?? null,
		// A row with no name is still a row, never the floor.
		layout: row ? (row.name ?? "unnamed layout") : null,
		origin: row ? (row.origin ?? null) : null,
		reason: chosen?.reason ?? null
	}
}

/**
 * The variable a key renders as, in this render: the one the slot resolved,
 * else core's variable of that key, else nothing known.
 */
export const variableOfKey = (
	layouts: ResolvedLayouts | undefined,
	key: string
): string | undefined =>
	layouts?.[key]?.variableId ?? definitionByKey.get(key)?.variableId

/**
 * A laid-out value, marked safe for core's Handlebars engine (★6, 2026-11-10):
 * a layout is the author's own markup, fences and quotes included, so `{{x}}`
 * must print what `{{{x}}}` does. A non-empty string becomes a
 * `Handlebars.SafeString`; **an empty string stays `""`**, so `{{#if x}}` is
 * still false (an empty SafeString object would be truthy); anything else is
 * returned as it came. Apply it to a laid-out key's value only, and only for a
 * template core's Handlebars engine renders — Liquid never escapes, and a
 * plugin engine receives plain strings.
 */
export const laidOutForHandlebars = (value: unknown): unknown =>
	typeof value === "string" && value !== ""
		? new Handlebars.SafeString(value)
		: value

export class VariableLayoutError extends Error {}

/**
 * The name a layout reads its value under: the key, when the variable's scope
 * has it — every core variable, and every declaration the SDK accepts — else
 * the variable's one root. A layout is written against the variable's scope
 * (that is what its lint and its automatic `{{{json <root>}}}` source use), so
 * a single-root variable bound under some other key still finds its value.
 */
function scopeRootFor(variableId: string | undefined, key: string): string {
	if (!variableId) return key
	const scope = getVariable(variableId)?.scope
	if (!scope || Object.prototype.hasOwnProperty.call(scope, key)) return key
	// The value root is the one the variable declares (`rootOf` in
	// `variableLayoutsView.ts`).
	return Object.keys(scope)[0] ?? key
}

const A_KIND: Record<string, string> = {
	string: "a string",
	number: "a number",
	boolean: "a boolean",
	list: "a list",
	object: "an object",
	record: "an object"
}

/** The root's typed declaration, when it has one (not `'any'`, not a name list). */
function declaredRootField(variableId: string, key: string): VarField | undefined {
	const decl = getVariable(variableId)
	if (!decl) return undefined
	const root = decl.scope[scopeRootFor(variableId, key)]
	return root && typeof root === "object" && !Array.isArray(root)
		? (root as VarField)
		: undefined
}

/** What the value is, in words, when its kind does not fit `type`; else undefined. */
function kindMismatch(type: string, value: unknown): string | undefined {
	const isList = Array.isArray(value)
	const isObject = !isList && typeof value === "object"
	const fits =
		type === "list"
			? isList
			: type === "object" || type === "record"
				? isObject
				: typeof value === type
	if (fits) return undefined
	return isList
		? "a list"
		: isObject
			? "an object"
			: (A_KIND[typeof value] ?? `a ${typeof value}`)
}

/**
 * Render one variable through whichever layout resolved for it.
 *
 * **The code default is the floor.** No layout, an empty source, or a key
 * nothing shipped — all of them fall through to the in-code expression, which
 * still emits today's bytes. That is what makes a failed seed, a dangling
 * reference, or a disabled plugin cost a customization rather than a prompt.
 *
 * A layout that *is* selected and *does* throw is a different case, and it
 * refuses rather than degrading. Falling back silently there would leave
 * someone staring at default output while the panel shows their template
 * selected, with nothing anywhere saying the two disagree — the exact failure
 * this whole layer exists to prevent. The message names the variable, because
 * the raw engine error does not.
 */
export async function renderVariable(
	layouts: ResolvedLayouts | undefined,
	key: string,
	value: unknown,
	/**
	 * The run this layout is being rendered inside, when there is one. A layout
	 * can name a plugin's engine, so this render can be a sandboxed hook call —
	 * and cancelling the run only reaches it if it arrived with the run's id.
	 * Absent from a preview, which is a render no run owns (`RenderRun`).
	 */
	run?: RenderRun,
	/**
	 * Told, in one line, when the value's kind is not the kind its variable
	 * declares for its root: the variable then prints its floor (its plain
	 * default rendering, heading included) instead of its layout, or nothing
	 * when the floor cannot render the value either. The line says which.
	 */
	report?: (line: string) => void
): Promise<string> {
	// What the key IS in this render — the slot's variable, or the spec's
	// `renders` for it — never the key string's core meaning. A plugin
	// variable under a core key gets its own floor and no core absence rule.
	const variableId = variableOfKey(layouts, key)
	const def = variableId ? definitionByVariable.get(variableId) : undefined

	const shipped = variableId ? shippedByVariable.get(variableId) : undefined
	// A key core ships nothing for is a plugin's band or a variable with an
	// automatic layout (`objectVariableLayouts.ts`). An object there floors to
	// that automatic layout's own output — minified JSON — and never to
	// `String(value)`, which is `[object Object]` in someone's prompt.
	const floor = () =>
		shipped
			? shipped.codeDefault(value)
			: value !== null && typeof value === "object"
				? asMinifiedJson(value)
				: asWritten(value)

	// Scope guard, before the absence rule and before any layout: a value whose
	// kind is not its root's declared kind would make a layout throw or print
	// nonsense. The variable falls back to its floor, which reads the declared
	// shape and may still render it, heading included; a floor that throws or
	// comes back empty prints nothing. The cause is reported either way. The
	// ROOT KIND only: a full shape check would refuse rows with extra fields,
	// which open rows carry. An `'any'` or name-list root is never guarded.
	if (variableId && value != null) {
		const declared = declaredRootField(variableId, key)
		const got = declared ? kindMismatch(declared.type, value) : undefined
		if (got) {
			let text = ""
			try {
				text = floor()
			} catch {
				text = ""
			}
			const instead =
				text === ""
					? "nothing was printed, because its plain default could not render it either"
					: "it was rendered with its plain default instead of its layout"
			report?.(
				`layout: '${key}' (${variableId}) was handed ${got} where its variable declares ${A_KIND[declared!.type]}, so ${instead}. The step that produced it should hand down the declared shape.`
			)
			return text
		}
	}

	// Absence, decided in code and before any layout runs. Through 0.5 the
	// heading and fence sat inside the context template's `{{#if}}`, so a
	// variable with nothing in it produced nothing; now that the wrapper lives
	// in the layout, that guard has to live somewhere the layout cannot lose.
	// Not an `{{#if}}` inside the source, for two reasons: Handlebars calls an
	// empty array empty, so an empty cast would stop rendering the `[]` it has
	// always rendered — and a user editing their own layout could delete the
	// guard and get a heading above nothing without ever meaning to.
	if (def && def.content.render(value) === "") return ""
	// A variable core ships nothing for has no hand-written absence rule, and
	// gets the one the docs promise for every value: nothing in it renders
	// nothing, heading included — so a plugin's titled layout never writes its
	// heading above an absent band.
	if (!def && value == null) return ""

	const chosen = layouts?.[key]
	if (!chosen?.source) return floor()

	try {
		return await renderTemplate(chosen.engine, {
			template: chosen.source,
			variables: { [scopeRootFor(variableId, key)]: value },
			runId: run?.runId,
			user: run?.user
		})
	} catch (err: any) {
		throw new VariableLayoutError(
			`the layout selected for '${key}' could not be rendered: ` +
				`${err?.message ?? err}. Fix it on its variable's page in Admin › Variable layouts, ` +
				`which also says who chose it.`
		)
	}
}


// ── 🚧 explicit layout references (PLAN variable-layouts 2026-11-10, Render item 6) ──

const HANDLEBARS_ID = "[^\\s!\"#%&'()*+,./;<=>@\\[\\\\\\]^`{|}~]+"
/** `{{layout k "r"}}`, `{{{layout k "r"}}}`, `(layout k "r")` — the helper's name, a key, a quoted reference. */
const HANDLEBARS_CALL = new RegExp(
	`(\\{\\{\\{?~?\\s*|\\(\\s*)${VARIABLE_LAYOUT_HELPER}(\\s+)(${HANDLEBARS_ID})(\\s+)(["'])([^"']*)\\5`,
	"g"
)
/** `k | layout: "r"` — a bare variable whose first filter is `layout`. */
const LIQUID_CALL = new RegExp(
	`(?<![\\w.\\]$-])([A-Za-z_][\\w-]*)(\\s*\\|\\s*${VARIABLE_LAYOUT_HELPER}\\s*:\\s*)(["'])([^"']*)\\3`,
	"g"
)

/**
 * The layout a reference names **within one variable**, as the render needs it
 * — by variable, never by key (a layout is the same row wherever the variable
 * renders). Undefined when no row answers: the reference is unknown, withdrawn,
 * or its row was written for another variable. The world (`world.ts`) and the
 * template preview share its rule, `referencedLayoutFrom`, and the lookups under it.
 */
export async function referencedLayoutOf(
	db: Db,
	variableId: string,
	reference: string
): Promise<ReferencedLayout | undefined> {
	const { layoutByReference, resolveVariableTemplate } = await import(
		"$lib/server/pipelines/entities/variableTemplates"
	)
	const id = await layoutByReference(db, variableId, reference)
	if (id == null) return undefined
	return referencedLayoutFrom(await resolveVariableTemplate(db, id), variableId)
}

/**
 * `referencedLayoutOf` over the layout already resolved from the row the
 * reference named (`layoutOfRow`; null or undefined when none): undefined
 * unless it was written for this variable.
 */
export function referencedLayoutFrom(
	layout:
		| { variableId: string; engine: string; source: string; name: string; origin: ReferencedLayout["origin"] }
		| null
		| undefined,
	variableId: string
): ReferencedLayout | undefined {
	if (!layout || layout.variableId !== variableId) return undefined
	return {
		engine: layout.engine,
		source: layout.source,
		name: layout.name,
		origin: layout.origin
	}
}

/**
 * The layouts a draft template names, as a preview's `ResolvedLayouts`: for
 * each key a `layout <key> "<reference>"` call reads, an entry for core's
 * variable of that key carrying the references that resolve
 * (`referencedLayoutOf`). Core's Handlebars and Liquid only; anything else, or
 * a draft with no call, names none. A key core has no variable for is left out
 * (the preview then refuses the call in words, as a run would).
 */
export async function draftReferenceLayouts(
	db: Db,
	engine: string,
	source: string
): Promise<ResolvedLayouts> {
	const out: ResolvedLayouts = {}
	if (
		(engine !== CORE_HANDLEBARS_ENGINE && engine !== CORE_LIQUID_ENGINE) ||
		!source.includes(VARIABLE_LAYOUT_HELPER)
	)
		return out
	for (const { key, reference } of variableLayoutCalls(
		engine,
		source,
		CONTEXT_TEMPLATE_CHECK
	)) {
		const variableId = variableOfKey(undefined, key)
		if (!variableId) continue
		const found = await referencedLayoutOf(db, variableId, reference)
		const entry = out[key] ?? { variableId, engine: CORE_HANDLEBARS_ENGINE, references: {} }
		if (found) entry.references![reference] = found
		out[key] = entry
	}
	return out
}

/**
 * The context field the builder (`buildTemplateContext`) puts its keys' named
 * layouts under, for Assemble to read and strip. Plain JSON (strings and
 * numbers only): the builder's output crosses a port and is recorded in the
 * run, so it cannot carry the NUL-keyed map the render context does.
 */
export const NAMED_LAYOUTS_FIELD = "namedLayouts"

/**
 * What a step that lays a key out ahead of Assemble hands on for templates that
 * name a layout for it: per key, the receipt line of the layout in use, and per
 * reference the text it wrote and the receipt line for that call. A key appears
 * only when some template of the spec names a layout for it.
 */
export type NamedLayouts = Record<
	string,
	{
		inUse: LayoutUse
		references: Record<string, { text: string; use: LayoutUse }>
	}
>

export interface ExplicitLayoutPrepass {
	/** The template to render: each call's key rewritten to its name as a string literal. */
	template: string
	/** The text each call renders to, by `layoutRenderKey`; absent when the template names no layout. */
	renders?: Record<string, string>
	/** One receipt line per distinct call, in source order. */
	uses: LayoutUse[]
}

/**
 * Rewrite every `layout` call of a template so its first argument is the
 * key's name as a string (`layout "characters" "core/json@1"`), and say which
 * calls there are. Core's Handlebars and Liquid only; any other engine, and a
 * template with no call, come back as they were.
 *
 * Every call the SDK's parser lists must have been rewritten at least once,
 * else this throws naming it — never a silent miss that would print the call
 * raw. A call the parser does not list (written wrongly; the template check
 * refuses it) is left as written, and the helper then refuses it at render.
 */
export function rewriteLayoutCalls(
	engine: string,
	template: string
): { template: string; calls: { key: string; reference: string }[] } {
	const none = { template, calls: [] as { key: string; reference: string }[] }
	if (
		(engine !== CORE_HANDLEBARS_ENGINE && engine !== CORE_LIQUID_ENGINE) ||
		!template.includes(VARIABLE_LAYOUT_HELPER)
	)
		return none
	const listed = variableLayoutCalls(engine, template, CONTEXT_TEMPLATE_CHECK)
	if (!listed.length) return none
	const wanted = new Set(listed.map((c) => layoutRenderKey(c.key, c.reference)))
	const done = new Set<string>()
	const note = (key: string, reference: string): boolean => {
		const at = layoutRenderKey(key, reference)
		if (!wanted.has(at)) return false
		done.add(at)
		return true
	}
	const rewritten =
		engine === CORE_HANDLEBARS_ENGINE
			? template.replace(
					HANDLEBARS_CALL,
					(m, open, gap1, key, gap2, quote, reference) =>
						note(key, reference)
							? `${open}${VARIABLE_LAYOUT_HELPER}${gap1}"${key}"${gap2}${quote}${reference}${quote}`
							: m
				)
			: template.replace(LIQUID_CALL, (m, key, mid, quote, reference) =>
					note(key, reference)
						? `"${key}"${mid}${quote}${reference}${quote}`
						: m
				)
	for (const c of listed)
		if (!done.has(layoutRenderKey(c.key, c.reference)))
			throw new VariableLayoutError(
				`the template's \`${VARIABLE_LAYOUT_HELPER} ${c.key} "${c.reference}"\` could not be read ` +
					`to be written out ahead of the render. Write it as ` +
					(engine === CORE_HANDLEBARS_ENGINE
						? `\`{{{${VARIABLE_LAYOUT_HELPER} ${c.key} "${c.reference}"}}}\``
						: `\`{{ ${c.key} | ${VARIABLE_LAYOUT_HELPER}: "${c.reference}" }}\``) +
					`, with the variable's name unbracketed and the reference in plain quotes.`
			)
	return {
		template: rewritten,
		calls: listed.filter(
			(c, i) =>
				listed.findIndex(
					(d) => d.key === c.key && d.reference === c.reference
				) === i
		)
	}
}

/**
 * The render pre-pass: write out, ahead of the template, every layout it names
 * by reference — each through `renderVariable`, one after the other (so a
 * plugin's engine and a cancelled run behave as they do for the ordinary
 * values), and hand back the rewritten template with the texts.
 *
 * **An unknown reference at run time never throws.** The variable's in-use
 * layout renders (`inUse`, the ordinary laid-out text), and the receipt line
 * for that call carries `missingReference` beside the layout actually used.
 * A key this step does not lay out is a different fault (the check refuses
 * it) and throws, naming the call.
 */
export async function prepareExplicitLayouts(input: {
	engine: string
	template: string
	layouts: ResolvedLayouts | undefined
	/** The raw value the step holds for a key, before any layout. */
	valueOf: (key: string) => unknown
	/**
	 * The text the key renders to through its in-use layout. Also answers for a
	 * key laid out upstream (the context builder's), which `layouts` does not
	 * hold: a string says the key is known, `undefined` that it is not.
	 */
	inUse: (key: string) => string | undefined
	/**
	 * What a step upstream wrote out for the keys it lays out (`NamedLayouts`).
	 * An entry of Assemble's own `layouts` wins over one here.
	 */
	upstream?: NamedLayouts
	run?: RenderRun
}): Promise<ExplicitLayoutPrepass> {
	const { template, calls } = rewriteLayoutCalls(input.engine, input.template)
	if (!calls.length) return { template, uses: [] }
	const renders: Record<string, string> = {}
	const uses: LayoutUse[] = []
	for (const { key, reference } of calls) {
		const chosen = input.layouts?.[key]
		if (!chosen && (input.upstream?.[key] || input.inUse(key) !== undefined)) {
			const named = input.upstream?.[key]
			const written = named?.references[reference]
			if (written) {
				renders[layoutRenderKey(key, reference)] = written.text
				uses.push(written.use)
			} else {
				renders[layoutRenderKey(key, reference)] = input.inUse(key) ?? ""
				uses.push({
					...(named?.inUse ?? {
						key,
						variableId: variableOfKey(undefined, key) ?? null,
						layout: null,
						origin: null,
						reason: null
					}),
					missingReference: reference
				})
			}
			continue
		}
		if (!chosen)
			throw new VariableLayoutError(
				`the template's \`${VARIABLE_LAYOUT_HELPER} ${key} "${reference}"\` names '${key}', ` +
					`which this step does not write out with a layout.`
			)
		const variableId = variableOfKey(input.layouts, key)
		const row = chosen.references?.[reference]
		if (!row) {
			renders[layoutRenderKey(key, reference)] = input.inUse(key) ?? ""
			uses.push({ ...layoutUseOf(input.layouts, key), missingReference: reference })
			continue
		}
		try {
			renders[layoutRenderKey(key, reference)] = await renderVariable(
				{
					[key]: {
						variableId,
						engine: row.engine,
						source: row.source,
						name: row.name,
						origin: row.origin,
						reason: "template"
					}
				},
				key,
				input.valueOf(key),
				input.run
			)
		} catch (err: any) {
			throw new VariableLayoutError(
				`the layout "${reference}" the template names for '${key}' could not be rendered: ` +
					`${err?.message ?? err}`
			)
		}
		uses.push({
			key,
			variableId: variableId ?? null,
			layout: row.name,
			origin: row.origin,
			reason: "template"
		})
	}
	return { template, renders, uses }
}

/** The render context with the pre-pass's texts in it, when there are any. */
export const withExplicitLayouts = <T extends Record<string, unknown>>(
	scope: T,
	renders: Record<string, string> | undefined
): T =>
	renders ? { ...scope, [LAYOUT_RENDERS_CONTEXT_KEY]: renders } : scope
