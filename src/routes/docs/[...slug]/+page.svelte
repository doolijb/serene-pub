<script lang="ts">
	import { helpRouter } from "$lib/client/shell/helpRouter.svelte"
	import { getDocMeta } from "$lib/shared/utils/docsIndex"

	const docTitle = $derived(
		helpRouter.slug ? getDocMeta(helpRouter.slug)?.title : undefined
	)
</script>

<!-- /docs/<slug>: a Help view address. The shell focuses the Help view at
     that page over this empty page; see routes/docs/+page.svelte. -->
<svelte:head>
	<title>{docTitle ? `${docTitle} — ` : ""}Documentation — Serene Pub</title>
</svelte:head>
