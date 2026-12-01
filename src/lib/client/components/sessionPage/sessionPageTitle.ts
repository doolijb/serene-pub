/** The session page's `<title>`: "<page> — Serene Pub". */
export function sessionPageTitle(
	notFound: boolean,
	session: { name?: string | null } | null | undefined
): string {
	if (notFound) return "Session not found — Serene Pub"
	if (!session) return "Session — Serene Pub"
	const name = (session.name ?? "").trim()
	return `${name || "Untitled session"} — Serene Pub`
}
