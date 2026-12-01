<script lang="ts">
	import { getContext } from "svelte"
	import { t } from "$lib/client/i18n/state.svelte"
	import { DISPLAY_NAME_MAX_LENGTH } from "$lib/shared/validation/displayName"
	import { QUICK_PERSONA_FALLBACK_NAME } from "$lib/client/wizard/quickPersona"

	/**
	 * The welcome screen's "What should we call you?" field. It shows only to
	 * someone with no display name yet and is never required; the wizard
	 * saves it with `saveWelcomeName` as it moves on, and skips an empty one.
	 * The wizard's quick persona (**Just call me …**) is created with the same
	 * name (`quickPersonaName`), so the note promises both.
	 */
	interface Props {
		value?: string
	}

	let { value = $bindable("") }: Props = $props()

	const userCtx: UserCtx = getContext("userCtx")

	let hasName = $derived(!!userCtx?.user?.displayName?.trim())
	let isEmpty = $derived(!value.trim())
</script>

{#if userCtx?.user && !hasName}
	<div class="mx-auto flex w-full max-w-sm flex-col gap-2">
		<label for="wizard-display-name" class="text-xs font-semibold">
			{t("What should we call you?")}
		</label>
		<input
			id="wizard-display-name"
			type="text"
			class="input"
			autocomplete="nickname"
			maxlength={DISPLAY_NAME_MAX_LENGTH}
			aria-describedby={isEmpty
				? "wizard-display-name-note wizard-display-name-empty"
				: "wizard-display-name-note"}
			bind:value
		/>
		<p id="wizard-display-name-note" class="text-surface-600-400 text-sm">
			{t(
				"This is the name the characters will see, and the name of the character you play."
			)}
		</p>
		{#if isEmpty}
			<p
				id="wizard-display-name-empty"
				class="text-surface-600-400 text-sm"
			>
				{t(
					"You can leave it empty: this pub then calls you “{username}”, and the character you play starts as “{fallback}”."
				)
					.replace("{username}", () => userCtx.user?.username ?? "")
					.replace("{fallback}", () => QUICK_PERSONA_FALLBACK_NAME)}
			</p>
		{/if}
	</div>
{/if}
