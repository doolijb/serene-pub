/**
 * The shell's open views as a reload restores them. Below desktop width an
 * active view is a full-screen panel that covers the page in the address, so
 * `activeView` is restored only on desktop; the tabs come back everywhere,
 * none of them active, and the page in the address shows.
 */
export function restoredShellState(
	raw: string | null,
	opts: {
		isKnownView: (key: string) => boolean
		maxOpenViews: number
		desktop: boolean
	}
): { openViews: string[]; activeView: string | null } {
	const empty = { openViews: [] as string[], activeView: null }
	if (!raw) return empty
	let saved: { openViews?: unknown; activeView?: unknown }
	try {
		saved = JSON.parse(raw)
	} catch {
		return empty
	}
	if (!saved || typeof saved !== "object") return empty
	const openViews = Array.isArray(saved.openViews)
		? saved.openViews
				.filter(
					(key): key is string =>
						typeof key === "string" && opts.isKnownView(key)
				)
				.slice(0, opts.maxOpenViews)
		: []
	const activeView =
		opts.desktop &&
		typeof saved.activeView === "string" &&
		openViews.includes(saved.activeView)
			? saved.activeView
			: null
	return { openViews, activeView }
}
