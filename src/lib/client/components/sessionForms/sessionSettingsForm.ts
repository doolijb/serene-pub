/**
 * 🚧 The plain half of the session's derived settings form (PLAN-layering
 * A9, A10, R1, R36, R37; lane 7, 2026-10-21): what a field's value reads as,
 * where it came from in words, and what a routine's status line says. The
 * components draw; this decides the words, so a test can read them without
 * mounting anything.
 *
 * Copy (STYLE-GUIDE §10): a member never reads "registration", "cadence" or
 * "cron" here. The layer words name what a person picked — _the preset_,
 * _the genre's defaults_ — and only an administrator is shown where a value
 * came from at all.
 */
import { isVisible, type FieldDecl } from "@serene-pub/sdk"

type Field = Sockets.Sessions.SettingsForm.Field
type Routine = Sockets.Sessions.SettingsForm.Routine
type RoutineStatus = Sockets.Sessions.Routines.Routine

/** What a value reads as — its member's label, On/Off, the number, the list. */
export function valueText(field: Pick<Field, "control" | "members">, value: unknown): string {
	if (value === null || value === undefined || value === "") return "Not set"
	switch (field.control) {
		case "boolean":
			return value === true ? "On" : "Off"
		case "enum":
			return field.members?.find((m) => m.key === value)?.label ?? String(value)
		case "list": {
			const items = Array.isArray(value) ? value.map(String) : []
			if (!items.length) return "None"
			return items.map((k) => field.members?.find((m) => m.key === k)?.label ?? k).join(", ")
		}
		case "json":
			try {
				return JSON.stringify(value)
			} catch {
				return String(value)
			}
		default:
			return String(value)
	}
}

/**
 * Where the value came from, for an administrator (§6.17's provenance line):
 * _Set for this session_, _From the preset_, _From the genre's defaults_,
 * else the pipeline's or genre's own default. Null when there is nothing
 * worth saying.
 */
export function sourceWords(source: Field["source"]): string | null {
	switch (source) {
		case "session":
			return "Set for this session"
		case "preset":
			return "From the preset"
		case "genre":
			return "From the genre's defaults"
		case "author":
			return "The pipeline's default"
		case "declaration":
			return null
	}
	return null
}

/** A routine's mode field — the one control everybody with the settings has (R37). */
export const modeFieldOf = (r: Routine): Field | undefined =>
	r.fields.find((f) => f.address.kind === "routine" && f.address.field === "mode")

/**
 * 🚧 A routine's **When it runs** choice — after each turn or after each
 * round (R52): the one cadence choice an owner makes, on a routine its preset
 * runs on one of the two (Story's reckoning). Absent for every other routine.
 */
export const cadenceChoiceFieldOf = (r: Routine): Field | undefined =>
	r.fields.find((f) => f.address.kind === "routine" && f.address.field === "cadence")

/** A routine's other fields — its cadence's options, Allow stacking, the cron caps: an administrator's (R36). */
export const adminFieldsOf = (r: Routine): Field[] =>
	r.fields.filter((f) => !(f.address.kind === "routine" && (f.address.field === "mode" || f.address.field === "cadence")))

type Group = Sockets.Sessions.SettingsForm.Group
type RoutineGroup = Sockets.Sessions.SettingsForm.RoutineGroup

/** One thing the Routines card draws: a routine on its own, or a declared routine group holding its routines. */
export type RoutineItem =
	| { kind: "routine"; routine: Routine }
	| { kind: "group"; group: RoutineGroup; routines: Routine[] }

/**
 * The Routines card's rows in the routines' order. A routine whose `group`
 * names a declared routine group stands for that group at its first routine,
 * the group holding all its routines in list order; a routine whose `group`
 * names none (every routine of it is Off) is a row of its own.
 */
export function routineItemsOf(group: Pick<Group, "routines" | "routineGroups">): RoutineItem[] {
	const declared = group.routineGroups ?? []
	const items: RoutineItem[] = []
	const emitted = new Set<string>()
	for (const routine of group.routines ?? []) {
		const owner = routine.group ? declared.find((d) => d.key === routine.group) : undefined
		if (!owner) {
			items.push({ kind: "routine", routine })
			continue
		}
		if (emitted.has(owner.key)) continue
		emitted.add(owner.key)
		items.push({ kind: "group", group: owner, routines: (group.routines ?? []).filter((r) => r.group === owner.key) })
	}
	return items
}

/** A routine group's **When it runs** choice (after each turn ⇄ after each round): the owner's. */
export const groupCadenceChoiceFieldOf = (g: Pick<RoutineGroup, "fields">): Field | undefined =>
	g.fields.find((f) => f.address.kind === "routineGroup" && f.address.field === "cadence")

/** A routine group's other fields — its cadence's options, Allow stacking, the run limit, Run its routines: an administrator's. */
export const groupAdminFieldsOf = (g: Pick<RoutineGroup, "fields">): Field[] =>
	g.fields.filter((f) => !(f.address.kind === "routineGroup" && f.address.field === "cadence"))

/** The Routines card's **Keep running while nobody is playing** switch and its minutes, each absent when not sent. */
export function keepRunningFieldsOf(group: Pick<Group, "fields">): { on?: Field; minutes?: Field } {
	const pick = (name: "on" | "minutes") => group.fields.find((f) => f.address.kind === "idleRun" && f.address.field === name)
	const on = pick("on")
	const minutes = pick("minutes")
	return { ...(on ? { on } : {}), ...(minutes ? { minutes } : {}) }
}

/**
 * What a routine is doing now, in one line — paused and why (R11, R21),
 * what it needs, waiting or running — or null when it is simply there.
 */
export function routineStatusLine(status: RoutineStatus | undefined): string | null {
	if (!status) return null
	if (status.needs) return status.needs
	if (status.paused) return status.paused
	if (status.running) return "Running now"
	if (status.waiting > 0) return status.waiting === 1 ? "Waiting to run" : `${status.waiting} runs waiting`
	return null
}

/** The modes, in the order the track draws them, each with what it means. */
export const ROUTINE_MODES: ReadonlyArray<{ key: "off" | "review" | "full"; label: string; hint: string }> = [
	{ key: "off", label: "Off", hint: "Does not run." },
	{ key: "review", label: "Review", hint: "Runs, and holds what it would change for you to accept." },
	{ key: "full", label: "Full", hint: "Runs, and applies what it changes." }
]

/** Fields folded under Advanced, and the rest. */
export function splitAdvanced(fields: readonly Field[]): { front: Field[]; advanced: Field[] } {
	return {
		front: fields.filter((f) => !f.advanced),
		advanced: fields.filter((f) => f.advanced)
	}
}

/**
 * The genre's front fields under the names they declare: the fields with no
 * `group` first, then each group in order of first appearance, its fields in
 * their own order. Every declared group gets its heading, a group of one
 * setting included (owner TC5, 2026-11-19). Pass only the fields to be drawn,
 * so a group whose fields are all hidden is not here.
 */
export function groupedFields(fields: readonly Field[]): { ungrouped: Field[]; groups: { name: string; fields: Field[] }[] } {
	const ungrouped: Field[] = []
	const groups: { name: string; fields: Field[] }[] = []
	for (const f of fields) {
		if (!f.group) {
			ungrouped.push(f)
			continue
		}
		const existing = groups.find((g) => g.name === f.group)
		if (existing) existing.fields.push(f)
		else groups.push({ name: f.group, fields: [f] })
	}
	return { ungrouped, groups }
}

/** A stable DOM id for a field (its address id is JSON). */
export const fieldDomId = (field: Pick<Field, "id">, prefix = "setting"): string =>
	`${prefix}-${field.id.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`

/**
 * A pipeline field that picks a prompt (an enum on the prompts slot). The
 * server builds a pipeline field only from the `params`, `settings` and
 * prompts slots, so an enum on any other slot is the prompt row: that is the
 * one the owner may read the wording of (owner ruling D58, 2026-11-16).
 */
export function isPromptRow(field: Pick<Field, "address" | "control">): boolean {
	return (
		field.address.kind === "pipeline" &&
		field.control === "enum" &&
		field.address.slot !== "params" &&
		field.address.slot !== "settings"
	)
}

/** A declared field name in words: `postHistoryInstructions` reads as `Post History Instructions` (the settings panel says it the same way). */
export function humanizeFieldName(key: string): string {
	return key
		.replace(/([a-z0-9])([A-Z])/g, "$1 $2")
		.replace(/[_-]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.split(" ")
		.map((w) => w.charAt(0).toUpperCase() + w.slice(1))
		.join(" ")
}

/** The field as drawn: a value the person just chose stands in for the stored one until its write settles. */
export function withPending<F extends Pick<Field, "id" | "value">>(field: F, pending: ReadonlyMap<string, unknown>): F {
	return pending.has(field.id) ? { ...field, value: pending.get(field.id) } : field
}

/**
 * The fields to draw: each with its pending value in place, and a genre
 * field left out while the values as drawn fail its `showIf` — so a row that
 * depends on a switch follows the switch at once, in both directions. The
 * declaration decides when the client has one; without it the server's mark
 * (`showIfUnmet`) stands. A row the server left out of the form is not here
 * to show.
 */
export function drawnFields(
	fields: readonly Field[],
	pending: ReadonlyMap<string, unknown>,
	decls: Record<string, unknown>
): Field[] {
	const drawn = fields.map((f) => withPending(f, pending))
	const values: Record<string, unknown> = {}
	for (const f of drawn) if (f.address.kind === "genre") values[f.address.key] = f.value
	return drawn.filter((f) => {
		if (f.address.kind !== "genre") return true
		const decl = decls[f.address.key] as FieldDecl | undefined
		return decl ? isVisible(decl, values) : !f.showIfUnmet
	})
}

/** Whether this request is the latest one made for its field: only that reply settles the field. */
export const isLatestWrite = (latest: ReadonlyMap<string, string>, fieldId: string, requestId: string): boolean =>
	latest.get(fieldId) === requestId
