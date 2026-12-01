<script lang="ts">
	import { withoutShared } from "$lib/shared/utils/sharedRows"
	/**
	 * Document View home — an accessible analogue of the main onboarding
	 * wizard (src/routes/+page.svelte). Rather than a bespoke step-by-step
	 * wizard UI, this shows a simple checklist of the same setup steps (same
	 * gating/admin rules, same completion signals) with links out to the
	 * relevant dedicated Document View page for each — consistent with
	 * "everything gets its own page" rather than duplicating a second wizard
	 * UI. Once every required step is complete (an optional one never blocks), shows a plain dashboard instead.
	 */
	import { getContext } from "svelte"
	import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
	import { getInterestContext } from "$lib/client/sockets/interest.svelte"
	import { embeddingsStarred } from "$lib/shared/constants/embeddings"

	const socket = useTypedSocket()
	const interest = getInterestContext()
	const userCtx: UserCtx = getContext("userCtx")
	const systemSettingsCtx: SystemSettingsCtx = getContext("systemSettingsCtx")

	let isAdmin = $derived(!!userCtx.user?.isAdmin)
	// A CHAT default being registered, not a connection row existing. Nothing
	// picks a connection because it exists, so a saved-but-unregistered one
	// cannot answer a message — and this checklist's whole job is to say
	// whether the instance is ready to.
	let hasConnection = $derived(
		systemSettingsCtx.capabilityDefaults?.["text->text"]?.connectionId !=
			null
	)

	let characters: Sockets.Characters.List.Response["characterList"] = $state(
		[]
	)
	let sessions: Sockets.Sessions.List.Response["sessionList"] = $state([])
	let setupData: {
		ragStepComplete: boolean
	} | null = $state(null)
	let loaded = $state(false)

	let hasCharacter = $derived(characters.length > 0)
	// A persona is a character with the flag set, so this is a read of the SAME
	// list rather than a second one — there is no `personas:list` to ask.
	let hasPersona = $derived(characters.some((c) => c.isPersona))
	let hasSession = $derived(sessions.length > 0)

	interface Step {
		id: string
		label: string
		description: string
		done: boolean
		href?: string
		// Where "Review" should go once the step is done, if different from
		// `href` (which for character/session points at their "new"
		// creation form — reusing that for Review would drop a returning
		// user straight into a blank form instead of showing what they
		// already made).
		doneHref?: string
		skippable?: "rag"
	}
	let steps = $derived.by((): Step[] => {
		const list: Step[] = []
		if (isAdmin) {
			list.push({
				id: "connection",
				label: "Connect to an AI service",
				description:
					'Add a connection (Ollama, KoboldCPP, or an API), then press "Use in Reply" beside the model you want.',
				done: hasConnection,
				href: "/document-view/connections"
			})
		}
		list.push({
			id: "persona",
			label: "Create a persona",
			description:
				"A persona represents you in sessions. It is a character with Persona switched on.",
			done: hasPersona,
			href: "/document-view/characters/new",
			doneHref: "/document-view/characters"
		})
		list.push({
			id: "character",
			label: "Create a character",
			description:
				"The characters the AI plays in your sessions.",
			done: hasCharacter,
			href: "/document-view/characters/new",
			doneHref: "/document-view/characters"
		})
		list.push({
			id: "session",
			label: "Start your first session",
			description: "Pick a character and start playing.",
			done: hasSession,
			href: "/document-view/sessions/new",
			doneHref: "/document-view/sessions"
		})
		if (isAdmin) {
			// Done when skipped, or once a model is in use for embeddings:
			// the Connections page this links to is where that is chosen.
			list.push({
				id: "rag",
				label: "Search by meaning (optional)",
				description:
					'Finds lorebook entries by what they mean, not only by their words. It needs the Embeddings loadout filled: on the Connections page, press "Use in Embeddings" beside a model.',
				done:
					(setupData?.ragStepComplete ?? false) ||
					embeddingsStarred(systemSettingsCtx.capabilityDefaults),
				href: "/document-view/connections",
				skippable: "rag"
			})
		}
		return list
	})
	// An optional step never keeps the setup list open: a step that is done or skippable counts as finished.
	let allStepsComplete = $derived(loaded && steps.every((s) => s.done || s.skippable))

	function skipStep(step: "rag") {
		socket.emit("setup:markComplete", { step })
	}

	function handleCharactersList(msg: Sockets.Characters.List.Response) {
		characters = withoutShared(msg.characterList) // shared rows are read and copy only (PLAN-private-messages §6.7, Q3)
	}
	function handleSessionsList(msg: Sockets.Sessions.List.Response) {
		sessions = msg.sessionList || []
		loaded = true
	}

	/**
	 * The checklist's two lists, each asked for and listened for in one.
	 * All BARE — these are the user's whole lists, with nothing to scope them
	 * to — and all STANDING, because the server re-emits the cast lists as a
	 * cascade after any write and this checklist should show the new count.
	 */
	$effect(() =>
		interest.requestWithInterest(
			"characters:list",
			{},
			handleCharactersList
		)
	)
	$effect(() =>
		interest.requestWithInterest("sessions:list", {}, handleSessionsList)
	)

	function handleSetupGet(msg: any) {
		setupData = msg.setup
	}
	function handleSetupMarkComplete(msg: any) {
		if (msg.setup) setupData = msg.setup
	}

	/**
	 * The setup record, BARE — it is the instance's, with nothing to scope it
	 * to. `setup:get` is asked for and listened for in one; `setup:markComplete`
	 * is a STANDING key, because it answers the `skipStep` write above and the
	 * checklist has to redraw when it lands.
	 */
	$effect(() => interest.requestWithInterest("setup:get", {}, handleSetupGet))
	interest.useInterest<"setup:markComplete">(
		"setup:markComplete",
		handleSetupMarkComplete
	)
</script>

<svelte:head>
	<title>Home — Document View — Serene Pub</title>
</svelte:head>

<h1>Home</h1>

{#if !loaded}
	<p>Loading…</p>
{:else if !allStepsComplete}
	<p>Let's get your account set up. Complete each step below.</p>
	<ul class="a11y-list">
		{#each steps as step (step.id)}
			<li class="a11y-list-item">
				<h2>
					{step.done ? "✓ " : ""}{step.label}
				</h2>
				<p>{step.description}</p>
				<div class="a11y-list-item-actions">
					{#if step.href && !step.done}
						<a href={step.href} class="a11y-btn">
							Go to {step.label}
						</a>
					{:else if step.doneHref || step.href}
						<a
							href={step.doneHref || step.href}
							class="a11y-btn a11y-btn-secondary"
						>
							Review
						</a>
					{/if}
					{#if step.skippable && !step.done}
						<button
							type="button"
							class="a11y-btn a11y-btn-secondary"
							onclick={() => skipStep(step.skippable!)}
						>
							Skip for now
						</button>
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{:else}
	<p>
		Welcome back{userCtx.user?.displayName
			? `, ${userCtx.user.displayName}`
			: ""}.
	</p>

	<h2>Recent sessions</h2>
	{#if sessions.length === 0}
		<p>
			No sessions yet. <a href="/document-view/sessions/new">
				Start a session
			</a>
			.
		</p>
	{:else}
		<ul class="a11y-list">
			{#each sessions.slice(0, 5) as session (session.id)}
				<li class="a11y-list-item">
					<h3>
						<a href="/document-view/sessions/{session.id}">
							{session.name}
						</a>
					</h3>
				</li>
			{/each}
		</ul>
		<p><a href="/document-view/sessions">View all sessions</a></p>
	{/if}

	<h2>Quick links</h2>
	<ul class="a11y-list">
		<li class="a11y-list-item">
			<a href="/document-view/characters">Characters</a>
		</li>
		<li class="a11y-list-item">
			<a href="/document-view/sessions/new">Start a session</a>
		</li>
	</ul>
{/if}
