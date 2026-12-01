<script lang="ts">
	/**
	 * 🚧 Where this session reads its lorebook (owner ruling 15, 2026-09-27):
	 * which line — main or a branch — and the session's **story clock**
	 * (DESIGN-story-time P3, 2026-09-28): the session's own now on that line.
	 * Saved with the rest of the session's settings.
	 *
	 * Editable, the form says the line and the story clock in words and
	 * offers one button that opens the line picker (`LinePickerDialog`), where
	 * the line, Follow and the own date are chosen; nothing changes until the
	 * dialog commits. A new session starts at the book's most recently used
	 * line with no clock of its own: it FOLLOWS that line's present. A clock is
	 * stored only when set in the picker or advanced by a pipeline, and the
	 * clock is then the session's alone: moving it never moves the book's
	 * present or another session's. What it changes: the stats the session
	 * inherits from the lorebook (a branch reads main only up to where it
	 * forked; the clock keeps only what was recorded by then) and the story's
	 * current date in the prompt.
	 */
	import LinePickerDialog from "$lib/client/lorebooks/navigator/LinePickerDialog.svelte"
	import { standsSentence } from "$lib/client/lorebooks/navigator/lineStands"
	import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
	import { tick, untrack } from "svelte"
	import { BookTime } from "$lib/client/lorebooks/time/bookTime.svelte"
	import { formatDate, readStoryCalendar, type StoryClock } from "$lib/shared/lorebooks/storyDate"
	import { survivingLineOf } from "$lib/shared/lorebooks/lineReading"

	interface Props {
		/** The book the session reads — the SAVED one. */
		lorebookId: number
		/** Null is main. */
		branchId: number | null
		/** The session's story clock; null follows the line's present. */
		clock: StoryClock | null
		disabled?: boolean
		/**
		 * A guest's view (#139): where the session reads, said and not
		 * editable. The book's lines and presents are owner-only reads, so a
		 * guest's form asks for neither — it would be refused, and the empty
		 * answer read as "Main" and "nothing dated", which is not true.
		 */
		readOnly?: boolean
		/**
		 * 🚧 An owner who sees the reading read-only only because advanced
		 * controls are off (2026-11-10): the same sentence says how to change
		 * it, and the line and clock are spelled from the book (the owner may
		 * read the book's lines; a guest may not).
		 */
		lockedByAdvanced?: boolean
		/**
		 * 🚧 Whether the lorebook keeps a timeline. Off, the reading shows the
		 * line picker only: no story clock to follow or set.
		 */
		timeline?: boolean
		/** The session whose form this is; the line picker asks for its played dates. */
		sessionId?: number | null
	}

	let {
		lorebookId,
		sessionId = null,
		branchId = $bindable(),
		clock = $bindable(),
		disabled = false,
		readOnly = false,
		lockedByAdvanced = false,
		timeline = true
	}: Props = $props()

	const socket = useTypedSocket()

	/**
	 * The book's story time and lines (plan B6): one reader of the book's
	 * own, kept current by the story time family and `lorebooks:lines` — the
	 * lines alone, where this form asked for the whole `amendments:list`
	 * before. Owner-only reads, so a guest's form asks for neither.
	 */
	const time = new BookTime()
	$effect(() => {
		const id = lorebookId
		if (readOnly && !lockedByAdvanced) return
		return time.listen(socket, id)
	})
	let branches = $derived(time.branches)
	let calendar = $derived(readStoryCalendar(time.calendar ?? null))
	/** Each line's present, as the server reads it — what a session with no clock follows. */
	let presents = $derived(time.presents)

	/**
	 * A line deleted since the form loaded moved this session to the line it
	 * left (`amendments:deleteBranch`); said here rather than offering a dead
	 * id (#136). The save sends it only because it now differs from what was
	 * loaded — which is the truth. Read only once the lines have arrived, and
	 * against the lines held before this answer.
	 */
	let linesBefore: readonly Sockets.Amendments.Branch[] = []
	let linesBook: number | null = null
	$effect(() => {
		const now = time.branches
		if (!time.linesLoaded) return
		untrack(() => {
			// Another book's lines are no "before" for this one's.
			if (time.lorebookId !== linesBook) {
				linesBefore = []
				linesBook = time.lorebookId
			}
			branchId = survivingLineOf(branchId, linesBefore, now)
			linesBefore = now
		})
	})

	const spell = (d: StoryClock) => formatDate(d, calendar)

	/** The line's name as the session's settings say it. */
	const lineName = $derived(
		branchId == null
			? "Main"
			: (branches.find((b) => b.id === branchId)?.name ?? "A branch of this lorebook")
	)
	let pickerOpen = $state(false)
	let pickButton = $state<HTMLButtonElement | null>(null)
	/** The present of the line being read: where a session with no clock stands. */
	let followed = $derived.by<StoryClock | null>(() => {
		if (!presents) return null
		if (branchId == null) return presents.main
		return presents.branches.find((b) => b.branchId === branchId)?.present ?? null
	})
</script>

{#if readOnly}
<div class="flex flex-col gap-1 text-sm" data-testid="session-lorebook-reading">
	<p>
		<span class="font-semibold">Line</span>
		<span class="text-surface-700-300">{branchId == null
			? "Main"
			: lockedByAdvanced
				? (branches.find((b) => b.id === branchId)?.name ?? "A branch of this lorebook")
				: "A branch of this lorebook"}</span>
	</p>
	{#if timeline}
	<p>
		<span class="font-semibold">Story clock</span>
		<span class="text-surface-700-300" data-testid="session-story-clock-readonly">
			{clock ? (lockedByAdvanced ? spell(clock) : formatDate(clock, null)) : "Follows the line's present"}
		</span>
	</p>
	<p class="text-surface-600-400 text-xs">
		The line is which version of the lorebook this session reads; Main is the original. The
		story clock is the in-story date. {lockedByAdvanced
			? "Turn on advanced controls to change them."
			: "The session owner chooses both."}
	</p>
	{:else}
	<!-- 🚧 A lorebook with no timeline: the line alone. -->
	<p class="text-surface-600-400 text-xs">
		The line is which version of the lorebook this session reads; Main is the original. {lockedByAdvanced
			? "Turn on advanced controls to change it."
			: "The session owner chooses it."}
	</p>
	{/if}
</div>
{:else}
<div class="flex flex-col gap-3" data-testid="session-lorebook-reading">
	<p class="text-surface-600-400 text-xs">
		<span class="font-medium">Line</span>: which version of the lorebook this session reads.
		Main is the original; a branch reads Main only up to where it forked.
		{#if timeline}
		<span class="font-medium">Story clock</span>: the in-story date. The stats this session
		inherits and the story's current date come from this line, at this clock.
		{/if}
	</p>
	<p class="text-sm">
		<span class="font-semibold">Line</span>
		<span class="text-surface-700-300">{lineName}</span>
	</p>
	{#if timeline}
	<p class="text-sm">
		<span class="font-semibold">Story clock</span>
		<span class="text-surface-700-300">{clock ? spell(clock) : "Follows the line's present"}</span>
	</p>
	{#if !clock}
		<p class="text-surface-600-400 text-xs" data-testid="session-story-clock-followed">
			{standsSentence({
				loaded: presents != null,
				followed,
				moving: false,
				draft: null,
				problem: null,
				spell
			}).followed}
		</p>
	{/if}
	{/if}
	<div>
		<!-- 🚧 The button's label is provisional. -->
		<button
			type="button"
			class="btn preset-tonal-surface min-h-11"
			{disabled}
			bind:this={pickButton}
			onclick={() => (pickerOpen = true)}
		>
			{timeline ? "Pick a line and date" : "Pick a line"}
		</button>
	</div>
	<LinePickerDialog
		open={pickerOpen}
		{lorebookId}
		{sessionId}
		{time}
		{timeline}
		{branchId}
		{clock}
		onpick={(c) => {
			branchId = c.branchId
			clock = c.clock
		}}
		onclose={async () => {
			pickerOpen = false
			await tick()
			pickButton?.focus()
		}}
		finalFocus={() => pickButton ?? null}
	/>
</div>
{/if}
