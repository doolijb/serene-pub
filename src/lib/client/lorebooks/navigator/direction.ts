/**
 * `direction` — the line navigator's drawing direction, a per-browser view
 * preference. It is never stored on the server, and it works without storage:
 * when storage is unusable the default is used and nothing is remembered.
 * The stored value is the orientation itself; anything else reads as the
 * default.
 */
import type { DrawingOrientation } from "./lineDrawing"

export const DIRECTION_KEY = "serene-pub:line-navigator-direction"
export const DEFAULT_DIRECTION: DrawingOrientation = "vertical"

/** The remembered direction; the default when nothing valid is stored or storage is unusable. */
export function readDirection(
	store: () => Pick<Storage, "getItem"> = () => localStorage
): DrawingOrientation {
	try {
		const saved = store().getItem(DIRECTION_KEY)
		if (saved === "vertical" || saved === "horizontal") return saved
	} catch {}
	return DEFAULT_DIRECTION
}

/** Remembers the direction; does nothing when storage is unusable. */
export function rememberDirection(
	next: DrawingOrientation,
	store: () => Pick<Storage, "setItem"> = () => localStorage
): void {
	try {
		store().setItem(DIRECTION_KEY, next)
	} catch {}
}
