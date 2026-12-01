<script lang="ts">
	import { helpRouter } from "$lib/client/shell/helpRouter.svelte"
	import { getDocMeta } from "$lib/shared/utils/docsIndex"

	const docTitle = $derived(
		helpRouter.slug ? getDocMeta(helpRouter.slug)?.title : undefined
	)
</script>

<!-- /docs: the Help view's index address. Nothing renders here: the shell
     focuses the Help view over this empty page (Layout.svelte, "Focus has an
     address"; shell/helpRouter.svelte.ts). -->
<svelte:head>
	<title>{docTitle ? `${docTitle} — ` : ""}Documentation — Serene Pub</title>
</svelte:head>
