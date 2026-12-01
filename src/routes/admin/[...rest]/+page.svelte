<script lang="ts">
	import { page } from "$app/state"
	import { adminRouter } from "$lib/client/admin/adminRouter.svelte"
	import { sectionHrefFor } from "$lib/client/admin/adminRoutes"
	import { ADMIN_NAV } from "$lib/client/shell/adminNav"

	const rows = ADMIN_NAV.flatMap((g) => g.items)
	// The router holds its default until it has adopted the address (a server
	// render never does), so the address itself names the section until then.
	const path = $derived(
		adminRouter.path === "/admin"
			? page.url.pathname.replace(/\/$/, "") || "/admin"
			: adminRouter.path
	)
	const section = $derived(
		rows.find(
			(r) =>
				r.href ===
				sectionHrefFor(
					path,
					rows.map((x) => x.href)
				)
		)?.label
	)
</script>

<!-- /admin/<section>/...: an Admin view address. The shell focuses the view
     at that section over this empty page; see routes/admin/+layout.svelte. -->
<svelte:head>
	<title>{section ? `${section} — ` : ""}Admin — Serene Pub</title>
</svelte:head>
