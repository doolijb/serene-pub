/**
 * What Admin › Presets says about session presets, pure so it is tested
 * (`presetsAdmin.test.ts`): a preset's status word and what deleting presets
 * takes. Built-in presets are kept (they ship with Serene Pub or an extension
 * and updates replace them — duplicate one to change it). Deleting never
 * stops a session: sessions started from a preset keep running and simply
 * reference nothing.
 */
import { isVisible, type FieldDecl } from "@serene-pub/sdk"
import { deletionFor, type AdminDeletion } from "$lib/client/components/admin/changelist"

type Preset = Pick<
	Sockets.SessionAdmin.PresetRow,
	"id" | "name" | "genreId" | "enabled" | "isDefault" | "isImmutable" | "staleBindings" | "danglingVariableLayouts"
>

export const PRESET_NOUN = { singular: "preset", plural: "presets" }

/** Stale first: the row that needs an administrator. */
export const PRESET_STATUS_ORDER = ["stale", "layouts", "hidden", "available"] as const
export type PresetStatus = (typeof PRESET_STATUS_ORDER)[number]

export function presetStatus(p: Preset): PresetStatus {
	if (p.staleBindings?.length) return "stale"
	if (p.danglingVariableLayouts?.length) return "layouts"
	return p.enabled ? "available" : "hidden"
}

export function presetStatusWord(s: string): string {
	return (
		{
			stale: "Binding unavailable",
			layouts: "Variable layout missing",
			hidden: "Hidden from users",
			available: "Available"
		} as Record<string, string>
	)[s] ?? s
}

type SettingRow = Pick<Sockets.SessionAdmin.PresetEditor.Setting, "key" | "declared" | "genre" | "showIf">

/**
 * The settings rows to draw: a row with a `showIf` only while the values as
 * drawn meet it — each setting's value being this preset's draft, else the
 * genre's, else the declared default. The rule is the SDK's `isVisible`.
 * A hidden row keeps whatever the draft holds.
 */
export function visibleSettingRows<S extends SettingRow>(rows: readonly S[], draftValue: (key: string) => { value: unknown } | null): S[] {
	const values: Record<string, unknown> = {}
	for (const r of rows) values[r.key] = (draftValue(r.key) ?? r.genre)?.value ?? r.declared
	return rows.filter((r) => !r.showIf || isVisible({ showIf: r.showIf } as FieldDecl, values))
}

export function presetDeletion(
	rows: readonly Preset[],
	genreName: (id: string) => string
): AdminDeletion {
	return deletionFor(rows, {
		noun: PRESET_NOUN,
		label: (p) => p.name,
		protect: (p) =>
			p.isImmutable ? "built-in presets are replaced by updates (duplicate one to change it)" : null,
		related: (p) =>
			p.isDefault
				? [{ label: "No longer the default for", items: [genreName(p.genreId)] }]
				: [],
		consequence: () =>
			"Sessions started from them keep running; they simply reference no preset"
	})
}
