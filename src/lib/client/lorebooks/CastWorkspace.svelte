<script lang="ts" module>
	import { withoutShared } from "$lib/shared/utils/sharedRows"
	/**
	 * The member page's tab, kept for the life of the page rather than the
	 * board: moving between members keeps it, and so does leaving Cast and
	 * coming back. Not the route's `inspector`, which is the entry editor's
	 * compact step and is cleared by every `openCastMember`.
	 */
	let lastMemberTab = "member"
</script>

<script lang="ts">
	import * as Icons from "@lucide/svelte"
	import ResizableSplit from "$lib/client/components/panels/ResizableSplit.svelte"
	import PanelTabStrip, {
		type PanelTab
	} from "$lib/client/components/panels/PanelTabStrip.svelte"
	import MemberTimeline from "./cast/MemberTimeline.svelte"
	import SpritesTab from "$lib/client/components/sprites/SpritesTab.svelte"
	import EntityGalleryTab from "$lib/client/components/gallery/EntityGalleryTab.svelte"
	import { memberScenes, type MemberScene } from "./cast/memberScenes"
	import type { TimeSceneRow } from "./time/storyTime"
	import { LORE_SPLIT_KEY } from "./layoutMode"
	import { getContext, onDestroy, onMount, untrack } from "svelte"
	import { SvelteMap, SvelteSet } from "svelte/reactivity"
	import { Popover, Portal } from "@skeletonlabs/skeleton-svelte"
	import { useTypedSocket } from "$lib/client/sockets/typedSocket"
	import { declareInterest } from "$lib/client/sockets/interest.svelte"
	import { useInterest } from "$lib/client/sockets/interest.svelte"
	import { interestKey } from "$lib/shared/sockets/interest"
	import { notify } from "$lib/client/utils/notify"
	import EmptyState from "$lib/client/components/EmptyState.svelte"
	import FieldHelp from "$lib/client/components/FieldHelp.svelte"
	import InlineError from "$lib/client/components/InlineError.svelte"
	import CharacterSelectModal from "$lib/client/components/modals/CharacterSelectModal.svelte"
	import BindingSuggestionsPanel from "$lib/client/components/lorebookForms/BindingSuggestionsPanel.svelte"
	import {
		entryChannel,
		type BindingWithRelations
	} from "$lib/client/components/lorebookForms/entryManager"
	import {
		CHARACTER_LORE_TYPE_ID,
		HISTORY_TYPE_ID
	} from "$lib/shared/entries/types"
	import {
		castPool,
		toCastMember,
		type CastFace,
		type CastMember,
		type CastRow
	} from "./castPool"
	import CastAvatar from "./cast/CastAvatar.svelte"
	import CastDuplicatesPanel from "./cast/CastDuplicatesPanel.svelte"
	import DeleteCastMemberModal from "./cast/DeleteCastMemberModal.svelte"
	import {
		castMaskedWarning,
		deletedMemberToast,
		deleteCastAmendment,
		fileCastAmendment,
		fileCastVersion,
		laterVersionCount,
		laterVersionsToast,
		updateCastAmendment,
		type PrivateLoreChoice
	} from "./cast/castSave"
	import {
		lineName,
		maskedFields,
		maskingAmendment
	} from "./editor/entrySave"
	import { awaitReply, isReplyTimeout } from "$lib/client/utils/awaitReply"
	import EntryEarmarkNotice from "./editor/EntryEarmarkNotice.svelte"
	import { askEntryEarmark } from "./editor/entryEarmark"
	import { v4 as uuid } from "uuid"
	import { toastUnsaved } from "$lib/client/utils/toastUnsaved"
	import CastMemberForm from "./cast/CastMemberForm.svelte"
	import { castFaceSrc } from "./cast/memberFace"
	import PresencesPanel from "./cast/PresencesPanel.svelte"
	import CastRelationships from "./cast/CastRelationships.svelte"
	import {
		castHeaderLine,
		castReadInLine,
		castRowSentence,
		reviewLine
	} from "./cast/castRelationships"
	import { stateBadge, visibilityBadge } from "./cast/castVocabulary"
	import { offeredCards } from "./cast/offeredCards"
	import { changedFields } from "$lib/shared/lorebooks/amendments"
	import {
		rowsReadingOnLine,
		type Line
	} from "$lib/shared/lorebooks/lineReading"
	import { formatDate } from "./sections/historyDates"
	import {
		castChangesWords,
		castDeleteSentence,
		castLaterCount,
		castNewVersionSave,
		castTakenAt,
		castVersionAt,
		castVersionSave,
		castVersions,
		type CastVersion
	} from "./cast/castVersions"
	import { rowAtVersion } from "./cast/castVersionRead"
	import VersionRail from "./time/VersionRail.svelte"
	import CastMemory from "./time/CastMemory.svelte"
	import LinePickerDialog from "./navigator/LinePickerDialog.svelte"
	import type {
		MemoryDrawingIn,
		MemoryMember
	} from "$lib/shared/lorebooks/castMemoryBands"
	import { showsAdvancedControls } from "$lib/client/advancedControls"
	import type { CastMemory as CastMemoryValue } from "$lib/shared/lorebooks/castMemory"
	import VersionDateDialog from "./time/VersionDateDialog.svelte"
	import { openBookTime } from "./time/bookTime.svelte"
	import { editsToVersionLabel, momentOfVersion } from "./time/entryVersions"
	import { parseMoment } from "./time/moment"
	import type { StoryClock, StoryDate } from "$lib/shared/lorebooks/storyDate"
	import EditHistory from "./editHistory/EditHistory.svelte"
	import { RESTORE_BLOCKED_UNSAVED } from "./editHistory/editHistoryCopy"
	import {
		edgesOnLine,
		laterLabel as laterLabelOf,
		splitByMoment,
		type DatedEntryLike
	} from "./graphs/asOf"
	import {
		castKey,
		graphEdges,
		graphNodes,
		nodeNames,
		panelEdges,
		type GraphEdge
	} from "./graphs/graphModel"
	import { loreRoute } from "./loreRoute.svelte"
	import {
		momentKey,
		reduce,
		type LoreLens
	} from "$lib/shared/lorebooks/loreRoute"
	import { getBookRelationships } from "./relationships.svelte"
	import { getBookData } from "./bookData.svelte"
	import {
		BookKnowledge,
		setBookKnowledge,
		socketKnowledgeApi
	} from "./knowledge/bookKnowledge.svelte"
	import KnowsPool from "./knowledge/KnowsPool.svelte"
	import { knowsCount } from "./knowledge/knowsPool"
	import type { EntryDecisions } from "./markers"
	import { CHARACTER_LORE_DOOR } from "./sections"
	import type { PoolSource } from "./sections/types"

	/**
	 * Cast: everyone the book's world holds, and the lore private to each.
	 *
	 * The list column is the cast; the editor column is one member's page,
	 * in four tabs: Member (their identity, standing, presences and dated
	 * changes), Lore (what is anchored to them, with the Character Lore
	 * editor opening in place when one is picked), Relationships, and
	 * Timeline (the scenes they are in). The inspector
	 * carries the two review surfaces that act on the cast as a whole:
	 * suggestions the story has earned, and pairs that may be one person.
	 */
	interface Props {
		lorebookId: number
		mode: "desk" | "compact"
		/**
		 * The lens the board is drawn through: Cards is the portrait grid
		 * (note 11), every other drawing lens the roster.
		 */
		lens?: LoreLens
		hasUnsavedChanges: boolean
		/** What the newest run of the attached session read in, by entry id. */
		decisions?: EntryDecisions | null
		/** Opens the graph lens on a member. Absent when graphs are off. */
		onViewRelationships?: (castId: number) => void
		/**
		 * The book's cast overlays, as a function over rows.
		 *
		 * This board keeps its own copy of the members (its own socket
		 * conversation), so it is handed the RESOLVER rather than resolved
		 * rows — the same seam `EntryWorkspace` uses, for the same reason.
		 */
		resolveCast?: <T extends { id: number }>(
			rows: readonly T[],
			/**
			 * Read the member as they will stand after a base save of `fields`
			 * (the masked-save warning). The shell's resolver takes it.
			 */
			write?: { castId: number; fields: Record<string, unknown> }
		) => T[]
		/** One member's overlays, for their own account of them. */
		castAmendmentsFor?: (castId: number) => Sockets.Amendments.CastRow[]
		/** The moment being read. Absent is now, where a save is just a save. */
		moment?: string
		/**
		 * Every placement in the book, for the member page's own panel.
		 *
		 * ⚠ The whole book's, not this member's: the panel filters, and the
		 * hub already holds one copy that the roster popover and the Lives lens
		 * read from. A second, narrower copy is a second source of truth.
		 */
		presences?: readonly Sockets.Amendments.Presence[]
		/**
		 * The line being read (`lineOf`, the shell's), with its ancestor
		 * chain: what the member page reads, and the line a placement or a
		 * lore entry is written on. Required: a mount that forgot it would
		 * read main while the reader is on a branch.
		 */
		line: Line
		/** That line's name, for the sentence that says where it lands. */
		branchName?: string | null
		/**
		 * Opens the Suggestions panel on a tab — a Loose ends row for a cast
		 * suggestion (note 5). `n` makes a second press a new request.
		 */
		suggestionsRequest?: {
			tab: "suggestions" | "duplicates"
			n: number
		} | null
		/** Whether the memory drawing's lines dialog is open; the host above the desk/compact switch binds it so the dialog outlives a remount. */
		memoryLinesOpen?: boolean
	}

	let {
		lorebookId,
		mode,
		lens = "list",
		hasUnsavedChanges = $bindable(false),
		memoryLinesOpen = $bindable(false),
		decisions = null,
		onViewRelationships,
		suggestionsRequest = null,
		resolveCast,
		castAmendmentsFor,
		moment,
		presences = [],
		line,
		branchName = null
	}: Props = $props()

	/** The line a write lands on. NULL = main. */
	let branchId = $derived(line.branchId)

	const socket = useTypedSocket()

	/** A character lore row as the wire sends it: an id, and the line it is on. */
	type LoreRow = PoolSource & { id: number; branchId?: number | null }

	/**
	 * The book, as the workspace holds it (plan B4): the board asks for none
	 * of it on mount and keeps no copy — the cast, the history that dates a
	 * link, the suggestions, the possible duplicates and the character lore
	 * are the workspace's, which already asked when the book opened and
	 * hears every cascade (a member deleted or absorbed included).
	 */
	const book = getBookData()
	/**
	 * A shared book is read-only (PLAN-private-messages §6.7): no New, no
	 * suggestions to accept, no lore or member writes — every member page
	 * still reads.
	 */
	let readOnly = $derived(book.readOnly)
	/**
	 * The member's linked card, when the reader owns it: both the "Edit the
	 * card" button (their own book) and the guest line's "Edit my card" (a
	 * book that is not theirs) open it in Characters. Absent outside the
	 * shell, there is no button.
	 */
	const userCtx: { user?: { id: number } | null } | undefined =
		getContext("userCtx")
	const panelsCtx = getContext<PanelsCtx | undefined>("panelsCtx")
	const userSettingsCtx = getContext<UserSettingsCtx | undefined>(
		"userSettingsCtx"
	)
	let advanced = $derived(showsAdvancedControls(userSettingsCtx?.settings))
	let castRows = $derived(book.cast as unknown as CastRow[])
	/**
	 * The book's relationships and cast rows: the workspace's ONE copy (plan
	 * places-graph B3, review round), never a read of this panel's own. The
	 * store hears the three relationship pushes for the open book, so a tie
	 * drawn anywhere shows here without a re-read.
	 */
	const rels = getBookRelationships()
	let graphRows = $derived(rels.nodes)
	/** Every history entry the book holds, on every line — what dates a link. */
	let historyEntries = $derived(
		(book.rawRows[HISTORY_TYPE_ID] ?? []) as unknown as DatedEntryLike[]
	)
	/**
	 * The links the line being read draws (`edgesOnLine`, the graph lens's
	 * own filter): its own, each ancestor's up to its fork cut, never a
	 * sibling's. The member list's counts, the Relationships panel and its
	 * moment sentence all read these, so this page and the graph lens agree
	 * about who is tied to whom.
	 */
	let relationships = $derived(edgesOnLine(rels.all, line, historyEntries))
	/**
	 * How many links each member is an end of on EVERY line: what deleting
	 * them takes, since a delete removes their links from every line.
	 */
	let bookEdgeCounts = $derived(edgeCountsOf(rels.all))
	let suggestions = $derived(book.suggestions)
	let duplicates = $derived(book.duplicates)
	/**
	 * Edges this session made, by id.
	 *
	 * ⚠ `SvelteSet`, not `$state(new Set())` — a plain Set in `$state` does not
	 * make `.add()`/`.delete()` reactive, so a Keep would never clear the mark.
	 */
	const newEdgeIds = new SvelteSet<number>()
	let characterList: Sockets.Characters.List.Response["characterList"] =
		$state([])
	let loreEntries = $derived(
		(book.rawRows[CHARACTER_LORE_TYPE_ID] ?? []) as LoreRow[]
	)
	/** Until the cast has arrived, an empty list is "not yet", not "nobody". */
	let loading = $derived(!book.loaded("cast"))

	let search = $state("")
	let newMenuOpen = $state(false)
	let addingBackground = $state(false)
	let backgroundName = $state("")

	/** Which member a picker is about to write to; null means it creates one. */
	let linkTargetId = $state<number | null>(null)
	let characterPickerOpen = $state(false)

	let deleteTarget = $state<CastMember | null>(null)
	/** The delete pre-check's counts for `deleteTarget`; null while asked. */
	let deleteCheck =
		$state<Sockets.NarrativeGraph.CheckNodeMergeReferences.Response | null>(
			null
		)
	let deleteCheckError = $state<string | null>(null)
	let deleting = $state(false)
	/**
	 * How the picker's card is written to `linkTargetId`: dated from the
	 * moment being read, or to the member outright (#115).
	 */
	let linkHow = $state<"amend" | "base">("base")

	let memberDirty = $state(false)
	/** Changes after each save of the open member: its Edit history asks again. */
	let memberSaveTick = $state(0)
	let loreDraft = $state<Record<string, any> | null>(null)
	let loreDraftKey = $state<string | null>(null)
	/** The lore draft as it was BUILT — the other half of every diff. */
	let lorePristine = $state<Record<string, any> | null>(null)
	let creatingLore = $state(false)
	let awaitingSave = $state<string | null>(null)
	/** The lore editor's ⋯: the entry's marks, Pinned and Off. */
	let loreMenuOpen = $state(false)

	/** The member page's tab; see `lastMemberTab`. */
	let rememberedTab = $state<string>(lastMemberTab)
	$effect(() => {
		lastMemberTab = rememberedTab
	})
	// The tab shown is `memberTab`, beside the knowledge store below.

	let inspectorTab = $state<"suggestions" | "duplicates">("suggestions")
	/**
	 * Whether the book's review panel — suggested members and possible
	 * duplicates — is open. One place per book, opened from the roster's
	 * header (note 8), never repeated under every member's page.
	 */
	let reviewOpen = $state(false)
	let suggestionsRequestSeen = 0
	$effect(() => {
		const want = suggestionsRequest
		if (!want || want.n === suggestionsRequestSeen) return
		suggestionsRequestSeen = want.n
		reviewOpen = true
		inspectorTab = want.tab
	})

	let route = $derived(loreRoute.route)
	/**
	 * The members as they READ at the moment, on the line being read.
	 *
	 * Everything below draws from this rather than from `castRows`: the list,
	 * the editor and the card. A member whose card was swapped at Y20 is a
	 * different person on screen before and after Y20, which is the whole
	 * point of the ruling.
	 */
	let resolvedCast = $derived.by(() => {
		const rows = resolveCast ? resolveCast(castRows) : castRows
		if (rows === castRows) return rows
		// ⚠ **Re-join the card when an overlay moved it.** `characterId` is a
		// column like any other, so the resolver swaps it happily — but the
		// list draws the NAME from the joined `character` object and the kind
		// from the id. Leaving the join behind would show the new card's kind
		// under the old card's name, which is worse than not resolving at all.
		return rows.map((row) => withCard(row))
	})
	/** The member's card joined to match the version's `characterId`, as the list draws it. */
	function withCard<T extends { id: number; characterId?: number | null }>(
		row: T
	): T {
		const base = castRows.find((b) => b.id === row.id)
		if (!base || row.characterId === base.characterId) return row
		const card = characterList.find((c) => c.id === row.characterId)
		return { ...row, character: (card ?? null) as any }
	}
	/**
	 * The character lore on the line being read. `entries:list` answers with
	 * every line's rows (its reply reaches every view of the book), so the
	 * member page keeps to its line as the pool does — a sibling line's lore
	 * is somebody else's story.
	 */
	let loreOnLine = $derived(rowsReadingOnLine(loreEntries, line))
	let pool = $derived(castPool(resolvedCast, loreOnLine, search))
	let allMembers = $derived(castPool(resolvedCast, loreOnLine).members)
	let selectedMember = $derived(
		route.castId != null
			? (allMembers.find((m) => m.id === route.castId) ?? null)
			: null
	)
	let selectedRow = $derived(
		selectedMember
			? (resolvedCast.find((r) => r.id === selectedMember.id) ?? null)
			: null
	)
	let ownCardId = $derived(
		selectedRow?.characterId != null &&
			userCtx?.user?.id != null &&
			selectedRow.character?.userId === userCtx.user.id
			? selectedRow.characterId
			: null
	)
	let canOpenCard = $derived(ownCardId != null && !!panelsCtx)
	/**
	 * **Copy to my characters**: the member as a card of the viewer's own,
	 * opened in Characters. Only the copy THIS page asked for opens; a refusal
	 * is said by Layout's catch-all and only re-arms the button.
	 */
	let copyPending = $state(false)
	function copyToMyCharacters() {
		if (!selectedMember || copyPending) return
		copyPending = true
		socket.emit("characters:duplicate", {
			castMemberId: selectedMember.id
		})
	}
	$effect(() =>
		declareInterest<"characters:duplicate">(
			"characters:duplicate",
			(msg) => {
				if (!copyPending) return
				copyPending = false
				const id = msg.character?.id
				if (id && panelsCtx) {
					panelsCtx.digest.characterId = id
					panelsCtx.openPanel({ key: "characters", toggle: false })
				}
			}
		)
	)
	$effect(() =>
		declareInterest<"characters:duplicate:error">(
			"characters:duplicate:error",
			() => (copyPending = false)
		)
	)
	function openOwnCard() {
		if (ownCardId == null || !panelsCtx) return
		panelsCtx.digest.characterId = ownCardId
		panelsCtx.openPanel({ key: "characters", toggle: false })
	}
	let anchoredLore = $derived(
		selectedMember ? (pool.lore.get(selectedMember.id) ?? []) : []
	)
	let selectedLore = $derived(
		route.entryId != null
			? (loreEntries.find((e) => e.id === route.entryId) ?? null)
			: null
	)
	let editorOpen = $derived(!!selectedMember || creatingLore)
	/**
	 * Lore open with no member page to hold it — an entry addressed with no
	 * member — fills the editor column by itself; otherwise it opens in the
	 * member page's Lore tab.
	 */
	let loreAlone = $derived(!!loreDraft && !(selectedMember && selectedRow))

	let bindingsForEditor = $derived(resolvedCast as BindingWithRelations[])

	/** Alias rows fold into the parent they were absorbed into. */
	let parentNodes = $derived(graphRows.filter((n) => !n.parentNodeId))
	/** Every edge, split into what has happened by the moment and what has not. */
	let momentSplit = $derived(
		splitByMoment(relationships, route.moment, historyEntries)
	)
	let graph = $derived(
		graphNodes({
			cast: parentNodes,
			relationships,
			scopeEntries: []
		})
	)
	let nodeKeys = $derived(new Set(graph.map((n) => n.key)))
	let allEdges = $derived(graphEdges(relationships, nodeKeys, newEdgeIds))
	let names = $derived(nodeNames(graph))
	let inStoryIds = $derived(new Set(momentSplit.inStory.map((r) => r.id)))

	/** How many edges each member is an end of. */
	function edgeCountsOf(
		edges: readonly (typeof rels.all)[number][]
	): Map<number, number> {
		const counts = new Map<number, number>()
		for (const rel of edges) {
			// An edge from someone to themselves is one relationship, not two.
			const ends = new Set<number>()
			if (rel.from.kind === "cast") ends.add(rel.from.bindingId)
			if (rel.to.kind === "cast") ends.add(rel.to.bindingId)
			for (const id of ends) counts.set(id, (counts.get(id) ?? 0) + 1)
		}
		return counts
	}

	/** How many links each member is an end of on this line, for their row. */
	let edgeCounts = $derived(edgeCountsOf(relationships))

	/**
	 * Each member's face as they read at the moment — name, kind and their
	 * own face when retold, else the linked card's avatar — by id and by graph key, for the list's rows and
	 * cards (note 7, 11) and the far end of a relationship (note 9).
	 */
	let faces = $derived(
		new Map<number, CastFace>(
			resolvedCast.map((row) => {
				const member = toCastMember(row)
				return [
					row.id,
					{
						id: row.id,
						name: member.name,
						kind: member.kind,
						// Their face when retold, else the card's avatar.
						src: castFaceSrc(row, row.character as any)
					}
				]
			})
		)
	)
	function faceOfKey(key: string): CastFace | undefined {
		const match = /^cast#(\d+)$/.exec(key)
		return match ? faces.get(Number(match[1])) : undefined
	}

	let selectedEdges = $derived(
		selectedMember
			? panelEdges(castKey(selectedMember.id), allEdges, names)
			: []
	)
	let selectedInStory = $derived(
		selectedEdges.filter((row) => inStoryIds.has(row.edge.id)).length
	)

	/** An edge the moment has not reached, or null once it has. */
	function laterFor(edge: GraphEdge): string | null {
		if (!route.moment) return null
		return inStoryIds.has(edge.id)
			? null
			: laterLabelOf(edge, historyEntries)
	}

	/** Whether the newest run read any of a member's lore into the prompt. */
	function readInFor(memberId: number): boolean {
		if (!decisions) return false
		return (pool.lore.get(memberId) ?? []).some(
			(entry) => decisions![entry.id] === "fired"
		)
	}

	let pendingSuggestions = $derived(
		suggestions.filter((s) => s.status === "pending")
	)

	let headerLine = $derived(
		castHeaderLine({
			members: allMembers.length,
			suggested: pendingSuggestions.length,
			duplicates: duplicates.length
		})
	)

	/** What the review panel holds, which the roster's Suggestions button counts. */
	let reviewCount = $derived(pendingSuggestions.length + duplicates.length)

	function toggleReview() {
		reviewOpen = !reviewOpen
		// Land on the tab that has something in it.
		if (reviewOpen && pendingSuggestions.length === 0 && duplicates.length)
			inspectorTab = "duplicates"
	}

	let outstanding = $derived(
		reviewLine({
			suggestions: pendingSuggestions.map((s) => s.surface || s.name),
			duplicates: duplicates.map(
				(c) => [c.nameA, c.nameB] as [string, string]
			)
		})
	)

	let loreDirty = $derived.by(() => {
		if (!loreDraft) return false
		if (creatingLore)
			return !!loreDraft.name?.trim() || !!loreDraft.content?.trim()
		if (!lorePristine) return false
		return (
			JSON.stringify(lorePristine) !==
			JSON.stringify($state.snapshot(loreDraft))
		)
	})

	$effect(() => {
		hasUnsavedChanges = memberDirty || loreDirty
	})

	// The draft follows the selection and only the selection: re-deriving it on
	// every list arrival would discard what is being typed.
	$effect(() => {
		const key = creatingLore
			? "new"
			: selectedLore
				? `entry#${selectedLore.id}`
				: null
		if (key === loreDraftKey) return
		loreDraftKey = key
		// Lore opens where it is listed: the member page's Lore tab.
		if (key) rememberedTab = "lore"
		if (creatingLore) return
		loreDraft = selectedLore
			? CHARACTER_LORE_DOOR.toDraft(selectedLore)
			: null
		lorePristine = loreDraft ? { ...$state.snapshot(loreDraft) } : null
	})

	// A member the book does not hold is not a page to be on.
	$effect(() => {
		if (loading || route.castId == null) return
		if (!castRows.some((r) => r.id === route.castId))
			void loreRoute.navigate({ type: "openCastMember", castId: null })
	})

	function discardLoreDraft() {
		creatingLore = false
		loreDraft = null
		lorePristine = null
		loreDraftKey = null
	}

	/**
	 * The person said Discard and the member's form is about to go (another
	 * member, or none): drop both drafts AND the bound flags now, as the entry
	 * editor's `discardDraft` does, so the move's own guard does not ask a
	 * second time about changes that were just thrown away. Only for moves
	 * that take the member form away — a lore move keeps it mounted, its
	 * draft with it.
	 */
	function discardMemberDrafts() {
		discardLoreDraft()
		memberDirty = false
		hasUnsavedChanges = false
	}

	async function selectMember(id: number) {
		if (!(await loreRoute.confirmLeave())) return
		discardMemberDrafts()
		void loreRoute.navigate({ type: "openCastMember", castId: id })
	}

	async function selectLore(entry: LoreRow) {
		if (!(await loreRoute.confirmLeave())) return
		discardLoreDraft()
		void loreRoute.navigate({ type: "openEntry", entryId: entry.id })
	}

	async function closeLore() {
		if (!(await loreRoute.confirmLeave())) return
		const wasCreating = creatingLore
		discardLoreDraft()
		if (!wasCreating) void loreRoute.navigate({ type: "back" })
	}

	async function closeMember() {
		if (!(await loreRoute.confirmLeave())) return
		discardMemberDrafts()
		void loreRoute.navigate({ type: "openCastMember", castId: null })
	}

	async function startLore() {
		if (!selectedMember) return
		if (!(await loreRoute.confirmLeave())) return
		discardLoreDraft()
		creatingLore = true
		loreDraftKey = "new"
		rememberedTab = "lore"
		loreDraft = {
			...CHARACTER_LORE_DOOR.newDraft(lorebookId),
			lorebookBindingId: selectedMember.id
		}
		lorePristine = { ...$state.snapshot(loreDraft) }
	}

	/**
	 * A refusal Layout's `:error` catch-all has already toasted is not toasted
	 * again; a reply that never came is said here, because nothing else will.
	 */
	function reportUnanswered(err: unknown, title: string) {
		if (isReplyTimeout(err))
			notify.error({
				title,
				description:
					"The server did not answer in time. Your changes are still here."
			})
	}

	/**
	 * The sentence that says why Save is off: a run in progress was shown this
	 * lore and may still replace its text. Asked when it opens, on Check again,
	 * and once after a refused save; never polled. An answer that comes back
	 * after the form has moved on is dropped.
	 */
	let loreEarmarkNotice = $state<string | null>(null)
	let loreEarmarkChecking = $state(false)
	let loreEarmarkTicket = 0

	async function checkLoreEarmark(entryId: number, onlySentence = false) {
		const ticket = ++loreEarmarkTicket
		loreEarmarkChecking = true
		const notice = await askEntryEarmark(socket, lorebookId, entryId)
		if (ticket !== loreEarmarkTicket || loreDraftKey !== `entry#${entryId}`)
			return
		loreEarmarkChecking = false
		if (notice !== null || !onlySentence) loreEarmarkNotice = notice
	}

	$effect(() => {
		const key = loreDraftKey
		const mayAsk = !readOnly && !!key?.startsWith("entry#")
		untrack(() => {
			loreEarmarkTicket++
			loreEarmarkNotice = null
			loreEarmarkChecking = false
			if (mayAsk)
				void checkLoreEarmark(Number(key!.slice("entry#".length)))
		})
	})

	/** A lore write of ours is on its way; Save stands down meanwhile. */
	let loreSaving = $state(false)
	const trimmed = (v: unknown) => (typeof v === "string" ? v.trim() : "")

	/**
	 * Character lore, saved the way the entry editor saves an entry.
	 *
	 * ⚠ A create keeps the draft until the row exists: a refusal or a lost
	 * reply must not throw the author's text away. An update writes only what
	 * changed (`changedFields` against the draft as built), and the toast
	 * waits for the server — the channel's own create/update echoes say
	 * nothing, so one save is one toast.
	 */
	async function saveLore() {
		if (!loreDraft || loreSaving) return
		if (!CHARACTER_LORE_DOOR.validate(loreDraft, loreEntries, true)) return
		const payload = $state.snapshot(loreDraft) as Record<string, any>
		if (creatingLore) {
			// ⚠ Lore created while reading a line belongs to that line, as a
			// new entry does in the entry editor.
			if (branchId != null) payload.branchId = branchId
			awaitingSave = "new"
			loreSaving = true
			let created: Sockets.Entries.Create.Response
			try {
				created = await awaitReply({
					socket,
					event: "entries:create",
					params: {
						entry: {
							...payload,
							typeId: CHARACTER_LORE_TYPE_ID,
							lorebookId
						} as any
					},
					replyKey: interestKey("entries:create", lorebookId),
					errorEvent: "entries:create:error",
					fallbackError: "The lore could not be created.",
					match: (data) =>
						data.entry?.lorebookId === lorebookId &&
						data.entry.typeId === CHARACTER_LORE_TYPE_ID &&
						trimmed(data.entry.name) === trimmed(payload.name) &&
						trimmed(data.entry.content) === trimmed(payload.content)
				})
			} catch (err) {
				loreSaving = false
				if (awaitingSave === "new") awaitingSave = null
				toastUnsaved(err, "Character lore was not created")
				return
			}
			loreSaving = false
			notify.success({ title: "Character lore created" })
			// Still the create the author sent? Then open what it became.
			if (awaitingSave !== "new") return
			awaitingSave = null
			if (!creatingLore || loreDraftKey !== "new") return
			discardLoreDraft()
			void loreRoute.navigate({
				type: "openEntry",
				entryId: created.entry.id
			})
			return
		}
		const id = payload.id as number
		const fields = changedFields(payload, lorePristine ?? {})
		if (!Object.keys(fields).length) {
			notify.error({ title: "Nothing has changed" })
			return
		}
		const key = `entry#${id}`
		awaitingSave = key
		loreSaving = true
		try {
			await awaitReply({
				socket,
				event: "entries:update",
				params: {
					entry: {
						...fields,
						id,
						typeId: CHARACTER_LORE_TYPE_ID
					} as any
				},
				replyKey: interestKey("entries:update", lorebookId),
				errorEvent: "entries:update:error",
				fallbackError: "The lore could not be saved.",
				match: (data) => data.entry?.id === id
			})
		} catch (err) {
			loreSaving = false
			if (awaitingSave === key) awaitingSave = null
			reportUnanswered(err, "Character lore was not saved")
			if (!isReplyTimeout(err)) void checkLoreEarmark(id, true)
			return
		}
		loreSaving = false
		// The draft itself is settled by the channel's `onUpdated`, which
		// hears the same reply; this only says how it went.
		notify.success({ title: "Character lore saved" })
	}

	/**
	 * The date being read, when one is. `null` is now.
	 *
	 * At now there is no choice to offer: every dated amendment already
	 * applies, so "from now on" and "change the member" are one sentence.
	 */
	let momentDate = $derived(parseMoment(moment))

	/**
	 * 🚧 Who knows which entry, for the Knows tab: the book's one store, the
	 * reading the member page is at, and the member shown. A reader of a shared
	 * book never asks; one the server refuses (a session member) never gets
	 * the marks, so is offered no tab and sees no refusal.
	 */
	const knowledge = new BookKnowledge(socketKnowledgeApi(socket))
	setBookKnowledge(knowledge)
	$effect(() => {
		if (readOnly) return
		return knowledge.open(lorebookId)
	})
	$effect(() => {
		knowledge.showMember(
			knowledge.loaded && selectedMember ? selectedMember.id : null,
			{
				branchId: line.branchId ?? null,
				moment: momentDate
					? {
							year: momentDate.year,
							month: momentDate.month ?? null,
							day: momentDate.day ?? null
						}
					: null
			}
		)
	})
	let knowsOffered = $derived(knowledge.loaded)
	/** The tab shown: a remembered Knows tab this reader is not offered is Member. */
	let memberTab = $derived(
		rememberedTab === "knows" && !knowsOffered ? "member" : rememberedTab
	)
	/** The book's entries on the line, as the Knows pool lists them. */
	let knowsEntries = $derived(
		Object.entries(book.rows).flatMap(([typeId, rows]) =>
			rows
				.filter((r) => !r.archived)
				.map((r) => ({
					id: r.id as number,
					name: typeof r.name === "string" ? r.name : "",
					typeId
				}))
		)
	)

	/**
	 * The Timeline tab: the scenes the member is in, on the line being read
	 * (the workspace's scenes, already scoped to it), dated by the history
	 * entries they were compiled into.
	 */
	let timelineRows = $derived.by(() => {
		if (!selectedMember) return []
		// 🚧 No timeline: undated, and in the order played — by the first
		// message each scene holds (message ids only grow), then capture.
		if (!book.timelineEnabled) {
			const scenes = book.scenes as unknown as TimeSceneRow[]
			const first = (id: number) => {
				const ids = scenes.find((s) => s.id === id)?.selectedMessageIds
				return ids?.length ? Math.min(...ids) : Infinity
			}
			return memberScenes({
				castId: selectedMember.id,
				scenes,
				entries: []
			}).sort((a, b) => first(a.id) - first(b.id) || a.id - b.id)
		}
		return memberScenes({
			castId: selectedMember.id,
			scenes: book.scenes as unknown as TimeSceneRow[],
			entries: historyEntries,
			at: momentDate
		})
	})

	let memberTabs = $derived<PanelTab[]>([
		{ value: "member", label: "Member", icon: Icons.IdCard },
		{
			value: "lore",
			label: "Lore",
			icon: Icons.ScrollText,
			count: anchoredLore.length
		},
		...(knowsOffered
			? [
					{
						value: "knows",
						label: "Knows",
						icon: Icons.BookKey,
						count: knowledge.memberRowsLoaded
							? knowsCount(knowledge.memberRows)
							: undefined
					}
				]
			: []),
		{
			value: "relationships",
			label: "Relationships",
			icon: Icons.HeartHandshake,
			count: selectedEdges.length
		},
		{ value: "timeline", label: "Timeline", icon: Icons.History },
		{ value: "sprites", label: "Sprites", icon: Icons.Drama },
		{ value: "gallery", label: "Gallery", icon: Icons.Images }
	])

	/** A scene opens under Scenes, addressed under its history entry. */
	async function openScene(row: MemberScene) {
		if (!(await loreRoute.confirmLeave())) return
		discardMemberDrafts()
		void loreRoute.navigate({
			type: "openEntry",
			scope: "scenes",
			entryId: row.historyEntryId,
			sceneId: row.id,
			castId: null
		})
	}

	/**
	 * The moment the member's form is being typed at, which is where its
	 * "Save as of" files (plan B7): it follows the bar while the form is
	 * clean, and keeps the moment the typing began at once it is not — a
	 * change typed at A and saved after the bar moved to B files at A.
	 */
	let memberMoment = $state<StoryDate | null>(null)
	$effect(() => {
		const at = momentDate
		if (!memberDirty) memberMoment = at
	})

	/** The cast version the Member tab shows. */
	let shownCastVersionId = $derived(
		selectedMember
			? (castRows.find((r) => r.id === selectedMember!.id)
					?.castVersionId ?? null)
			: null
	)

	/**
	 * The member's versions on the rail, when the book keeps a timeline.
	 * `storedRow` is the row as the server sent it, never the resolved one:
	 * `rowAtVersion` folds the versions over it itself.
	 */
	let railed = $derived(
		book.timelineEnabled && !!selectedMember && !!castAmendmentsFor
	)
	let storedRow = $derived(
		selectedMember
			? (castRows.find((r) => r.id === selectedMember.id) ?? null)
			: null
	)
	let memberChanges = $derived(
		railed && selectedMember ? castAmendmentsFor!(selectedMember.id) : []
	)
	let castRail = $derived(
		railed && storedRow
			? castVersions({
					baseVersionId: storedRow.baseVersionId ?? null,
					rows: memberChanges,
					line
				})
			: null
	)
	let castInForce = $derived(
		castRail && storedRow
			? castVersionAt({
					versions: castRail.versions,
					rows: memberChanges,
					line,
					moment: momentDate,
					shownVersionId: storedRow.castVersionId ?? null
				})
			: null
	)
	/** The version in force at the lorebook's present on the line being read. */
	let castInForceNow = $derived(
		castRail && storedRow
			? castVersionAt({
					versions: castRail.versions,
					rows: memberChanges,
					line,
					moment: null,
					shownVersionId: storedRow.castVersionId ?? null
				})
			: null
	)
	/** The lorebook's lines for *Remembers as of*: main first. */
	let memoryLines = $derived([
		{ id: null as number | null, name: openBookTime.lineName(null) },
		...openBookTime.branches.map((b) => ({ id: b.id, name: b.name }))
	])
	const EMPTY_MEMORY: CastMemoryValue = {
		remembersAsOf: null,
		nothingBefore: null
	}
	/**
	 * A version picked on the rail that is not the one in force at its date (a
	 * second node at a shared date) stays selected while the route's moment is
	 * the one the pick set.
	 */
	let pickedKey = $state<string | null>(null)
	let pickedMoment = $state<string | undefined>(undefined)
	let castSelected = $derived.by(() => {
		if (!castRail || !castInForce) return null
		if (pickedKey && route.moment === pickedMoment) {
			const picked = castRail.versions.find((v) => v.key === pickedKey)
			if (picked) return picked
		}
		return castInForce
	})
	/** From the beginning with a base version: its Memory is the base's, saved on the base id. */
	let memoryOnBase = $derived(
		castSelected?.kind === "beginning" && castSelected.versionId != null
	)
	/** The Memory the fold shows: the version's own, or the base's on From the beginning. */
	let memoryShown = $derived(
		memoryOnBase
			? (storedRow?.baseMemory ?? EMPTY_MEMORY)
			: (castSelected?.row?.memory ?? EMPTY_MEMORY)
	)
	/** The one save of the shown version's Memory: the fold and the drawing both send it. */
	function saveShownMemory(memory: Partial<CastMemoryValue>) {
		return updateCastAmendment(socket, {
			lorebookId,
			id: castSelected!.versionId!,
			subject: "cast",
			memory
		})
	}
	let memoryLinesMounted = $state(untrack(() => memoryLinesOpen))
	/** This component's root, for the focus the lines dialog returns to. */
	let castRoot = $state<HTMLElement>()
	/**
	 * What the lines dialog draws: the opened member's Memory as the fold
	 * shows it, and each other member's Memory in force at the present of the
	 * line being read.
	 */
	let memoryDrawing = $derived.by((): MemoryDrawingIn | null => {
		if (!selectedMember || !castSelected) return null
		const others: MemoryMember[] = []
		for (const m of allMembers) {
			if (m.id === selectedMember.id) continue
			const row = castRows.find((r) => r.id === m.id)
			const rows = castAmendmentsFor?.(m.id) ?? []
			const { versions } = castVersions({
				baseVersionId: row?.baseVersionId ?? null,
				rows,
				line
			})
			const node = castVersionAt({
				versions,
				rows,
				line,
				moment: null,
				shownVersionId: row?.castVersionId ?? null
			})
			const memory =
				node.kind === "beginning"
					? (row?.baseMemory ?? EMPTY_MEMORY)
					: (node.row?.memory ?? EMPTY_MEMORY)
			if (memory.remembersAsOf || memory.nothingBefore)
				others.push({ castId: m.id, name: m.name, memory })
		}
		return {
			opened: {
				castId: selectedMember.id,
				name: selectedMember.name,
				memory: memoryShown
			},
			others,
			onSave: readOnly ? undefined : saveShownMemory
		}
	})
	/** The version the draft is being typed on; follows the selection while the form is clean. */
	let draftVersionKey = $state<string | null>(null)
	let draftVersion = $derived(
		castRail
			? (castRail.versions.find((v) => v.key === draftVersionKey) ??
					castSelected)
			: null
	)
	/**
	 * Changes after every save of the member and whenever the selected
	 * version's row changes on the wire: the edit history asks again on either.
	 */
	let editsToken = $derived(
		`${memberSaveTick}:${castSelected?.row?.updatedAt ?? ""}`
	)
	/** The member form, for the two things the page asks of it. */
	let memberForm:
		| { discard(): void; saveNewAt(date: StoryDate): Promise<boolean> }
		| undefined = $state()
	/** Why Save is off for the version being typed on; null = on. */
	let saveOff = $derived.by(() => {
		const v = draftVersion
		if (!v) return null
		// 🚧
		if (!v.own)
			return `This version belongs to ${openBookTime.lineName(v.branchId)}; open it on ${openBookTime.lineName(v.branchId)} to change it.`
		// 🚧
		if (v.locked)
			return "A session wrote this version: it can be deleted here, not edited."
		// 🚧 A member with no first version has nothing for From the beginning to write.
		if (v.kind === "beginning" && v.versionId == null)
			return "This cast member has no first version to save; save a new version instead."
		return null
	})
	/** 🚧 A cast version that changes nothing is refused by the server. */
	const CHANGE_FIRST =
		"Change something first: a version holds what differs from the one before."
	let addBlocked = $derived(memberDirty ? null : CHANGE_FIRST)
	/** The version the form shows, as the form's row. */
	let railRow = $derived(
		railed && storedRow && castRail && castSelected
			? withCard(rowAtVersion(storedRow, castRail.versions, castSelected))
			: null
	)

	/** The moment the draft's version was last in force at. */
	let momentOfDraft: string | undefined
	let askingMoment = false
	// One selection: the moment bar and the rail. A moment that changes the
	// version shown under unsaved edits is asked about once.
	$effect(() => {
		const key = castSelected?.key ?? null
		const at = route.moment
		const isDirty = memberDirty
		const isRailed = railed
		untrack(() => {
			if (!isRailed || !isDirty || key === draftVersionKey) {
				if (!isDirty) draftVersionKey = key
				momentOfDraft = at
				return
			}
			if (askingMoment) return
			askingMoment = true
			const back = momentOfDraft
			void loreRoute.confirmLeave().then((leave) => {
				askingMoment = false
				if (leave) discardForm()
				else
					loreRoute.set(
						reduce(loreRoute.route, {
							type: "setMoment",
							moment: back
						})
					)
			})
		})
	})

	function discardForm() {
		memberForm?.discard()
		memberDirty = false
	}

	function momentRoute(at: StoryDate | null) {
		const next = reduce(loreRoute.route, {
			type: "setMoment",
			moment: at ? momentKey(at) : undefined
		})
		return next
	}

	async function selectCastVersion(v: CastVersion) {
		if (!castRail || !storedRow || v.key === castSelected?.key) return
		const at = momentOfVersion(castRail.versions, v)
		if (!at) return
		if (memberDirty) {
			if (!(await loreRoute.confirmLeave())) return
			discardForm()
		}
		const there = castVersionAt({
			versions: castRail.versions,
			rows: memberChanges,
			line,
			moment: at,
			shownVersionId: storedRow.castVersionId ?? null
		})
		const next = momentRoute(at)
		pickedKey = there.key === v.key ? null : v.key
		pickedMoment = next.moment
		loreRoute.set(next)
	}

	async function openCastVersionOnLine(
		branch: number | null,
		date: StoryDate | null
	) {
		if (memberDirty) {
			if (!(await loreRoute.confirmLeave())) return
			discardForm()
		}
		pickedKey = null
		loreRoute.set(
			reduce(
				reduce(loreRoute.route, {
					type: "setBranch",
					branch: branch ?? undefined
				}),
				{
					type: "setMoment",
					moment: date ? momentKey(date) : undefined
				}
			)
		)
	}

	/** The moment a saved new version moves the bar to, once the form is clean. */
	let moveAfterSave = $state<StoryDate | null>(null)
	$effect(() => {
		const at = moveAfterSave
		if (!at || memberDirty) return
		untrack(() => {
			moveAfterSave = null
			pickedKey = null
			loreRoute.set(momentRoute(at))
		})
	})

	/** What each save of the open member would leave with its own words (★CV-13). */
	let laterCounts = $derived.by(() => {
		if (!selectedMember) return undefined
		const rows = castAmendmentsFor?.(selectedMember.id) ?? []
		if (railed)
			return {
				base: draftVersion ? castLaterCount(rows, draftVersion) : 0
			}
		return {
			base: laterVersionCount(rows, {
				kind: "base",
				shownVersionId:
					castRows.find((r) => r.id === selectedMember!.id)
						?.castVersionId ?? null
			})
		}
	})

	/** Every overlay id this board has seen for a member, for `isOurCastAmendment`. */
	function knownCastAmendmentIds(castId: number): number[] {
		return (castAmendmentsFor?.(castId) ?? []).map((a) => a.id)
	}

	/**
	 * The warning a base write earns when an amendment still overrides part
	 * of it (#113), or null. Asked of the SAME resolver the list reads
	 * through: the base as it will be after this write, resolved at the
	 * moment being read — any field that still comes out different is one
	 * the author will not see change. Warn only (ruled default).
	 */
	function baseSaveWarning(castId: number, fields: Record<string, unknown>) {
		if (!resolveCast) return null
		const base = castRows.find((r) => r.id === castId)
		if (!base) return null
		const overlays = castAmendmentsFor?.(castId) ?? []
		// A base save writes the version shown; the resolver reads the member
		// as they will stand after it.
		const [row] = resolveCast([base], { castId, fields })
		if (!row) return null
		const resolved = row as unknown as Record<string, unknown>
		const masked = maskedFields(fields, resolved)
		if (!masked.length) return null
		return castMaskedWarning(
			masked.map((field) => ({
				field,
				amendment: maskingAmendment(
					field,
					resolved[field],
					overlays,
					line,
					momentDate
				)
			}))
		)
	}

	/**
	 * 🚧 The lock on a cast member: sessions and their routines leave it as it
	 * is. One value, never dated, never part of the draft, written at once.
	 * The reply is shown until the book's own list moves on.
	 */
	let lockSeen = new SvelteMap<number, boolean>()
	$effect(() => {
		void castRows
		untrack(() => lockSeen.clear())
	})
	function lockOf(id: number): boolean {
		return (
			lockSeen.get(id) ??
			(castRows.find((r) => r.id === id) as { castMemberLock?: boolean })
				?.castMemberLock === true
		)
	}
	let lockBusy = $state(false)
	let lockError = $state<string | null>(null)
	// A refusal belongs to the member it was said under.
	$effect(() => {
		void selectedMember?.id
		lockError = null
	})
	async function toggleLock() {
		const member = selectedMember
		if (!member || lockBusy || readOnly) return
		const castId = member.id
		const locked = !lockOf(castId)
		lockError = null
		lockBusy = true
		try {
			const res = await awaitReply({
				socket,
				event: "lorebooks:updateBinding",
				params: {
					lorebookBinding: { id: castId, castMemberLock: locked }
				} as Sockets.Lorebooks.UpdateBinding.Params,
				errorEvent: "lorebooks:updateBinding:error",
				fallbackError: "The lock could not be saved.",
				match: (data) => data.lorebookBinding?.id === castId
			})
			const said = (
				res.lorebookBinding as { castMemberLock?: unknown } | undefined
			)?.castMemberLock
			lockSeen.set(castId, typeof said === "boolean" ? said : locked)
		} catch (err) {
			lockError =
				err instanceof Error && err.message
					? err.message
					: "The lock could not be saved."
		} finally {
			lockBusy = false
		}
	}

	/**
	 * One `lorebooks:updateBinding`, awaited. `castVersionId` names the base
	 * version a railed save writes; absent, the server writes the version in
	 * force at the book's present.
	 */
	function sendBinding(
		castId: number,
		fields: Record<string, unknown>,
		target: { castVersionId?: number; changeLaterVersions?: boolean }
	): Promise<Sockets.Lorebooks.UpdateBinding.Response> {
		return awaitReply({
			socket,
			event: "lorebooks:updateBinding",
			params: {
				lorebookBinding: { id: castId, ...fields },
				...(target.changeLaterVersions
					? { changeLaterVersions: true }
					: {}),
				...(target.castVersionId != null
					? { castVersionId: target.castVersionId }
					: {})
			} as Sockets.Lorebooks.UpdateBinding.Params,
			errorEvent: "lorebooks:updateBinding:error",
			fallbackError: "The cast member could not be saved.",
			match: (data) => data.lorebookBinding?.id === castId
		})
	}

	/**
	 * Write to the member outright — on every line, at every date — and wait
	 * for the server before saying so.
	 */
	async function writeBase(
		castId: number,
		fields: Record<string, unknown>,
		title: string,
		failTitle: string,
		changeLaterVersions = false
	): Promise<boolean> {
		const warning = baseSaveWarning(castId, fields)
		let reply: Sockets.Lorebooks.UpdateBinding.Response
		try {
			reply = await sendBinding(castId, fields, { changeLaterVersions })
		} catch (err) {
			reportUnanswered(err, failTitle)
			return false
		}
		const later = laterVersionsToast(reply.laterVersions)
		if (warning)
			notify.warning(
				later
					? {
							...warning,
							description: `${warning.description} ${later}`
						}
					: warning
			)
		else notify.success(later ? { title, description: later } : { title })
		return true
	}

	/**
	 * File a change to a member dated from the moment being read, ON THE LINE
	 * BEING READ (#105) — a fork's change must not land on main.
	 */
	async function writeAmendment(
		castId: number,
		fields: Record<string, unknown>,
		what: string,
		at: StoryDate | null = momentDate,
		changeLaterVersions = false
	): Promise<boolean> {
		if (!at) return false
		const date = at
		let reply: Sockets.Amendments.Create.Response
		try {
			reply = await fileCastAmendment(
				socket,
				{ lorebookId, castId, branchId },
				{ ...date, fields, changeLaterVersions },
				knownCastAmendmentIds(castId)
			)
		} catch (err) {
			reportUnanswered(err, "The amendment was not saved")
			return false
		}
		const where = lineName(reply, branchId)
		const later = laterVersionsToast(reply.laterVersions)
		notify.success({
			title: `${what} as of ${formatDate(date)}${where ? ` on ${where}` : ""}`,
			...(later ? { description: later } : {})
		})
		return true
	}

	/**
	 * What the author changed: the form's draft against the draft as it was
	 * BUILT (#106), never against the row as it reads now — the row may have
	 * moved with the moment since, and a diff against it would write values
	 * the author never touched.
	 */
	function memberDiff(
		patch: Record<string, unknown>,
		pristine: Record<string, unknown>
	): Record<string, unknown> | null {
		const fields = changedFields(patch, pristine)
		if (!Object.keys(fields).length) {
			notify.error({ title: "Nothing has changed" })
			return null
		}
		return fields
	}

	async function saveMember(
		patch: Record<string, unknown>,
		pristine: Record<string, unknown>,
		options?: { changeLaterVersions: boolean }
	): Promise<boolean> {
		if (!selectedMember) return false
		const fields = memberDiff(patch, pristine)
		if (!fields) return false
		const saved = await writeBase(
			selectedMember.id,
			fields,
			"Cast member saved",
			"The cast member was not saved",
			options?.changeLaterVersions === true
		)
		if (saved) memberSaveTick++
		return saved
	}

	/**
	 * Save on a railed page writes the version the draft was typed on: the base
	 * through `updateBinding` with its id, a dated one through
	 * `amendments:update`; the keys no version carries (own name, own
	 * nickname, voice) follow through `updateBinding` as the book's present has
	 * them, never with `changeLaterVersions`. A rail save never retires and
	 * copies a version (only a session's is copied on edit, and those are
	 * read-only here), so the selection keeps its id.
	 */
	async function saveSelected(
		patch: Record<string, unknown>,
		pristine: Record<string, unknown>,
		options?: { changeLaterVersions: boolean }
	): Promise<boolean> {
		const v = draftVersion
		if (!selectedMember || !storedRow || !v || saveOff) return false
		const diff = memberDiff(patch, pristine)
		if (!diff) return false
		const { undated, version } = castVersionSave(v, diff)
		const castId = selectedMember.id
		const later = options?.changeLaterVersions === true
		let laterVersions: { changed: number; kept: number } | null | undefined
		try {
			if (version) {
				if (v.kind === "beginning")
					laterVersions = (
						await sendBinding(castId, version, {
							castVersionId: storedRow.baseVersionId ?? undefined,
							changeLaterVersions: later
						})
					).laterVersions
				else
					laterVersions = (
						await updateCastAmendment(socket, {
							lorebookId,
							id: v.versionId!,
							subject: "cast",
							fields: version,
							...(later ? { changeLaterVersions: true } : {})
						})
					).laterVersions
			}
			if (undated) await sendBinding(castId, undated, {})
		} catch (err) {
			reportUnanswered(err, "The cast member was not saved")
			return false
		}
		const description = laterVersionsToast(laterVersions)
		notify.success(
			description
				? { title: "Cast member saved", description }
				: { title: "Cast member saved" }
		)
		memberSaveTick++
		return true
	}

	/** The date the **Save as a new version…** dialog is asked for, with the draft it will save. */
	let newVersionAsk = $state.raw<{
		patch: Record<string, unknown>
		pristine: Record<string, unknown>
		options: { changeLaterVersions: boolean }
		resolve: (saved: boolean) => void
	} | null>(null)

	function askNewVersion(
		patch: Record<string, unknown>,
		pristine: Record<string, unknown>,
		options: { changeLaterVersions: boolean }
	): Promise<boolean> {
		return new Promise((resolve) => {
			newVersionAsk = { patch, pristine, options, resolve }
		})
	}

	/**
	 * Save as a new version: what changed starts at `date` on the line being
	 * read; the version shown stays as it is. A date the line already has a
	 * version at takes the change into that version (the server merges).
	 */
	async function createCastVersionAt(
		date: StoryDate,
		patch: Record<string, unknown>,
		pristine: Record<string, unknown>,
		options: { changeLaterVersions: boolean }
	): Promise<boolean> {
		if (!selectedMember || readOnly) return false
		const diff = memberDiff(patch, pristine)
		if (!diff) return false
		const { undated, fields } = castNewVersionSave(diff)
		const castId = selectedMember.id
		let reply: Sockets.Amendments.Create.Response | null = null
		try {
			if (Object.keys(fields).length)
				reply = await fileCastVersion(
					socket,
					{ lorebookId, castId, branchId },
					{
						...date,
						fields,
						changeLaterVersions: options.changeLaterVersions
					}
				)
			if (undated) await sendBinding(castId, undated, {})
		} catch (err) {
			reportUnanswered(err, "The version was not saved")
			return false
		}
		if (reply) {
			const where = lineName(reply, branchId)
			const description = laterVersionsToast(reply.laterVersions)
			notify.success({
				title: `Saved as a new version at ${formatDate(date)}${where ? ` on ${where}` : ""}`,
				...(description ? { description } : {})
			})
		} else notify.success({ title: "Cast member saved" })
		memberSaveTick++
		moveAfterSave = date
		return true
	}

	/**
	 * Open the delete dialog and ask the server how much private lore the
	 * member anchors — the dialog's question depends on it (ruling 4).
	 */
	async function requestDelete(member: CastMember) {
		deleteTarget = member
		deleteCheck = null
		deleteCheckError = null
		try {
			// The reply names the member it counted, so another dialog's
			// question (the graph lens asks it too) cannot answer this one.
			const res = await awaitReply({
				socket,
				event: "narrativeGraph:checkNodeMergeReferences",
				params: { nodeId: member.id },
				errorEvent: "narrativeGraph:checkNodeMergeReferences:error",
				fallbackError: "The server could not count it.",
				match: (data) => data.nodeId === member.id
			})
			if (deleteTarget?.id === member.id) deleteCheck = res
		} catch (err) {
			if (deleteTarget?.id === member.id)
				deleteCheckError =
					err instanceof Error ? err.message : String(err)
		}
	}

	function cancelDelete() {
		if (deleting) return
		deleteTarget = null
		deleteCheck = null
		deleteCheckError = null
	}

	async function confirmDeleteMember(privateLore: PrivateLoreChoice) {
		const target = deleteTarget
		if (!target || deleting) return
		deleting = true
		let res: Sockets.NarrativeGraph.DeleteNode.Response
		try {
			// A cast member IS the graph's node for that person, so one delete
			// removes both; there is no second row to clean up.
			res = await awaitReply({
				socket,
				event: "narrativeGraph:deleteNode",
				params: { id: target.id, privateLore },
				errorEvent: "narrativeGraph:deleteNode:error",
				fallbackError: "The cast member could not be deleted.",
				match: (data) => data.id === target.id
			})
		} catch (err) {
			deleting = false
			reportUnanswered(err, `${target.name} was not deleted`)
			return
		}
		deleting = false
		deleteTarget = null
		deleteCheck = null
		notify.success({
			title: deletedMemberToast(target.name, res.deletedLoreCount)
		})
		if (route.castId === target.id)
			void loreRoute.navigate({ type: "openCastMember", castId: null })
	}

	/**
	 * Add a member, and say how it went — only for the add asked HERE (plan
	 * B8): the reply goes to every tab of the user, and a session or another
	 * tab adding someone is not this board's news. Claimed by `requestId`,
	 * which the server echoes on the reply and the refusal (Layout toasts a
	 * refusal). The fresh cast arrives on the book's own list, which the
	 * server re-sends after every binding write.
	 */
	async function addMember(
		lorebookBinding: Sockets.Lorebooks.CreateBinding.Params["lorebookBinding"]
	) {
		const requestId = uuid()
		let res: Sockets.Lorebooks.CreateBinding.Response
		try {
			res = await awaitReply({
				socket,
				event: "lorebooks:createBinding",
				params: { lorebookBinding, requestId },
				errorEvent: "lorebooks:createBinding:error",
				matchError: (data) =>
					(data as { requestId?: string })?.requestId === requestId,
				fallbackError: "Failed to add that cast member.",
				match: (data) => data.requestId === requestId
			})
		} catch (err) {
			reportUnanswered(err, "The cast member was not added")
			return
		}
		notify.success({
			title: res.existing
				? "That cast member is already in this book"
				: "Cast member added"
		})
	}

	/** Add a member from a character card: the picker, linked to nothing. */
	function startAddCharacter() {
		newMenuOpen = false
		linkTargetId = null
		characterPickerOpen = true
	}

	/** Add a background character: the name form, empty. */
	function startAddBackground() {
		newMenuOpen = false
		backgroundName = ""
		addingBackground = true
	}

	function addBackground() {
		const name = backgroundName.trim()
		if (!name) return
		addingBackground = false
		backgroundName = ""
		void addMember({
			lorebookId,
			characterId: null,
			// The server derives the real tag from the new row's own id;
			// this placeholder is ignored.
			binding: "",
			name
		})
	}

	/**
	 * The picker's card: a new member, or which card an existing one is
	 * drawn with — dated from the moment being read, or outright (#115).
	 */
	async function pickCharacter(character: { id: number }) {
		characterPickerOpen = false
		const target = linkTargetId
		const how = linkHow
		linkTargetId = null
		linkHow = "base"
		if (target == null) {
			await addMember({
				lorebookId,
				characterId: character.id,
				binding: ""
			})
			return
		}
		const fields = { characterId: character.id }
		if (how === "amend" && momentDate)
			await writeAmendment(target, fields, "Card changed")
		else
			await writeBase(
				target,
				fields,
				"Card changed",
				"The card was not changed"
			)
	}

	/** Detach the card — dated from the moment, or outright (#115). */
	async function unlink(id: number, how: "amend" | "base") {
		const fields = { characterId: null }
		if (how === "amend" && momentDate)
			await writeAmendment(id, fields, "Card unlinked")
		else
			await writeBase(
				id,
				fields,
				"Card unlinked",
				"The card was not unlinked"
			)
	}

	/**
	 * Cards the picker leaves out, as its `excludeIds`: every card another
	 * member has, linked or dated (a card draws one member, plan A25), and
	 * every card a member already READS as at this moment, so the member's own
	 * current card is not offered back (`offeredCards`). The picker gets the
	 * whole library beside them, so it can tell "all taken" from "none exist".
	 */
	let takenCardIds = $derived.by(() => {
		const offered = new Set(
			offeredCards({
				characters: characterList,
				members: castRows,
				resolved: resolvedCast,
				amendmentsOf: (id) => castAmendmentsFor?.(id) ?? [],
				target: linkTargetId
			}).map((c) => c.id)
		)
		return characterList.flatMap((c) =>
			c.id != null && !offered.has(c.id) ? [c.id] : []
		)
	})
	let channel: ReturnType<typeof entryChannel> | null = null

	function handleCharactersList(msg: Sockets.Characters.List.Response) {
		characterList = withoutShared(msg.characterList) // shared rows are read and copy only (PLAN-private-messages §6.7, Q3)
	}

	/**
	 * The cast pool this workspace picks from — ONE list, because a persona is
	 * a character. BARE: it is the whole of this user's characters, not one
	 * lorebook's rows, so it has no interest scope to narrow to — and
	 * standing, because it is a cascade target: a character created or renamed
	 * anywhere re-sends the list. The request that fills it first is in
	 * `onMount` below; the typed `emit` puts the sync packet naming this key
	 * ahead of it on the same socket.
	 */
	useInterest<"characters:list">("characters:list", handleCharactersList)

	/**
	 * A member deleted, absorbed or put back — from here, the graph lens or
	 * another tab — is re-read by the workspace for every lens (plan B4); the
	 * cast, the ties and the lore anchored to them all arrive through it.
	 * This board listens to no list or write of its own.
	 */

	onMount(() => {
		channel = entryChannel(socket, {
			lorebookId,
			typeId: CHARACTER_LORE_TYPE_ID,
			vectorSource: "characterLore",
			handlers: {
				// The rows (and their badges) are the workspace's (plan B4);
				// the channel is this board's lore WRITES.
				onList() {},
				// No create/update toasts here: `saveLore` says how its own
				// write went, and an echo of another tab's is not news.
				onUpdated(entry) {
					const key = `entry#${entry.id}`
					if (awaitingSave !== key) return
					awaitingSave = null
					// The server re-joins keywords, so the draft and the row
					// are only the same text once the saved row is back.
					if (loreDraftKey === key) {
						loreDraft = CHARACTER_LORE_DOOR.toDraft(entry)
						lorePristine = { ...$state.snapshot(loreDraft) }
					}
				},
				onDeleted: (_id, askedHere) => {
					if (askedHere)
						notify.success({ title: "Character lore deleted" })
				}
			}
		})
		channel.open({ read: false })
		socket.emit("characters:list", {})
	})

	onDestroy(() => {
		hasUnsavedChanges = false
		channel?.close()
		// No `off` calls: every listener this workspace had is now an interest
		// key, and the registry releases them as its effects are destroyed.
	})
</script>

{#snippet newMenu()}
	{#if !readOnly}
		<Popover
			open={newMenuOpen}
			onOpenChange={(e) => (newMenuOpen = e.open)}
			positioning={{ placement: "bottom-end" }}
		>
			<Popover.Trigger
				class="btn btn-sm preset-filled-primary-500 shrink-0 gap-1"
				title="Add to the cast"
			>
				<Icons.Plus size={14} aria-hidden="true" />
				<span class="hidden @lg/view:inline">New</span>
				<Icons.ChevronDown size={14} aria-hidden="true" />
			</Popover.Trigger>
			<Portal>
				<Popover.Positioner class="z-[1000]!">
					<Popover.Content
						class="card bg-surface-100-900 flex min-w-52 flex-col gap-1 p-2 shadow-xl"
					>
						<button
							class="btn btn-sm preset-tonal-surface w-full justify-start"
							type="button"
							onclick={startAddCharacter}
						>
							<Icons.User size={14} aria-hidden="true" /> From a character
						</button>
						<button
							class="btn btn-sm preset-tonal-surface w-full justify-start"
							type="button"
							title="Someone with no card of their own: an innkeeper, a rival nobody has met yet"
							onclick={startAddBackground}
						>
							<Icons.UserRound size={14} aria-hidden="true" /> Background
							character
						</button>
					</Popover.Content>
				</Popover.Positioner>
			</Portal>
		</Popover>
	{/if}
{/snippet}

{#snippet castList()}
	<div class="flex min-h-0 flex-1 flex-col gap-3" data-cast-list>
		<p class="text-surface-700-300 text-sm" data-cast-headline>
			{headerLine}
		</p>
		<div class="flex flex-wrap gap-2">
			<input
				class="input input-sm min-w-[12rem] flex-1"
				type="text"
				placeholder="Search the cast…"
				aria-label="Search the cast"
				bind:value={search}
			/>
			{#if !readOnly}
				<button
					type="button"
					class="btn btn-sm shrink-0 gap-1 {reviewOpen
						? 'preset-pressed'
						: 'preset-tonal-surface'}"
					aria-pressed={reviewOpen}
					aria-controls="castReviewPanel"
					title="Suggested members and possible duplicates in this book"
					data-cast-review-toggle
					onclick={toggleReview}
				>
					<Icons.UserPlus size={14} aria-hidden="true" />
					<span>Suggestions</span>
					{#if reviewCount > 0}
						<!-- A count, not an action: the ground's own stop, so it
					     reads on the toggle at rest and pressed (★R2). -->
						<span class="badge bg-surface-50-950 text-meta">
							{reviewCount}
						</span>
					{/if}
				</button>
			{/if}
			{@render newMenu()}
		</div>

		{#if reviewOpen && !readOnly}
			<div class="flex max-h-[50%] shrink-0 flex-col overflow-y-auto">
				{@render inspector()}
			</div>
		{/if}

		{#if addingBackground}
			<div class="bg-surface-100-900 flex flex-col gap-2 rounded-lg p-3">
				<label class="text-sm font-semibold" for="newBackgroundName">
					Background character name
				</label>
				<input
					id="newBackgroundName"
					class="input text-sm"
					type="text"
					placeholder="e.g. The innkeeper"
					bind:value={backgroundName}
					onkeydown={(e) => {
						if (e.key === "Enter") addBackground()
						if (e.key === "Escape") addingBackground = false
					}}
				/>
				<div class="flex justify-end gap-2">
					<button
						class="btn btn-sm preset-tonal-surface"
						type="button"
						onclick={() => (addingBackground = false)}
					>
						Cancel
					</button>
					<button
						class="btn btn-sm preset-filled-primary-500"
						type="button"
						disabled={!backgroundName.trim()}
						onclick={addBackground}
					>
						<Icons.Plus size={14} aria-hidden="true" /> Add
					</button>
				</div>
			</div>
		{/if}

		<div class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
			{#if loading}
				<div class="flex items-center justify-center py-8">
					<Icons.Loader2
						size={20}
						class="text-surface-600-400 animate-spin"
					/>
				</div>
			{:else if pool.members.length === 0}
				<EmptyState
					icon={Icons.Users}
					message={search
						? `Nobody in the cast matches "${search}".`
						: readOnly
							? "Nobody is in the cast yet."
							: "Nobody is in the cast yet. Add a character or a background character, and the lore about them lives on their page."}
					ctaLabel={search || readOnly
						? undefined
						: "Add a character"}
					onCta={search || readOnly ? undefined : startAddCharacter}
					secondaryLabel={search || readOnly
						? undefined
						: "Add a background character"}
					onSecondary={search || readOnly
						? undefined
						: startAddBackground}
				/>
			{:else if lens === "cards"}
				<!-- The card view (note 11): portrait-first, the character
					     library's own tile, on the same auto-fill grid. -->
				<div
					class="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-3"
					data-cast-cards
				>
					{#each pool.members as member (member.id)}
						{@const face = faces.get(member.id)}
						<button
							type="button"
							data-cast-row
							data-cast-id={member.id}
							aria-current={route.castId === member.id
								? "true"
								: undefined}
							class="group focus-visible:ring-primary-500 relative aspect-[3/4] w-full cursor-pointer overflow-hidden rounded-xl text-left shadow-md transition-shadow hover:shadow-xl focus-visible:ring-2 focus-visible:outline-none {route.castId ===
							member.id
								? 'ring-primary-500 ring-2'
								: ''}"
							onclick={() => selectMember(member.id)}
						>
							{#if face?.src}
								<img
									src={face.src}
									alt=""
									loading="lazy"
									class="absolute inset-0 h-full w-full object-cover object-top"
									data-cast-avatar="image"
								/>
							{:else}
								<span
									class="bg-surface-300-700 text-surface-700-300 absolute inset-0 grid place-items-center text-4xl font-semibold"
									aria-hidden="true"
								>
									{#if member.kind === "background"}
										{(
											member.name.trim()[0] ?? "?"
										).toUpperCase()}
									{:else if member.kind === "persona"}
										<Icons.UserRound class="h-16 w-16" />
									{:else}
										<Icons.UsersRound class="h-16 w-16" />
									{/if}
								</span>
							{/if}
							<span
								class="absolute inset-x-0 bottom-0 flex flex-col gap-0.5 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-3 pt-10"
							>
								<span
									class="truncate text-sm font-bold text-white drop-shadow-sm"
								>
									{member.name}
								</span>
								{#if member.summary}
									<span
										class="line-clamp-2 text-xs leading-snug text-white/80"
									>
										{member.summary}
									</span>
								{/if}
							</span>
							{#if member.state !== "active" || member.visibility !== "normal"}
								<span
									class="absolute top-2 left-2 flex flex-wrap gap-1"
								>
									{#if member.state !== "active"}
										<span
											class="badge {stateBadge(
												member.state
											).color} text-meta"
										>
											{member.state}
										</span>
									{/if}
									{#if member.visibility !== "normal"}
										<span
											class="badge {visibilityBadge(
												member.visibility
											)} text-meta"
										>
											{member.visibility}
										</span>
									{/if}
								</span>
							{/if}
						</button>
					{/each}
				</div>
			{:else}
				{#each pool.members as member (member.id)}
					{@const lore = pool.lore.get(member.id) ?? []}
					{@const sentence = castRowSentence({
						aliases: member.aliases,
						kind: member.kind,
						state: member.state,
						loreCount: lore.length,
						relationshipCount: edgeCounts.get(member.id) ?? 0,
						readIn: readInFor(member.id)
					})}
					{@const face = faces.get(member.id)}
					<button
						type="button"
						data-cast-row
						data-cast-id={member.id}
						aria-current={route.castId === member.id
							? "true"
							: undefined}
						class="preset-filled-surface-100-900 hover:bg-surface-200-800 focus-visible:ring-primary-500 flex w-full cursor-pointer items-center gap-3 rounded-lg p-3 text-left transition-colors focus-visible:ring-2 focus-visible:outline-none"
						class:sidebar-row-active={route.castId === member.id}
						onclick={() => selectMember(member.id)}
					>
						<CastAvatar
							name={member.name}
							kind={member.kind}
							src={face?.src}
						/>
						<span class="flex min-w-0 flex-1 flex-col gap-1">
							<span
								class="flex flex-wrap items-center gap-x-2 gap-y-0.5"
							>
								<span
									class="min-w-[8ch] flex-1 truncate text-sm font-semibold"
								>
									{member.name}
								</span>
								{#if member.state !== "active"}
									<span
										class="badge {stateBadge(member.state)
											.color} text-meta shrink-0"
									>
										{member.state}
									</span>
								{/if}
								{#if member.visibility !== "normal"}
									<span
										class="badge {visibilityBadge(
											member.visibility
										)} text-meta shrink-0"
									>
										{member.visibility}
									</span>
								{/if}
								{#if lockOf(member.id)}
									<!-- 🚧 The lock: sessions and their routines leave the member as it is. -->
									<span
										class="text-surface-600-400 inline-flex shrink-0 items-center self-center"
										data-lock-mark
										role="img"
										aria-label="Locked"
										title="Locked"
									>
										<Icons.Lock size={14} aria-hidden="true" />
									</span>
								{/if}
							</span>
							<!-- The macro trails the sentence because it is
							     what an author pastes into content, not what they
							     read the row by; a read-only book is not pasted into,
							     so its rows do not show it. -->
							<span class="flex items-baseline gap-2">
								<span
									class="text-surface-700-300 text-meta min-w-0 flex-1 truncate"
									data-cast-sentence
								>
									{sentence}
								</span>
								{#if member.tag && !readOnly}
									<span
										class="text-surface-600-400 text-meta shrink-0 font-mono"
										data-cast-tag
									>
										{member.tag}
									</span>
								{/if}
							</span>
						</span>
					</button>
				{/each}
			{/if}

			{#if pool.unanchored.length > 0 && !search}
				<div
					class="border-warning-500/40 mt-2 rounded-lg border p-3 text-xs"
				>
					<p class="text-warning-600-400 font-semibold">
						{pool.unanchored.length} lore {pool.unanchored
							.length === 1
							? "entry is"
							: "entries are"} anchored to nobody
					</p>
					<p class="text-surface-700-300 mt-1">
						Lore with no member is the world's: only the narrator
						reads it, never a character. Open it from Everything and
						pick who it belongs to.
					</p>
				</div>
			{/if}
		</div>
	</div>
{/snippet}

{#snippet markToggle(
	on: boolean,
	Icon: typeof Icons.Pin,
	label: string,
	hint: string,
	mark: string,
	toggle: () => void
)}
	<!-- An entry mark as a toggle, as the entry editor's ⋯ draws it:
	     `preset-pressed` with `aria-pressed` while ON, the check saying it
	     without colour. -->
	<button
		class="btn btn-sm w-full justify-start {on
			? 'preset-pressed'
			: 'preset-tonal-surface'}"
		type="button"
		aria-pressed={on}
		data-lore-mark={mark}
		onclick={toggle}
	>
		<Icon size={14} aria-hidden="true" />
		<span>{label}</span>
		<span class="text-meta ml-auto font-normal opacity-75">{hint}</span>
		<Icons.Check
			size={14}
			class="shrink-0 {on ? '' : 'invisible'}"
			aria-hidden="true"
		/>
	</button>
{/snippet}

{#snippet loreMenu()}
	<!-- The lore's state, not its fields: Pinned and Off are marks on the
	     draft, saved with it, as in the entry editor's ⋯. -->
	<Popover
		open={loreMenuOpen}
		onOpenChange={(e) => (loreMenuOpen = e.open)}
		positioning={{ placement: "bottom-end" }}
	>
		<Popover.Trigger
			class="btn btn-sm preset-tonal-surface shrink-0 p-2"
			title="More actions"
			aria-label="More actions for this lore"
		>
			<Icons.Ellipsis size={16} aria-hidden="true" />
		</Popover.Trigger>
		<Portal>
			<Popover.Positioner class="z-[1000]!">
				<Popover.Content
					class="card bg-surface-100-900 flex w-[min(90vw,300px)] flex-col gap-2 p-3 shadow-xl"
				>
					{#if loreDraft}
						{@render markToggle(
							!!loreDraft.constant,
							Icons.Pin,
							"Pinned",
							"Always in the prompt",
							"pinned",
							() => (loreDraft!.constant = !loreDraft!.constant)
						)}
						{@render markToggle(
							loreDraft.enabled === false,
							Icons.Ghost,
							"Off",
							"Out of every prompt",
							"off",
							() =>
								(loreDraft!.enabled =
									loreDraft!.enabled === false)
						)}
					{/if}
				</Popover.Content>
			</Popover.Positioner>
		</Portal>
	</Popover>
{/snippet}

{#snippet loreEditor()}
	{#if loreDraft}
		{@const Editor = CHARACTER_LORE_DOOR.editor}
		{@const backLabel = selectedMember
			? `Back to ${selectedMember.name}'s lore`
			: "Back to the cast"}
		<div class="flex flex-col gap-4">
			<div class="flex flex-wrap items-center gap-2">
				<button
					class="btn btn-sm preset-tonal-surface shrink-0 p-2"
					type="button"
					onclick={closeLore}
					title={backLabel}
					aria-label={backLabel}
				>
					<Icons.ChevronLeft size={16} aria-hidden="true" />
				</button>
				<h3 class="min-w-0 flex-1 truncate text-sm font-semibold">
					{creatingLore
						? CHARACTER_LORE_DOOR.newLabel
						: selectedLore
							? CHARACTER_LORE_DOOR.title(selectedLore)
							: ""}
				</h3>
				{#if readOnly}
					<span class="text-surface-600-400 shrink-0 text-xs">
						Read only
					</span>
				{:else}
					<button
						class="btn btn-sm preset-filled-primary-500 shrink-0"
						type="button"
						onclick={saveLore}
						disabled={loreSaving ||
							loreEarmarkNotice !== null ||
							!CHARACTER_LORE_DOOR.validate(
								loreDraft,
								loreEntries
							)}
					>
						<Icons.Save size={16} aria-hidden="true" />
						<span>{creatingLore ? "Create" : "Save"}</span>
					</button>
					{@render loreMenu()}
				{/if}
			</div>
			{#if loreEarmarkNotice !== null && !creatingLore && !readOnly}
				<EntryEarmarkNotice
					notice={loreEarmarkNotice}
					checking={loreEarmarkChecking}
					onCheck={() => {
						if (selectedLore) void checkLoreEarmark(selectedLore.id)
					}}
				/>
			{/if}
			<fieldset class="flex min-w-0 flex-col gap-4" disabled={readOnly}>
				<Editor
					bind:draft={loreDraft}
					source={selectedLore}
					isNew={creatingLore}
					bindings={bindingsForEditor}
					vectorizationEnabled={false}
					{lorebookId}
					siblings={loreEntries}
				/>
			</fieldset>
		</div>
	{/if}
{/snippet}

{#snippet memberPage()}
	{#if selectedMember && selectedRow}
		<!-- One member, in four tabs. Every panel stays mounted and the others
		     are `hidden`, so a form typed into on one tab keeps its draft (and
		     its unsaved-changes guard) while another is on show. A panel sets
		     no `display` of its own, so `hidden` stands; the strip stays put
		     and the panels scroll under it. -->
		<div class="flex min-h-0 flex-1 flex-col gap-3" data-cast-member-page>
			<div class="flex shrink-0 items-center gap-2">
				<button
					class="btn btn-sm preset-tonal-surface shrink-0 p-2"
					type="button"
					onclick={closeMember}
					title="Close"
					aria-label="Close"
				>
					<Icons.X size={16} aria-hidden="true" />
				</button>
				<h3 class="min-w-0 flex-1 truncate text-sm font-semibold">
					{selectedMember.name}
				</h3>
			</div>

			<PanelTabStrip
				bind:value={() => memberTab, (v) => (rememberedTab = v)}
				tabs={memberTabs}
				ariaLabel="{selectedMember.name}'s page"
				panelIdPrefix="cast-member"
			/>

			<div class="min-h-0 flex-1 overflow-y-auto">
				<div
					id="cast-member-member"
					role="tabpanel"
					aria-labelledby="cast-member-member-tab"
					hidden={memberTab !== "member"}
				>
					{#if canOpenCard && book.bookAccess !== "owner"}
						<!-- The reader's own card, in a book that is not theirs:
						     outside the fieldset so the button works while the
						     book reads. -->
						<div class="mb-4 flex flex-wrap items-center gap-2">
							{#if book.bookName}
								<p
									class="text-surface-600-400 text-xs"
									data-cast-guest-line
								>
									{selectedMember.name} lives in {book.ownerName
										? `${book.ownerName}'s lorebook`
										: "the lorebook"}
									{book.bookName}; your card seeds them.
								</p>
							{/if}
							<button
								class="btn btn-sm preset-tonal-surface"
								type="button"
								onclick={openOwnCard}
								data-cast-edit-my-card
							>
								<Icons.Pencil size={14} aria-hidden="true" /> Edit
								my card
							</button>
						</div>
					{/if}
					{#if book.providedLine}
						<!-- What a provided book comes with: the line its header says. -->
						<p
							class="text-surface-600-400 mb-2 text-xs"
							data-cast-provided-line
						>
							{book.providedLine}
						</p>
					{/if}
					<!-- Outside the fieldset: a reader of a shared book may
					     still copy the member to their own characters. -->
					<div class="mb-4 flex justify-end">
						<button
							class="btn btn-sm preset-tonal-surface"
							type="button"
							disabled={copyPending}
							onclick={copyToMyCharacters}
							data-cast-copy-to-my-characters
						>
							<Icons.Copy size={14} aria-hidden="true" /> Copy to my
							characters
						</button>
					</div>
					<!-- 🚧 The lock: one value per member, never dated, written at
					     once — not a field of the draft. Outside the fieldset. -->
					{#if !readOnly}
						<div class="mb-4 flex flex-col gap-1">
							<button
								class="btn btn-sm w-full justify-start sm:w-auto {lockOf(
									selectedMember.id
								)
									? 'preset-pressed'
									: 'preset-tonal-surface'}"
								type="button"
								aria-pressed={lockOf(selectedMember.id)}
								aria-describedby="cast-lock-help"
								data-cast-lock
								disabled={lockBusy}
								onclick={toggleLock}
							>
								<Icons.Lock size={14} aria-hidden="true" />
								<!-- 🚧 Provisional copy: the owner has not seen this label. -->
								<span>Locked</span>
								<Icons.Check
									size={14}
									class="ml-auto shrink-0 {lockOf(selectedMember.id)
										? ''
										: 'invisible'}"
									aria-hidden="true"
								/>
							</button>
							<!-- 🚧 Provisional copy: the owner has not seen this sentence. -->
							<FieldHelp id="cast-lock-help">
								Sessions and their routines leave this cast member as it
								is; you can still edit it.
							</FieldHelp>
							{#if lockError}
								<InlineError>{lockError}</InlineError>
							{/if}
						</div>
					{:else if lockOf(selectedMember.id)}
						<!-- 🚧 Provisional copy: the owner has not seen this sentence. -->
						<p class="text-surface-600-400 text-chip mb-4" data-cast-lock-note>
							Locked: sessions and their routines leave it as it is.
						</p>
					{/if}
					{#snippet castForm()}
						<CastMemberForm
							bind:this={memberForm}
							member={selectedMember!}
							row={railed && railRow ? railRow : selectedRow!}
							{lorebookId}
							bind:hasUnsavedChanges={memberDirty}
							onSave={railed ? saveSelected : saveMember}
							onSaveNew={railed && !readOnly
								? askNewVersion
								: undefined}
							onSaveAt={railed && !readOnly
								? createCastVersionAt
								: undefined}
							saveOff={railed ? saveOff : null}
							{laterCounts}
							momentLabel={memberMoment
								? formatDate(memberMoment)
								: null}
							onDelete={readOnly
								? undefined
								: () => void requestDelete(selectedMember!)}
							onUnlink={(how) =>
								void unlink(selectedMember!.id, how)}
							onLinkCharacter={(how) => {
								linkTargetId = selectedMember!.id
								linkHow = how
								characterPickerOpen = true
							}}
							onEditCard={canOpenCard && !readOnly
								? openOwnCard
								: undefined}
							canUpdateCard={!readOnly}
							provided={!!book.providedLine}
						/>
					{/snippet}
					{#snippet memberBelow()}
						<!-- 🚧 No timeline: a presence is a dated placing, and a
						     dated change is not shown. -->
						{#if book.timelineEnabled}
							<PresencesPanel
								{lorebookId}
								castId={selectedMember!.id}
								memberName={selectedMember!.name}
								{presences}
								{line}
								{branchName}
								{moment}
							/>
						{/if}

						<!-- The shown cast version's own Edit history without a
						     timeline; a railed page draws it inside the rail. -->
						{#if shownCastVersionId != null && !railed && !readOnly}
							<EditHistory
								characterVersionId={shownCastVersionId}
								updatedAt={String(memberSaveTick)}
								restoreBlocked={memberDirty
									? RESTORE_BLOCKED_UNSAVED
									: undefined}
							/>
						{/if}
					{/snippet}
					{#snippet railEdits(ids: readonly (number | null)[])}
						{#each ids as id (id)}
							{#if id != null && id === castSelected?.versionId && !readOnly}
								<EditHistory
									characterVersionId={id}
									variant="rows"
									updatedAt={editsToken}
									restoreBlocked={memberDirty
										? RESTORE_BLOCKED_UNSAVED
										: undefined}
								/>
							{/if}
						{/each}
					{/snippet}
					{#if railed && castRail && castSelected}
						<div class="flex min-w-0 flex-col gap-4">
							<!-- The rail stays selectable for a reader: it is outside
							     the disabled fieldset. -->
							<VersionRail
								versions={castRail.versions}
								elsewhere={castRail.elsewhere}
								selectedKey={castSelected.key}
								lineBranchId={line.branchId}
								{readOnly}
								lineName={(id) => openBookTime.lineName(id)}
								onSelect={selectCastVersion}
								onAdd={(date) =>
									void memberForm?.saveNewAt(date)}
								onOpenOnLine={openCastVersionOnLine}
								onRedate={(target, date) =>
									updateCastAmendment(socket, {
										lorebookId,
										id:
											"version" in target
												? target.version.versionId!
												: target.row.id,
										subject: "cast",
										year: date.year,
										month: date.month,
										day: date.day
									})}
								onDelete={(target) =>
									deleteCastAmendment(socket, {
										lorebookId,
										id:
											"version" in target
												? target.version.versionId!
												: target.row.id,
										subject: "cast"
									})}
								onRedated={(v, date) => {
									if (v.key !== castSelected?.key) return
									const next = momentRoute(date)
									pickedKey = v.key
									pickedMoment = next.moment
									loreRoute.set(next)
								}}
								onDeleted={(v) => {
									if (v.key === pickedKey) pickedKey = null
									if (v.key === draftVersionKey) discardForm()
								}}
								describe={castChangesWords}
								deleteSentence={castDeleteSentence(
									selectedMember.name
								)}
								takenAt={(d, moving) =>
									castTakenAt(
										castRail!.versions,
										d,
										line.branchId,
										moving
									)}
								{addBlocked}
								edits={railEdits}
							>
								<!-- 🚧 Name, nickname and voice have no versions: say where
								     they save while another version is shown. -->
								{#if !readOnly && storedRow && castSelected.versionId !== (storedRow.castVersionId ?? null)}
									<p
										class="text-surface-700-300 text-xs"
										data-cast-undated-note
									>
										Name, nickname and voice are the same at every
										date: saving them changes this member as the
										lorebook reads them now.
									</p>
								{/if}
								<!-- A shared book: the member reads, every control of
								     the form is disabled. -->
								<fieldset
									class="flex min-w-0 flex-col gap-4"
									disabled={readOnly}
									data-lore-read-only={readOnly
										? ""
										: undefined}
								>
									{@render castForm()}
								</fieldset>
								<!-- The Memory fold edits the version shown: only with
								     advanced controls on, in a book that keeps a
								     timeline, on a dated version. -->
								{#if advanced && (castSelected.row || memoryOnBase) && castSelected.versionId != null}
									{#key castSelected.key}
										<CastMemory
											memory={memoryShown}
											lines={memoryLines}
											calendar={openBookTime.calendar}
											{readOnly}
											inForce={castSelected.key ===
												castInForceNow?.key}
											onSave={saveShownMemory}
											onShowOnLines={() => {
												memoryLinesMounted = true
												memoryLinesOpen = true
											}}
										/>
									{/key}
								{/if}
								<!-- The wide rail shows the selected version's edits
								     itself; this fold is the narrow layout's, hidden
								     wide but mounted so it asks once for both. -->
								{#if castSelected.versionId != null && !readOnly}
									<div class="@min-[36rem]/versions:hidden">
										<EditHistory
											characterVersionId={castSelected.versionId}
											foldLabel={editsToVersionLabel}
											updatedAt={editsToken}
											restoreBlocked={memberDirty
												? RESTORE_BLOCKED_UNSAVED
												: undefined}
										/>
									</div>
								{/if}
							</VersionRail>
							<!-- A reader saves nothing: no dialog, open or closed. -->
							{#if !readOnly}
								<VersionDateDialog
									open={newVersionAsk !== null}
									title="Save as a new version"
									description="What you changed starts at this date; the version shown stays as it is."
									initial={momentDate ?? castSelected.date}
									bounds={{
										after: null,
										before: null,
										beginning: null
									}}
									taken={(d) =>
										castTakenAt(
											castRail!.versions,
											d,
											line.branchId,
											null
										)}
									takenMode="merge"
									confirmLabel="Save"
									onConfirm={(date) => {
										const ask = newVersionAsk
										newVersionAsk = null
										if (ask)
											void createCastVersionAt(
												date,
												ask.patch,
												ask.pristine,
												ask.options
											).then(ask.resolve)
									}}
									onCancel={() => {
										newVersionAsk?.resolve(false)
										newVersionAsk = null
									}}
								/>
							{/if}
							<fieldset
								class="flex min-w-0 flex-col gap-4"
								disabled={readOnly}
								data-lore-read-only={readOnly ? "" : undefined}
							>
								{@render memberBelow()}
							</fieldset>
						</div>
					{:else}
						<!-- A shared book: the member reads, every control of the
						     form and of their placings is disabled. -->
						<fieldset
							class="flex min-w-0 flex-col gap-4"
							disabled={readOnly}
							data-lore-read-only={readOnly ? "" : undefined}
						>
							{@render castForm()}
							{@render memberBelow()}
						</fieldset>
					{/if}
				</div>

				<div
					id="cast-member-lore"
					role="tabpanel"
					aria-labelledby="cast-member-lore-tab"
					hidden={memberTab !== "lore"}
				>
					<!-- The Character Lore editor opens here, in place of the
					     list, and its back returns to the list. -->
					{#if loreDraft}
						{@render loreEditor()}
					{:else}
						<div class="panel-inset flex flex-col gap-2">
							<div class="flex items-center gap-2">
								<h4 class="flex-1 text-sm font-semibold">
									Lore about {selectedMember.name}
									{anchoredLore.length}
								</h4>
								{#if !readOnly}
									<button
										class="btn btn-sm preset-filled-primary-500 shrink-0"
										type="button"
										onclick={startLore}
									>
										<Icons.Plus
											size={14}
											aria-hidden="true"
										/> Add lore
									</button>
								{/if}
							</div>
							{#if readInFor(selectedMember.id)}
								<p
									class="text-surface-600-400 text-xs"
									data-cast-read-in
								>
									{castReadInLine({ fired: true })}
								</p>
							{/if}
							{#if anchoredLore.length === 0}
								<p class="text-surface-700-300 text-xs italic">
									Nothing private to them yet. Character lore
									is what only this member would know:
									secrets, backstory, abilities.
								</p>
							{:else}
								<ul class="flex flex-col gap-2">
									{#each anchoredLore as entry (entry.id)}
										<li>
											<button
												type="button"
												data-cast-lore-row
												data-entry-key="entry#{entry.id}"
												class="preset-filled-surface-100-900 hover:bg-surface-200-800 flex w-full flex-col gap-0.5 rounded-lg p-2 text-left transition-colors"
												class:opacity-60={entry.enabled ===
													false}
												onclick={() =>
													selectLore(entry)}
											>
												<span
													class="truncate text-sm font-semibold"
												>
													{entry.name || "Untitled"}
												</span>
												<span
													class="text-surface-600-400 line-clamp-2 text-xs"
												>
													{entry.content?.trim() ||
														"No content yet."}
												</span>
											</button>
										</li>
									{/each}
								</ul>
							{/if}
						</div>
					{/if}
				</div>

				<div
					id="cast-member-knows"
					role="tabpanel"
					aria-labelledby="cast-member-knows-tab"
					hidden={memberTab !== "knows"}
				>
					<!-- Mounted only while open, as Sprites is. -->
					{#if memberTab === "knows"}
						<KnowsPool
							memberName={selectedMember.name}
							rows={knowledge.memberRows}
							loaded={knowledge.memberRowsLoaded}
							error={knowledge.memberRowsError}
							entries={knowsEntries}
							isMarked={(id) => knowledge.isMarked(id)}
							formatDate={(m) => formatDate(m)}
							onSet={(entryId, hand) =>
								knowledge.setTie(
									selectedMember!.id,
									entryId,
									hand
								)}
						/>
					{/if}
				</div>

				<div
					id="cast-member-relationships"
					role="tabpanel"
					aria-labelledby="cast-member-relationships-tab"
					hidden={memberTab !== "relationships"}
				>
					<CastRelationships
						rows={selectedEdges}
						inStory={selectedInStory}
						laterLabel={laterFor}
						isNew={(edge) => newEdgeIds.has(edge.id)}
						onKeep={(edge) => newEdgeIds.delete(edge.id)}
						onSeeInGraph={onViewRelationships
							? () => onViewRelationships(selectedMember!.id)
							: undefined}
						faceOf={faceOfKey}
						onOpenMember={selectMember}
					/>
				</div>

				<div
					id="cast-member-timeline"
					role="tabpanel"
					aria-labelledby="cast-member-timeline-tab"
					hidden={memberTab !== "timeline"}
				>
					<MemberTimeline
						rows={timelineRows}
						memberName={selectedMember.name}
						onOpenScene={(row) => void openScene(row)}
					/>
				</div>

				<div
					id="cast-member-sprites"
					role="tabpanel"
					aria-labelledby="cast-member-sprites-tab"
					hidden={memberTab !== "sprites"}
				>
					<!-- Its own tab: the sprite editor writes at once, and the
					     Member tab is a buffered form with Save. Mounted only
					     while open, so it asks for the sets when read. -->
					{#if memberTab === "sprites"}
						<SpritesTab
							owner={{ castMemberId: selectedMember.id }}
							characterName={selectedMember.name}
							isOwner={!readOnly}
						/>
					{/if}
				</div>

				<div
					id="cast-member-gallery"
					role="tabpanel"
					aria-labelledby="cast-member-gallery-tab"
					hidden={memberTab !== "gallery"}
				>
					<!-- The member's own pictures. Mounted only while open, so
					     it asks for them when read. -->
					{#if memberTab === "gallery"}
						<EntityGalleryTab
							owner={{ castMemberId: selectedMember.id }}
							entityName={selectedMember.name}
							isOwner={!readOnly}
							currentAvatarMediaId={null}
						/>
					{/if}
				</div>
			</div>
		</div>
	{:else}
		<div
			class="text-surface-700-300 flex flex-1 items-center justify-center p-6 text-center text-sm italic"
		>
			Pick someone to see their standing in the world and the lore private
			to them.
		</div>
	{/if}
{/snippet}

{#snippet inspector()}
	<div class="panel-inset" id="castReviewPanel" data-cast-inspector>
		<div class="mb-2 flex items-center gap-2">
			<h3 class="flex-1 text-sm font-semibold">Suggestions</h3>
			<button
				type="button"
				class="btn btn-sm preset-tonal-surface p-1"
				aria-label="Close the suggestions"
				title="Close"
				onclick={() => (reviewOpen = false)}
			>
				<Icons.X size={14} aria-hidden="true" />
			</button>
		</div>
		{#if outstanding}
			<p class="text-surface-700-300 mb-2 text-xs" data-cast-review>
				{outstanding}
			</p>
		{/if}
		<div class="flex gap-1" role="group" aria-label="Kind of suggestion">
			<button
				type="button"
				class="btn btn-sm {inspectorTab === 'suggestions'
					? 'preset-pressed'
					: 'preset-tonal-surface'}"
				aria-pressed={inspectorTab === "suggestions"}
				onclick={() => (inspectorTab = "suggestions")}
			>
				New members
			</button>
			<button
				type="button"
				class="btn btn-sm {inspectorTab === 'duplicates'
					? 'preset-pressed'
					: 'preset-tonal-surface'}"
				aria-pressed={inspectorTab === "duplicates"}
				onclick={() => (inspectorTab = "duplicates")}
			>
				Duplicates
			</button>
		</div>
		<div class="mt-2">
			{#if inspectorTab === "suggestions"}
				<BindingSuggestionsPanel {lorebookId} />
			{:else}
				<CastDuplicatesPanel {lorebookId} />
			{/if}
		</div>
	</div>
{/snippet}

<div
	class="flex min-h-0 flex-1 flex-col"
	data-lore-section="cast"
	bind:this={castRoot}
>
	{#if mode === "desk"}
		<!-- The same divider and the same remembered share as Entries. -->
		<ResizableSplit storageKey={LORE_SPLIT_KEY} firstId="loreSplitCast">
			{#snippet first()}
				{@render castList()}
			{/snippet}
			{#snippet second()}
				<div
					class="panel-card flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-3"
					data-cast-editor
				>
					{#if loreAlone}
						{@render loreEditor()}
					{:else}
						{@render memberPage()}
					{/if}
				</div>
			{/snippet}
		</ResizableSplit>
	{:else if editorOpen}
		<div
			class="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto"
			data-cast-editor
		>
			<!-- No review panel here: it acts on the cast as a whole, not
			     on the member open (#112). It sits under the roster. -->
			{#if loreAlone}
				{@render loreEditor()}
			{:else}
				{@render memberPage()}
			{/if}
		</div>
	{:else}
		<!-- The review panel opens from the roster's own header, at every
		     width (note 8). -->
		{@render castList()}
	{/if}
</div>

{#if memoryLinesMounted}
	<LinePickerDialog
		open={memoryLinesOpen}
		opensFrom="workspace"
		{lorebookId}
		time={openBookTime}
		timeline={book.timelineEnabled}
		branchId={line.branchId}
		clock={null}
		memoryDrawing={memoryLinesOpen ? memoryDrawing : null}
		finalFocus={() =>
			castRoot?.querySelector<HTMLElement>("[data-cast-memory-lines]") ??
			null}
		onpick={(choice) =>
			loreRoute.navigate({
				type: "setBranch",
				branch: choice.branchId ?? undefined
			})}
		onclose={() => (memoryLinesOpen = false)}
	/>
{/if}

<DeleteCastMemberModal
	open={deleteTarget !== null}
	name={deleteTarget?.name ?? ""}
	linked={deleteTarget?.linked ?? false}
	relationshipCount={deleteTarget
		? (bookEdgeCounts.get(deleteTarget.id) ?? 0)
		: 0}
	check={deleteCheck}
	checkError={deleteCheckError}
	busy={deleting}
	onConfirm={confirmDeleteMember}
	onCancel={cancelDelete}
/>

<CharacterSelectModal
	open={characterPickerOpen}
	onSelect={pickCharacter}
	onOpenChange={() => {
		characterPickerOpen = false
		linkTargetId = null
		linkHow = "base"
	}}
	characters={characterList}
	excludeIds={takenCardIds}
/>
