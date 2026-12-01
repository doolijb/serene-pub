import { AUTHORED_OWNER_LABEL } from "$lib/shared/widgets/authoredOwner"

/**
 * The owner slug grammar: lowercase words and digits joined by single dots or
 * hyphens. The namespace every id an administrator makes in the app starts
 * with.
 */
export const OWNER_SLUG = /^[a-z0-9]+([.-][a-z0-9]+)*$/

/**
 * The sentence saying why `owner` is not a usable owner slug, or null. The one
 * validator for the pub's owner slug: the server and every form call it. It
 * judges the string alone; whether an installed plugin already uses the name
 * is the server's to say (`ownerSlugRefusal`).
 */
export function ownerSlugProblem(owner: string): string | null {
	const o = String(owner ?? "").trim()
	if (!o) return "An owner slug is needed — every id you make lives under it."
	if (o === "core")
		return "'core' is Serene Pub's own name — choose an owner slug of your own."
	if (!OWNER_SLUG.test(o))
		return "The owner slug takes lowercase letters and digits, joined by single dots or hyphens."
	if (o === AUTHORED_OWNER_LABEL || o.startsWith(`${AUTHORED_OWNER_LABEL}.`))
		return `'${AUTHORED_OWNER_LABEL}' is reserved for authored components — choose another owner slug.`
	return null
}

const OWNER_SLUG_SENTENCES: readonly RegExp[] = [
	/^An owner slug is needed — /,
	/^'[^']*' is Serene Pub's own name — choose an owner slug of your own\.$/,
	/^The owner slug takes lowercase letters and digits, joined by single dots or hyphens\.$/,
	/^'[^']*' is reserved for authored components — choose another owner slug\./,
	/^'[^']*' is an installed plugin's name — .* made here needs an owner slug no plugin uses\.$/,
	/^This pub's owner slug is '[^']*': everything made here is named under it\./
]

/**
 * Whether a refusal sentence is about the owner slug: one of the four
 * `ownerSlugProblem` sentences, or the server's plugin-name and stored-slug
 * refusals. The one rule a form uses to route a server refusal to its owner
 * field.
 */
export function isOwnerSlugSentence(text: string): boolean {
	const t = String(text ?? "")
	return OWNER_SLUG_SENTENCES.some((re) => re.test(t))
}
