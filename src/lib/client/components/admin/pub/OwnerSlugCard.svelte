<script lang="ts">
	/**
	 * The pub's owner slug: the one name every id an administrator makes here
	 * starts with. Asked the first time something is copied or made, stored,
	 * then used by every form; changed here, it names new items only.
	 * Admin-only — members never see it.
	 */
	import { untrack } from "svelte"
	import { useTypedSocket } from "$lib/client/sockets/loadSockets.client"
	import {
		declareInterest,
		requestWithInterest
	} from "$lib/client/sockets/interest.svelte"
	import { ownerSlugProblem } from "$lib/shared/ownerSlug"
	import { useOwnerSlug } from "$lib/client/admin/ownerSlug.svelte"
	import SettingCard from "$lib/client/components/settingsTabs/SettingCard.svelte"

	interface Props {
		hasUnsavedChanges?: boolean
	}
	let { hasUnsavedChanges = $bindable(false) }: Props = $props()

	const socket = useTypedSocket()
	const pub = useOwnerSlug({ requestWithInterest })

	/** What the field starts with: the stored slug, else the pub's suggestion. */
	const base = $derived(pub.ownerSlug ?? pub.suggested ?? "")
	let value = $state("")
	let saving = $state(false)
	let error = $state<string | null>(null)
	/** The slug just stored; shown as a status line until the field changes. */
	let saved = $state<string | null>(null)

	$effect(() => {
		const next = base
		untrack(() => {
			value = next
			error = null
		})
	})
	$effect(() => {
		hasUnsavedChanges = pub.loaded && value.trim() !== base
	})
	$effect(() => () => (hasUnsavedChanges = false))

	$effect(() => {
		const releases = [
			declareInterest<"systemSettings:updateOwnerSlug">(
				"systemSettings:updateOwnerSlug",
				(res) => {
					saving = false
					saved = res.ownerSlug ?? null
				}
			),
			declareInterest<"systemSettings:updateOwnerSlug:error">(
				"systemSettings:updateOwnerSlug:error",
				(res) => {
					if (!saving) return
					saving = false
					error = res.error ?? "The owner slug was not changed."
				}
			)
		]
		return () => {
			for (const release of releases) release()
		}
	})

	function save() {
		if (saving) return
		saved = null
		error = ownerSlugProblem(value)
		if (error) return
		saving = true
		socket?.emit("systemSettings:updateOwnerSlug", { ownerSlug: value.trim() })
	}
</script>

<SettingCard
	title="Owner slug"
	titleId="owner-slug-heading"
	headingLevel={2}
	help="Every id made on this pub starts with it: genres, rulesets, pipelines, composite steps and variable layouts."
	helpId="owner-slug-help"
	layout="field"
>
	<form
		class="flex items-center gap-2"
		onsubmit={(e) => {
			e.preventDefault()
			save()
		}}
	>
		<input
			type="text"
			class="input min-w-0 flex-1 font-mono"
			placeholder="acme.lab"
			autocomplete="off"
			spellcheck="false"
			aria-labelledby="owner-slug-heading"
			aria-describedby={error ? "owner-slug-help owner-slug-error" : "owner-slug-help"}
			aria-invalid={error ? "true" : undefined}
			bind:value
			oninput={() => {
				error = null
				saved = null
			}}
		/>
		<button
			type="submit"
			class="btn preset-filled-primary-500 shrink-0"
			disabled={saving || !pub.loaded}
		>
			Save
		</button>
	</form>
	<p class="text-surface-600-400 text-xs" aria-live="polite" data-owner-slug-saved>
		{#if saved}Saved: new items are named under <span class="font-mono">{saved}</span>.{/if}
	</p>
	{#if error}
		<p id="owner-slug-error" class="text-error-600-400 text-xs" role="alert">
			{error}
		</p>
	{/if}
	{#snippet below()}
		{#if pub.loaded}
			{pub.ownerSlug === null
				? "Not set yet — the first thing you copy or make here asks for it."
				: "Changing it names new items only; existing ids stay as they are."}
		{/if}
	{/snippet}
</SettingCard>
