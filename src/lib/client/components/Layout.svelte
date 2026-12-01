<script lang="ts">
	import { lorebookIndexing } from "$lib/client/stores/lorebookIndexing.svelte"
	import { adoptAccountTimeZone } from "$lib/client/utils/realTime.svelte"
	import { provideCharacterImports } from "$lib/client/contexts/characterImports.svelte"
	import { provideCharacterRows } from "$lib/client/contexts/characterRows.svelte"
	import { provideSessionOutcomes } from "$lib/client/contexts/sessionOutcomes.svelte"
	import { provideConnections } from "$lib/client/contexts/connections.svelte"
	import { provideConversations } from "$lib/client/contexts/conversations.svelte"
	import ConnectionsDialogs from "$lib/client/components/connections/ConnectionsDialogs.svelte"
	import Header from "./Header.svelte"
	import PanelHeader from "./panels/PanelHeader.svelte"
	import Avatar from "./Avatar.svelte"
	import { avatarSrc } from "$lib/client/utils/media"
	import "../../../app.css"
	import * as Icons from "@lucide/svelte"
	import { fly, fade } from "svelte/transition"
	import { MOTION, motionDuration } from "$lib/client/utils/motion"
	import { onMount, setContext, onDestroy, untrack, tick } from "svelte"
	import LoadingState from "$lib/client/components/LoadingState.svelte"
	import { adminRouter } from "$lib/client/admin/adminRouter.svelte"
	import { errorToastTitle } from "$lib/client/shell/errorToastTitle"
	import { restoredShellState } from "$lib/client/shell/shellRestore"
	import { helpRouter } from "$lib/client/shell/helpRouter.svelte"
	import {
		isPlainClick,
		messagesAddressOf,
		viewLinkFor
	} from "$lib/client/shell/viewLinks"
	import { applyMessagesDigest } from "$lib/client/shell/openHref"
	import { hasDocPage } from "$lib/shared/utils/docsPages"
	import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
	import { getSocket } from "$lib/client/sockets/socketInstance"
	import {
		INTEREST_CONTEXT,
		interestContextValue,
		setInterestUser,
		useInterest,
		declareInterest,
		requestWithInterest
	} from "$lib/client/sockets/interest.svelte"
	import type { SocketEventMap } from "$lib/client/sockets/typedSocket"
	import {
		registerLanguageSocket,
		setLanguage
	} from "$lib/client/i18n/state.svelte"
	import { notify } from "$lib/client/utils/notify"
	import { sayUnshownSceneRunFailure } from "$lib/client/components/modals/sceneRunShown"
	import { compileEntryStateOf } from "$lib/client/components/modals/compileEntryState"
	import { KeyboardNavigationManager } from "$lib/client/utils/keyboardNavigation"
	import ConnectionTimeoutModal from "$lib/client/components/ConnectionTimeoutModal.svelte"
	import PipelineReviewModal from "$lib/client/components/pipelines/PipelineReviewModal.svelte"
	import CapPauseDialog from "$lib/client/components/pipelines/CapPauseDialog.svelte"
	import RunInspectorModal from "$lib/client/components/pipelines/inspector/RunInspectorModal.svelte"
	import type { Snippet } from "svelte"
	import { Theme } from "$lib/client/consts/Theme"
	import { page } from "$app/state"
	import { goto, pushState, replaceState } from "$app/navigation"
	import {
		appsAddressVerdict,
		isAdminOnlyAddress,
		isAppletLauncherPath,
		nextWidth,
		snapWidth,
		viewForPath,
		viewAddress,
		registerViewAddress,
		type ViewWidth
	} from "$lib/client/shell/viewRoutes"
	import {
		appletRows,
		type AppletGenreLike
	} from "$lib/client/sessions/appletRows"
	import { shellPrefs } from "$lib/client/shell/shellPrefs.svelte"
	import { adminHealth } from "$lib/client/admin/adminHealth.svelte"
	import { createJumpCtx, JUMP_CONTEXT } from "$lib/client/shell/jump.svelte"
	import { createGraphBuildsCtx } from "$lib/client/stores/graphBuilds.svelte"
	// While a session's DESKTOP layout editor is open its toolbar owns the top
	// band, so the session header and the Jump pill step out of it.
	import {
		layoutEditor,
		requestLayoutEditor
	} from "$lib/client/sessionLayout/layoutEditor.svelte"
	import { showsAdvancedControls } from "$lib/client/advancedControls"
	import JumpPill from "$lib/client/components/shell/JumpPill.svelte"
	import FullscreenExit from "./FullscreenExit.svelte"
	import { useSessionFullscreen } from "$lib/client/sessions/fullscreen.svelte"
	import ShellLoading from "$lib/client/components/shell/ShellLoading.svelte"
	import {
		ADMIN_DOT_WORDS,
		railLabel,
		railShowsMessagesDot,
		railShowsOpenDot,
		railTitle,
		unreadMessagesWords,
		type RailDotFacts
	} from "$lib/client/shell/railDots"
	// The one `lg` answer. Anything that needs `window.innerWidth < 1024`
	// asks this instead of computing it locally, so the state and the
	// stylesheet cannot disagree about where mobile ends.
	import { desktop } from "$lib/client/utils/breakpoint.svelte"
	import { notifications } from "$lib/client/notifications/notifications.svelte"
	import { sessionStore } from "$lib/client/sessions/store/sessionStore.svelte"
	import { createOpenSessionView } from "$lib/client/sessions/store/openSessionView.svelte"
	import { startAutoRead } from "$lib/client/notifications/autoRead.svelte"

	interface Props {
		children?: Snippet
	}

	let { children }: Props = $props()

	const socket = useTypedSocket()

	// Event names ending in ":error" that something elsewhere in the app
	// already declares interest in (some of which show their own toast, some
	// of which deliberately show nothing / handle the error inline). The
	// generic onAny catch-all below must skip these so we don't
	// double-toast (or override an intentional suppression) - see the
	// wildcard error handling note near `handleAnyEvent`.
	const HANDLED_ERROR_EVENTS = new Set<string>([
		// Character versions (lane cv-member2): the member page, the cast line
		// and the Data and backups card say these refusals inline, under the
		// button that asked.
		"lorebooks:updateMemberToCardVersion:error",
		"amendments:moveDownTheTree:error",
		"admin:castLiftNotes:error",
		"admin:castLiftFollowGreetings:error",
		// Messages (PLAN-private-messages-2026-10-12): the conversations
		// context rejects the caller's promise and the Messages view says the
		// refusal INLINE where it was asked — under the composer, in the
		// picker, on the person screen. A list or read refusal says nothing
		// (the switch went off; a reconnect asks again). rename, addMembers,
		// removeMember, leave and mute are menu actions with nowhere inline to
		// say it, so their refusals keep the catch-all toast.
		// Voice try-out: the control says the refusal in place.
		"voicebank:preview:error",
		// The canvas's copy dialog says every refusal in place: beside the owner
		// field when it names the owner, else in the dialog.
		"pipelines:fork:error",
		"conversations:list:error",
		"conversations:open:error",
		"conversations:create:error",
		"conversations:send:error",
		"conversations:edit:error",
		"conversations:remove:error",
		"conversations:read:error",
		"conversations:people:error",
		"conversations:person:error",
		"conversations:attachable:error",
		// The characters-import context toasts a refused import itself
		// (contexts/characterImports.svelte.ts), once for every view.
		"characters:importCard:error",
		"characters:importFromLibrary:error",
		"characters:importResolve:error",
		// The characters-rows context toasts a refused page itself
		// (contexts/characterRows.svelte.ts) and stays quiet on an out-of-date cursor.
		"characters:page:error",
		// The folder dialog shows the server's refusal (a name this user
		// already has) INLINE under its name field, so a toast saying the same
		// thing would be the same correction twice, in two places.
		"characterFolders:create:error",
		"characterFolders:update:error",
		"characters:create:error",
		"characters:exportCard:error",
		"characters:list:error",
		"characters:update:error",
		// The lorebook Read-in line handles its own refusal (R55): the line
		// falls back to the decision, so a toast would be noise.
		"pipelines:runExplain:error",
		"characters:uploadGalleryImage:error",
		"sessions:list:error",
		"sessions:summarize:error",
		// The session page toasts it under the action's name (_Narrate_),
		// and only on the session it was pressed on (C2 follow-up).
		"sessions:fireNarratorResponse:error",
		// Chronicle (W3) says a refused clock read or move in the widget
		// itself (R77), where the person pressed.
		"sessions:storyClock:error",
		"sessions:setStoryClock:error",
		// Places (W4) says a refused read in the widget itself (R77).
		"sessions:places:error",
		// Stats (F2) says a refused stat trail in its popover (R77).
		"sessions:statTrail:error",
		// 🚧 The session page toasts a refused Regenerate itself, in the
		// server's words (PLAN-dc-after-walk2 Q1-4: it arrived twice, once as
		// "Sessions Retake Turn failed").
		"sessions:retakeTurn:error",
		// The session page toasts a refused Continue, Pick who speaks or
		// narrator's turn itself, in the server's words (`turnFlow`'s
		// `handleFireTurnError`, the same toast source): raised here as well,
		// the two merged and the sentence showed as title and text.
		"sessions:fireTurn:error",
		// 🚧 Stats says a refused Give to… in the piece's popover (★4, R77).
		"state:givePiece:error",
		// 🚧 The session's Attributes card says a refused carry switch under
		// it (RF fix 2, item 3).
		"state:setCarry:error",
		// 🚧 The ruleset editor says each of these where it was asked (RF fix
		// 2, items 1 and 8): a refused run in What the model will read, under
		// Try this function or in Playtest a scene; a refused Save in the
		// form's error summary; a refused Publish under its button. Toasted
		// as well, a refused preview would stack one toast per keystroke over
		// the editor and its Save.
		"rulesets:tryOut:error",
		"rulesets:askModel:error",
		"rulesets:saveDraft:error",
		"rulesets:publish:error",
		"connections:list:error",
		// Toasted once already, as the bare `error` event with the server's
		// own sentence; this sibling only stops the wrapper's generic
		// "An error occurred…" going out as a second toast.
		"connections:setDefault:error",
		// The wizard's local scan: nothing found is shown in place.
		"connections:discoverLocal:error",
		"connections:refreshModels:error",
		"connections:syncModels:error",
		"customThemes:delete:error",
		"customThemes:list:error",
		"customThemes:save:error",
		"customThemes:setPubTheme:error",
		"koboldcpp:checkManagedBinaryUpdate:error",
		"koboldcpp:connectModel:error",
		"koboldcpp:deleteModel:error",
		"koboldcpp:downloadModel:error",
		"koboldcpp:isUpdateAvailable:error",
		"koboldcpp:listBinaryVariants:error",
		"koboldcpp:listReleaseVersions:error",
		"koboldcpp:perf:error",
		"koboldcpp:recommendedModels:error",
		"koboldcpp:searchModels:error",
		"koboldcpp:setManagedMode:error",
		"koboldcpp:startSubprocess:error",
		"koboldcpp:version:error",
		"lorebooks:list:error",
		// Toasted by whichever surface asked (the Lorebooks workspace or the
		// characters panel), and only there — a second toast here was the
		// same refusal twice, and in every other tab too.
		"lorebooks:import:error",
		"lorebooks:importResolve:error",
		// A place's Stats section says each refusal under the stat it came
		// from, and a failed read in the section (places plan L4); a toast was
		// the same sentence twice, and in every other tab of the user too.
		"lorebookState:get:error",
		"lorebookState:set:error",
		// The session page's lore widgets ask for these, and each refusal is
		// the asking widget's own error (R77) — its pending ask settles with
		// the sentence — so a toast as well was the same sentence twice.
		"entries:sessionEntries:error",
		"entries:setMarks:error",
		// An entry create's refusal is said by the surface that asked — the
		// Summarize modal and a new place's field in place, the editors and
		// the day-one composer as their own toast under the action's name; a
		// toast here as well was the same sentence twice.
		"entries:create:error",
		// The Edit history fold, its clear dialogs and the admin row each say
		// their own refusal in place; a toast here as well was the same
		// sentence twice.
		"entries:redlines:error",
		"characterVersions:redlines:error",
		"characterVersions:restoreRedline:error",
		"characterVersions:clearRedlines:error",
		"entries:restoreRedline:error",
		"entries:clearRedlines:error",
		"entries:redlineCount:error",
		"admin:redlineSummary:error",
		"admin:clearRedlines:error",
		// The absorb window says a refused merge in place (as its own toast
		// once closed), the duplicates list as its own toast (and reads the
		// list again); each only the refusal naming its pair.
		"narrativeGraph:mergeNode:error",
		// A link's refusal ("Nothing can be linked to itself.") is said where
		// the link was drawn, edited or deleted — the canvas's form, a place's
		// Links row — and the delete check under the member being deleted; a
		// toast as well was the same sentence twice.
		"narrativeGraph:createRelationship:error",
		"narrativeGraph:updateRelationship:error",
		"narrativeGraph:deleteRelationship:error",
		"narrativeGraph:checkNodeMergeReferences:error",
		"ollama:pullModel:error",
		// The pipeline panel shows every one of these itself, and the server
		// writes them for a person — "'Prose' is still in use, point that
		// setting somewhere else first". The catch-all was toasting them a
		// second time under a generated title ("Pipelines Delete Variable
		// Template failed"), so a refusal arrived twice: once explained, once
		// as jargon naming the socket event. Found by deleting a layout that
		// another pipeline was still using.
		"pipelines:setOption:error",
		"pipelines:clearOption:error",
		"pipelines:clonePrompt:error",
		"pipelines:updatePrompt:error",
		"pipelines:deletePrompt:error",
		"pipelines:createContextTemplate:error",
		"pipelines:cloneContextTemplate:error",
		"pipelines:updateContextTemplate:error",
		"pipelines:deleteContextTemplate:error",
		// The pipeline panel and the template editor say these in place
		// (variable layouts, W4/W5).
		"pipelines:templateVariableLayouts:error",
		"pipelines:leftoverPicks:error",
		"pipelines:clearLeftoverPick:error",
		"pipelines:moveLeftoversIntoTemplate:error",
		// The variable layouts' views each say their own refusal in place
		// (Admin › Writing › Variable layouts, a preset's Variable layouts
		// fieldset, the template lists and forms).
		"pipelines:libraryVariable:error",
		"pipelines:librarySetPubLayout:error",
		"pipelines:presetVariableLayouts:error",
		"pipelines:setPresetVariableLayout:error",
		"pipelines:stampVariableTemplateReference:error",
		"pipelines:libraryCreateTemplate:error",
		"pipelines:libraryCloneTemplate:error",
		"pipelines:libraryUpdateTemplate:error",
		"pipelines:libraryDeleteTemplate:error",
		// Both panels that ask it — an entry's Test and the composer's "What
		// would fire now" — say its refusal in place, each only its own press
		// (`requestId`, plan B8).
		"pipelines:previewRetrieval:error",
		// The Sampling view (and Admin › Sampling) put both of these under
		// the field that has to change — the New dialog's name
		// input, or the config's Name — because
		// a name is unique per modality now and "that one is taken" is answered
		// by typing a different one. A toast as well would say the same thing
		// twice, once next to the fix and once in a corner.
		"samplingConfigs:create:error",
		"samplingConfigs:update:error",
		"scenes:compile:error",
		// 🚧 Live scenes: a scene boundary's refusal is said by the
		// conversation that asked it — under the line, in the scene's
		// divider or in the selection bar — each only its own press
		// (`requestId`, `sessionPage/pageAsks.ts`).
		"scenes:open:error",
		"scenes:close:error",
		"scenes:moveBoundary:error",
		// 🚧 Lane E: *Remove boundary* into the scene before, said by the divider.
		"scenes:merge:error",
		// 🚧 Live scenes, lane D: a cue's Yes / Not here, Chronicle's
		// Summarize and its open-scene read — each said by the widget that
		// asked (`requestId` / `request`).
		"scenes:decideCue:error",
		"scenes:processAll:error",
		"scenes:openScenes:error",
		// Said once: by the Process scene window showing the run, or else by
		// this component's own `sayUnshownSceneRunFailure`, with a title.
		"scenes:process:error",
		"systemSettings:updateAccountsEnabled:error",
		"tags:list:error",
		"users:current:changePassphrase:error",
		"users:current:logout:error",
		"users:current:updateDisplayName:error",
		"users:current:updateAvatar:error",
		"userSettings:uploadBackground:error",
		"vectorization:loadModel:error",
		// The admin components pages (C6, P6) show each of these themselves —
		// a stale save as a banner with Reload, the rest as the server's own
		// sentence — and only in the tab that asked.
		"components:coreList:error",
		"components:coreSource:error",
		"components:list:error",
		"components:get:error",
		"components:clone:error",
		"components:create:error",
		"components:save:error",
		"components:revertDraft:error",
		"components:preview:error",
		"components:setEnabled:error",
		"components:reviewScopes:error",
		"components:delete:error",
		"components:export:error",
		"components:importPreview:error",
		"components:import:error"
	])

	/**
	 * 🚧 `:error` events said in place WHEN the refusal names its asker
	 * (`requestId`), and toasted here otherwise. A scene divider's rename and
	 * *Remove boundary* (lane E, `sessionPage/pageAsks.ts`) send a request id
	 * and say their refusal under the divider; the lorebook's own scene edit
	 * and delete send none and rely on this catch-all, so the events cannot
	 * join `HANDLED_ERROR_EVENTS` whole. Book settings' timeless copy sends
	 * one on `lorebooks:duplicate` and says its refusal in the Timeline card;
	 * a plain Duplicate sends none and keeps its toast.
	 */
	const HANDLED_WHEN_ASKED_ERROR_EVENTS = new Set<string>([
		"scenes:update:error",
		"scenes:delete:error",
		"lorebooks:duplicate:error",
		"entries:update:error",
		"entries:delete:error",
		"amendments:update:error",
		"entryKnowledge:list:error",
		"entryKnowledge:setCommonKnowledge:error",
		"entryKnowledge:setTie:error"
	])

	/**
	 * `:error` events answering a STATUS ASK the app makes on its own — the
	 * connections live status asks every Ollama for its version and running
	 * models when a list holding one mounts, and again on every reconnect
	 * (`liveStatus.svelte.ts`). The row that asked already says _Not
	 * reachable_, so its failure is never a toast (PLAN-0-5-polish-parity
	 * L4.4: the walk's two Ollama toasts sat on every screen for twenty
	 * minutes). `notify`'s `fromPoll` logs and drops them.
	 */
	const POLLED_ERROR_EVENTS = new Set<string>([
		"ollama:version:error",
		"ollama:listRunningModels:error"
	])

	// Generic catch-all error handler. Socket.IO has no glob/wildcard event
	// matching (a literal event named "**:error" would never fire), so this
	// uses the real `onAny` API to inspect every event and toast on any
	// "*:error" event that isn't already handled by a more specific listener
	// (see HANDLED_ERROR_EVENTS above), so an action that fails with neither a
	// toast nor a UI change still surfaces its error. The server sends a
	// request's refusal to the tab that asked and no other (`answerAsker` in
	// `server/sockets/index.ts`), so this toasts in that tab alone.
	function handleAnyEvent(event: string, payload: any) {
		// 🚧 Back that left a made lorebook in place says so (D50).
		if (event === "sessions:rewindTurn" && Array.isArray(payload?.stayed) && payload.stayed.length) {
			for (const sentence of payload.stayed as string[])
				notify.info({ title: "Back left a lorebook", description: sentence, source: `socket:sessions:rewindTurn:stayed:${sentence}` })
			return
		}
		if (event === "error" || !event.endsWith(":error")) return
		if (HANDLED_ERROR_EVENTS.has(event)) return
		if (
			HANDLED_WHEN_ASKED_ERROR_EVENTS.has(event) &&
			typeof payload?.requestId === "string"
		)
			return
		const description =
			typeof payload?.error === "string"
				? payload.error
				: typeof payload?.description === "string"
					? payload.description
					: undefined
		// One source per event: the same refusal twice replaces itself
		// rather than stacking (L4.4).
		notify.error({
			title: errorToastTitle(event),
			description,
			source: `socket:${event}`,
			fromPoll: POLLED_ERROR_EVENTS.has(event)
		})
	}

	// Focus management refs
	let mainContentRef = $state<HTMLElement | null>(null)
	/** The rail — the 64px strip of view buttons. Alt+[ lands on it. */
	let railRef = $state<HTMLElement | null>(null)
	/** The sidebar column, header included. Alt+] lands on it. */
	let sidebarRef = $state<HTMLElement | null>(null)
	let keyboardNavManager: KeyboardNavigationManager

	/**
	 * ── The shell's view state ────────────────────────────────────────────
	 *
	 * A rail item opens a *sidebar view*. Opening a second one does NOT close
	 * the first: every view that has been opened stays mounted and is hidden
	 * with the `hidden` attribute, so its scroll position, its filters and its
	 * half-typed forms are all still there when you come back to it. That is
	 * the whole point of the tab model, and it is why nothing here reaches for
	 * `{#if}` or `display: none` — both of those unmount or, in the second
	 * case, get beaten by a Tailwind display utility. Tailwind's preflight
	 * gives `[hidden]` a `display: none !important`, so the attribute wins over
	 * the `flex` the same element carries.
	 *
	 * `activeView` is the one on screen; `openViews` is every view that still
	 * has a tab. Collapsing (clicking the rail item that is already showing)
	 * clears `activeView` and KEEPS the tab — only the header's close button,
	 * or eviction at the cap, unmounts anything.
	 */
	const MAX_OPEN_VIEWS = 6
	/**
	 * Persisted per browser: which tabs were open and which one was showing.
	 * Only the tab list is persisted, not the state *inside* those views: a
	 * reload starts each one fresh, which is the honest promise to make
	 * without serialising every sidebar's private state.
	 */
	const SHELL_STATE_KEY = "serene-pub:shell"
	/** The rail's form, per browser. Narrow unless this key says otherwise. */
	const RAIL_WIDE_KEY = "serene-pub:railWide"

	let openViews = $state<string[]>([])
	let activeView = $state<string | null>(null)
	let fullPageView = $state<string | null>(null)
	/** The dock's width while its edge is being dragged; null otherwise. */
	let dragWidth = $state<number | null>(null)
	/** Half is a remembered dock width, not a mode of its own. */
	let halfWidth = $derived(shellPrefs.dockWidth === "half")
	/**
	 * A session with its header furled (note 29) gives the session the whole
	 * top band: the Jump pill steps out with the bar, so it never floats over
	 * the session's own top edge, and the header's one way back takes the
	 * pill's corner. Ctrl-K still opens Jump.
	 */
	let sessionHeaderFurled = $derived(
		shellPrefs.headerFurled && page.url.pathname.startsWith("/sessions/") && !layoutEditor.open
	)

	// The Admin view's address is the section on screen, and it writes that
	// address itself while it is the view in Focus.
	registerViewAddress("admin", () => adminRouter.href)
	adminRouter.setFocusProbe(() => fullPageView === "admin" && desktop.matches)
	registerViewAddress("help", () => helpRouter.href)

	/**
	 * A link to a view's address opens the view where the reader is
	 * (`shell/viewLinks.ts`): an Admin section or a documentation page from a
	 * session, a sidebar or a dialog, without leaving the page underneath.
	 * Capture phase, on the document, so it also covers portalled dialogs;
	 * the views' own in-place handlers see `defaultPrevented` and step aside.
	 */
	$effect(() => {
		if (!shouldShowApp) return
		const onClick = (event: MouseEvent) => {
			if (!isPlainClick(event)) return
			const a = (event.target as Element | null)?.closest?.(
				"a[href]"
			) as HTMLAnchorElement | null
			if (!a || a.hasAttribute("download")) return
			// Inside Admin or Help, the view's own handler moves it in place
			// (and asks about unsaved work once, not twice).
			if (a.closest("[data-view-links]")) return
			if (a.target && a.target !== "_self") return
			const link = viewLinkFor(a.getAttribute("href") ?? "")
			if (!link || !isKnownView(link.view)) return
			if (
				link.view === "help" &&
				link.slug !== null &&
				!hasDocPage(link.slug)
			)
				return
			event.preventDefault()
			const keepFocus = fullPageView !== null
			if (link.view === "admin") adminRouter.go(link.href)
			else if (link.view === "help") helpRouter.go(link.slug, link.anchor)
			else applyMessagesDigest(panelsCtx, link)
			void openView(link.view, { toggle: false, fullPage: keepFocus })
		}
		document.addEventListener("click", onClick, true)
		return () => document.removeEventListener("click", onClick, true)
	})
	helpRouter.setFocusProbe(() => fullPageView === "help" && desktop.matches)
	/**
	 * Per-view close gates — the old `onLeftPanelClose`/`onRightPanelClose`
	 * pair generalised. A sidebar with unsaved work binds a function here and
	 * returning false from it refuses the close. Keyed by view, because with
	 * tabs every open view can be holding unsaved work at the same time.
	 */
	let viewCloseGates = $state<
		Record<string, (() => Promise<boolean> | undefined) | undefined>
	>({})
	/**
	 * 🚧 Escape gates, by view (RF fix 2, item 5): asked before Escape steps
	 * a view down (out of Focus, or the dock collapsing). A view holding
	 * unsaved work answers with its own question; false keeps it as it is.
	 * Only views that bind one are asked.
	 */
	let viewEscapeGates = $state<
		Record<string, (() => Promise<boolean> | undefined) | undefined>
	>({})
	/**
	 * Most recently active first, for eviction.
	 *
	 * Tracked in its own array rather than by reordering `openViews`: the
	 * `{#each}` that mounts the views is keyed on `openViews`, and reordering
	 * a keyed each MOVES the DOM nodes — which resets the scroll position
	 * this entire design exists to preserve. So `openViews` stays in the
	 * order tabs were opened and recency rides alongside. Not reactive:
	 * nothing renders from it.
	 */
	let viewRecency: string[] = []
	/** localStorage has been consulted. Until it has, do not write back to it. */
	let shellRestored = false

	/**
	 * The rail sits one step below `surface-950` so the sidebar beside it reads
	 * as lifted rather than continuous. A colour-mix rather than a darker
	 * token, because 950 is already the darkest step every theme defines — and
	 * it stays a theme colour, so this follows a theme change like everything
	 * else.
	 */
	/**
	 * The rail's ground. Defined in `app.css` as `--sp-rail-bg`, which pairs it
	 * across modes (ruled 2026-09-23 — the rail used to be dark under every
	 * theme, STYLE-GUIDE §1.1's one exception, and no longer is).
	 */
	const RAIL_BG = "var(--sp-rail-bg)"

	let userCtx: { user: SelectUser } = $state({} as { user: any })
	let panelsCtx: PanelsCtx = $state({
		/* ── the shell surface ─────────────────────────────────────────── */
		get activeView() {
			return activeView
		},
		get openViews() {
			return openViews
		},
		get fullPageView() {
			return fullPageView
		},
		set fullPageView(next: string | null) {
			if (next === null) {
				fullPageView = null
				return
			}
			void openView(next, { toggle: false, fullPage: true })
		},
		get viewWidth() {
			return currentWidth()
		},
		setViewWidth: (width) => setViewWidth(width),
		get fullscreen() {
			return fullscreenOn
		},
		openView: (key, opts) => void openView(key, opts),
		closeView: (key) => closeView(key),
		registerViewCloseGate: (key, fn) => {
			viewCloseGates[key] = fn
		},

		/* ── ⏳ the two-sidebar surface, mapped onto the above ──────────── */
		// Accessors, not fields. Svelte's state proxy passes an accessor
		// property straight through to the getter/setter with the proxy as the
		// receiver, so `panelsCtx.leftPanel` stays reactive for the ~25 call
		// sites that read it and `panelsCtx.mobilePanel = null` still does what
		// it always did. Removing them instead would have meant touching every
		// one of those sites for no behaviour change.
		// ⚠ These two answer WHERE THE SIDEBAR PHYSICALLY IS, not which nav a
		// view was registered under. Their one reader is SessionLayout, which
		// spends them on margins — "is a sidebar covering my left/right
		// margin?" — and keying them on nav membership answered a question
		// nobody was asking: opening Characters (a `rightNav` key) made the
		// session reserve a RIGHT margin while the sidebar sat on the LEFT, so
		// the session lost the margin it still had and kept the one it did not.
		// There is one sidebar now and it is on the left, so `leftPanel` is the
		// active view whenever that sidebar is on screen and `rightPanel` is
		// null — a nav is a grouping in the rail, not a side of the window.
		get leftPanel() {
			// Full page is not a sidebar: it covers `<main>` entirely, so there
			// is no margin left to reserve. Below `lg` the sidebar is a
			// full-screen sheet and `mobilePanel` is the flag for that.
			return desktop.matches && fullPageView === null ? activeView : null
		},
		set leftPanel(next: string | null) {
			if (next === null) {
				if (activeView) collapseSidebar()
				return
			}
			void openView(next, { toggle: false })
		},
		get rightPanel() {
			return null
		},
		set rightPanel(next: string | null) {
			// Assigning null still means "close the sidebar I am in" — the
			// thing every historical caller meant by it — even though nothing
			// reads a right side any more.
			if (next === null) {
				if (activeView) collapseSidebar()
				return
			}
			void openView(next, { toggle: false })
		},
		get mobilePanel() {
			return !desktop.matches ? activeView : null
		},
		set mobilePanel(next: string | null) {
			if (next === null) {
				if (!desktop.matches) collapseSidebar()
				return
			}
			void openView(next, { toggle: false })
		},
		isMobileMenuOpen: false,
		// Persisted per browser: the rail's form is a lasting preference, not
		// a per-visit whim. Guarded for SSR; the write lives in an $effect
		// below (effects never run server-side). Desktop only — the bottom bar
		// is the rail below `lg`.
		railWide:
			typeof localStorage !== "undefined" &&
			localStorage.getItem(RAIL_WIDE_KEY) === "true",
		toggleRailWide: () => {
			panelsCtx.railWide = !panelsCtx.railWide
		},
		openPanel,
		closePanel,
		leftNav: {
			settings: { icon: Icons.Settings, title: "Settings" },
			// Everyone's, and conditional on nothing — so it is declared here
			// with Settings rather than in the effect below, which is where the
			// entries that come and go with a role or a setting live. The rail
			// draws it at the foot of Tune (see `railEntries`).
			help: { icon: Icons.BookOpen, title: "Help" }
		},
		rightNav: {
			activity: { icon: Icons.Bell, title: "Activity" },
			tags: { icon: Icons.Tag, title: "Tags" },
			characters: { icon: Icons.UsersRound, title: "Characters" },
			// The community character library: browsed beside whatever is
			// open, imported into Characters. Registered so it can be opened
			// and focused, but NOT on the rail (owner ruling 2026-09-27): it is
			// reached from Characters, where what it imports lands.
			library: { icon: Icons.Library, title: "Library" },
			lorebooks: { icon: Icons.BookMarked, title: "Lorebooks" },
			sessions: { icon: Icons.MessageSquare, title: "Sessions" }
		},
		digest: {},
		// The rail's order, so the mobile "More" sheet (which still goes
		// through getOrderedEntries) lists things in the same sequence the rail
		// does rather than in its own.
		leftNavOrder: [
			"connections",
			"models",
			"sampling",
			"loadouts",
			"settings",
			"users"
		],
		rightNavOrder: [
			"sessions",
			"apps",
			"characters",
			"lorebooks",
			"conversations",
			"tags",
			"activity"
		],
		getOrderedEntries: (nav: Record<string, any>, order: string[]) => {
			// First, get entries that are in the order array
			const orderedEntries = order
				.filter((key) => key in nav)
				.map((key) => [key, nav[key]] as const)

			// Then, append any entries not in the order array
			const remainingEntries = Object.entries(nav).filter(
				([key]) => !order.includes(key)
			)

			return [...orderedEntries, ...remainingEntries]
		}
	})
	// `capabilityDefaults` starts as `{}`, not undefined — the field is
	// deliberately non-optional (app.d.ts), because an optional one makes every
	// reader handle `undefined` and the handling that gets written is
	// `?? settings.defaultConnectionId`, which is the second spelling this
	// change exists to remove. `{}` says "nothing registered" without a branch.
	let systemSettingsCtx: SystemSettingsCtx = $state({
		settings: undefined,
		capabilityDefaults: {}
	})

	// Persist the rail's form (see railWide's init above).
	$effect(() => {
		try {
			localStorage.setItem(RAIL_WIDE_KEY, String(panelsCtx.railWide))
		} catch {}
	})
	let ollamaSettingsCtx: OllamaSettingsCtx = $state({ settings: undefined })
	let koboldCppSettingsCtx: KoboldCppSettingsCtx = $state({
		settings: undefined
	})
	let audioCppSettingsCtx: AudioCppSettingsCtx = $state({
		settings: undefined
	})
	let userSettingsCtx: UserSettingsCtx = $state({ settings: undefined })
	let customThemeCssKeys = $state<Record<string, string>>({})
	let vectorizationCtx: VectorizationCtx = $state({
		status: "idle",
		currentItem: undefined,
		queued: 0,
		completed: 0,
		priorityQueue: [],
		history: []
	})
	let taskQueueCtx: TaskQueueCtx = $state({ tasks: [] })
	const openSessionCtx: OpenSessionCtx = createOpenSessionView({
		store: sessionStore,
		userId: () => userCtx.user?.id ?? null
	})
	// Full screen (SHAPES L1): a per-viewer, per-session control. Only a
	// session route with a session id has one.
	const fullscreen = $derived(
		page.url.pathname.startsWith("/sessions/") &&
			openSessionCtx.sessionId != null
			? useSessionFullscreen(openSessionCtx.sessionId)
			: null
	)
	// 🚧 M2c: an applet's launcher (`/apps/<pluginId>`) fills the window like a session's full screen:
	// no rail, no header. It owns its own Leave control and Esc, and leaving navigates away.
	const appletOn = $derived(isAppletLauncherPath(page.url.pathname))
	const fullscreenOn = $derived(!!fullscreen?.on || appletOn)
	$effect(() => {
		if (!fullscreenOn) return
		untrack(() => {
			// A view in Focus steps down to its dock width first; the Views
			// sheet closes; the layout editor and full screen never overlap.
			if (fullPageView !== null) setViewWidth(shellPrefs.dockWidth)
			panelsCtx.isMobileMenuOpen = false
			if (layoutEditor.open) fullscreen?.exit()
		})
	})
	// Every graph build, one per book — never a single slot (plan B8): see
	// `stores/graphBuilds.svelte.ts`.
	const graphBuildsCtx = createGraphBuildsCtx({
		dismiss: (id) => socket.emit("activity:dismiss", { id })
	})
	let sceneSummarizesCtx: SceneSummarizesCtx = $state({
		activities: [],
		reviewSceneId: null,
		dismiss: (activityId: string) => {
			socket.emit("activity:dismiss", { id: activityId })
			sceneSummarizesCtx.activities =
				sceneSummarizesCtx.activities.filter(
					(a) => a.activityId !== activityId
				)
		},
		setReviewSceneId: (id: number | null) => {
			sceneSummarizesCtx.reviewSceneId = id
		}
	})
	let sessionSummarizesCtx: SessionSummarizesCtx = $state({
		activities: [],
		reviewActivityId: null,
		dismiss: (activityId: string) => {
			socket.emit("activity:dismiss", { id: activityId })
			sessionSummarizesCtx.activities =
				sessionSummarizesCtx.activities.filter(
					(a) => a.activityId !== activityId
				)
		},
		setReviewActivityId: (id: string | null) => {
			sessionSummarizesCtx.reviewActivityId = id
		}
	})
	let compileEntriesCtx: CompileEntriesCtx = $state({
		activities: [],
		reviewActivityId: null,
		dismiss: (activityId: string) => {
			socket.emit("activity:dismiss", { id: activityId })
			compileEntriesCtx.activities = compileEntriesCtx.activities.filter(
				(a) => a.activityId !== activityId
			)
		},
		setReviewActivityId: (id: string | null) => {
			compileEntriesCtx.reviewActivityId = id
		}
	})

	$effect(() => {})

	// Derived state for authentication flow
	let isSettingsLoaded = $derived(!!systemSettingsCtx?.settings)
	let isAccountsEnabled = $derived(
		systemSettingsCtx?.settings?.isAccountsEnabled
	)
	let hasUser = $derived(!!userCtx.user)
	let shouldShowApp = $derived(isSettingsLoaded && hasUser)

	// 🚧 M2d: the applets the Apps view lists. No shell store holds
	// `sessions:genres`, so the shell asks once (the Sessions view and Home ask
	// for themselves); the view takes `appletCards` as a prop and calls no
	// socket of its own.
	let appletGenres: AppletGenreLike[] = $state([])
	let genresArrived = $state(false)
	const appletCards = $derived(appletRows(appletGenres))
	$effect(() => {
		if (!shouldShowApp) return
		return requestWithInterest(
			"sessions:genres",
			{},
			(msg: Sockets.Sessions.Genres.Response) => {
				appletGenres = (msg.genres || []) as AppletGenreLike[]
				genresArrived = true
			}
		)
	})
	let isAdmin = $derived(!!userCtx.user?.isAdmin)
	// A member at an address of a view only administrators are given: the
	// not-found state, decided once the user is known so an administrator
	// reloading the address never sees it.
	let addressNotFound = $derived(
		shouldShowApp &&
			isAccountsEnabled === true &&
			!isAdmin &&
			isAdminOnlyAddress(page.url.pathname)
	)

	// The one subscriber to the `conversations:` family: the Messages list,
	// open pages and the unread count the rail's Messages dot reads
	// (contexts/conversations.svelte.ts). It toasts nothing.
	const conversationsCtx = provideConversations({
		systemSettings: systemSettingsCtx,
		userCtx
	})
	// The Messages view's address is the conversation (or person) on screen,
	// which the view tells the context (`setViewing`).
	registerViewAddress("conversations", () => conversationsCtx.address)
	// …and, while it is the view in Focus on a desk, the bar follows the
	// conversation it moves to. Replaced, never pushed: Back steps out of
	// Focus, as it does for every view without its own router. Only a MOVE
	// writes: entering Focus already wrote the address (the Focus → address
	// effect), and on a reload the view has not yet said where it is — the
	// bar's `/messages/12` must not be overwritten by the context's first
	// `/messages` before the view reads its digest.
	let seenMessagesAddress: string | null = null
	$effect(() => {
		const address = conversationsCtx.address
		const focused = fullPageView === "conversations" && desktop.matches
		untrack(() => {
			if (address === seenMessagesAddress) return
			const moved = seenMessagesAddress !== null
			seenMessagesAddress = address
			if (!moved || !focused || location.pathname === address) return
			const state = page.state as App.PageState
			if (state.focus === "conversations") {
				replaceState(address, state)
			} else if (viewForPath(page.url.pathname) === "conversations") {
				// Landed on the address itself (a reload): a real entry.
				void goto(address, {
					replaceState: true,
					keepFocus: true,
					noScroll: true
				})
			}
		})
	})

	/**
	 * 🚧 Whether `<main>`'s scroll column takes the interim reading width. See
	 * the comment on that element for why it exists and when it goes.
	 *
	 * Two exemptions, both because the route already owns its own width:
	 * `/sessions/*` (the surface grid spends the whole viewport) and `/admin*`
	 * (the admin shell's container queries measure the pane it is given).
	 */
	let constrainContentWidth = $derived.by(() => {
		const path = page.url.pathname
		return !path.startsWith("/sessions/") && !path.startsWith("/admin")
	})
	/**
	 * A session route scrolls inside its own panels, so the page's scroll area
	 * never grows a scrollbar of its own: every width threshold in the session
	 * reads the width beneath it.
	 */
	let onSessionRoute = $derived(page.url.pathname.startsWith("/sessions/"))
	// The session currently on screen, when there is one. 05 §0a: configuring a
	// pipeline from the list writes at user scope, and configuring it from
	// inside a session you own writes at session scope — so the panel has to know
	// where it was opened from, and the route is the only place that fact lives.
	let sessionIdInView = $derived.by(() => {
		if (!page.url.pathname.startsWith("/sessions/")) return undefined
		const id = Number(page.params?.id)
		return Number.isFinite(id) ? id : undefined
	})

	// The rail's registry, kept in step with who is signed in and what this
	// instance has switched on.
	$effect(() => {
		if (!isSettingsLoaded) return

		// Add Users sidebar if accounts are enabled
		if (isAccountsEnabled && isAdmin) {
			panelsCtx.leftNav.users = { icon: Icons.Users, title: "Users" }
		} else {
			delete panelsCtx.leftNav.users
		}

		// Messages (PLAN-private-messages-2026-10-12 §6.2): private messages
		// between people, so only where there are people — accounts on, the
		// pub's switch on (Admin › General › Messages between people) — and
		// never in the single-user Android app. In Play, after Lorebooks.
		if (
			isAccountsEnabled &&
			systemSettingsCtx.settings?.messagingEnabled !== false &&
			!systemSettingsCtx.settings?.isAndroidWrapper
		) {
			panelsCtx.rightNav.conversations = {
				icon: Icons.Mail,
				title: "Messages"
			}
		} else {
			delete panelsCtx.rightNav.conversations
		}

		// 🚧 M2d ★N1 — Apps is registered only while an applet is listed, so a
		// fresh install draws no empty rail item.
		if (appletCards.length > 0) {
			panelsCtx.rightNav.apps = { icon: Icons.LayoutGrid, title: "Apps" }
		} else {
			delete panelsCtx.rightNav.apps
		}

		// Administration is a view like any other (S3) — a registry entry, so
		// `openPanel({ key: "admin" })`, the tab cap, the close button and the
		// restore-from-localStorage pass all treat it as what it is. The rail
		// still draws it at the FOOT rather than among the system views (see
		// `railEntries`), which is why it is excluded from that group's order
		// there instead of being left out of the registry here.
		if (isAdmin) {
			panelsCtx.leftNav.admin = {
				icon: Icons.ShieldCheck,
				title: "Admin"
			}
		} else {
			delete panelsCtx.leftNav.admin
		}

		// ⚠ No rail items for the managers. Ollama, managed and
		// KoboldCPP, run by Serene Pub were entries here until the 2026-09-17 concept
		// ruling (R2); each is now the connection VIEW of its connection, so
		// the one door is the Connections list and there is nothing to
		// register or delete as the flags move. The flags themselves stay —
		// the server reads them to decide whether it may spawn or reach a
		// process at all.

		if (isAdmin) {
			panelsCtx.leftNav.sampling = {
				icon: Icons.SlidersHorizontal,
				title: "Sampling"
			}
			panelsCtx.leftNav.models = {
				icon: Icons.Boxes,
				title: "Models"
			}
			panelsCtx.leftNav.loadouts = {
				icon: Icons.Combine,
				title: "Loadouts"
			}
			panelsCtx.leftNav.connections = {
				icon: Icons.Cable,
				title: "Connections"
			}
			delete panelsCtx.leftNav.contexts
			delete panelsCtx.leftNav.prompts
		}

		// No Pipelines rail view (retired 2026-10-12, plan image-generation
		// §15): pipelines live in Admin › Pipelines, prompts stay behind
		// Admin. A member picks among the prompts there are in their own
		// session's settings (Edit session › Settings › Pipelines) and writes
		// none; the server refuses a member's prompt write either way
		// (`promptOptionGate`).
	})

	/* ── views: the tab model behind the rail ──────────────────────────── */

	function navHas(side: "left" | "right", key: string | null): boolean {
		if (!key) return false
		const nav = side === "left" ? panelsCtx.leftNav : panelsCtx.rightNav
		return Object.prototype.hasOwnProperty.call(nav, key)
	}

	function isKnownView(key: string): boolean {
		return navHas("left", key) || navHas("right", key)
	}

	function titleOf(key: string): string {
		return (
			panelsCtx.rightNav[key]?.title ??
			panelsCtx.leftNav[key]?.title ??
			key
		)
	}

	function touchRecency(key: string) {
		viewRecency = [key, ...viewRecency.filter((k) => k !== key)]
	}

	/** Hide the sidebar without closing anything: the tabs, and their state, stay. */
	function collapseSidebar() {
		activeView = null
		// Full page is a way of showing the ACTIVE view, so it cannot outlive
		// one. Leaving it set would hide `<main>` behind a sidebar that is not
		// on screen — a blank window with no way back.
		fullPageView = null
	}

	/* ── the session layout editor takes the window ────────────────────────
	 * Ruled 2026-09-17: opening the DESKTOP layout editor closes the sidebar,
	 * and closing the editor puts it back.
	 *
	 * The editor is not a panel inside `<main>` — its toolbar owns the header's
	 * band and its canvas is laid out across the whole viewport, nav rail
	 * included. A sidebar left on screen therefore sits ON TOP of the editor's
	 * Add tray and its whole Left zone, with the rail it would be closed from
	 * covered by the editor's own scrim.
	 *
	 * This file owns the sidebar's state, so the reaction lives here and the
	 * store is the only thing that crosses — exactly as the header and the Jump
	 * pill already react to `layoutEditor.open`. SessionLayout never reaches in.
	 *
	 * Collapsing keeps the tab and everything in it (see `collapseSidebar`), so
	 * putting it back is only making it active again — and only if the user has
	 * not put something else on screen while the editor was up: they asked for
	 * that, and this did not.
	 */
	let stowedForEditor: {
		view: string | null
		fullPage: string | null
	} | null = null
	$effect(() => {
		const open = layoutEditor.open
		// Everything below is read AND written here; only `open` may retrigger.
		untrack(() => {
			if (open) {
				// The editor takes the header band and lays out every zone;
				// Full screen would hide what it edits and put its corner
				// control over Cancel and Done.
				if (fullscreen?.on) fullscreen.exit()
				if (stowedForEditor) return
				stowedForEditor = { view: activeView, fullPage: fullPageView }
				if (activeView !== null) collapseSidebar()
				return
			}
			const stowed = stowedForEditor
			if (!stowed) return
			stowedForEditor = null
			if (activeView !== null) return
			if (!stowed.view || !openViews.includes(stowed.view)) return
			activeView = stowed.view
			touchRecency(stowed.view)
			fullPageView = stowed.fullPage
		})
	})

	/**
	 * Open a view in the sidebar and make it active.
	 *
	 * `toggle` (default true) is what makes the rail item a toggle: clicking
	 * the one already showing collapses the sidebar. A deep link passes false,
	 * because "take me to this character" must land on the view rather than
	 * toggle it shut when it happens to be the one already open.
	 */
	async function openView(
		key: string,
		opts: { toggle?: boolean; fullPage?: boolean } = {}
	): Promise<void> {
		if (!isSettingsLoaded || !isKnownView(key)) return
		if (fullscreen?.on) fullscreen.exit()

		if (activeView === key) {
			if (opts.fullPage) fullPageView = key
			else if (opts.toggle ?? true) collapseSidebar()
			return
		}

		if (!openViews.includes(key)) {
			await evictForRoom()
			// Re-check: `evictForRoom` awaits a close gate, so another open may
			// have landed while we were asking.
			if (!openViews.includes(key)) openViews = [...openViews, key]
		}
		activeView = key
		touchRecency(key)
		// Full page shows whichever view is active, so switching views while it
		// is on moves it along rather than stranding the flag on a view other
		// than the one being looked at.
		if (opts.fullPage || fullPageView !== null) fullPageView = key
	}

	/**
	 * Six tabs. Opening a seventh retires the least recently active one that
	 * will actually go — a view whose close gate refuses (unsaved work) keeps
	 * its tab and we try the next one back. If every candidate refuses, the new
	 * view opens anyway: the cap is a tidiness rule, not a reason to refuse
	 * something somebody just asked for.
	 */
	async function evictForRoom(): Promise<void> {
		while (openViews.length >= MAX_OPEN_VIEWS) {
			const leastRecentFirst = openViews
				.filter((key) => key !== activeView)
				.map((key) => {
					const rank = viewRecency.indexOf(key)
					return {
						key,
						rank: rank === -1 ? Number.MAX_SAFE_INTEGER : rank
					}
				})
				.sort((a, b) => b.rank - a.rank)

			let freed = false
			for (const candidate of leastRecentFirst) {
				if (await closeView(candidate.key)) {
					freed = true
					break
				}
			}
			if (!freed) return
		}
	}

	/**
	 * Close a tab: ask the view's gate first — that is how a sidebar with
	 * unsaved changes refuses — and only then unmount it.
	 */
	async function closeView(key: string): Promise<boolean> {
		const gate = viewCloseGates[key]
		const allowed = gate ? ((await gate()) ?? true) : true
		if (!allowed) return false

		openViews = openViews.filter((k) => k !== key)
		viewRecency = viewRecency.filter((k) => k !== key)
		delete viewCloseGates[key]
		delete viewEscapeGates[key]
		if (activeView === key) activeView = null
		if (fullPageView === key) fullPageView = null
		return true
	}

	/** ⏳ `openView` under the name ~25 call sites already use. */
	function openPanel({
		key,
		toggle = true
	}: {
		key: string
		toggle?: boolean
	}): void {
		void openView(key, { toggle })
	}

	/**
	 * ⏳ Close the active view if it belongs to the side named, resolving true
	 * when there was nothing of that side to close. The callers are all of the
	 * shape "close the sidebar I am in, then navigate", so a side that is not
	 * showing is a success, not a refusal.
	 */
	async function closePanel({
		panel
	}: {
		panel: "left" | "right" | "mobile"
	}): Promise<boolean> {
		if (!isSettingsLoaded) return false
		const key = activeView
		if (!key) return true
		if (panel === "mobile" && desktop.matches) return true
		if (panel === "left" && !navHas("left", key)) return true
		if (panel === "right" && !navHas("right", key)) return true
		return closeView(key)
	}

	/* ── widths: dock, half, focus ──────────────────────────────────────
	 *
	 * A view shows at one of three widths. Dock (400px) and Half (half the
	 * room right of the rail) sit BESIDE the page; which of the two a view
	 * comes back at is a per-browser preference (`shellPrefs.dockWidth`).
	 * Focus puts the view OVER the page — `fullPageView` is the view in
	 * focus, and `<main>` is hidden, never unmounted, so a session underneath
	 * keeps streaming and keeps its draft.
	 */
	function currentWidth(): ViewWidth {
		if (!desktop.matches) return "dock"
		if (fullPageView !== null) return "focus"
		return shellPrefs.dockWidth
	}

	function setViewWidth(width: ViewWidth) {
		if (!activeView || !desktop.matches) return
		if (width === "focus") {
			fullPageView = activeView
			return
		}
		shellPrefs.setDockWidth(width)
		fullPageView = null
	}

	/* ── Focus has an address ─────────────────────────────────────────────
	 *
	 * Focusing a view over a page SHALLOW-routes to the view's own address
	 * (`viewRoutes.ts`) with `page.state.focus` naming it: `page.url` keeps
	 * the page's address, so nothing underneath re-renders, and Back pops
	 * the entry, stepping down to the width the view was focused from.
	 * Loading one of those addresses cold renders an empty route page
	 * (`src/routes/<view>/+page.svelte`) and the view is focused over it;
	 * stepping down from there goes Home, since there is no page to return
	 * to. Two effects, one per direction, each reacting only to its own
	 * source so neither can feed the other.
	 */

	/** The last focused view the address was synced for. Not reactive. */
	let syncedFocus: string | null = null
	/** This visit's view was opened by landing on its address. Not reactive. */
	let openedFromRoute = false

	// Focus → the address.
	$effect(() => {
		const key = fullPageView
		untrack(() => {
			if (key === syncedFocus) return
			const was = syncedFocus
			syncedFocus = key
			const state = page.state as App.PageState
			const routeView = viewForPath(page.url.pathname)
			if (key !== null) {
				const path = viewAddress(key)
				if (routeView !== null) {
					// On a view's own address: the address follows the view.
					if (path && routeView !== key) {
						void goto(path, {
							replaceState: true,
							keepFocus: true,
							noScroll: true
						})
					}
					return
				}
				if (state.focus === undefined) {
					if (path)
						pushState(path, {
							focus: key,
							from: shellPrefs.dockWidth,
							depth: 1
						})
				} else if (state.focus !== key) {
					replaceState(path ?? page.url.pathname + page.url.search, {
						focus: key,
						from: state.from,
						depth: state.depth
					})
				}
				return
			}
			if (was === null) return
			if (state.focus !== undefined) {
				// Stepping down pops every entry Focus pushed (its own and the
				// pages a focused view added), so it leaves Focus in one step
				// and Forward can bring it back.
				history.go(-(state.depth ?? 1))
				return
			}
			if (routeView !== null) {
				openedFromRoute = false
				void goto("/")
			}
		})
	})

	// The address → focus: a cold load, Back, Forward, or navigating away.
	let seenPath: string | null = null
	let seenStateFocus: string | undefined = undefined
	$effect(() => {
		const path = page.url.pathname
		const stateFocus = (page.state as App.PageState).focus
		const isDesktop = desktop.matches
		// A view registered late (Admin arrives with the user) must exist
		// before its address can open it, or the one edge is spent on
		// nothing.
		const addressed = viewForPath(path)
		// 🚧 M2d: Apps registers only while an applet is listed, so a cold
		// /apps with none goes Home instead of waiting for a view that never
		// comes (and leaving a blank page).
		if (
			addressed === "apps" &&
			shouldShowApp &&
			appsAddressVerdict(genresArrived ? appletCards.length : null) ===
				"home"
		) {
			untrack(() => void goto("/", { replaceState: true }))
			return
		}
		const ready =
			shouldShowApp &&
			isSettingsLoaded &&
			(addressed === null || isKnownView(addressed))
		untrack(() => {
			if (!ready) return
			const pathChanged = path !== seenPath
			const focusChanged = stateFocus !== seenStateFocus
			seenPath = path
			seenStateFocus = stateFocus
			const routeView = viewForPath(path)
			if (pathChanged && routeView !== null) {
				// Admin's address names a section too, and Help's a page.
				if (routeView === "admin")
					adminRouter.adopt(location.pathname + location.search)
				if (routeView === "help")
					helpRouter.adopt(location.pathname + location.hash)
				// Messages' address names a conversation or a person; the view
				// reads it from the digest (`viewConversationId`, `viewPersonId`).
				if (routeView === "conversations") {
					const place = messagesAddressOf(location.pathname)
					if (place) applyMessagesDigest(panelsCtx, place)
				}
				openedFromRoute = true
				syncedFocus = isDesktop ? routeView : null
				void openView(routeView, { toggle: false, fullPage: isDesktop })
				return
			}
			if (pathChanged) openedFromRoute = false
			if (focusChanged) {
				if (stateFocus !== undefined) {
					if (fullPageView !== stateFocus) {
						syncedFocus = stateFocus
						void openView(stateFocus, {
							toggle: false,
							fullPage: true
						})
					}
				} else if (fullPageView !== null) {
					// Back leaves the view's address. If the address bar still
					// shows it, something replaced the entry's shallow state
					// without carrying it (a `replaceState(url, {})` that only
					// meant to write a hash or a query): put the marker back
					// rather than read it as a step down.
					const focused = fullPageView
					if (viewForPath(location.pathname) === focused) {
						seenStateFocus = focused
						replaceState(location.href, {
							...(page.state as App.PageState),
							focus: focused
						})
						return
					}
					syncedFocus = null
					fullPageView = null
				}
				return
			}
			// A real navigation somewhere else ends Focus: the page it
			// covered is gone, and the new one asked to be seen.
			if (pathChanged && fullPageView !== null) {
				syncedFocus = null
				fullPageView = null
			}
		})
	})

	// Closing the view that was opened from its own address leaves an empty
	// route behind it (a phone's sheet, or a closed view): go Home instead.
	$effect(() => {
		const hidden = activeView === null
		untrack(() => {
			if (!hidden || !openedFromRoute) return
			if (viewForPath(page.url.pathname) === null) return
			openedFromRoute = false
			void goto("/")
		})
	})

	// The Admin rail item carries the worst "Needs you" level, so a missing
	// default or a failed run shows from anywhere in the app. Admins only;
	// the store does nothing for anyone else.
	$effect(() => {
		const isAdmin = !!userCtx.user?.isAdmin
		if (!shouldShowApp || !isAdmin) return
		return untrack(() => adminHealth.connect(true))
	})

	/* ── the edge between the dock and the page ───────────────────────────
	 *
	 * Dragging follows the pointer; releasing snaps to Dock, Half or Focus
	 * (`snapWidth`). Arrow keys step between the same three, and a double
	 * click puts the dock back at 400px.
	 */
	let dragLeft = 0
	let dragRoom = 0

	function startEdgeDrag(event: PointerEvent) {
		if (event.button !== 0 || !sidebarRef) return
		const rect = sidebarRef.getBoundingClientRect()
		dragLeft = rect.left
		dragRoom = window.innerWidth - rect.left
		dragWidth = rect.width
		;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
		event.preventDefault()
	}

	function moveEdgeDrag(event: PointerEvent) {
		if (dragWidth === null) return
		dragWidth = Math.max(320, Math.min(event.clientX - dragLeft, dragRoom))
	}

	function endEdgeDrag() {
		if (dragWidth === null) return
		const width = snapWidth(dragWidth, dragRoom)
		dragWidth = null
		setViewWidth(width)
	}

	/**
	 * The edge overlaps 6px of the page and 6px of the view so it is easy to
	 * grab; a wheel over that strip belongs to whatever scrolls underneath
	 * (the conversation, the view's list), not to a handle that cannot scroll.
	 */
	function forwardEdgeWheel(event: WheelEvent) {
		const handle = event.currentTarget as HTMLElement
		handle.style.pointerEvents = "none"
		let el = document.elementFromPoint(
			event.clientX,
			event.clientY
		) as HTMLElement | null
		handle.style.pointerEvents = ""
		const unit =
			event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1
		while (el && el !== document.body) {
			const { overflowY, overflowX } = getComputedStyle(el)
			const canY =
				/(auto|scroll)/.test(overflowY) &&
				el.scrollHeight > el.clientHeight
			const canX =
				/(auto|scroll)/.test(overflowX) &&
				el.scrollWidth > el.clientWidth
			if (canY || canX) {
				el.scrollBy({
					top: canY ? event.deltaY * unit : 0,
					left: canX ? event.deltaX * unit : 0
				})
				return
			}
			el = el.parentElement
		}
	}

	function handleEdgeKeydown(event: KeyboardEvent) {
		const width = currentWidth()
		if (event.key === "ArrowRight") {
			event.preventDefault()
			setViewWidth(width === "dock" ? "half" : "focus")
		} else if (event.key === "ArrowLeft") {
			event.preventDefault()
			if (width === "half") setViewWidth("dock")
		} else if (event.key === "Enter" || event.key === " ") {
			event.preventDefault()
			setViewWidth(nextWidth(width))
		}
	}

	/* ── shell keys ─────────────────────────────────────────────────────── */

	function isEditableTarget(target: EventTarget | null): boolean {
		const el = target as HTMLElement | null
		if (!el || !el.tagName) return false
		return (
			el.isContentEditable ||
			el.tagName === "INPUT" ||
			el.tagName === "TEXTAREA" ||
			el.tagName === "SELECT"
		)
	}

	/**
	 * Something drawn over the shell owns Escape: a modal (the phone's view
	 * sheet is the shell, so it is excluded by identity, and closed Skeleton
	 * dialogs linger in the DOM, hence the rect check) or an open popover or
	 * menu.
	 */
	function somethingOnTop(): boolean {
		const visible = (el: Element) => el.getClientRects().length > 0
		const modal = Array.from(
			document.querySelectorAll('[role="dialog"][aria-modal="true"]')
		).some((el) => el !== sidebarRef && visible(el))
		if (modal) return true
		return Array.from(
			document.querySelectorAll(
				'[data-part="content"][data-state="open"]'
			)
		).some(visible)
	}

	/** The Escape whose owner was recorded, and whether something on top had it. */
	let escapeOwnedBy: { event: KeyboardEvent; onTop: boolean } | null = null

	/**
	 * Runs first, in the capture phase: a popover or menu closes itself on
	 * Escape at the document before the shell's bubble handler runs, so asking
	 * `somethingOnTop()` there would find it already gone.
	 */
	function recordEscapeOwner(event: KeyboardEvent) {
		if (event.key !== "Escape") return
		escapeOwnedBy = { event, onTop: somethingOnTop() }
	}

	function escapeOnTop(event: KeyboardEvent): boolean {
		return escapeOwnedBy?.event === event
			? escapeOwnedBy.onTop
			: somethingOnTop()
	}

	/**
	 * Ctrl+\ cycles the active view's width, Ctrl+Shift+\ closes it,
	 * Ctrl/⌘+Shift+F toggles full screen, and Escape steps down ONE layer:
	 * full screen first (from anywhere, text fields included), then Focus to
	 * the width it came from, then the dock collapses (those two on desktop,
	 * outside a text field). Escape never leaves a page, never cancels a
	 * generation, and stays out of the way while a dialog or a popover has it.
	 */
	function handleShellKeys(event: KeyboardEvent) {
		if (!shouldShowApp || event.defaultPrevented) return
		const mod = (event.ctrlKey || event.metaKey) && !event.altKey
		if (mod && (event.key === "\\" || event.code === "Backslash")) {
			if (!activeView || !desktop.matches) return
			event.preventDefault()
			if (event.shiftKey) void closeView(activeView)
			else setViewWidth(nextWidth(currentWidth()))
			return
		}
		if (mod && event.shiftKey && event.code === "KeyF") {
			if (!fullscreen) return
			event.preventDefault()
			fullscreen.toggle()
			return
		}
		if (event.key === "Escape" && fullscreen?.on) {
			if (
				event.isComposing ||
				jumpCtx.isOpen ||
				layoutEditor.open ||
				escapeOnTop(event)
			)
				return
			event.preventDefault()
			fullscreen.exit()
			return
		}
		if (event.key !== "Escape" || !desktop.matches) return
		// 🚧 M2c: an applet's launcher owns Escape (it leaves to Sessions); the views it covers do not step down.
		if (appletOn) return
		if (jumpCtx.isOpen || layoutEditor.open) return
		if (isEditableTarget(event.target) || escapeOnTop(event)) return
		// Stepping a view down over its own empty address route (a cold load
		// of `/characters`) goes Home; Escape never leaves a page.
		if (viewForPath(page.url.pathname) !== null) return
		if (fullPageView !== null) {
			event.preventDefault()
			void escapeStep(() => setViewWidth(shellPrefs.dockWidth))
		} else if (activeView !== null) {
			event.preventDefault()
			void escapeStep(collapseSidebar)
		}
	}

	/**
	 * 🚧 Step the active view down, once its Escape gate agrees (RF fix 2,
	 * item 5) — and only if it is still the view on screen by then.
	 */
	async function escapeStep(step: () => void) {
		const key = activeView
		const gate = key ? viewEscapeGates[key] : undefined
		if (gate && !((await gate()) ?? true)) return
		if (activeView === key) step()
	}

	/* ── the rail ──────────────────────────────────────────────────────── */

	/**
	 * A rail entry is one button in the strip. `kind` says what pressing it
	 * does; `group` decides where the dividers and the spacer fall, so the
	 * groups stay a property of the data rather than three hand-placed
	 * `{#each}` blocks that have to be kept in sync with the registry.
	 */
	interface RailEntry {
		kind: "home" | "view" | "user" | "more"
		key: string
		title: string
		icon?: any
		imgSrc?: string
		group: "home" | "content" | "system" | "foot"
		/**
		 * A REST colour, and only that. Admin is the one item tinted apart
		 * from its neighbours, and the tint has to stop the moment the item is
		 * the one on screen: the active treatment is the shared one (a tonal
		 * surface and the inset primary bar), so a second accent there would
		 * make Admin look like a different kind of selection than every other
		 * view. Hence a tone rather than a `kind` — pressing it does exactly
		 * what pressing any other view does.
		 */
		tone?: "tertiary"
	}

	/** The view header's width switch, in the order Ctrl+\\ steps through. */
	const WIDTH_CHOICES: {
		width: ViewWidth
		label: string
		hint: string
		icon: any
	}[] = [
		{
			width: "dock",
			label: "Dock",
			hint: "400px beside the page",
			icon: Icons.PanelLeft
		},
		{
			width: "half",
			label: "Half",
			hint: "half the window, beside the page",
			icon: Icons.Columns2
		},
		{
			width: "focus",
			label: "Focus",
			hint: "over the page, with its own address",
			icon: Icons.Maximize2
		}
	]

	/** Activity lives at the foot of the rail, not among the content views. */
	const CONTENT_ORDER = [
		"sessions",
		"apps",
		"characters",
		"lorebooks",
		"conversations",
		"tags"
	]
	const SYSTEM_ORDER = [
		"connections",
		"models",
		"sampling",
		"loadouts",
		"settings"
	]
	/** The four the mobile bottom bar shows by name; the rest live under More. */
	const BOTTOM_BAR_VIEWS = ["sessions", "characters", "lorebooks"]

	/**
	 * The registry stays the source of truth for which views exist — the order
	 * arrays only say where the ones we have opinions about go, and anything
	 * registered later (a manager switched on, Users when accounts are enabled)
	 * appends rather than disappearing.
	 */
	function navOrdered(
		nav: PanelsCtx["leftNav"] | PanelsCtx["rightNav"],
		order: string[],
		exclude: string[] = []
	) {
		const keys = [
			...order.filter((key) => key in nav && !exclude.includes(key)),
			...Object.keys(nav).filter(
				(key) => !order.includes(key) && !exclude.includes(key)
			)
		]
		return keys.map((key) => ({ key, ...nav[key] }))
	}

	/**
	 * The rail's wide form. `panelsCtx.railWide` holds the flag; this is the
	 * spelling the rail's markup reads.
	 */
	let railWide = $derived(panelsCtx.railWide)

	/**
	 * What the wide rail calls its groups. The narrow rail rules a line between
	 * them instead, so `home` and `foot` name nothing in either form.
	 */
	const GROUP_NAMES: Partial<Record<RailEntry["group"], string>> = {
		content: "Play",
		system: "Tune"
	}

	/**
	 * A rail item's colour while it is neither active nor hovered. The wide
	 * rail's rows sit one step lighter than the narrow rail's icons: a 14px
	 * label needs contrast a 20px glyph carries on its own.
	 *
	 * ⚠ Paired, like everything else. The rail's ground was dark under every
	 * mode until 2026-09-23 and these stops were deliberately unpaired against
	 * it; the rail follows the mode now (`--sp-rail-bg`), so anything that sits
	 * on it has to as well or light mode paints pale text on a pale bar.
	 */
	function railRestClass(entry: RailEntry): string {
		if (entry.tone === "tertiary")
			return "text-tertiary-700 dark:text-tertiary-400 hover:bg-surface-200-800 hover:text-surface-950-50"
		return railWide
			? "text-surface-800-200 hover:bg-surface-200-800 hover:text-surface-950-50"
			: "text-surface-600-400 hover:bg-surface-200-800 hover:text-surface-950-50"
	}

	let userLabel = $derived(
		userCtx.user?.displayName || userCtx.user?.username || "Account"
	)
	let userInitial = $derived(userLabel.trim().charAt(0).toUpperCase() || "?")
	/** The account's own avatar (Settings › User), when it has one. */
	let userAvatar = $derived(avatarSrc(userCtx.user))

	let railEntries = $derived.by<RailEntry[]>(() => {
		const entries: RailEntry[] = [
			{
				kind: "home",
				key: "home",
				title: "Home",
				icon: Icons.House,
				group: "home"
			}
		]
		// Library is a view without a rail item: Characters opens it.
		for (const item of navOrdered(panelsCtx.rightNav, CONTENT_ORDER, [
			"activity",
			"library"
		])) {
			entries.push({ ...item, kind: "view", group: "content" })
		}
		// Admin is registered in `leftNav` but drawn at the foot beside
		// Activity, so it is excluded here rather than falling into the
		// system group's "anything registered later appends" tail.
		for (const item of navOrdered(panelsCtx.leftNav, SYSTEM_ORDER, [
			"admin",
			"help"
		])) {
			entries.push({ ...item, kind: "view", group: "system" })
		}
		const activity = panelsCtx.rightNav.activity
		if (activity) {
			entries.push({
				...activity,
				key: "activity",
				kind: "view",
				group: "foot"
			})
		}
		// Help sits at the foot, under Activity (owner 2026-11-12; the last
		// item of Tune before). It is excluded from the Tune loop above and
		// pushed here, so it never lands among the managers.
		const help = panelsCtx.leftNav.help
		if (help) {
			entries.push({
				...help,
				key: "help",
				kind: "view",
				group: "foot"
			})
		}
		const admin = panelsCtx.leftNav.admin
		if (admin) {
			entries.push({
				...admin,
				key: "admin",
				kind: "view",
				group: "foot",
				tone: "tertiary"
			})
		}
		entries.push({
			kind: "user",
			key: "user",
			title: userLabel,
			group: "foot"
		})
		return entries
	})

	/** Home, three views, More. Icons come from the registry so they cannot drift. */
	let bottomBarEntries = $derived.by<RailEntry[]>(() => [
		{
			kind: "home",
			key: "home",
			title: "Home",
			icon: Icons.House,
			group: "home"
		},
		...BOTTOM_BAR_VIEWS.filter((key) => key in panelsCtx.rightNav).map(
			(key) =>
				({
					...panelsCtx.rightNav[key],
					key,
					kind: "view",
					group: "content"
				}) as RailEntry
		),
		{
			kind: "more",
			key: "more",
			title: "Views",
			icon: Icons.Layers,
			group: "foot"
		}
	])

	/** Everything the bottom bar has no room for, in rail order. */
	let moreMenuEntries = $derived(
		railEntries.filter(
			(entry) =>
				entry.kind !== "user" &&
				entry.key !== "home" &&
				!BOTTOM_BAR_VIEWS.includes(entry.key)
		)
	)

	function isRailActive(entry: RailEntry): boolean {
		if (entry.kind === "home") return page.url.pathname === "/"
		if (entry.kind === "user") return false
		return activeView === entry.key
	}

	function handleRailActivate(entry: RailEntry) {
		switch (entry.kind) {
			case "home":
				goto("/")
				break
			case "user":
				// There is no user menu yet (phase S1 does not build one), so
				// the avatar goes where everything about you lives.
				void openView("settings", { toggle: false })
				break
			default:
				void openView(entry.key)
		}
	}

	/* ── roving focus down the rail ────────────────────────────────────── */

	let railFocusIndex = $state(0)

	function railButtons(): HTMLButtonElement[] {
		return railRef
			? Array.from(
					railRef.querySelectorAll<HTMLButtonElement>(
						"[data-rail-item]"
					)
				)
			: []
	}

	function focusRailItem(index: number) {
		const buttons = railButtons()
		if (!buttons.length) return
		const next = Math.max(0, Math.min(index, buttons.length - 1))
		railFocusIndex = next
		buttons[next]?.focus()
	}

	/**
	 * Flip the rail's form, and keep the toggle focused across the flip. The
	 * button is a rail item of its own in the narrow rail and the account row's
	 * right end in the wide one, so flipping builds a new element where the old
	 * one stood: focus follows it here rather than falling to the body.
	 */
	async function handleRailWideToggle() {
		panelsCtx.toggleRailWide()
		await tick()
		// The one rail item carrying `aria-expanded` is this toggle.
		railRef
			?.querySelector<HTMLButtonElement>(
				"[data-rail-item][aria-expanded]"
			)
			?.focus()
	}

	function handleRailKeydown(event: KeyboardEvent) {
		const buttons = railButtons()
		if (!buttons.length) return
		const current = buttons.indexOf(
			document.activeElement as HTMLButtonElement
		)
		switch (event.key) {
			case "ArrowDown":
				event.preventDefault()
				focusRailItem((current + 1) % buttons.length)
				break
			case "ArrowUp":
				event.preventDefault()
				focusRailItem((current - 1 + buttons.length) % buttons.length)
				break
			case "Home":
				event.preventDefault()
				focusRailItem(0)
				break
			case "End":
				event.preventDefault()
				focusRailItem(buttons.length - 1)
				break
		}
	}

	// The roving cursor has to stay inside the list: an admin flag arriving, or
	// a manager being switched off, changes how many buttons there are.
	// `untrack` around the write so this depends on the COUNT only — reading
	// the cursor it also assigns would make the effect its own trigger.
	$effect(() => {
		// One more than the registry has entries: the navigation-titles toggle
		// is a rail item of its own, sharing the account row's end of the order.
		const count = railEntries.length + 1
		untrack(() => {
			if (railFocusIndex >= count) railFocusIndex = 0
		})
	})

	/* ── mobile ────────────────────────────────────────────────────────── */

	/** The view that was in Focus when the window narrowed. Not reactive. */
	let focusBeforeNarrow: string | null = null

	// Focus is a desktop shape — below `lg` the view already fills the screen.
	// Crossing the breakpoint with it set would leave `<main>` hidden behind a
	// sheet, and closing the sheet would show a blank window. The width a
	// person chose is theirs: narrowing presents the view as the sheet and
	// remembers it, and widening puts the same view back in Focus while it is
	// still the open view; closing it or opening another while narrow forgets
	// it. Neither direction is a step down: the address stays, and
	// `syncedFocus` follows `fullPageView` so the "Focus → the address" effect
	// neither goes Home nor pushes a second entry.
	$effect(() => {
		const wide = desktop.matches
		const focused = fullPageView
		const open = activeView
		untrack(() => {
			if (!wide) {
				if (focused !== null) {
					focusBeforeNarrow = focused
					syncedFocus = null
					fullPageView = null
				} else if (focusBeforeNarrow !== open) {
					focusBeforeNarrow = null
				}
				return
			}
			const remembered = focusBeforeNarrow
			focusBeforeNarrow = null
			if (remembered !== null && focused === null && open === remembered) {
				syncedFocus = remembered
				fullPageView = remembered
			}
		})
	})

	// Body scroll lock for the Views sheet (moved here from Header.svelte along
	// with the sheet itself).
	$effect(() => {
		if (panelsCtx.isMobileMenuOpen) {
			document.body.style.overflow = "hidden"
		} else {
			document.body.style.overflow = ""
		}
	})

	// Escape closes the Views sheet, from wherever focus happens to be — a sheet
	// covering the screen should not need you to have tabbed into it first.
	// (Window-level, as it was in Header.svelte, which owned this sheet before
	// the bottom bar did.)
	function handleMoreMenuKeydown(event: KeyboardEvent) {
		if (event.key === "Escape" && panelsCtx.isMobileMenuOpen) {
			panelsCtx.isMobileMenuOpen = false
		}
	}

	// Escape INSIDE the mobile view sheet collapses it — bound to the sheet
	// rather than the window on purpose. On desktop the shell ignores Escape
	// entirely: dialogs own that key, and a shell-level handler would close the
	// sidebar out from under whichever one is open. Modals portal to <body>, so
	// their Escape never reaches this.
	function handleSheetKeydown(event: KeyboardEvent) {
		if (event.key !== "Escape") return
		if (desktop.matches || !activeView) return
		void escapeStep(collapseSidebar)
	}

	function handleMoreMenuClick(entry: RailEntry) {
		panelsCtx.isMobileMenuOpen = false
		void openView(entry.key, { toggle: false })
	}

	function handleBottomBarClick(entry: RailEntry) {
		if (entry.key === "more") {
			panelsCtx.isMobileMenuOpen = !panelsCtx.isMobileMenuOpen
			return
		}
		handleRailActivate(entry)
	}

	/* ── what the Activity dot says ─────────────────────────────────────── */
	/**
	 * The Activity dot is the worst level among UNREAD notifications — red
	 * for error, gold for attention, the Admin dot's colours (STYLE-GUIDE
	 * §6.11). An unread `info` row lights no dot: surface-500 on this item
	 * already means "open but not showing", and news that asks nothing of
	 * you is in the aria-label's count and the list, not the rail.
	 *
	 * Queued LLM tasks never light it — ember is "the model is working"
	 * (§2.3), and for an admin every reply anyone asked for would.
	 *
	 * A finished activity (a review waiting, a failure) is counted through
	 * the notification it raises for its owner (`notifications/activity.ts`),
	 * never again from its card — so each job counts once.
	 */
	type DotLevel = "error" | "attention"
	const worseDot = (
		a: DotLevel | null,
		b: DotLevel | "info" | null
	): DotLevel | null =>
		a === "error" || b === "error"
			? "error"
			: a === "attention" || b === "attention"
				? "attention"
				: null
	/** Unread notifications. */
	let activityWaitingCount = $derived(notifications.unread.length)
	let activityDot = $derived(worseDot(null, notifications.worst))
	/** Unread messages: the Messages item's gold dot. */
	let unreadMessages = $derived(conversationsCtx.unreadTotal)
	/**
	 * The phone Views button's one dot: Activity's, Admin's or Messages'
	 * (attention), the worst of them.
	 */
	let viewsDot = $derived(
		worseDot(
			worseDot(activityDot, isAdmin ? adminHealth.worst : null),
			unreadMessages > 0 ? "attention" : null
		)
	)
	/** The phone Views button's name: what is open, then what its dot says. */
	function viewsLabel(entry: RailEntry): string {
		const parts = [entry.title]
		if (openViews.length > 0) parts.push(`${openViews.length} open`)
		if (activityWaitingCount > 0)
			parts.push(`${activityWaitingCount} waiting on you`)
		const unreadWords = unreadMessagesWords(unreadMessages)
		if (unreadWords) parts.push(unreadWords)
		if (isAdmin && adminHealth.worst)
			parts.push(`Admin: ${ADMIN_DOT_WORDS[adminHealth.worst]}`)
		return parts.join(", ")
	}
	/**
	 * What the rail knows about one item when it draws its dots. The words
	 * those dots say, and which ones the wide rail alone draws, live in
	 * `shell/railDots.ts` (less-confusing B1, B2).
	 */
	function railDotFacts(entry: RailEntry): RailDotFacts {
		return {
			key: entry.key,
			wide: railWide,
			openNotShowing:
				entry.kind === "view" &&
				!isRailActive(entry) &&
				openViews.includes(entry.key),
			writing: openSessionCtx.isGenerating && fullPageView !== null,
			waiting: activityWaitingCount,
			adminWorst: adminHealth.worst,
			unreadMessages
		}
	}

	/* ── persistence ───────────────────────────────────────────────────── */

	// Restore once the shell is actually up rather than on mount: the nav
	// registry above is filled in by an effect, and a key that isn't
	// registered (accounts turned off, a manager disabled, admin revoked)
	// must not come back as a tab that opens nothing.
	$effect(() => {
		if (!shouldShowApp || shellRestored) return
		shellRestored = true
		try {
			const restored = restoredShellState(
				localStorage.getItem(SHELL_STATE_KEY),
				{ isKnownView, maxOpenViews: MAX_OPEN_VIEWS, desktop: desktop.matches }
			)
			openViews = restored.openViews
			// Oldest last: nothing has been "active" yet this session, so the
			// order they were opened in is the only recency we have.
			viewRecency = [...restored.openViews].reverse()
			activeView = restored.activeView
		} catch {}
	})

	$effect(() => {
		const snapshot = JSON.stringify({ openViews, activeView })
		if (!shellRestored) return
		try {
			localStorage.setItem(SHELL_STATE_KEY, snapshot)
		} catch {}
	})

	$effect(() => {
		const mode =
			userSettingsCtx?.settings?.darkMode !== undefined
				? userSettingsCtx?.settings?.darkMode
					? "dark"
					: "light"
				: "dark"
		document.documentElement.setAttribute("data-mode", mode)
	})

	$effect(() => {
		const theme = userSettingsCtx.settings?.theme || Theme.LAMPLIGHT
		// Custom themes: data-theme = cssKey so it matches the injected stylesheet selector
		// Built-in themes: cssKey not in map, falls back to the theme name itself
		const dataTheme = customThemeCssKeys[theme] || theme
		document.documentElement.setAttribute("data-theme", dataTheme)
	})

	// Remove all style elements for a given theme name, then inject a fresh one keyed by cssKey.
	// Using cssKey in the element ID ensures browsers always parse a new stylesheet on update.
	function injectCustomThemeCss(name: string, cssKey: string, css: string) {
		document
			.querySelectorAll(`style[data-custom-theme="${name}"]`)
			.forEach((el) => el.remove())
		const el = document.createElement("style")
		el.id = `custom-theme-${cssKey}`
		el.dataset.customTheme = name
		el.textContent = css
		document.head.appendChild(el)
	}

	function removeCustomThemeCss(name: string) {
		document
			.querySelectorAll(`style[data-custom-theme="${name}"]`)
			.forEach((el) => el.remove())
	}

	// The four handlers below are declared through the interest registry, which
	// counts subscribers per key and releases only this shell's — so the theme
	// manager and the theme editor can want the same events at the same time.
	// The hazard that replaces is a bare `socket.off("customThemes:list")`,
	// which removes EVERY listener for that event across the whole app.
	function handleCustomThemesList(msg: Sockets.CustomThemes.List.Response) {
		const allMeta = [...msg.myThemes, ...msg.pubThemes]
		const customNames = new Set(allMeta.map((t) => t.name))
		const builtinNames = new Set(Theme.options.map(([v]) => v))

		// Pre-populate cssKey map so data-theme updates before getCss response arrives
		allMeta.forEach((t) => {
			if (t.cssKey) customThemeCssKeys[t.name] = t.cssKey
		})

		// Fall back to lamplight where the active theme names a custom theme
		// that has since been deleted
		const currentTheme = userSettingsCtx.settings?.theme
		if (
			currentTheme &&
			!builtinNames.has(currentTheme) &&
			!customNames.has(currentTheme)
		) {
			socket.emit("userSettings:updateTheme", {
				theme: Theme.LAMPLIGHT
			})
		}

		// Fetch CSS for current themes
		allMeta.forEach((t) =>
			socket.emit("customThemes:getCss", { name: t.name })
		)
	}

	function handleCustomThemesGetCss(
		msg: Sockets.CustomThemes.GetCss.Response
	) {
		customThemeCssKeys[msg.name] = msg.cssKey
		// Filename (element ID) = cssKey — fresh element per cssKey, never stale
		injectCustomThemeCss(
			msg.name,
			msg.cssKey,
			`[data-theme='${msg.cssKey}'] {\n${msg.css}\n}`
		)
	}

	function handleCustomThemesDelete() {
		socket.emit("customThemes:list", {})
	}

	function handleCustomThemesSave(msg: Sockets.CustomThemes.Save.Response) {
		// Update cssKey immediately so data-theme snaps to new selector before CSS arrives
		customThemeCssKeys[msg.theme.name] = msg.theme.cssKey
		socket.emit("customThemes:getCss", { name: msg.theme.name })
	}

	/**
	 * The theme pushes, as standing interest at init scope.
	 *
	 * Standing because all four are cascade targets: saving or deleting a theme
	 * in the editor answers through the list, and `getCss` arrives once per
	 * theme after each list. Bare keys — these are instance-wide singletons
	 * with nothing to scope on.
	 */
	useInterest<"customThemes:list">(
		"customThemes:list",
		handleCustomThemesList
	)
	useInterest<"customThemes:getCss">(
		"customThemes:getCss",
		handleCustomThemesGetCss
	)
	useInterest<"customThemes:delete">(
		"customThemes:delete",
		handleCustomThemesDelete
	)
	useInterest<"customThemes:save">(
		"customThemes:save",
		handleCustomThemesSave
	)

	onMount(() => {
		socket.emit("customThemes:list", {})
	})

	/**
	 * Notifications: this shell holds the list for as long as it exists, and
	 * marks read whatever it is showing (`notifications/autoRead.svelte.ts`).
	 * A reconnect missed whatever was pushed while the socket was down, so
	 * the list is asked for again — a named handler on the manager, removed
	 * by reference.
	 */
	onMount(() => {
		const disconnect = notifications.connect()
		const stopAutoRead = startAutoRead(() => ({
			activeView,
			pageVisible: desktop.matches
				? fullPageView === null
				: activeView === null
		}))
		const io = getSocket()?.io
		const onReconnect = () => notifications.refresh()
		io?.on("reconnect", onReconnect)
		return () => {
			io?.off("reconnect", onReconnect)
			stopAutoRead()
			disconnect()
		}
	})

	$effect(() => {
		if (isSettingsLoaded) {
			socket.emit("users:current", {})
		}
	})

	$effect(() => {
		if (hasUser) {
			socket.emit("userSettings:get", {})
		}
	})

	// Init scope, and outside the onMount block below on purpose. A context
	// set from inside an effect only reaches children that initialise after it
	// — which every child here happens to do, being behind `{#if
	// shouldShowApp}` — and the interest registry should not depend on that
	// accident. The value is module functions, so there is nothing to wait for.
	setContext(INTEREST_CONTEXT, interestContextValue())
	// The one subscriber to the card-import events; views take the outcome
	// from this context (contexts/characterImports.svelte.ts).
	provideCharacterImports()
	provideCharacterRows()
	// Share to ‹book› with nothing waiting, and Close out started: said once, here (contexts/sessionOutcomes.svelte.ts).
	provideSessionOutcomes()
	// The connections list, model sync and the one way to choose a model, for
	// every view that shows connections (contexts/connections.svelte.ts).
	provideConnections({ systemSettings: systemSettingsCtx })
	/**
	 * **Jump** — the shell owns the overlay; the views own their search boxes.
	 *
	 * Set at init scope, not from the `onMount` below, for the same reason the
	 * interest registry is: every sidebar view calls `registerScope` during its
	 * own initialisation, and a context set from inside a lifecycle callback
	 * only reaches children that happen to initialise afterwards.
	 *
	 * The two things it cannot work out for itself come in as getters, so the
	 * scope follows the shell without the controller importing any of it.
	 */
	const jumpCtx = createJumpCtx({
		getActiveView: () => activeView,
		getPathname: () => page.url.pathname
	})
	setContext(JUMP_CONTEXT, jumpCtx)

	/**
	 * Ctrl/Cmd K, app-wide.
	 *
	 * NOT in `routes/+layout.svelte`'s `handleGlobalKeydown`, which is where
	 * the app's other global chord lives: that file is this one's PARENT, and
	 * context flows down — it cannot read `jumpCtx` any more than it can read
	 * `userCtx`.
	 */
	function handleJumpHotkey(event: KeyboardEvent) {
		if (!(event.ctrlKey || event.metaKey) || event.altKey) return
		if (event.key !== "k" && event.key !== "K") return
		if (!shouldShowApp) return
		// Another modal has the screen.
		//
		// ⚠ Two things the selector alone gets wrong. A CLOSED Skeleton dialog
		// still leaves its content element in the DOM carrying both attributes
		// and only `hidden` to say so — two of them are mounted globally by
		// this file, so an unfiltered query is never empty and the shortcut
		// never fired at all. And the mobile sidebar sheet carries the same two
		// attributes while being the shell rather than a modal, so it is
		// excluded by identity.
		const blocking = Array.from(
			document.querySelectorAll('[role="dialog"][aria-modal="true"]')
		).filter((el) => el !== sidebarRef && el.getClientRects().length > 0)
		if (blocking.length) return
		event.preventDefault()
		jumpCtx.open()
	}

	onMount(async () => {
		setContext("panelsCtx", panelsCtx as PanelsCtx)
		setContext("userCtx", userCtx)
		setContext("systemSettingsCtx", systemSettingsCtx)
		setContext("ollamaSettingsCtx", ollamaSettingsCtx)
		setContext("koboldCppSettingsCtx", koboldCppSettingsCtx)
		setContext("audioCppSettingsCtx", audioCppSettingsCtx)
		setContext("userSettingsCtx", userSettingsCtx)
		setContext("vectorizationCtx", vectorizationCtx)
		setContext("taskQueueCtx", taskQueueCtx)
		setContext("openSessionCtx", openSessionCtx)
		setContext("graphBuildsCtx", graphBuildsCtx)
		setContext("sceneSummarizesCtx", sceneSummarizesCtx)
		setContext("sessionSummarizesCtx", sessionSummarizesCtx)
		setContext("compileEntriesCtx", compileEntriesCtx)

		// Check system settings first before connecting to sockets
		try {
			const { checkSystemSettings, checkAuthentication } = await import(
				"$lib/client/utils/authFlow"
			)

			// Phase 1: Check if accounts are enabled
			const systemSettings = await checkSystemSettings()

			// If accounts are enabled, verify authentication
			if (systemSettings.isAccountsEnabled) {
				const isAuthenticated = await checkAuthentication()
				if (!isAuthenticated) {
					// User is not authenticated, redirect to login
					notify.error({
						title: "Authentication Required",
						description:
							"Please login to continue using the application."
					})
					// Note: Actual redirect to login page would be handled by the app's routing
					return
				}
			}

			// User is authenticated or accounts are disabled, proceed with socket connection
			initializeSocketConnection()
		} catch (error) {
			console.error("Failed to check authentication flow:", error)
			notify.error({
				title: "Connection Error",
				description:
					"Failed to verify authentication. Please refresh the page."
			})
		}
	})

	// The handlers below are declared through the interest registry, which owns
	// one raw socket listener per event and removes it with the same reference.
	// That is what makes it safe for this shell and Document View's
	// AccessibleShell to want `users:current` at the same time: the registry
	// counts subscribers per key, so neither shell's teardown can silence the
	// other's. The hazard it replaces is a bare `socket.off("users:current")`,
	// which removes EVERY listener for that event across the whole app.
	function handleSystemSettingsGet(
		message: SocketEventMap["systemSettings:get"]["response"]
	) {
		systemSettingsCtx.settings = {
			...message.systemSettings,
			isAndroidWrapper: message.isAndroidWrapper,
			localOnnxAvailability: message.localOnnxAvailability,
			// Not a column: derived from the `text->embedding` star, and folded
			// in here beside the other two derivations so every screen that used
			// to read `settings.embeddingModelName` keeps reading one object.
			activeEmbeddingModel: message.activeEmbeddingModel
		}
		systemSettingsCtx.capabilityDefaults = message.capabilityDefaults
		systemSettingsCtx.capabilitiesReady = message.capabilitiesReady
		ollamaSettingsCtx.settings = { ...message.ollamaSettings }
		koboldCppSettingsCtx.settings = { ...message.koboldCppSettings }
	}

	function handleUsersCurrent(
		message: SocketEventMap["users:current"]["response"]
	) {
		userCtx.user = message.user
		// The registry gates restricted interest on this flag (plan ruling
		// 6a). The only assignment site in this shell: a logout revokes the
		// session server-side and the socket's `io server disconnect` reloads
		// the page, so there is no in-place clear path to mirror here.
		setInterestUser(message.user ?? null)
		// Real-world times show in the account's zone; an account with none
		// takes this browser's, reported once (`onlyIfUnset`, so it is idempotent).
		adoptAccountTimeZone(message.user, (timeZone) =>
			socket.emit("users:current:setTimeZone", { timeZone, onlyIfUnset: true })
		)

		// userSettings:get is requested by the `hasUser` $effect above;
		// only the admin-only taskQueue fetch needs to happen here.
		if (message.user?.isAdmin) {
			socket.emit("taskQueue:get", {})
		}
	}

	function handleUserSettingsGet(
		message: SocketEventMap["userSettings:get"]["response"]
	) {
		userSettingsCtx.settings = message.userSettings
		// The *resolved* language, not the stored choice — the stored one
		// may be null meaning "follow the instance default", and the
		// renderer needs a language rather than an intent (R5).
		setLanguage(message.userSettings.effectiveLanguage)
	}

	function handleError(message: SocketEventMap["error"]["response"]) {
		notify.error({
			title: message.error,
			description: message.description
		})
	}

	function handleSuccess(message: SocketEventMap["success"]["response"]) {
		notify.success({
			title: message.title,
			description: message.description
		})
	}

	function handleVectorizationProgress(
		message: SocketEventMap["vectorization:progress"]["response"]
	) {
		vectorizationCtx.status = message.status
		vectorizationCtx.currentItem = message.currentItem
		vectorizationCtx.queued = message.queued
		vectorizationCtx.completed = message.completed
		vectorizationCtx.priorityQueue = message.priorityQueue ?? []
		vectorizationCtx.history = message.history ?? []
	}

	function handleTaskQueueUpdate(
		message: SocketEventMap["taskQueue:update"]["response"]
	) {
		taskQueueCtx.tasks = message.tasks ?? []
	}

	function handleActivityUpdate(
		data: SocketEventMap["activity:update"]["response"]
	) {
		const activities = data.activities ?? []
		const sceneActivities = activities.filter(
			(a: any) => a.kind === "scene_summarize"
		)

		// Graph builds: every one, one per book (plan B8).
		graphBuildsCtx.receive(activities)
		lorebookIndexing.receive(activities)

		// Scene summarizations: keep all
		sceneSummarizesCtx.activities = sceneActivities.map((a: any) => ({
			activityId: a.id,
			userId: a.userId,
			sceneId: a.sceneId,
			sceneName: a.sceneName,
			lorebookId: a.lorebookId,
			lorebookLabel: a.lorebookLabel,
			historyEntryId: a.historyEntryId,
			status: a.status,
			phase: a.phase,
			batch: a.batch,
			totalBatches: a.totalBatches,
			errorMessage: a.errorMessage,
			pendingResult: a.pendingResult,
			startedAt: a.startedAt
		}))

		// Session-side world/character lore summarize activities
		const sessionSummarizeActivities = activities.filter(
			(a: any) => a.kind === "session_summarize"
		)
		sessionSummarizesCtx.activities = sessionSummarizeActivities.map(
			(a: any) => ({
				activityId: a.id,
				userId: a.userId,
				sessionId: a.sessionId,
				sessionLabel: a.sessionLabel,
				loreType: a.loreType,
				lorebookId: a.lorebookId,
				topic: a.topic,
				status: a.status,
				phase: a.phase,
				batch: a.batch,
				totalBatches: a.totalBatches,
				errorMessage: a.errorMessage,
				pendingResult: a.pendingResult,
				startedAt: a.startedAt
			})
		)

		// History entry compile activities
		const compileActivities = activities.filter(
			(a: any) => a.kind === "compile_history_entry"
		)
		compileEntriesCtx.activities =
			compileActivities.map(compileEntryStateOf)
	}

	function handleNarrativeGraphBuildLog(
		entry: SocketEventMap["narrativeGraph:buildLog"]["response"]
	) {
		graphBuildsCtx.appendTrace(entry)
	}

	/**
	 * The seven standing keys this shell holds for as long as it exists.
	 *
	 * All bare: singletons (`systemSettings:get`, `users:current`,
	 * `userSettings:get`) and the four global pushes that feed the contexts
	 * every screen reads — there is no id here to scope on, and this shell
	 * wants every scope regardless.
	 *
	 * Declared at init scope rather than from `initializeSocketConnection()`,
	 * which runs inside the auth-gated `onMount` below: interest is a rune-
	 * scoped declaration and belongs with the component, not with the branch of
	 * an async function. The request emits stay where they were — asking for
	 * data is exactly the thing that should wait for the auth check.
	 */
	useInterest<"systemSettings:get">(
		"systemSettings:get",
		handleSystemSettingsGet
	)
	useInterest<"users:current">("users:current", handleUsersCurrent)
	// audio.cpp, run by Serene Pub: the `audiocpp:` prefix is admin-only, so a
	// member never declares it (the registry would refuse). A reply to either
	// event carries the settings after the call; the one ask fills the context.
	function handleAudioCppSettings(
		message: SocketEventMap["audiocpp:getSettings"]["response"]
	) {
		audioCppSettingsCtx.settings = message.settings
	}
	$effect(() => {
		if (!isAdmin) return
		const releaseGet = declareInterest<"audiocpp:getSettings">(
			"audiocpp:getSettings",
			handleAudioCppSettings
		)
		const releaseUpdate = declareInterest<"audiocpp:updateSettings">(
			"audiocpp:updateSettings",
			handleAudioCppSettings
		)
		socket.emit("audiocpp:getSettings", {})
		return () => {
			releaseGet()
			releaseUpdate()
		}
	})
	useInterest<"userSettings:get">("userSettings:get", handleUserSettingsGet)
	useInterest<"vectorization:progress">(
		"vectorization:progress",
		handleVectorizationProgress
	)
	useInterest<"taskQueue:update">("taskQueue:update", handleTaskQueueUpdate)
	useInterest<"activity:update">("activity:update", handleActivityUpdate)
	useInterest<"narrativeGraph:buildLog">(
		"narrativeGraph:buildLog",
		handleNarrativeGraphBuildLog
	)
	// The tab's one fallback for a failed scene summarize: said here only when
	// no Process scene window is showing that run (`sceneRunShown.ts`).
	useInterest<"scenes:process:error">(
		"scenes:process:error",
		sayUnshownSceneRunFailure
	)

	let unregisterLanguageSocket: (() => void) | undefined

	/**
	 * The raw socket the global toasts listen on, held so onDestroy takes the
	 * listeners off the same socket they went onto — `getSocket()` may have
	 * been replaced by then.
	 */
	let rawSocket: ReturnType<typeof getSocket> = null

	function initializeSocketConnection() {
		// registerLanguageSocket hands back the teardown for its own listener;
		// blanket-offing "language:catalog" here would also take out Document
		// View's AccessibleShell listener.
		unregisterLanguageSocket = registerLanguageSocket()

		// The three global toasts are the one listening this app does outside
		// the interest registry, so they read the raw socket directly. A
		// catch-all names no event and can therefore declare no interest key,
		// and `error`/`success` are ungated by design (plan ruling 2) — the
		// generic fallback has to reach a client that declared nothing.
		// Named handlers, `off`ed by reference in onDestroy: a bare
		// `off(event)` would remove every listener for that event app-wide.
		rawSocket = getSocket()

		// Capture all otherwise-unhandled "*:error" events (see handleAnyEvent
		// / HANDLED_ERROR_EVENTS above for why this uses onAny rather than a
		// literal "**:error" listener, which never fires).
		rawSocket?.onAny(handleAnyEvent)

		rawSocket?.on("error", handleError)

		rawSocket?.on("success", handleSuccess)

		socket.emit("activity:get", {})
		notifications.refresh()
		socket.emit("systemSettings:get", {})

		// No `if (!isSettingsLoaded) return` here any more. There was one, and
		// because the line above is what ASKS for the settings, it was always
		// false at this point — so the keyboard manager below was never
		// constructed and Alt+[ / Alt+] / Alt+/ had done nothing for as long as
		// the guard existed. Nothing in the manager needs system settings; it
		// reads `panelsCtx`, which is live.

		// Initialize keyboard navigation
		keyboardNavManager = new KeyboardNavigationManager({
			panelsCtx,
			onFocusMain: () => {
				if (mainContentRef) {
					KeyboardNavigationManager.focusFirstInteractive(
						mainContentRef
					)
					KeyboardNavigationManager.announceToScreenReader(
						"Main content focused"
					)
				}
			},
			// Alt+[ — the rail. It lands on the roving item rather than always
			// the first, so the shortcut returns you where you were.
			onFocusRail: () => {
				focusRailItem(railFocusIndex)
				KeyboardNavigationManager.announceToScreenReader(
					"Navigation rail focused"
				)
			},
			// Alt+] — the sidebar. The manager has already announced the
			// collapsed case, so there is a view here by the time we run.
			onFocusSidebar: () => {
				if (!sidebarRef || !activeView) return
				KeyboardNavigationManager.focusFirstInteractive(sidebarRef)
				KeyboardNavigationManager.announceToScreenReader(
					`${titleOf(activeView)} view focused`
				)
			}
		})
		keyboardNavManager.addGlobalListener()
	}

	// Effect to handle user authentication flow after system settings are loaded
	$effect(() => {
		if (!systemSettingsCtx) return

		// Only proceed if we have system settings
		if (!systemSettingsCtx.settings) return

		// If accounts are disabled, get user 1 automatically
		if (!systemSettingsCtx.settings.isAccountsEnabled && !userCtx.user) {
			socket.emit("users:get", {})
		}
		// If accounts are enabled and we don't have a user, the login form will be shown
	})

	onDestroy(() => {
		keyboardNavManager?.removeGlobalListener()
		unregisterLanguageSocket?.()
		unregisterLanguageSocket = undefined
		rawSocket?.offAny(handleAnyEvent)
		rawSocket?.off("error", handleError)
		rawSocket?.off("success", handleSuccess)
		rawSocket = null
	})
</script>

<svelte:window
	onkeydowncapture={recordEscapeOwner}
	onkeydown={(event) => {
		handleMoreMenuKeydown(event)
		handleJumpHotkey(event)
		handleShellKeys(event)
	}}
/>

{#if shouldShowApp}
	<!-- Show normal app when accounts are disabled OR when accounts are enabled and user is authenticated -->
	<div
		class="bg-surface-100-900 relative h-full max-h-[100dvh] w-full"
		data-fullscreen={fullscreenOn ? "" : undefined}
		data-animate-views={shellPrefs.animateViews ? "" : undefined}
		role="application"
		aria-label="Serene Pub Session Application"
	>
		<!-- Background image layer -->
		{#if userSettingsCtx.settings?.backgroundImagePath}
			{@const bgOpacity =
				(userSettingsCtx.settings.backgroundOpacity ?? 75) / 100}
			<div
				class="pointer-events-none fixed inset-0 z-0 bg-cover bg-center bg-no-repeat"
				style="background-image: url({userSettingsCtx.settings
					.backgroundImagePath}); opacity: {bgOpacity};"
				aria-hidden="true"
			></div>
		{/if}
		<!-- Character scene portraits belong to the session surface grid, as a
		     panel (plan 21), rather than painting as fixed viewport overlays
		     here. The `sceneImages` store is the set path (the avatar gallery
		     writes it) and core's remote Scene Portraits widget is their
		     display. -->
		<!--
			overflow-CLIP, not overflow-hidden. Both clip identically, but
			`hidden` still establishes a scroll container: the browser can
			scroll it programmatically even though the user cannot. Focusing a
			control low in a side panel (any switch under the lorebook entry's
			Advanced Settings, for instance) therefore made the browser
			scrollIntoView this shell, shifting the ENTIRE app up by however
			much its content overflowed and leaving dead space at the bottom —
			with no way to scroll back, because the overflow is hidden. That is
			the "layout collapse" reported when toggling Pinned; it was never
			specific to Pinned, or to lorebooks.

			`clip` establishes no scroll container at all, so there is nothing
			for focus to scroll. Fixing the underlying overflow would be the
			other half, but this makes the shell structurally unable to move
			regardless of what a panel's content does.
		-->
		<!-- No fill of its own: the wrapper above paints the page's ground and
		     the person's background image is drawn between the two, so a fill
		     here hides the image (STYLE-GUIDE §5.1, Grounds in the shell). -->
		<div
			class="relative z-10 flex h-svh max-w-full min-w-full flex-1 flex-col overflow-clip lg:flex-row"
		>
			<!-- ══ the rail ══════════════════════════════════════════════
			     One strip, full height, every view in the app on it. Desktop
			     only: below `lg` the bottom bar at the end of this file is what
			     you get instead. -->
			<nav
				bind:this={railRef}
				class="panel-edge hidden shrink-0 flex-col overflow-y-auto border-r py-3 transition-[width] duration-base {fullscreenOn
					? ''
					: 'lg:flex'} {railWide
					? 'w-52 items-stretch gap-0.5 px-2.5'
					: 'w-16 items-center gap-1'}"
				style="background: {RAIL_BG};"
				aria-label="Primary navigation"
			>
				<!-- Not a link: Home is a rail item of its own two rows down,
				     and a second route to the same place inside a roving-
				     tabindex group is one more stop for no destination.

				     The wordmark says the name in the wide rail, so the logo
				     is decorative there and its alt text steps aside rather
				     than being read twice. -->
				<div
					class="flex shrink-0 items-center {railWide
						? 'mb-3.5 gap-2.5 px-1.5'
						: 'mb-2 justify-center'}"
				>
					<img
						src="/icon-x48.png"
						srcset="/icon-x48.png 1x, /icon-x256.png 2x"
						alt={railWide ? "" : "Serene Pub"}
						class="block h-10 w-auto shrink-0"
					/>
					{#if railWide}
						<span
							class="text-foreground truncate [font-family:var(--typo-heading--font-family)] text-lg font-semibold"
						>
							Serene Pub
						</span>
					{/if}
				</div>

				{#each railEntries as entry, i (entry.key)}
					{#if i > 0 && entry.group !== railEntries[i - 1].group}
						{#if entry.group === "foot"}
							<div class="flex-1" aria-hidden="true"></div>
						{:else if railWide && GROUP_NAMES[entry.group]}
							<!-- The wide rail names its groups where the narrow one
							     rules a line between them. -->
							<div
								class="text-surface-500 shrink-0 px-3 pt-3.5 pb-1 text-meta"
							>
								{GROUP_NAMES[entry.group]}
							</div>
						{:else}
							<div
								class="bg-surface-300-700 my-2 h-px w-7 shrink-0"
								aria-hidden="true"
							></div>
						{/if}
					{/if}

					{@const isActive = isRailActive(entry)}
					{@const dotFacts = railDotFacts(entry)}
					{@const isOpenTab = railShowsOpenDot(dotFacts)}

					{#if entry.kind === "user"}
						<!-- The account row, and with it the one rail item that
						     opens no view: the navigation-titles toggle rides the
						     row's right end in the wide rail and sits directly above
						     the avatar in the narrow one, so the two swap places in
						     the roving order. -->
						{@const userSlot = railWide ? i : i + 1}
						{@const toggleSlot = railWide ? i + 1 : i}
						<div
							class={railWide
								? "mt-1.5 flex w-full shrink-0 items-center gap-1"
								: "contents"}
						>
							{#if !railWide}
								{@render railWideToggle(toggleSlot)}
							{/if}
							<!-- Named "Account: <who>" rather than just the name:
							     the Admin shield sits directly above it, and an
							     account called "admin" read as a second one. -->
							<button
								type="button"
								data-rail-item
								tabindex={userSlot === railFocusIndex ? 0 : -1}
								title={railWide
									? undefined
									: `Account: ${entry.title}`}
								aria-label="Account: {entry.title}"
								class="focus-visible:outline-primary-500 flex shrink-0 items-center transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 {railWide
									? 'hover:bg-surface-200-800 h-11 min-w-0 flex-1 gap-3 rounded-base px-2'
									: 'mt-1.5 size-8 justify-center rounded-full hover:brightness-125'}"
								onfocus={() => (railFocusIndex = userSlot)}
								onkeydown={handleRailKeydown}
								onclick={() => handleRailActivate(entry)}
							>
								{#if userAvatar}
									<Avatar
										src={userAvatar}
										name={userLabel}
										size="sm"
										fallback="initial"
										decorative
									/>
								{:else}
									<span
										class="bg-surface-300-700 text-surface-950-50 flex size-8 shrink-0 items-center justify-center rounded-full text-chip font-semibold"
									>
										{userInitial}
									</span>
								{/if}
								{#if railWide}
									<span
										class="text-surface-800-200 min-w-0 flex-1 truncate text-left text-sm"
									>
										{entry.title}
									</span>
								{/if}
							</button>
							{#if railWide}
								{@render railWideToggle(toggleSlot)}
							{/if}
						</div>
					{:else}
						<!-- `e.detail > 1` is the second click of a double
						     click. Without it a double click ran "collapse"
						     (the toggle on the item already showing) between
						     the two, so full page opened out of a flicker. -->
						<button
							type="button"
							data-rail-item
							tabindex={i === railFocusIndex ? 0 : -1}
							title={railTitle(entry.title, dotFacts)}
							aria-label={railLabel(entry.title, dotFacts)}
							aria-current={isActive ? "true" : undefined}
							class="focus-visible:outline-primary-500 relative flex shrink-0 items-center rounded-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 {railWide
								? 'h-10 w-full gap-3 px-3'
								: 'size-11 justify-center'} {isActive
								? 'bg-surface-200-800 text-surface-950-50'
								: railRestClass(entry)}"
							style={isActive
								? "box-shadow: inset 3px 0 0 var(--color-primary-500);"
								: undefined}
							onfocus={() => (railFocusIndex = i)}
							onkeydown={handleRailKeydown}
							onclick={(e) => {
								if (e.detail > 1) return
								handleRailActivate(entry)
							}}
							ondblclick={() => {
								if (entry.kind !== "view") return
								void openView(entry.key, {
									toggle: false,
									fullPage: true
								})
							}}
						>
							{#if entry.imgSrc}
								<span
									class="block size-5 shrink-0"
									style="background-color: currentColor; mask: url({entry.imgSrc}) no-repeat center / contain; -webkit-mask: url({entry.imgSrc}) no-repeat center / contain;"
									aria-hidden="true"
								></span>
							{:else if entry.icon}
								<entry.icon
									class="size-5 shrink-0"
									aria-hidden="true"
								/>
							{/if}

							{#if railWide}
								<span
									class="min-w-0 flex-1 truncate text-left text-sm"
								>
									{entry.title}
								</span>
							{/if}

							{#if isOpenTab}
								<!-- This view has a tab but is not the one on
								     screen. Wide rail only, at the row's end
								     (`railShowsOpenDot`); the row's title says
								     "still open". -->
								<span
									class="bg-surface-500 size-1.5 shrink-0 rounded-full"
									aria-hidden="true"
								></span>
							{/if}
							{#if entry.key === "admin" && adminHealth.worst}
								<!-- Something in the admin area: red for broken, gold
								     for needs you (a chat model not yet chosen is gold). -->
								<span
									class="{adminHealth.worst === 'error'
										? 'bg-error-500'
										: 'bg-primary-500'} absolute size-2 rounded-full {railWide
										? 'top-[7px] left-[27px]'
										: 'top-[9px] right-[9px]'}"
									style="box-shadow: 0 0 0 2px {RAIL_BG};"
									aria-hidden="true"
								></span>
							{/if}
							{#if entry.key === "sessions" && dotFacts.writing}
								<!-- The session under a focused view is writing. -->
								<span
									class="bg-warning-500 absolute size-2 animate-pulse rounded-full motion-reduce:animate-none {railWide
										? 'top-[7px] left-[27px]'
										: 'top-[9px] right-[9px]'}"
									style="box-shadow: 0 0 0 2px {RAIL_BG};"
									aria-hidden="true"
								></span>
							{/if}
							{#if railShowsMessagesDot(dotFacts)}
								<!-- An unread message: gold, the attention colour —
								     the same moment its notification lights the
								     Activity dot. The count is in the name. -->
								<span
									class="bg-primary-500 absolute size-2 rounded-full {railWide
										? 'top-[7px] left-[27px]'
										: 'top-[9px] right-[9px]'}"
									style="box-shadow: 0 0 0 2px {RAIL_BG};"
									aria-hidden="true"
								></span>
							{/if}
							{#if entry.key === "activity" && activityDot}
								<!-- Something is waiting on you: red for an error,
								     gold for act on it — never ember, which is "the
								     model is working". -->
								<span
									class="{activityDot === 'error'
										? 'bg-error-500'
										: 'bg-primary-500'} absolute size-2 rounded-full {railWide
										? 'top-[7px] left-[27px]'
										: 'top-[9px] right-[9px]'}"
									style="box-shadow: 0 0 0 2px {RAIL_BG};"
									aria-hidden="true"
								></span>
							{/if}
						</button>
					{/if}
				{/each}
			</nav>

			<!-- The navigation-titles toggle: one button with two homes — a
			     32px button at the end of the account row in the wide rail, a
			     44px rail item above the avatar in the narrow one. `slot` is
			     its place in the rail's roving order, which is the account
			     row's other half in both forms. It keeps its `title` in both,
			     the icon being the whole control: there is no visible label
			     here for a tooltip to repeat. -->
			{#snippet railWideToggle(slot: number)}
				<button
					type="button"
					data-rail-item
					tabindex={slot === railFocusIndex ? 0 : -1}
					title={railWide
						? "Hide navigation titles"
						: "Show navigation titles"}
					aria-label={railWide
						? "Hide navigation titles"
						: "Show navigation titles"}
					aria-expanded={railWide}
					class="text-surface-600-400 hover:bg-surface-200-800 hover:text-surface-950-50 focus-visible:outline-primary-500 flex shrink-0 items-center justify-center rounded-base transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 {railWide
						? 'size-8'
						: 'size-11'}"
					onfocus={() => (railFocusIndex = slot)}
					onkeydown={handleRailKeydown}
					onclick={handleRailWideToggle}
				>
					{#if railWide}
						<Icons.PanelLeftClose
							class="size-[18px]"
							aria-hidden="true"
						/>
					{:else}
						<Icons.PanelLeftOpen
							class="size-5"
							aria-hidden="true"
						/>
					{/if}
				</button>
			{/snippet}

			<!-- ══ the sidebar ═══════════════════════════════════════════
			     ONE column, and one mounted copy of each open view. It is the
			     400px sidebar at `lg`, the full content area when a view is in
			     full page, and a full-screen sheet below `lg` — the same
			     element and the same instances in all three, because rendering
			     a view twice would give it two of every socket listener and two
			     scroll positions.

			     `hidden` when nothing is active: on desktop that leaves the
			     column no width at all (the old shell kept a closed sidebar's
			     quarter), and every open view stays mounted underneath.

			     z-45 on mobile, deliberately BELOW the z-50 Skeleton's modals
			     portal to. This was z-51 once — one above the modal layer — so
			     any modal opened from inside a mobile panel (the "Create New AI
			     Connection" dialog, for instance) mounted correctly on <body>
			     and then rendered completely behind the panel it was launched
			     from. It has to stay above the Views sheet and its backdrop
			     (z-40), hence 45 rather than something lower. -->
			<div
				bind:this={sidebarRef}
				data-shell-sidebar
				class="bg-surface-50-950 panel-edge fixed inset-0 z-[45] flex flex-col overflow-hidden lg:static lg:z-auto lg:rounded-r-container lg:border-r {dragWidth !==
				null
					? 'lg:flex-none'
					: fullPageView || halfWidth
						? 'lg:min-w-0 lg:flex-1'
						: 'lg:w-100 lg:flex-none'}"
				style={dragWidth !== null && desktop.matches
					? `width: ${dragWidth}px;`
					: undefined}
				hidden={activeView === null || fullscreenOn}
				role={desktop.matches ? "region" : "dialog"}
				aria-modal={desktop.matches ? undefined : "true"}
				aria-label={activeView
					? `${titleOf(activeView)} view`
					: "Sidebar"}
				tabindex="-1"
				onkeydown={handleSheetKeydown}
			>
				<!-- Mobile chrome: the panel header this shell has always used
				     for a full-screen view. No expand button — the sheet is
				     already the whole screen. -->
				<div class="panel-edge shrink-0 border-b lg:hidden">
					{#if openSessionCtx.sessionId !== null && page.url.pathname.startsWith("/sessions/")}
						<!-- The way back to the story under this sheet: the spine,
						     laid sideways for a phone. -->
						<button
							type="button"
							class="bg-surface-100-900 hover:bg-surface-200-800 focus-visible:outline-primary-500 mx-3 mt-2.5 flex min-h-11 w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-xl px-3 text-left focus-visible:outline-2"
							onclick={collapseSidebar}
						>
							<Icons.CornerUpLeft
								class="text-surface-600-400 size-4 shrink-0"
								aria-hidden="true"
							/>
							<span
								class="text-surface-950-50 min-w-0 flex-1 truncate [font-family:var(--typo-heading--font-family)] text-sm font-semibold"
							>
								{openSessionCtx.sessionName ??
									"Back to the session"}
							</span>
							{#if openSessionCtx.isGenerating}
								<span
									class="bg-warning-500 size-2 shrink-0 animate-pulse rounded-full motion-reduce:animate-none"
									aria-hidden="true"
								></span>
								<span
									class="text-warning-600-400 shrink-0 text-xs"
								>
									writing
								</span>
							{/if}
						</button>
					{/if}
					<PanelHeader
						title={activeView ? titleOf(activeView) : ""}
						closeLabel="Close {activeView
							? titleOf(activeView)
							: ''}"
						onClose={() => {
							if (activeView) void closeView(activeView)
						}}
					/>
				</div>

				<!-- Desktop chrome.

				     In full page this row runs to the right edge of the window.
				     The Jump pill is not rendered while a view is full page
				     (ruled 2026-09-17: the pill sits under sidebars; Ctrl K is
				     the way in while one covers its corner), so the row keeps
				     its own padding and reserves nothing. -->
				<div
					class="panel-edge hidden h-14 shrink-0 items-center gap-1.5 border-b pr-2.5 pl-4 lg:flex"
				>
					{#if fullPageView !== null && viewForPath(page.url.pathname) !== null}
						<!-- Focused from its own address: the trail starts at
						     Home, the page stepping down will go to. -->
						<a
							href="/"
							class="text-surface-600-400 hover:text-surface-950-50 focus-visible:outline-primary-500 -ml-1 flex size-8 shrink-0 items-center justify-center rounded-lg focus-visible:outline-2"
							aria-label="Home"
							title="Home"
						>
							<Icons.House class="size-4" aria-hidden="true" />
						</a>
						<span
							class="text-surface-500 text-chip"
							aria-hidden="true"
						>
							›
						</span>
					{/if}
					<h2
						class="text-foreground min-w-0 flex-1 truncate [font-family:var(--typo-heading--font-family)] text-base font-semibold"
					>
						{activeView ? titleOf(activeView) : ""}
					</h2>
					<div
						class="bg-surface-100-900 flex shrink-0 gap-0.5 rounded-base p-0.5"
						role="group"
						aria-label="View width"
					>
						{#each WIDTH_CHOICES as choice (choice.width)}
							{@const selected = currentWidth() === choice.width}
							<button
								type="button"
								class="focus-visible:outline-primary-500 flex h-7 w-[30px] items-center justify-center rounded-lg transition-colors focus-visible:outline-2 {selected
									? 'bg-surface-200-800 text-surface-950-50'
									: 'text-surface-600-400 hover:text-surface-950-50'}"
								title="{choice.label} ({choice.hint})"
								aria-label={choice.label}
								aria-pressed={selected}
								onclick={() => setViewWidth(choice.width)}
							>
								<choice.icon
									class="size-4"
									aria-hidden="true"
								/>
							</button>
						{/each}
					</div>
					<button
						type="button"
						class="text-surface-600-400 hover:bg-surface-200-800 hover:text-surface-950-50 focus-visible:outline-primary-500 flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
						title="Close"
						aria-label="Close {activeView
							? titleOf(activeView)
							: ''}"
						onclick={() => {
							if (activeView) void closeView(activeView)
						}}
					>
						<Icons.X class="size-[18px]" aria-hidden="true" />
					</button>
				</div>

				<!-- Every open view, mounted. Keyed on the view so reordering
				     never remounts one.

				     ══ the view container ═════════════════════════════════
				     `@container/view` is the one thing a view may rely on: a
				     named CSS container (`container-type: inline-size;
				     container-name: view`) whose width IS the width the view
				     was handed — 400px in the dock, everything right of the
				     rail in full page, the screen below `lg`. It is this
				     element and not an inner box on purpose: as a stretched
				     child of the sidebar's column flex it is exactly the
				     sidebar's width, where a wrapper inside the view would
				     shrink-wrap its own content and measure itself.

				     A view asks for room like this — copy the spelling:

				         <div class="@min-[900px]/view:grid-cols-[320px_1fr]">

				     900px is DESK_MIN_PX ($lib/client/shell/viewMode.svelte),
				     the app's one desk/compact floor; it has no Tailwind
				     container step of its own, so it is spelled as the
				     arbitrary `@min-[…]/view:`. Tailwind's named steps work
				     too (`@lg/view:` → 32rem, `@4xl/view:` → 56rem) and both
				     compile to a plain `@container view (width >= …)` rule.
				     When only the SHAPE of the markup can answer — different
				     components, a pane that must not be mounted at all —
				     `ViewModeTracker` from the same module measures this
				     element for you.

				     ⚠ A container is also a containing block for `position:
				     fixed` descendants (container-type implies layout
				     containment). A view that draws a full-screen overlay
				     with `fixed inset-0` now fills THIS box, not the viewport.
				     Overlays that must cover the window belong in a portal /
				     Skeleton modal, not in the view's own tree. -->
				{#each openViews as key (key)}
					<div
						class="@container/view text-foreground flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
						hidden={key !== activeView}
						data-sidebar-view={key}
					>
						{@render sidebarView(key)}
					</div>
				{/each}
			</div>

			<!-- ══ the edge ══════════════════════════════════════════════
			     Between a docked view and the page. Drag to resize (it snaps to
			     Dock, Half or Focus on release), arrow keys step through the
			     same three, double click returns to the 400px dock. Zero-width
			     so it takes nothing from either side. -->
			{#if activeView !== null && fullPageView === null && desktop.matches && !fullscreenOn && !layoutEditor.open}
				<div class="relative z-20 hidden w-0 shrink-0 lg:block">
					<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
					<div
						role="separator"
						aria-orientation="vertical"
						aria-label="Resize {titleOf(activeView)}"
						aria-valuetext={currentWidth() === "half"
							? "Half"
							: "Dock"}
						aria-valuenow={dragWidth ?? (halfWidth ? 50 : 0)}
						aria-valuemin={0}
						aria-valuemax={100}
						tabindex="0"
						title="Drag to resize · double click for 400px"
						class="group absolute inset-y-0 -left-1.5 flex w-3 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none"
						onpointerdown={startEdgeDrag}
						onpointermove={moveEdgeDrag}
						onpointerup={endEdgeDrag}
						onpointercancel={() => (dragWidth = null)}
						ondblclick={() => setViewWidth("dock")}
						onkeydown={handleEdgeKeydown}
						onwheel={forwardEdgeWheel}
					>
						<span
							class="bg-primary-500 absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 transition-opacity group-hover:opacity-60 group-focus-visible:opacity-100 {dragWidth !==
							null
								? 'opacity-60'
								: 'opacity-0'}"
							aria-hidden="true"
						></span>
						<span
							class="bg-surface-200-800 text-surface-700-300 relative flex h-10 w-[18px] items-center justify-center rounded-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 {dragWidth !==
							null
								? 'opacity-100'
								: 'opacity-0'}"
							aria-hidden="true"
						>
							<Icons.GripVertical class="size-3.5" />
						</span>
					</div>
				</div>
			{/if}

			<!-- ══ the spine ═════════════════════════════════════════════
			     A view focused over a session keeps the session in sight: who
			     is in it, whether a reply is being written, and one click
			     back. Only over a page that is still there to return to — a
			     view focused from its own address has nothing underneath. -->
			{#if fullPageView !== null && desktop.matches && !fullscreenOn && (page.state as App.PageState).focus !== undefined && openSessionCtx.sessionId !== null}
				<aside
					class="bg-surface-100-900 panel-edge order-last hidden w-14 shrink-0 flex-col items-center gap-3 border-l py-3 lg:flex"
					aria-label="Underneath: {openSessionCtx.sessionName ??
						'the session'}"
				>
					<button
						type="button"
						class="bg-surface-200-800 text-surface-950-50 focus-visible:outline-primary-500 flex size-10 items-center justify-center rounded-base hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2"
						title="Back to {openSessionCtx.sessionName ??
							'the session'}"
						aria-label="Back to {openSessionCtx.sessionName ??
							'the session'}"
						onclick={() => setViewWidth(shellPrefs.dockWidth)}
					>
						<Icons.CornerUpLeft
							class="size-[18px]"
							aria-hidden="true"
						/>
					</button>
					<div class="flex flex-col items-center" aria-hidden="true">
						{#each openSessionCtx.cast
							.filter((m) => !m.isPersona)
							.slice(0, 4) as member, i (member.key)}
							<span
								class="relative flex {i > 0 ? '-mt-[13px]' : ''}"
								style="z-index: {4 - i}"
								title={member.name}
							>
								<!-- The app's one avatar (STYLE-GUIDE §6.4): sm,
								     round, ringed in the rail's ground. -->
								<Avatar
									src={member.avatarSrc ?? undefined}
									name={member.name}
									size="sm"
									fallback="initial"
									decorative
									class="ring-surface-100-900 ring-2"
								/>
							</span>
						{/each}
					</div>
					{#if openSessionCtx.isGenerating}
						<span
							class="bg-warning-500 size-2 animate-pulse rounded-full motion-reduce:animate-none"
							aria-hidden="true"
						></span>
					{/if}
					<span
						class="text-surface-700-300 max-h-60 truncate [font-family:var(--typo-heading--font-family)] text-chip font-semibold [writing-mode:vertical-rl]"
					>
						{openSessionCtx.sessionName ?? ""}
					</span>
					{#if openSessionCtx.isGenerating}
						<span
							class="text-warning-600-400 text-xs [writing-mode:vertical-rl]"
						>
							writing
						</span>
					{/if}
				</aside>
			{/if}

			<!-- ══ the page ══════════════════════════════════════════════
			     Hidden, never unmounted, while a view is in full page: the
			     session underneath keeps its scroll, its stream and its
			     composer draft. -->
			<main
				bind:this={mainContentRef}
				class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
				hidden={fullPageView !== null}
				tabindex="-1"
			>
				<!-- Header carries only session concerns now (the Layout
				     button and the mobile panels button — see Header.svelte's
				     own comment), so every other page renders it here only to
				     waste 48px on a bar with just the title. Session pages
				     alone get it.

				     And not even those while the desktop layout editor is
				     open: the editor's toolbar takes this band, so the header
				     steps out rather than being covered by it. -->
				{#if page.url.pathname.startsWith("/sessions/") && !layoutEditor.open && !fullscreenOn}
					<Header />
				{/if}
				<!-- 🚧 Interim reading width. Before the single-sidebar shell
				     this column sat between two quarter-width sidebars, so
				     every page was drawn for roughly 700–900px; `<main>` now
				     spans everything right of the rail, and the home wizard was
				     stretching to 1376px. One rule, applied here rather than
				     page by page, until the pages are redesigned for the space
				     they actually have.

				     `max-w` on the SCROLL container itself, not a wrapper
				     inside it: a block wrapper with auto height would break
				     every `h-full` page beneath it, and `display: contents`
				     would buy the same thing with a rule easier to misread.
				     Sessions and Admin manage their own width (the session
				     surface grid spends the whole viewport; the admin shell
				     switches on ITS container's width), so they are exempt.
				     One rule, one question: the two-sidebar shell's full-width
				     toggle was the other answer to it and was retired with the
				     margin slot (2026-09-17), so there is nothing left to
				     reconcile this with. -->
				<div
					class="flex-1 {onSessionRoute
						? 'overflow-hidden'
						: 'overflow-auto'} {constrainContentWidth
						? 'mx-auto w-full max-w-[1120px] min-[2560px]:max-w-[1440px]'
						: ''}"
				>
					{#if addressNotFound}
						<div
							class="flex h-full flex-col items-center justify-center gap-4"
							role="alert"
						>
							<Icons.FileQuestion size={48} class="opacity-60" />
							<h1 class="text-lg font-semibold opacity-60">
								That page doesn't exist
							</h1>
							<a href="/" class="btn preset-tonal">Back to Serene Pub</a>
						</div>
					{:else}
						{@render children?.()}
					{/if}
				</div>
			</main>

			<!-- ══ the mobile bottom bar ═════════════════════════════════
			     Four destinations and Views (the open views, then everything
			     else), replacing the hamburger. -->
			{#if !fullscreenOn}
			<nav
				data-phone-tabbar
				class="bg-surface-50-950 panel-edge flex shrink-0 items-center justify-around border-t px-1 pt-2 pb-3 lg:hidden"
				aria-label="Primary navigation"
			>
				{#each bottomBarEntries as entry (entry.key)}
					{@const isActive =
						entry.key === "more"
							? panelsCtx.isMobileMenuOpen
							: isRailActive(entry)}
					<button
						type="button"
						class="flex h-12 w-16 flex-col items-center justify-center gap-[3px] rounded-lg transition-colors {isActive
							? 'bg-surface-200-800 text-surface-950-50'
							: 'text-surface-600-400'}"
						style={isActive && entry.key !== "more"
							? "box-shadow: inset 0 2px 0 var(--color-primary-500);"
							: undefined}
						aria-label={entry.key === "more"
							? viewsLabel(entry)
							: entry.title}
						aria-current={isActive && entry.key !== "more"
							? "true"
							: undefined}
						aria-expanded={entry.key === "more"
							? panelsCtx.isMobileMenuOpen
							: undefined}
						onclick={() => handleBottomBarClick(entry)}
					>
						{#if entry.imgSrc}
							<span
								class="block size-5"
								style="background-color: currentColor; mask: url({entry.imgSrc}) no-repeat center / contain; -webkit-mask: url({entry.imgSrc}) no-repeat center / contain;"
								aria-hidden="true"
							></span>
						{:else if entry.icon}
							<span class="relative flex">
								<entry.icon class="size-5" aria-hidden="true" />
								{#if entry.key === "more" && viewsDot}
									<!-- The rail's Activity and Admin dots, folded
									     into one: the worst of them. Counts live in
									     the aria-label, never a badge (§10). -->
									<span
										class="{viewsDot === 'error'
											? 'bg-error-500'
											: 'bg-primary-500'} ring-surface-50-950 absolute -top-0.5 -right-1 size-2 rounded-full ring-2"
										aria-hidden="true"
									></span>
								{/if}
							</span>
						{/if}
						<span class="text-meta leading-none">
							{entry.title}
						</span>
					</button>
				{/each}
			</nav>
			{/if}
		</div>

		<!-- ══ Jump ══════════════════════════════════════════════════════
		     A sibling of the z-10 shell, never inside `<main>`: the pill is
		     pinned to the VIEWPORT's top-right corner, and a fixed element
		     inside a column that clips its overflow is one `transform` on an
		     ancestor away from being positioned against that column instead.

		     Both live behind `{#if shouldShowApp}`, which is the same thing as
		     "there is a `panelsCtx`" — the overlay resolves a hit through it,
		     so there is nothing for Jump to do before a user is known, and
		     Document View has its own shell and never renders this file.

		     In full screen the corner control takes the pill's place (never both).
		     The pill leaves while the session layout editor's toolbar owns the
		     top band, and while a sidebar view is full page: the pill sits
		     UNDER sidebars (ruled 2026-09-17), and a full-page view is a
		     sidebar view given the whole window, so the corner is its. Below
		     `lg` an open view is a sheet inside the shell's own stacking
		     context, where z-45 over z-44 decides nothing — so the pill is
		     unrendered there too, exactly as for full page, rather than
		     merely stacked under. Ctrl-K opens the overlay in every one of
		     those states. -->
		{#if fullscreenOn && fullscreen && !layoutEditor.open}
			<!-- The way out of full screen, where the Jump pill would be. -->
			<FullscreenExit
				rewind={openSessionCtx.rewind ?? null}
				sessionName={openSessionCtx.sessionName}
				notice={fullscreen.notice}
				onExit={() => fullscreen.exit()}
				onLayout={showsAdvancedControls(userSettingsCtx.settings)
					? () => requestLayoutEditor()
					: undefined}
				onDisplay={() => fullscreen.enter({ display: true })}
				onNoticeShown={() => fullscreen.clearNotice()}
			/>
		{:else if !appletOn && !layoutEditor.open && fullPageView === null && !panelsCtx.isMobileMenuOpen && (desktop.matches || activeView === null) && !sessionHeaderFurled}
			<!-- 🚧 M2c: an applet's launcher is full screen too — no Jump pill over it (STYLE-GUIDE §5.1). -->
			<JumpPill {jumpCtx} />
		{/if}
		{#if jumpCtx.isOpen}
			<!-- The overlay's code loads on its first open: one chunk fetch,
			     nothing drawn until it lands. Only the overlay itself can close
			     `jumpCtx`, so a failed load shows the reload notice over the
			     page — Reload is the way out. -->
			{#await import("$lib/client/components/shell/JumpOverlay.svelte") then {
				default: JumpOverlay
			}}
				<JumpOverlay {jumpCtx} />
			{:catch}
				<div
					class="bg-surface-950/60 fixed inset-0 z-50 flex items-center justify-center p-4"
				>
					<div class="bg-surface-100-900 rounded-xl shadow-xl">
						{@render viewLoadFailed()}
					</div>
				</div>
			{/await}
		{/if}

		<!-- ══ the Views sheet ═══════════════════════════════════════════
		     Everything the bottom bar has no room for. Same markup the
		     hamburger's menu used, same 44px rows. -->
		{#if panelsCtx.isMobileMenuOpen}
			<!-- Backdrop -->
			<div
				class="bg-surface-950/60 fixed inset-0 z-[40]"
				onclick={() => (panelsCtx.isMobileMenuOpen = false)}
				role="presentation"
				transition:fade={{ duration: motionDuration(MOTION.fast) }}
			></div>
			<div
				class="bg-surface-100-900/95 fixed inset-0 z-[40] flex flex-col overflow-y-auto px-2 lg:hidden"
				transition:fly={{
					y: 24,
					duration: motionDuration(MOTION.slow)
				}}
			>
				<div
					class="panel-edge flex items-center justify-between border-b p-4"
				>
					<span
						class="text-foreground [font-family:var(--typo-heading--font-family)] text-xl font-semibold whitespace-nowrap"
					>
						Views
					</span>
					<!-- Matches the bar button that opened it: square 44px
					     target, and it had no accessible name at all before. -->
					<button
						type="button"
						class="btn hover:preset-tonal-surface text-foreground flex size-11 items-center justify-center p-0 [&>svg]:size-6"
						aria-label="Close views"
						onclick={(e) => {
							e.stopPropagation()
							panelsCtx.isMobileMenuOpen = false
						}}
					>
						<Icons.X aria-hidden="true" />
					</button>
				</div>
				<!-- Density: rows carry their own padding instead of the list
				     putting a gap between them. `gap-4 text-2xl` spent 16px
				     between every pair and still left a 36px row with
				     `padding: 0`, so the hit area was only the text line — under
				     the 44px/48dp guideline while costing the most space.
				     Folding that spacing into the rows buys a real 44px target
				     AND takes the list from 697px to ~570px, which is what lets
				     all 13 items fit a 667px phone without scrolling. Text drops
				     25.6px -> 16px so it stops dwarfing the 20px icons.
				     `[&>svg]:size-5` rather than `h-5 w-5` on the icon itself:
				     `btn` sizes child svg from --btn-size, and that rule would
				     otherwise win and shrink them. -->
				{#if openViews.length > 0}
					<!-- The views with a tab, first: a phone has no rail to
					     carry their dots, so this list is where they live. -->
					<div class="text-surface-600-400 px-5 pt-4 pb-1 text-xs">
						Open
					</div>
					<div class="flex flex-col px-2">
						{#each openViews as key (key)}
							{@const reg =
								panelsCtx.rightNav[key] ??
								panelsCtx.leftNav[key]}
							<button
								class="btn hover:preset-filled-surface-200-800 text-foreground flex min-h-12 w-full items-center justify-start gap-3 rounded-lg px-3 text-base [&>svg]:size-5"
								onclick={() => {
									panelsCtx.isMobileMenuOpen = false
									void openView(key, { toggle: false })
								}}
							>
								{#if reg?.icon}
									<reg.icon aria-hidden="true" />
								{/if}
								<span class="flex-1 text-left">
									{titleOf(key)}
								</span>
								{#if key === "sessions" && openSessionCtx.isGenerating}
									<span
										class="bg-warning-500 size-2 animate-pulse rounded-full motion-reduce:animate-none"
										aria-hidden="true"
									></span>
								{/if}
							</button>
						{/each}
					</div>
					<div class="text-surface-600-400 px-5 pt-4 pb-1 text-xs">
						Everything else
					</div>
				{/if}
				<div class="flex flex-col overflow-y-auto p-2">
					{#each moreMenuEntries as entry (entry.key)}
						<button
							class="btn hover:preset-filled-surface-200-800 text-foreground flex min-h-11 w-full items-center justify-start gap-3 rounded-lg px-3 text-base [&>svg]:size-5"
							title={entry.title}
							onclick={() => handleMoreMenuClick(entry)}
						>
							{#if entry.imgSrc}
								<span
									class="block size-5 shrink-0"
									style="background-color: currentColor; mask: url({entry.imgSrc}) no-repeat center / contain; -webkit-mask: url({entry.imgSrc}) no-repeat center / contain;"
									aria-hidden="true"
								></span>
							{:else if entry.icon}
								<entry.icon aria-hidden="true" />
							{/if}
							<span>{entry.title}</span>
						</button>
					{/each}
				</div>
			</div>
		{/if}
	</div>

	<!-- The views themselves. One `{#if}` chain, rendered once per open tab, so
	     each sidebar keeps the props it has always taken. -->
	{#snippet sidebarView(key: string)}
		{#if key === "admin"}
			<!-- The gate asks when the section on screen holds unsaved edits
			     (`adminUnsavedEdits`). -->
			{#await import("$lib/client/admin/AdminView.svelte")}
				<LoadingState />
			{:then { default: AdminView }}
				<AdminView bind:onclose={viewCloseGates[key]} bind:onescape={viewEscapeGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "sampling"}
			{#await import("./sidebars/SamplingSidebar.svelte")}
				<LoadingState />
			{:then { default: SamplingSidebar }}
				<SamplingSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "models"}
			{#await import("./sidebars/ModelsSidebar.svelte")}
				<LoadingState />
			{:then { default: ModelsSidebar }}
				<ModelsSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "loadouts"}
			{#await import("./sidebars/LoadoutsSidebar.svelte")}
				<LoadingState />
			{:then { default: LoadoutsSidebar }}
				<LoadoutsSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "connections"}
			{#await import("./sidebars/ConnectionsSidebar.svelte")}
				<LoadingState />
			{:then { default: ConnectionsSidebar }}
				<ConnectionsSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "users"}
			{#await import("./sidebars/UsersSidebar.svelte")}
				<LoadingState />
			{:then { default: UsersSidebar }}
				<UsersSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "help"}
			<!-- No `bind:onclose`: the documentation holds no unsaved work, so
			     there is no gate for it to register. -->
			{#await import("./sidebars/HelpSidebar.svelte")}
				<LoadingState />
			{:then { default: HelpSidebar }}
				<HelpSidebar />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "settings"}
			{#await import("$lib/client/components/sidebars/SettingsSidebar.svelte")}
				<LoadingState />
			{:then { default: SettingsSidebar }}
				<SettingsSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "activity"}
			{#await import("$lib/client/components/sidebars/ActivitySidebar.svelte")}
				<LoadingState />
			{:then { default: ActivitySidebar }}
				<ActivitySidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "characters"}
			{#await import("./sidebars/CharactersSidebar.svelte")}
				<LoadingState />
			{:then { default: CharactersSidebar }}
				<CharactersSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "library"}
			<!-- No `bind:onclose`: browsing holds no unsaved work. -->
			{#await import("./library/LibraryView.svelte")}
				<LoadingState />
			{:then { default: LibraryView }}
				<LibraryView />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "sessions"}
			{#await import("./sidebars/SessionsSidebar.svelte")}
				<LoadingState />
			{:then { default: SessionsSidebar }}
				<SessionsSidebar
					bind:onclose={viewCloseGates[key]}
					sessionId={sessionIdInView}
				/>
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "apps"}
			<!-- 🚧 M2d: no `bind:onclose`: the list holds no unsaved work. -->
			{#await import("./sidebars/AppsSidebar.svelte")}
				<LoadingState />
			{:then { default: AppsSidebar }}
				<AppsSidebar cards={appletCards} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "lorebooks"}
			{#await import("./sidebars/LorebooksSidebar.svelte")}
				<LoadingState />
			{:then { default: LorebooksSidebar }}
				<LorebooksSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "tags"}
			{#await import("./sidebars/TagsSidebar.svelte")}
				<LoadingState />
			{:then { default: TagsSidebar }}
				<TagsSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{:else if key === "conversations"}
			{#await import("$lib/client/components/sidebars/ConversationsSidebar.svelte")}
				<LoadingState />
			{:then { default: ConversationsSidebar }}
				<ConversationsSidebar bind:onclose={viewCloseGates[key]} />
			{:catch}
				{@render viewLoadFailed()}
			{/await}
		{/if}
	{/snippet}
	{#snippet viewLoadFailed()}
		<div
			class="m-auto flex flex-col items-center gap-3 p-4 text-center"
			role="alert"
		>
			<p class="text-surface-600-400 text-sm">
				This page did not load. If Serene Pub was just updated, reload
				to get the new version.
			</p>
			<button
				type="button"
				class="btn btn-sm preset-tonal-surface"
				onclick={() => location.reload()}
			>
				Reload
			</button>
		</div>
	{/snippet}
{:else}
	<!-- Settings or the user not here yet. The gate above stays (pages must
	     not mount before `setInterestUser`); this is only what to look at
	     meanwhile, instead of an empty page (less-confusing B3). -->
	<ShellLoading {railWide} />
{/if}

<!-- Connection Timeout Modal -->
<ConnectionTimeoutModal />

<!-- The review gate (01 §7): a run parked at a gated node, waiting on you.
     Mounted globally because a review can park from any trigger — a session
     reply, a summarize, an event — and the card has to reach the person
     whichever screen they are on. -->
<PipelineReviewModal />
<CapPauseDialog />
<!-- The costed confirmations of choosing a model (re-embed, re-scan), once
     for every view that can choose one (contexts/connections.svelte.ts). -->
<ConnectionsDialogs />

<!-- The run inspector (handover §4.8): what a run did, anchored to whatever
     produced it. Mounted globally for the same reason as the card above — a
     message's menu and a finished progress card both open it, and neither
     screen should own a copy. -->
<RunInspectorModal />

<style lang="postcss">
	@reference "tailwindcss";

	main {
		@apply relative m-0;
	}

	/* Motion (STYLE-GUIDE §8): a view slides 16px out of the rail as it
	   opens; on a phone the sheet rises. Switching between open views stays
	   instant — the attribute only changes when the sidebar goes from hidden
	   to shown. Off with the Animate views setting, and never under reduced
	   motion. */
	@media (prefers-reduced-motion: no-preference) {
		:global([data-animate-views] [data-shell-sidebar]) {
			transition:
				opacity 160ms ease-out,
				translate 160ms ease-out;
		}
		@starting-style {
			:global([data-animate-views] [data-shell-sidebar]) {
				opacity: 0;
				translate: 0 24px;
			}
		}
		@media (width >= 64rem) {
			@starting-style {
				:global([data-animate-views] [data-shell-sidebar]) {
					translate: -16px 0;
				}
			}
		}
	}
</style>

<!-- Last in the shell, so it follows the page's own title: an address a member
     may not open is titled as not found. -->
<svelte:head>
	{#if addressNotFound}
		<title>Not found — Serene Pub</title>
	{/if}
</svelte:head>
