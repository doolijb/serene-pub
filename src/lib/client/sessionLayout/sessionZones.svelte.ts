/**
 * The zone switch's state (PLAN D11): which zone is drawn while the sides do
 * not fit. The session header and the live render share it, so it is a module
 * singleton (as ./layoutEditor is).
 */
import { untrack } from "svelte"
import { belowThresholdKept, tuckThresholdPx } from "./tuckedSides"

export type ZoneId = "left" | "middle" | "right"

export const ZONE_LABELS: Readonly<Record<ZoneId, string>> = {
	left: "Left",
	middle: "Middle",
	right: "Right"
}

export type ZoneSwitchLabel = { label: string; title: string }

/**
 * What each zone's switch button reads. A zone's button reads the title of the
 * FIRST tab of its TOP panel (what the eye meets at the top of that zone); its
 * `title` lists every tab title in the zone, top panel first, joined with
 * " · ". A zone with no panel gets no entry. A blank title reads the zone's
 * position word (`ZONE_LABELS`); and when two or more zones would read the same
 * label (trimmed, case-insensitive), those zones read their position word, so
 * the switch never offers two buttons with one name.
 */
export function zoneSwitchLabels(
	zones: Record<
		ZoneId,
		readonly { tabs: readonly { instanceId: string }[] }[]
	>,
	widgetLabel: (id: string) => string
): Partial<Record<ZoneId, ZoneSwitchLabel>> {
	const ids: ZoneId[] = ["left", "middle", "right"]
	const picked: { zone: ZoneId; label: string; title: string }[] = []
	for (const zone of ids) {
		const titles = zones[zone].flatMap((p) =>
			p.tabs.map((t) => widgetLabel(t.instanceId))
		)
		if (titles.length === 0) continue
		picked.push({
			zone,
			label:
				titles[0].trim() === "" ? ZONE_LABELS[zone] : titles[0].trim(),
			title: titles.join(" · ")
		})
	}
	const key = (s: string) => s.trim().toLowerCase()
	const out: Partial<Record<ZoneId, ZoneSwitchLabel>> = {}
	for (const p of picked) {
		const clash = picked.some(
			(q) => q.zone !== p.zone && key(q.label) === key(p.label)
		)
		out[p.zone] = {
			label: clash ? ZONE_LABELS[p.zone] : p.label,
			title: p.title
		}
	}
	return out
}

/**
 * Is the switch on? Always below lg; on a desktop when the docked sides, their gaps and the stage's measure do not fit. An unmeasured box is off.
 * `wasOn` is the answer last given (omitted = none): the desktop answer holds until the box has moved `MODE_HYSTERESIS_PX` past the threshold.
 */
export function switchOn(o: {
	narrow: boolean
	bodyPx: number
	leftPx: number
	rightPx: number
	gapPx: number
	wasOn?: boolean
}): boolean {
	if (o.narrow) return true
	if (!(o.bodyPx > 0)) return false
	const thresholdPx = tuckThresholdPx({
		leftPx: o.leftPx,
		rightPx: o.rightPx,
		gapPx: o.gapPx
	})
	if (thresholdPx <= 0) return false
	return o.wasOn === undefined
		? o.bodyPx < thresholdPx
		: belowThresholdKept({
				widthPx: o.bodyPx,
				thresholdPx,
				wasBelow: o.wasOn
			})
}

class SessionZones {
	/** Published by the live render. */
	switchOn = $state(false)
	/** Zones that draw at least one panel, in Left, Middle, Right order. */
	available = $state<ZoneId[]>([])
	/** The zone drawn while the switch is on; null while off. */
	shown = $state<ZoneId | null>(null)
	/** What each available zone's button reads (`zoneSwitchLabels`); empty until published. */
	labels = $state<Partial<Record<ZoneId, ZoneSwitchLabel>>>({})

	/**
	 * The live render publishes each change. When the switch turns on, or
	 * `shown` is not among the available zones, `shown` becomes `opening` (else the
	 * first available). Off clears it, and the switch is off while fewer
	 * than two zones are available. Same values write nothing.
	 */
	publish(o: {
		switchOn: boolean
		available: readonly ZoneId[]
		opening: ZoneId
		labels?: Partial<Record<ZoneId, ZoneSwitchLabel>>
	}): void {
		untrack(() => {
			if (o.labels) {
				const next = o.labels
				const same = (["left", "middle", "right"] as const).every(
					(z) => {
						const a = this.labels[z]
						const b = next[z]
						return (
							a === b ||
							(!!a &&
								!!b &&
								a.label === b.label &&
								a.title === b.title)
						)
					}
				)
				if (!same) this.labels = { ...next }
			}
			// A lone zone has nothing to switch to: the switch needs two.
			const on = o.switchOn && o.available.length >= 2
			if (this.switchOn !== on) this.switchOn = on
			const same =
				this.available.length === o.available.length &&
				this.available.every((z, i) => z === o.available[i])
			if (!same) this.available = [...o.available]
			let next: ZoneId | null = null
			if (on) {
				next =
					this.shown !== null && o.available.includes(this.shown)
						? this.shown
						: o.available.includes(o.opening)
							? o.opening
							: (o.available[0] ?? null)
			}
			if (this.shown !== next) this.shown = next
		})
	}

	/** A press on the switch. Ignored unless the switch is on and `z` is available. */
	show(z: ZoneId): void {
		untrack(() => {
			if (!this.switchOn || !this.available.includes(z)) return
			if (this.shown !== z) this.shown = z
		})
	}

	/** Page teardown. */
	reset(): void {
		this.switchOn = false
		this.available = []
		this.shown = null
		this.labels = {}
	}
}

export { SessionZones }
export const sessionZones = new SessionZones()

/**
 * The key a roving switch handles: both arrow axes step, Home and End jump,
 * and it wraps at both ends.
 *
 * Returns the index to focus, or `null` for a key the switch does not handle
 * (which the caller must then leave alone, so Tab and Enter still work).
 */
export function rovingStep(
	key: string,
	index: number,
	count: number
): number | null {
	if (count <= 0) return null
	let next: number
	if (key === "ArrowDown" || key === "ArrowRight") next = index + 1
	else if (key === "ArrowUp" || key === "ArrowLeft") next = index - 1
	else if (key === "Home") next = 0
	else if (key === "End") next = count - 1
	else return null
	return (next + count) % count
}

/** The index that holds a switch's tab stop, kept inside a switch that shrank. */
export function rovingStop(
	remembered: number | undefined,
	count: number
): number {
	if (count <= 0) return 0
	return Math.min(Math.max(0, remembered ?? 0), count - 1)
}
