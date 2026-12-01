<script lang="ts">
	/**
	 * 🚧 Pick the line a session reads, and its date, from a real tree of the
	 * lorebook's lines (STYLE-GUIDE §6.6: read each choice, then pick).
	 *
	 * Choosing a row in the list only changes what is being read; nothing is
	 * committed until **Follow the line's present**, **Use this date** or
	 * **Use this line**. The draft clock starts from the committed clock, else
	 * from the line's followed present, else the lorebook's start date, else
	 * empty (never Year 1), and re-seeds with the line while the person has
	 * not touched it and the session holds no clock of its own.
	 *
	 * The tree is built from the lines the host already listens (`time`); the
	 * presents (`lorebooks:storyTime`, answered to the host's listener) and the
	 * points and the person's own sessions (`lorebooks:lineSpans`) are asked
	 * each time the dialog opens.
	 */
	import * as Icons from "@lucide/svelte"
	import { tick, untrack } from "svelte"
	import { Dialog, Portal } from "@skeletonlabs/skeleton-svelte"
	import StoryDateField from "$lib/client/components/inputs/StoryDateField.svelte"
	import PanelFilterInput from "$lib/client/components/panels/PanelFilterInput.svelte"
	import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
	import { declareInterest } from "$lib/client/sockets/interest.svelte"
	import { interestKey } from "$lib/shared/sockets/interest"
	import type { BookTime } from "$lib/client/lorebooks/time/bookTime.svelte"
	import {
		compareDates,
		formatDate,
		readStoryCalendar,
		type StoryClock,
		type StoryDate
	} from "$lib/shared/lorebooks/storyDate"
	import { awaitReply } from "$lib/client/utils/awaitReply"
	import InlineError from "$lib/client/components/InlineError.svelte"
	import {
		getBookData,
		type BookData
	} from "$lib/client/lorebooks/bookData.svelte"
	import { HISTORY_TYPE_ID } from "$lib/shared/entries/types"
	import { extendLine, extendWords } from "./extendLine"
	import { fullViewFits } from "./lineDrawing"
	import LineDateScrubber from "./LineDateScrubber.svelte"
	import LineList from "./LineList.svelte"
	import CastMemoryOverlay from "./CastMemoryOverlay.svelte"
	import type { MemoryDrawingIn } from "$lib/shared/lorebooks/castMemoryBands"
	import { standsSentence } from "./lineStands"
	import { lineColumns } from "$lib/shared/lorebooks/lineColumns"
	import {
		undatedLines,
		chainValuesTo,
		filterLineTree,
		findLine,
		lineTreeOf,
		lineValueOf,
		linesOf,
		pointValueOf,
		pointsAsRead,
		type LineTreeNode
	} from "./lineTree"

	interface Props {
		open: boolean
		lorebookId: number
		/** Already listened by the host: lines, presents, calendar, start. */
		time: BookTime
		timeline: boolean
		/** Verbs absent. */
		readOnly?: boolean
		/** What the session reads now (committed); null is main. */
		branchId: number | null
		/** Committed; null follows the line's present. */
		clock: StoryClock | null
		onpick: (choice: {
			branchId: number | null
			clock: StoryClock | null
		}) => void
		onclose: () => void
		finalFocus?: () => HTMLElement | null
		/** Where the dialog is opened from; the session forms leave it at `"session"`. */
		opensFrom?: "session" | "workspace"
		/** The session whose form opened the picker; its played dates are asked for the full view. */
		sessionId?: number | null
		/** The cast workspace's Memory drawing, opened from a Memory fold: the drawing is shown at open and Extend is absent. */
		memoryDrawing?: MemoryDrawingIn | null
	}

	let {
		open,
		lorebookId,
		time,
		timeline,
		readOnly = false,
		branchId,
		clock,
		onpick,
		onclose,
		finalFocus,
		opensFrom = "session",
		sessionId = null,
		memoryDrawing = null
	}: Props = $props()

	const socket = useTypedSocket()
	const inWorkspace = $derived(opensFrom === "workspace")

	// Only the workspace provides a lorebook context; outside it there is none, and so no Extend.
	let book: BookData | null = null
	if (untrack(() => inWorkspace)) {
		try {
			book = getBookData()
		} catch {
			book = null
		}
	}
	const calendar = $derived(readStoryCalendar(time.calendar ?? null))
	const spell = (d: StoryDate) => formatDate(d, calendar)

	// --- the points and sessions of each line, asked while open ---
	let spans = $state.raw<Sockets.Lorebooks.LineSpans.Response | null>(null)
	/** Asks for the points and sessions of every line; the reply lands in `spans`. */
	function askSpans(id: number) {
		socket.emit("lorebooks:lineSpans", { lorebookId: id })
	}
	$effect(() => {
		if (!open) return
		const id = lorebookId
		untrack(() => {
			spans = null
		})
		const release = declareInterest<"lorebooks:lineSpans">(
			interestKey("lorebooks:lineSpans", id),
			(msg) => {
				if (msg.lorebookId !== id) return
				spans = msg
			}
		)
		askSpans(id)
		socket.emit("lorebooks:storyTime", { lorebookId: id })
		return release
	})

	const tree = $derived(
		lineTreeOf({
			branches: time.branches,
			presents: time.presents,
			spans
		})
	)

	// --- what is being read, and the draft ---
	let reading = $state<number | null>(null)
	let draft = $state<StoryClock | null>(null)
	let seeded: StoryClock | null = null
	let moved = $state(false)
	let pickedPoint = $state<string | null>(null)
	let problem = $state<string | null>(null)
	let query = $state("")
	let full = $state(false)
	/** The full view, loaded on first use so the list never pays for it. */
	let Navigator = $state.raw<
		typeof import("./LineNavigator.svelte").default | null
	>(null)

	async function showDrawing() {
		Navigator ??= (await import("./LineNavigator.svelte")).default
		full = true
	}

	/** The positioner fills the viewport, so the window's width decides whether the drawing can show: the control that offers it and the full view's own layout read the one condition. */
	let windowWidth = $state(1024)
	let rem = $state(16)
	$effect(() => {
		rem =
			parseFloat(getComputedStyle(document.documentElement).fontSize) ||
			16
	})
	const canDraw = $derived(fullViewFits(windowWidth, rem))
	/** `full` is the person's choice; the drawing shows only while the window can hold it. */
	const drawing = $derived(full && canDraw)

	// --- the session's played dates, asked only while the full view shows ---
	let played = $state.raw<Sockets.Sessions.PlayedDates.Response | null>(null)
	$effect(() => {
		if (!(open && drawing && !inWorkspace && timeline && sessionId != null))
			return
		const id = sessionId
		untrack(() => {
			played = null
		})
		const release = declareInterest<"sessions:playedDates">(
			interestKey("sessions:playedDates", id),
			(msg) => {
				if (msg.sessionId !== id) return
				played = msg
			}
		)
		socket.emit("sessions:playedDates", { sessionId: id })
		return release
	})

	const same = (a: StoryClock | null, b: StoryClock | null) =>
		a === b ||
		(!!a &&
			!!b &&
			a.year === b.year &&
			(a.month ?? null) === (b.month ?? null) &&
			(a.day ?? null) === (b.day ?? null) &&
			(a.hour ?? null) === (b.hour ?? null) &&
			(a.minute ?? null) === (b.minute ?? null))

	const copy = (c: StoryClock): StoryClock => ({
		year: c.year,
		month: c.month ?? null,
		day: c.day ?? null,
		hour: c.hour ?? null,
		minute: c.minute ?? null
	})

	/** The present of a line: where a session with no clock stands. */
	function followedOf(line: number | null): StoryClock | null {
		const presents = time.presents
		if (!presents) return null
		if (line == null) return presents.main
		return (
			presents.branches.find((b) => b.branchId === line)?.present ?? null
		)
	}

	function seedFor(line: number | null): StoryClock | null {
		const from = followedOf(line) ?? time.start?.date ?? null
		return from ? copy(from) : null
	}

	/** Counts the opens: the date field is mounted afresh from the stored date each time. */
	let opens = $state(0)
	let dateForm = $state<HTMLFormElement>()
	let useButton = $state<HTMLButtonElement>()

	// On open: the committed clock, else the seed; the line is the committed one.
	$effect(() => {
		if (!open) return
		untrack(() => {
			opens += 1
			reading = branchId
			moved = false
			pickedPoint = null
			problem = null
			query = ""
			full = false
			seeded = clock ? null : seedFor(branchId)
			draft = clock ? copy(clock) : seeded
			extendDate = null
			extendProblem = null
			extended = null
		})
		if (untrack(() => memoryDrawing)) void showDrawing()
	})

	// Until the person touches it, a session with no clock of its own re-seeds
	// the draft as the line being read, the presents and the start arrive.
	$effect(() => {
		if (!open || clock) return
		const line = reading
		void time.presents
		void time.start
		untrack(() => {
			if (moved || !same(draft, seeded)) return
			const next = seedFor(line)
			seeded = next
			draft = next
		})
	})

	const readingLine = $derived(findLine(tree, reading) ?? tree)
	const parentName = $derived(
		readingLine.parentId == null
			? "Main"
			: (findLine(tree, readingLine.parentId)?.name ?? "Main")
	)
	const committedName = $derived(
		branchId == null
			? "Main"
			: (time.branches.find((b) => b.id === branchId)?.name ??
					time.lineName(branchId))
	)
	const followed = $derived(followedOf(reading))
	const scrubPoints = $derived(
		timeline ? pointsAsRead(tree, time.branches, reading) : []
	)
	const filtered = $derived(filterLineTree(tree, query))
	/** The lines the drawing cannot place: the one reader of that is `lineColumns`. The full view lists them itself beside the drawing, and leaves them out of the list then. */
	const undated = $derived.by(() => {
		if (!timeline || !spans || !filtered.root) return []
		const shown = new Set(linesOf(filtered.root).map((l) => l.branchId))
		return undatedLines(
			lineColumns(time.branches, spans.lines, time.presents, calendar)
				.undated,
			tree
		).filter((u) => shown.has(u.line.branchId))
	})
	const filtering = $derived(query.trim() !== "")
	const untitled = (name: string | null) => name?.trim() || "Untitled session"

	// The selected row: the picked point while the draft still names it, else the line.
	const selected = $derived.by(() => {
		if (
			pickedPoint &&
			draft &&
			pickedPoint === pointValueOf(reading, draft)
		)
			return pickedPoint
		return lineValueOf(reading)
	})

	function pickRow(node: LineTreeNode) {
		reading = node.branchId
		if (node.type === "line") {
			pickedPoint = null
			return
		}
		pickedPoint = node.value
		moved = true
		draft = {
			year: node.date.year,
			month: node.date.month ?? null,
			day: node.date.day ?? null,
			hour: draft?.hour ?? null,
			minute: draft?.minute ?? null
		}
	}

	const stands = $derived(
		standsSentence({
			loaded: time.presents != null,
			followed,
			moving: !!clock || moved || !same(draft, seeded),
			draft,
			problem,
			spell
		})
	)
	const hint = $derived(stands.clock)

	function follow() {
		onpick({ branchId: reading, clock: null })
		onclose()
	}

	/** The date field says its own sentence once this form is submitted; the hint never repeats it. */
	function useDate(e: SubmitEvent) {
		e.preventDefault()
		if (problem || !draft) return
		onpick({ branchId: reading, clock: copy(draft) })
		onclose()
	}

	function useLine() {
		onpick({ branchId: reading, clock })
		onclose()
	}

	const alreadyFollowing = $derived(clock == null && reading === branchId)
	const alreadyReading = $derived(reading === branchId)
	const notInUse = $derived(!readOnly && reading !== branchId)

	// --- Extend: the lorebook's owner moves a line's end, or starts main earlier ---
	const canExtend = $derived(
		inWorkspace &&
			!!book &&
			!book.readOnly &&
			book.timelineEnabled &&
			timeline &&
			!memoryDrawing
	)
	/** The line the workspace reads and that line's present: where the body of a Memory drawing stands, never the row being looked at. */
	const memoryReading = $derived({
		branchId,
		present: followedOf(branchId)
	})
	let extendDate = $state<StoryClock | null>(null)
	let extendProblem = $state<string | null>(null)
	let extendBusy = $state(false)
	let extendRefusal = $state<string | null>(null)
	/** What the last Extend did, said once under the form. */
	let extended = $state<string | null>(null)

	$effect(() => {
		void reading
		void opens
		untrack(() => {
			extendRefusal = null
		})
	})

	// The sentence goes when another line is chosen or another date is typed.
	$effect(() => {
		void reading
		untrack(() => {
			extended = null
		})
	})
	$effect(() => {
		if (extendDate) untrack(() => (extended = null))
	})

	/** Main's first dated point from the stored rows; null when unknown. */
	const mainFirst = $derived.by((): StoryDate | null => {
		if (!book || !book.loaded(HISTORY_TYPE_ID)) return null
		let first: StoryDate | null = null
		for (const row of book.rawRows[HISTORY_TYPE_ID] ?? []) {
			if (row.branchId != null || typeof row.year !== "number") continue
			const d: StoryDate = {
				year: row.year,
				month: row.month ?? null,
				day: row.day ?? null
			}
			if (!first || compareDates(d, first) < 0) first = d
		}
		return first
	})

	const extendValid = $derived(
		!!extendDate && typeof extendDate.year === "number" && !extendProblem
	)
	const extendResult = $derived(
		extendValid && extendDate
			? extendLine({
					line: reading,
					present: followed,
					first: reading == null ? mainFirst : null,
					calendar,
					date: extendDate
				})
			: null
	)
	const extendSentence = $derived(
		!extendResult || !extendDate
			? ""
			: extendResult.kind === "none"
				? (extendResult.reason ?? "")
				: extendWords(extendResult.kind, extendDate, calendar)
	)

	async function extend(e: SubmitEvent) {
		e.preventDefault()
		if (extendBusy || !extendResult || !extendDate) return
		const { year, month, day } = extendDate
		if (extendResult.kind === "forward") {
			socket.emit("lorebooks:setClock", {
				lorebookId,
				branchId: reading,
				clock: {
					year,
					month: month ?? null,
					day: day ?? null,
					hour: null,
					minute: null
				}
			})
			extended = `The present of ${readingLine.name} is now ${spell(extendDate)}.`
			askSpans(lorebookId)
			extendDate = null
			opens += 1
			await focusExtendField()
			return
		}
		if (extendResult.kind !== "backward") return
		extendBusy = true
		extendRefusal = null
		try {
			await awaitReply({
				socket,
				event: "entries:create",
				params: {
					entry: {
						typeId: HISTORY_TYPE_ID,
						lorebookId,
						branchId: null,
						year,
						month,
						day,
						content: "",
						keys: []
					} as any
				},
				replyKey: interestKey("entries:create", lorebookId),
				errorEvent: "entries:create:error",
				fallbackError: "The day could not be started.",
				match: (data) =>
					data.entry?.lorebookId === lorebookId &&
					data.entry.typeId === HISTORY_TYPE_ID &&
					(data.entry.branchId ?? null) === null &&
					data.entry.year === year &&
					(data.entry.month ?? null) === (month ?? null) &&
					(data.entry.day ?? null) === (day ?? null)
			})
		} catch (err) {
			extendBusy = false
			extendRefusal =
				err instanceof Error
					? err.message
					: "The day could not be started."
			return
		}
		extendBusy = false
		extendRefusal = null
		extended = `Started an empty day at ${spell(extendDate)}.`
		askSpans(lorebookId)
		extendDate = null
		opens += 1
		await focusExtendField()
	}

	let extendFieldset = $state<HTMLFieldSetElement>()
	/** The Extend button leaves with the date; focus stays in the form, on its first input. */
	async function focusExtendField() {
		await tick()
		extendFieldset?.querySelector("input")?.focus()
	}

	/** Workspace use: the line looked at becomes the line the workspace reads. */
	function readLine() {
		onpick({ branchId: reading, clock: null })
		onclose()
	}
</script>

<svelte:window bind:innerWidth={windowWidth} />

<Dialog
	{open}
	finalFocusEl={finalFocus}
	onEscapeKeyDown={(e: KeyboardEvent) => {
		// A memory handle holding a draft takes Escape to put the band back.
		if (document.querySelector("[data-memory-draft]")) e.preventDefault()
	}}
	onOpenChange={(e: { open: boolean }) => {
		if (!e.open) onclose()
	}}
>
	<Portal>
		<Dialog.Backdrop class="bg-surface-50-950/50 fixed inset-0 z-50" />
		<Dialog.Positioner
			class="@container/line-picker fixed inset-0 z-50 flex items-center justify-center p-4"
		>
			<!-- The positioner is the container: 42rem is the 40rem content breakpoint plus its 2rem padding. Below it the body is one scrolling column; at it the halves sit side by side at a fixed height. -->
			<Dialog.Content
				class="card bg-surface-100-900 flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-4 p-6 shadow-xl {drawing
					? 'max-w-7xl @min-[42rem]/line-picker:h-[min(94vh,960px)]'
					: 'max-w-4xl @min-[42rem]/line-picker:h-[min(90vh,720px)]'}"
				data-testid="line-picker-dialog"
			>
				<!-- 🚧 Copy on this dialog is provisional. -->
				<header class="flex shrink-0 items-start justify-between gap-2">
					<div class="space-y-1">
						<Dialog.Title class="h4 text-lg font-semibold">
							{inWorkspace
								? "Lines of this story"
								: timeline
									? "Pick a line and date"
									: "Pick a line"}
						</Dialog.Title>
						<Dialog.Description
							class="text-surface-700-300 text-sm"
						>
							{#if inWorkspace}
								The line is which version of the lorebook you
								are reading; Main is the original.
							{:else}
								The line is which version of the lorebook this
								session reads; Main is the original.{timeline
									? " The story clock is the in-story date."
									: ""}
							{/if}
						</Dialog.Description>
					</div>
					<div class="flex shrink-0 items-center gap-2">
						{#if drawing}
							<button
								type="button"
								class="btn preset-tonal-surface min-h-11"
								onclick={() => (full = false)}
							>
								<Icons.List size={16} aria-hidden="true" />
								Show the list
							</button>
						{:else if timeline && canDraw}
							<button
								type="button"
								class="btn preset-tonal-surface min-h-11"
								onclick={showDrawing}
							>
								<Icons.GitBranch size={16} aria-hidden="true" />
								Show the drawing
							</button>
						{/if}
						<Dialog.CloseTrigger
							class="btn-icon hover:preset-tonal min-h-11 min-w-11"
							aria-label="Close"
						>
							<Icons.X size={16} aria-hidden="true" />
						</Dialog.CloseTrigger>
					</div>
				</header>

				<div
					class="min-h-0 flex-1 overflow-y-auto @min-[42rem]/line-picker:overflow-visible"
					data-testid="line-picker-body"
				>
					{#if drawing && Navigator}
						<Navigator
							cursor={inWorkspace
								? extendValid
									? extendDate
									: followed
								: readOnly
									? followed
									: (draft ?? followed)}
							branches={time.branches}
							presents={time.presents}
							{spans}
							{calendar}
							lines={linesOf(tree)}
							selected={reading}
							inUse={branchId}
							played={played && !played.error ? played : null}
							playedLine={branchId}
							onselect={(id) => {
								const line = findLine(tree, id)
								if (line) pickRow(line)
							}}
							memoryDrawing={memoryDrawing
								? { ...memoryDrawing, reading: memoryReading }
								: null}
							list={fullList}
							panel={fullPanel}
						/>
					{:else}
						<div
							class="flex flex-col gap-4 @min-[42rem]/line-picker:h-full @min-[42rem]/line-picker:min-h-0 @min-[42rem]/line-picker:flex-row"
						>
							<section
								class="flex flex-col gap-2 @min-[42rem]/line-picker:min-h-0 @min-[42rem]/line-picker:w-1/2 @min-[42rem]/line-picker:flex-1"
								data-testid="line-list-half"
							>
								{@render listSide(true)}
							</section>

							<section
								class="flex flex-col gap-3 @min-[42rem]/line-picker:min-h-0 @min-[42rem]/line-picker:w-1/2 @min-[42rem]/line-picker:flex-1 @min-[42rem]/line-picker:overflow-y-auto"
								data-testid="line-reading"
							>
								{#if memoryDrawing}
									<CastMemoryOverlay
										part="list"
										branches={time.branches}
										drawing={{
											...memoryDrawing,
											reading: memoryReading
										}}
										{calendar}
										lineName={(id) =>
											findLine(tree, id)?.name ?? "Main"}
									/>
								{/if}
								{@render readingFor()}
							</section>
						</div>
					{/if}
				</div>
			</Dialog.Content>
		</Dialog.Positioner>
	</Portal>
</Dialog>

{#snippet fullList(withUndated: boolean)}
	<section class="flex flex-col gap-2" data-testid="line-list-half">
		{@render listSide(withUndated)}
	</section>
{/snippet}

{#snippet fullPanel()}
	<section class="flex flex-col gap-3" data-testid="line-reading">
		{@render readingFor()}
	</section>
{/snippet}

{#snippet readingFor()}
	{#if inWorkspace}
		{@render workspaceReading()}
	{:else}
		{@render readingSide()}
	{/if}
{/snippet}

{#snippet listSide(withUndated: boolean)}
	<div class="flex shrink-0 flex-col gap-1">
		<PanelFilterInput
			bind:value={query}
			placeholder="lines"
			count={linesOf(tree).length}
			singular="line"
		/>
		{#if filtering}
			<p
				class="text-surface-600-400 text-xs"
				data-testid="line-filter-count"
			>
				{filtered.matched} of {filtered.total}
			</p>
		{/if}
	</div>
	<p
		class="flex shrink-0 flex-wrap items-center gap-2 text-sm"
		data-testid="line-in-use"
	>
		<span class="chip preset-tonal text-xs">In use</span>
		<span>
			<span class="font-semibold">
				{committedName}
			</span>
			{#if timeline && !inWorkspace}
				{" · "}{clock
					? spell(clock)
					: "Follows the line's present"}{/if}
		</span>
	</p>
	<div
		class="@min-[42rem]/line-picker:min-h-0 @min-[42rem]/line-picker:flex-1 @min-[42rem]/line-picker:overflow-y-auto"
	>
		{#if filtered.root}
			<!-- The list reads its starting open set at mount: while filtering every line is open, so it is rebuilt when the find text changes. Added or deleted lines never rebuild it. -->
			{#key query.trim()}
				<LineList
					root={filtered.root}
					{selected}
					inUse={branchId}
					expanded={filtering
						? linesOf(filtered.root).map((l) => l.value)
						: chainValuesTo(tree, branchId)}
					{calendar}
					{timeline}
					undated={withUndated ? undated : []}
					onselect={pickRow}
				/>
			{/key}
		{/if}
	</div>
{/snippet}

{#snippet readingSide()}
	<div class="flex flex-col gap-1">
		<h3 class="font-semibold">
			{readingLine.name}
		</h3>
		{#if notInUse}
			<p
				class="text-surface-700-300 text-sm"
				data-testid="line-not-in-use"
			>
				{timeline
					? `Not in use yet. Press Follow the line's present or Use this date to read ${readingLine.name}.`
					: `Not in use yet. Press Use this line to read ${readingLine.name}.`}
			</p>
		{/if}
		{#if readingLine.branchId != null}
			<p class="text-surface-700-300 text-sm">
				Forked from {parentName}{timeline && readingLine.forkDate
					? ` at ${spell(readingLine.forkDate)}`
					: ""}.
			</p>
		{/if}
		{#each readingLine.sessions as session (session.id)}
			<p class="text-surface-700-300 text-sm">
				Your session {untitled(session.name)} reads this line.
			</p>
		{/each}
		{#if timeline && readingLine.pointCount > readingLine.points.length}
			<p class="text-surface-700-300 text-sm">
				Showing the latest {readingLine.points.length} of
				{readingLine.pointCount}
				dates.
			</p>
		{/if}
	</div>

	{#if timeline}
		<p
			class="text-surface-600-400 text-xs"
			data-testid="session-story-clock-followed"
		>
			{stands.followed}
		</p>
		{#if !readOnly}
			{#if alreadyFollowing}
				<p>
					<span class="chip preset-tonal text-xs">In use</span>
				</p>
			{:else}
				<div>
					<button
						type="button"
						class="btn preset-tonal-surface min-h-11"
						onclick={follow}
					>
						Follow the line's present
					</button>
				</div>
			{/if}
			<form
				class="flex flex-col gap-3"
				bind:this={dateForm}
				onsubmit={useDate}
			>
				<fieldset
					class="flex flex-col gap-1.5"
					data-testid="session-story-clock"
				>
					{#key opens}
						<StoryDateField
							bind:value={draft}
							bind:problem
							{calendar}
							legend="Where this session's story stands"
							parts="clock"
							describedBy="session-story-clock-hint"
							onenter={() => dateForm?.requestSubmit(useButton)}
						/>
					{/key}
					<p
						id="session-story-clock-hint"
						class="text-surface-600-400 text-xs"
						aria-live="polite"
					>
						{hint}
					</p>
					<LineDateScrubber
						points={scrubPoints}
						bind:value={draft}
						{calendar}
						ontouch={() => (moved = true)}
					/>
				</fieldset>
				<div class="flex flex-wrap gap-2">
					<button
						type="button"
						class="btn preset-tonal-surface min-h-11"
						onclick={onclose}
					>
						Cancel
					</button>
					<button
						type="submit"
						bind:this={useButton}
						class="btn preset-filled-primary-500 min-h-11"
					>
						Use this date
					</button>
				</div>
			</form>
		{/if}
	{:else if !readOnly}
		<div class="flex flex-wrap items-center gap-2">
			<button
				type="button"
				class="btn preset-tonal-surface min-h-11"
				onclick={onclose}
			>
				{alreadyReading ? "Close" : "Cancel"}
			</button>
			{#if alreadyReading}
				<span class="chip preset-tonal text-xs">In use</span>
			{:else}
				<button
					type="button"
					class="btn preset-filled-primary-500 min-h-11"
					onclick={useLine}
				>
					Use this line
				</button>
			{/if}
		</div>
	{/if}
{/snippet}

{#snippet workspaceReading()}
	<div class="flex flex-col gap-1">
		<h3 class="font-semibold">
			{readingLine.name}
		</h3>
		{#if reading !== branchId}
			<p
				class="text-surface-700-300 text-sm"
				data-testid="line-not-in-use"
			>
				Not read here yet. Press Read this line to read {readingLine.name}
				in the workspace.
			</p>
		{/if}
		{#if readingLine.branchId != null}
			<p class="text-surface-700-300 text-sm">
				Forked from {parentName}{timeline && readingLine.forkDate
					? ` at ${spell(readingLine.forkDate)}`
					: ""}.
			</p>
		{/if}
		{#each readingLine.sessions as session (session.id)}
			<p class="text-surface-700-300 text-sm">
				Your session {untitled(session.name)} reads this line.
			</p>
		{/each}
		{#if timeline && readingLine.pointCount > readingLine.points.length}
			<p class="text-surface-700-300 text-sm">
				Showing the latest {readingLine.points.length} of
				{readingLine.pointCount}
				dates.
			</p>
		{/if}
		{#if timeline && time.presents}
			<p class="text-surface-600-400 text-xs" data-testid="line-present">
				{followed
					? `The line's present is ${spell(followed)}.`
					: "Nothing on this line is dated yet, and no clock is set on it."}
			</p>
		{/if}
	</div>

	<div class="flex flex-wrap items-center gap-2">
		<button
			type="button"
			class="btn preset-tonal-surface min-h-11"
			onclick={onclose}
		>
			{reading === branchId ? "Close" : "Cancel"}
		</button>
		{#if reading === branchId}
			<span class="chip preset-tonal text-xs">In use</span>
		{:else}
			<button
				type="button"
				class="btn preset-filled-primary-500 min-h-11"
				onclick={readLine}
			>
				Read this line
			</button>
		{/if}
	</div>

	{#if canExtend}
		<form
			class="flex flex-col gap-3"
			data-testid="line-extend"
			onsubmit={extend}
		>
			<fieldset class="flex flex-col gap-1.5" bind:this={extendFieldset}>
				{#key opens}
					<StoryDateField
						bind:value={extendDate}
						bind:problem={extendProblem}
						{calendar}
						legend="Extend {readingLine.name}"
						parts="date"
						describedBy="line-extend-hint"
					/>
				{/key}
				<p
					id="line-extend-hint"
					class="text-surface-600-400 text-xs"
					aria-live="polite"
				>
					{extendSentence}
				</p>
			</fieldset>
			{#if extendResult && extendResult.kind !== "none"}
				<div>
					<button
						type="submit"
						class="btn preset-filled-primary-500 min-h-11"
						disabled={extendBusy}
					>
						Extend
					</button>
				</div>
			{/if}
			{#if extended}
				<p
					class="text-surface-600-400 text-xs"
					role="status"
					data-testid="line-extend-done"
				>
					{extended}
				</p>
			{/if}
			{#if extendRefusal}
				<InlineError data-testid="line-extend-refusal">
					{extendRefusal}
				</InlineError>
			{/if}
		</form>
	{/if}
{/snippet}
