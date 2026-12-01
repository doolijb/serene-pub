<script lang="ts">
	/**
	 * One line of the drawing: its rail, dots, present ring and dashed tail as
	 * an aria-hidden picture, and one real button over it carrying the same
	 * label as the line's list row. The tail is decoration, never a control.
	 * Selection, in-use and zoom come from the drawing's context, so a click
	 * never rebuilds the nodes.
	 */
	import { getContext } from "svelte"
	import { Handle, Position, useSvelteFlow } from "@xyflow/svelte"
	import {
		DRAWING_CONTEXT_KEY,
		LABEL_X,
		MERGE_PX,
		PAD,
		RAIL_INSET,
		horizontalLabelSpan,
		labelMinRoom,
		labelRoomAt,
		localAt,
		mergeDots,
		railTextClass,
		stickyLabelLeft,
		type LineDrawingContext,
		type LineNodeData
	} from "./lineDrawing"

	let {
		data,
		width,
		height,
		positionAbsoluteX,
		positionAbsoluteY
	}: {
		data: LineNodeData
		width?: number
		height?: number
		positionAbsoluteX: number
		positionAbsoluteY: number
	} = $props()

	const ctx = getContext<LineDrawingContext>(DRAWING_CONTEXT_KEY)
	const { setCenter } = useSvelteFlow()

	const vertical = $derived(data.orientation === "vertical")
	const selected = $derived(ctx.selected === data.lineId)
	const inUse = $derived(data.lineId === ctx.inUse)
	const box = $derived({ w: width ?? 0, h: height ?? 0 })

	/** Rail stops each measure at least 3:1 on the dialog's ground (`bg-surface-100-900`) in both modes; selected takes the stronger stop. */
	const colour = $derived(railTextClass(data.depth, selected))
	const at = (offset: number) => localAt(data, offset)
	const start = $derived(at(0))
	const railEnd = $derived(at(data.length))
	const tailEnd = $derived(at(data.length + data.tail))
	const dots = $derived(
		mergeDots(
			data.points.map((p) => p.offset),
			MERGE_PX / ctx.zoom
		)
	)
	const ring = $derived(data.present == null ? null : at(data.present))

	/** The label's width in flow px (`clientWidth` ignores the flow's CSS scale). */
	let labelWidth = $state(0)
	/** Left to right: the name sticks to the drawing's left edge while the box is in view. */
	const labelLeft = $derived(
		stickyLabelLeft({
			viewportX: ctx.viewportX,
			zoom: ctx.zoom,
			nodeX: positionAbsoluteX,
			boxWidth: box.w,
			labelWidth
		})
	)

	/** The label's height in flow px. */
	let labelHeight = $state(0)
	/** Top to bottom: the name slides down the box to the drawing's top edge while the box is in view. */
	const labelTop = $derived(
		stickyLabelLeft({
			viewportX: ctx.viewportY,
			zoom: ctx.zoom,
			nodeX: positionAbsoluteY,
			boxWidth: box.h,
			labelWidth: labelHeight
		}) - 4
	)

	/** Left to right: the label's start and room, clear of every fork edge that crosses the row. */
	const span = $derived(
		horizontalLabelSpan({
			left: labelLeft,
			reach: data.reach,
			forks: data.forkXs ?? [],
			minRoom: labelMinRoom(inUse)
		})
	)

	/** The label sits beside the rail's start: right of it, or under it; it fills the room to the next drawn thing. */
	const labelStyle = $derived(
		vertical
			? `left: ${LABEL_X}px; top: ${labelTop}px; ${
					data.labelRooms == null
						? "right: 0;"
						: `max-width: ${labelRoomAt(data.labelRooms, labelTop, labelHeight)}px;`
				}`
			: `left: ${span.left}px; top: ${RAIL_INSET + 14}px; max-width: ${span.room}px;`
	)

	function onfocus(event: FocusEvent) {
		const button = event.currentTarget as HTMLElement
		if (!button.matches(":focus-visible")) return
		const flow = button.closest(".svelte-flow")
		if (!flow) return
		const a = button.getBoundingClientRect()
		const b = flow.getBoundingClientRect()
		if (
			a.left >= b.left &&
			a.right <= b.right &&
			a.top >= b.top &&
			a.bottom <= b.bottom
		)
			return
		const label = vertical
			? { x: LABEL_X + 60, y: PAD + 8 }
			: { x: PAD + 60, y: RAIL_INSET + 22 }
		setCenter(positionAbsoluteX + label.x, positionAbsoluteY + label.y, {
			zoom: ctx.zoom,
			duration: 200
		})
	}
</script>

<Handle
	type="target"
	position={vertical ? Position.Top : Position.Left}
	isConnectable={false}
	class="!opacity-0"
	aria-hidden="true"
	tabindex={undefined}
/>
<button
	type="button"
	class="focus-visible:outline-primary-500 relative block h-full w-full rounded-md text-left focus-visible:outline-2 focus-visible:outline-offset-2"
	data-testid="line-drawing-node"
	data-line={data.lineId ?? "main"}
	aria-label={data.label}
	aria-current={selected ? "true" : undefined}
	onclick={() => ctx.onselect(data.lineId)}
	{onfocus}
>
	<svg
		class="absolute inset-0 {colour}"
		width={box.w}
		height={box.h}
		viewBox="0 0 {box.w} {box.h}"
		aria-hidden="true"
	>
		<line
			x1={start.x}
			y1={start.y}
			x2={railEnd.x}
			y2={railEnd.y}
			stroke="currentColor"
			stroke-width={selected ? 5 : 4}
			stroke-linecap="round"
		/>
		<line
			x1={railEnd.x}
			y1={railEnd.y}
			x2={tailEnd.x}
			y2={tailEnd.y}
			stroke="currentColor"
			stroke-width="2"
			stroke-dasharray="3 6"
			stroke-linecap="round"
		/>
		{#each dots as dot (dot.first)}
			{@const p = at(dot.offset)}
			<circle
				cx={p.x}
				cy={p.y}
				r={dot.count > 1 ? 9 : 6}
				fill="currentColor"
			/>
			{#if dot.count > 1}
				<text
					x={p.x}
					y={p.y}
					text-anchor="middle"
					dominant-baseline="central"
					class="fill-surface-100 dark:fill-surface-900 text-[10px] font-semibold"
				>
					{dot.count}
				</text>
			{/if}
		{/each}
		{#if ring}
			<circle
				cx={ring.x}
				cy={ring.y}
				r="8"
				stroke="currentColor"
				stroke-width="3"
				class="fill-surface-100 dark:fill-surface-900"
			/>
		{/if}
	</svg>
	<span
		class="text-surface-950-50 absolute flex min-w-0 items-center gap-1.5"
		style={labelStyle}
		bind:clientWidth={labelWidth}
		bind:clientHeight={labelHeight}
	>
		<span
			title={data.name}
			class="truncate text-sm {selected
				? 'sidebar-row-active rounded-full px-2 font-semibold'
				: ''}"
		>
			{data.name}
		</span>
		{#if inUse}
			<span class="chip preset-tonal shrink-0 text-xs">In use</span>
		{/if}
	</span>
</button>
<Handle
	type="source"
	position={vertical ? Position.Bottom : Position.Right}
	isConnectable={false}
	class="!opacity-0"
	aria-hidden="true"
	tabindex={undefined}
/>
