/**
 * What the onboarding model picker shows for each detected model.
 *
 * The short name and the fact line are the Models page's own (`modelDisplay`,
 * `ModelRow`'s fact line without the context part), so one model reads the
 * same in both places. The mark follows the finder's rule, "largest that
 * fits" (`preselectedQuantIndex`): it only PROPOSES and never selects.
 *
 * Pure. No Svelte, no socket.
 */
import type { ModelFacts } from "$lib/shared/connections/modelFacts"
import {
	formatSize,
	modelDisplay
} from "../components/connections/modelDisplay"
import {
	fitFor,
	fitSentence,
	type MemoryTier
} from "../components/connections/memoryTier"

export interface DetectedModelRow {
	name: string
	identifier: string
	/** "8.95B · Q4_K_M · 6.6 GB"; empty when nothing is known. */
	factLine: string
}

export function detectedModelRow(m: {
	model: string
	name?: string | null
	facts?: ModelFacts | null
}): DetectedModelRow {
	const display = modelDisplay(m)
	const parts: string[] = []
	if (display.parameters) parts.push(display.parameters)
	if (display.quantization) parts.push(display.quantization)
	const size = formatSize(m.facts?.sizeBytes)
	if (size) parts.push(size)
	return {
		name: display.name,
		identifier: display.identifier,
		factLine: parts.join(" · ")
	}
}

/**
 * The index of the model to mark, or -1.
 *
 * "A guess about somebody's hardware is worse than saying nothing", so an
 * unknown fit marks nothing: `"unsure"`, no sizes, or nothing that fits.
 */
export function bestFitIndex(
	models: readonly { facts?: ModelFacts | null }[],
	tier: MemoryTier
): number {
	let best = -1
	let bestSize = 0
	models.forEach((m, i) => {
		const size = m.facts?.sizeBytes
		if (fitFor(size, tier) !== "fits" || size == null) return
		if (size > bestSize) {
			best = i
			bestSize = size
		}
	})
	return best
}

/** The mark's reason line; the detected tier's own sentence when there is one. */
export function bestFitReason(
	tier: MemoryTier,
	tierReason: string | null
): string {
	const fit = fitSentence("fits", tier) ?? "Fits"
	return tierReason
		? `${fit}. ${tierReason}`
		: `${fit}, the memory you said this computer has.`
}

/** Whether a list overflows and whether it is scrolled to its end (within 2px). */
export function scrollCue(box: {
	scrollTop: number
	scrollHeight: number
	clientHeight: number
}): { overflows: boolean; atEnd: boolean } {
	const overflows = box.scrollHeight - box.clientHeight > 1
	const atEnd = box.scrollHeight - box.clientHeight - box.scrollTop <= 2
	return { overflows, atEnd }
}
