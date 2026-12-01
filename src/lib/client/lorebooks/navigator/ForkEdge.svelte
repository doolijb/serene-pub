<script lang="ts">
	/**
	 * A fork: it leaves the parent's rail exactly at the fork date and turns
	 * into the child's rail. The path comes from the edge's data, never from
	 * the node handles. No label, no interaction.
	 */
	import { BaseEdge } from "@xyflow/svelte"
	import type { ForkEdgeData } from "./lineDrawing"

	const R = 10

	let { id, data }: { id: string; data?: ForkEdgeData } = $props()

	const path = $derived.by(() => {
		if (!data) return ""
		const { from, to } = data
		return data.orientation === "vertical"
			? `M ${from.x} ${from.y} H ${to.x - R} Q ${to.x} ${from.y} ${to.x} ${from.y + R}`
			: `M ${from.x} ${from.y} V ${to.y - R} Q ${from.x} ${to.y} ${from.x + R} ${to.y}`
	})
</script>

<BaseEdge {id} {path} />
