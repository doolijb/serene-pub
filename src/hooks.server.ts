// MUST stay the first import. It loads .env (when the build-level preload
// didn't), installs the console wrapper, and prints the configuration banner —
// all at module scope, so it has to run before any other module here logs at
// ITS module scope ($lib/server/db and the socket server both do). The console
// patching used to live directly in this file for exactly that reason; it
// moved into bootstrapEnv so the ordering is expressed in one place instead of
// depending on import order between two unrelated concerns.
import "$lib/server/config/bootstrapEnv"
import { building, dev } from "$app/environment"
import { appVersion } from "$lib/shared/constants/version"
import {
	handleControlRequest,
	isControlPath
} from "$lib/server/launcher/controlRoutes"
import { inAppUpdateGate } from "$lib/server/launcher/launcherEnv"
import { publishRuntimeFile } from "$lib/server/launcher/runtimeFile"
import {
	installEarlySignalHandlers,
	noteStartupRequested
} from "$lib/server/launcher/stop"
import { cleanupStagingAtBoot } from "$lib/server/updater/markers"
import { getAppDataDir } from "$lib/server/utils/appDataDir"
import { isPrereleaseVersion } from "$lib/shared/utils/releaseChannel"
import {
	getUpdateState,
	maybeCheckForUpdates
} from "$lib/server/updates/updateCheck"
import type { Handle, RequestEvent } from "@sveltejs/kit"
import type { EngineConvertingState } from "$lib/server/db/engineConversion/state"
import {
	isStartupInProgress,
	startupProgress,
	whenStartupEnds
} from "$lib/server/startup/progress"
import { isRequestHttps } from "$lib/server/net/publicUrl"
import { mergeCspExtras } from "$lib/server/security/csp"
// import { userAuthentication, routeGuard } from "$server/middleware"

type Middleware = (event: RequestEvent) => Promise<void> | void

// Intentionally empty — there's no generic HTTP-route auth backstop here.
// Every sensitive surface in this app is a socket handler, gated by
// authMiddleware (src/lib/server/sockets/auth.ts), not an HTTP route; the
// few HTTP routes that do need auth (e.g. /api/login) call
// authenticateRequest() themselves. A generic allowlist-based backstop here
// would need permanent upkeep to stay in sync with every future route, or
// duplicate a check with no clear behavioral difference — not worth adding
// speculatively. Revisit if a genuinely sensitive HTTP route is added that
// can't call authenticateRequest() itself.
const middleware: Middleware[] = [] // [userAuthentication, routeGuard]

declare module "@sveltejs/kit" {
	interface Locals {
		latestRelease?: string
		isNewerReleaseAvailable?: boolean
	}
}

// One-time warning (latched by the flag below) for a
// login-rate-limiting footgun: loginRateLimit.ts keys its buckets on
// getClientAddress(), which only reflects the real client IP if
// ADDRESS_HEADER is set to match a trusted reverse proxy's forwarded-for
// header. Unset (the default) behind a real proxy, every real user shares
// the proxy's address — one bad actor's failed logins lock out everyone.
// This can't safely auto-detect "is there a trusted proxy" (that's a
// deployment fact, not something inferable from a single request), but an
// X-Forwarded-For header arriving at all, while ADDRESS_HEADER is unset, is
// an always-correct-direction signal: an unproxied direct client should
// never send that header itself under normal use.
//
// The advice here used to carry a "setting it without a proxy lets anyone
// bypass rate limiting by spoofing the header" caveat. That's no longer
// true: getHttpClientAddress() only honors the header when the direct peer
// is itself local, so a remote client's claimed value is ignored outright.
// Setting it also no longer breaks direct/unproxied logins, which it did
// for as long as this route called adapter-node's throwing
// getClientAddress() directly.
let hasWarnedAboutAddressHeader = false

// Content-Security-Policy is configured via svelte.config.js's kit.csp
// instead of set here — SvelteKit needs to own that header so it can inject
// a correct hash/nonce for its own generated inline hydration script; a
// hand-rolled header here has no way to know that value and silently breaks
// hydration (confirmed the hard way — see CSP_EXTRA_*_SRC in docs/hosting.md for
// the escape hatch covering hosting-injected third-party scripts/styles).
const SECURITY_HEADERS: Record<string, string> = {
	"X-Content-Type-Options": "nosniff",
	"X-Frame-Options": "DENY"
}

// The runtime file (CONTRACT §C2) is written once the HTTP server listens,
// by the production server only. This module is evaluated during adapter-node's
// `server.init()`, before it listens, so it leaves a callback that the build
// wrapper (`scripts/customize-build.js`) calls with the listening server. Never
// under `vite dev`, a build's prerender pass, or Vitest.
if (!dev && !building && !process.env.VITEST) {
	;(globalThis as Record<string, unknown>).__SERENE_PUB_ON_LISTENING__ = (
		server: { address(): { port: number } | string | null },
		host: string | undefined
	) => {
		// A signal must stop this process at any point in its boot, including
		// before the services task installs its own handlers (launcher/stop.ts).
		installEarlySignalHandlers()
		publishRuntimeFile({
			address: server.address(),
			host,
			version: String(appVersion),
			isPrerelease: isPrereleaseVersion(String(appVersion)),
			dataDir: getAppDataDir()
		})
		// Leftovers of an update that was being prepared when the last run
		// ended (§C5 boot cleanup). Only where in-app updates are allowed —
		// anywhere else the update folder is not this process's to touch.
		const gate = inAppUpdateGate({ version: String(appVersion) })
		if (gate.allowed) {
			try {
				const removed = cleanupStagingAtBoot(gate.env.updateDir)
				if (removed.length)
					console.log(`[updater] Removed an unfinished update download: ${removed.join(", ")}`)
			} catch (err) {
				console.warn("[updater] Could not tidy the update folder:", err)
			}
		}
	}
}

type StartupModule = typeof import("$lib/server/startup")

function withSecurityHeaders(response: Response): Response {
	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		response.headers.set(name, value)
	}
	return response
}

/** A SvelteKit data request: what an open tab's client-side navigation makes. It waits through start-up (it reveals nothing), local or remote. */
function isDataRequest(event: RequestEvent): boolean {
	return event.url.pathname.endsWith("/__data.json")
}

/**
 * A page request is a GET or HEAD for a document: not an API route, not a
 * socket, not a SvelteKit data request. Only a page request gets a page while
 * start-up runs or after it stopped; every other request gets the bare 503.
 */
function isPageRequest(event: RequestEvent): boolean {
	const method = event.request.method
	const pathname = event.url.pathname
	return (
		(method === "GET" || method === "HEAD") &&
		!pathname.startsWith("/api/") &&
		!pathname.startsWith("/socket.io/") &&
		!pathname.endsWith("/__data.json")
	)
}

// The one start-up import for this process, with whether it has settled and
// why it was refused. Started by the first request that finds no start in
// progress and no finished start, never awaited by a request that has
// something else to answer with: `db/index.ts` waits for the data-folder lock
// (and, in dev and under Vitest, for `dbReady`) at module scope, so awaiting
// the import is waiting for start-up itself.
let startupImport: Promise<StartupModule> | null = null
let startupImportSettled = false
const loggedStops = new Set<unknown>()

function ensureStartupImport(): Promise<StartupModule> {
	if (!startupImport) {
		noteStartupRequested()
		const started = import("$lib/server/startup")
		// A rejection is held here, so Node never sees it unhandled; requests
		// that await `startupImport` get the same rejection.
		started.then(
			() => {
				startupImportSettled = true
			},
			() => {
				startupImportSettled = true
			}
		)
		startupImport = started
	}
	return startupImport
}

/** Local peers on a page request get the start-up status page; every other request, and every remote peer, the bare 503 with `Retry-After`. */
async function startupGateResponse(event: RequestEvent): Promise<Response> {
	const { isRecoveryRequestAllowed } = await import(
		"$lib/server/db/recoveryAccess"
	)
	if (isRecoveryRequestAllowed(event) && isPageRequest(event)) {
		const { activeEngineConversion } = await import(
			"$lib/server/db/engineConversion/state"
		)
		const { renderStartupStatusPage } = await import(
			"$lib/server/startup/statusPage"
		)
		return withSecurityHeaders(
			renderStartupStatusPage({
				progress: startupProgress(),
				engine: activeEngineConversion(),
				now: new Date()
			})
		)
	}
	const { renderUnavailablePage } = await import(
		"$lib/server/db/unopenablePage"
	)
	const response = renderUnavailablePage()
	response.headers.set("Retry-After", "5")
	return withSecurityHeaders(response)
}

/** A start-up that stopped (the import or `appReady` rejected): a local peer on a page request gets the stopped page, everyone else the bare 503, with no `Retry-After` because nothing retries by itself. The error is logged once, so the start-up log says why. */
async function startupStoppedResponse(
	event: RequestEvent,
	error: unknown
): Promise<Response> {
	if (!loggedStops.has(error)) {
		loggedStops.add(error)
		console.error("[startup] Start-up stopped:", error)
	}
	const { isRecoveryRequestAllowed } = await import(
		"$lib/server/db/recoveryAccess"
	)
	if (isRecoveryRequestAllowed(event) && isPageRequest(event)) {
		const { renderStartupStoppedPage, startupLogPlace } = await import(
			"$lib/server/startup/statusPage"
		)
		return withSecurityHeaders(
			renderStartupStoppedPage({
				progress: startupProgress(),
				logPlace: startupLogPlace()
			})
		)
	}
	const { renderUnavailablePage } = await import(
		"$lib/server/db/unopenablePage"
	)
	return withSecurityHeaders(renderUnavailablePage())
}

/** ⏳ Where requests wait through start-up (`requestsWaitDuringStartup`): a request that arrives while a conversion runs gets the status page if the peer is local, the bare 503 otherwise, on every path, `/recovery` included. Nothing else answers early. */
async function engineGateResponse(
	event: RequestEvent,
	state: EngineConvertingState
): Promise<Response> {
	const { isRecoveryRequestAllowed } = await import(
		"$lib/server/db/recoveryAccess"
	)
	const { renderUnavailablePage } = await import(
		"$lib/server/db/unopenablePage"
	)
	let response: Response
	if (isRecoveryRequestAllowed(event)) {
		const { renderStartupStatusPage } = await import(
			"$lib/server/startup/statusPage"
		)
		response = renderStartupStatusPage({
			progress: startupProgress(),
			engine: state,
			now: new Date()
		})
	} else {
		response = renderUnavailablePage()
	}
	return withSecurityHeaders(response)
}

/**
 * Where a request stands against start-up: either it is answered now
 * (`response`) or start-up is over and `startup` is the module to go on with.
 */
type StartupGate = { response: Response } | { startup: StartupModule }

/** ⏳ Android: requests wait on `appReady`; only a running conversion is answered early. A rejection of `appReady` throws. */
async function androidStartupGate(event: RequestEvent): Promise<StartupGate> {
	const { activeEngineConversion } = await import(
		"$lib/server/db/engineConversion/state"
	)
	const convertingBefore = activeEngineConversion()
	if (convertingBefore)
		return { response: await engineGateResponse(event, convertingBefore) }
	noteStartupRequested()
	const startup = await import("$lib/server/startup")
	const convertingAfter = activeEngineConversion()
	if (convertingAfter)
		return { response: await engineGateResponse(event, convertingAfter) }
	await startup.appReady
	return { startup }
}

async function startupGate(event: RequestEvent): Promise<StartupGate> {
	const { requestsWaitDuringStartup } = await import(
		"$lib/server/startup/statusPage"
	)
	if (requestsWaitDuringStartup()) return await androidStartupGate(event)

	for (;;) {
		if (isStartupInProgress()) {
			// A data request waits for the end of the CURRENT attempt, then
			// asks again: a Try again may have begun another.
			if (!isDataRequest(event))
				return { response: await startupGateResponse(event) }
			await whenStartupEnds()
			continue
		}
		if (startupProgress() === null && !startupImportSettled) {
			ensureStartupImport()
			if (!isDataRequest(event))
				return { response: await startupGateResponse(event) }
		}
		let startup: StartupModule
		try {
			startup = await ensureStartupImport()
		} catch (error) {
			return { response: await startupStoppedResponse(event, error) }
		}
		if (isStartupInProgress()) {
			if (!isDataRequest(event))
				return { response: await startupGateResponse(event) }
			continue
		}
		try {
			await startup.appReady
		} catch (error) {
			return { response: await startupStoppedResponse(event, error) }
		}
		return { startup }
	}
}

export const handle: Handle = async ({ event, resolve }) => {
	// The form origin check, before anything else: in place of the
	// framework's (off in `svelte.config.js`), which refused the recovery
	// pages' forms on any pub with a PUBLIC_URL (`net/formOrigin.ts` says
	// why). Skipped in dev as the framework skipped its own, so tests and the
	// dev server post freely.
	if (!dev) {
		const { formOriginRefusal } = await import("$lib/server/net/formOrigin")
		const refused = formOriginRefusal(event)
		if (refused) {
			for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
				refused.headers.set(name, value)
			}
			return refused
		}
	}
	// The launcher's control routes (CONTRACT §C3), first of all: they answer
	// before `appReady` and in the recovery state, and anything under the
	// prefix that fails a check is a bare 404 rather than a page.
	if (isControlPath(event.url.pathname)) {
		const response = handleControlRequest(event, String(appVersion))
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			response.headers.set(name, value)
		}
		return response
	}

	if (
		event.url.pathname.startsWith(
			"/.well-known/appspecific/com.chrome.devtools"
		)
	) {
		return new Response(null, { status: 204 }) // Return empty response with 204 No Content
	}

	// The start-up gate. A request does not wait for start-up: while the
	// progress record says a start is in progress, a local peer's page request
	// gets the start-up status page and every other request the bare 503 with
	// `Retry-After`. The record, not `appReady`, says so, so a restarted start
	// (Try again) is answered from its own record. The start-up module is
	// imported dynamically, not statically, to keep the server modules out of
	// the SSR entry's graph and so bootstrapEnv's console patching has run
	// before they log; the first request starts that import without awaiting
	// it. A start that stopped gets the stopped page. On Android requests wait
	// on `appReady` (`requestsWaitDuringStartup`).
	const gate = await startupGate(event)
	if ("response" in gate) return gate.response
	const { getDatabaseState, retryEngineConversion } = gate.startup

	// The database exists and would not open — a force-quit or an OOM kill can
	// leave the PGlite directory in that state. There is nothing this request
	// can be served from, and the app used to answer with `RuntimeError:
	// Aborted()` (or, from a desktop shortcut, with nothing visible at all), so
	// every route answers here instead of reaching an app that cannot run.
	//
	// Two answers, split on where the request came from (PLAN-pglite-recovery
	// ruling 2). A peer on this machine or the local network gets the
	// explanation and a way into `/recovery`, which can move a backup into
	// place. Everyone else gets a bare 503 that names no path, no backup and no
	// action — those actions are unauthenticated by necessity (there is no
	// database to hold an account in), so their existence is not advertised to
	// an address that could not use them anyway.
	const databaseState = getDatabaseState()
	if (!databaseState.ok) {
		const { isRecoveryRequestAllowed } = await import(
			"$lib/server/db/recoveryAccess"
		)
		const { renderDatabaseUnopenablePage, renderUnavailablePage } =
			await import("$lib/server/db/unopenablePage")

		let response: Response
		if (!isRecoveryRequestAllowed(event)) {
			response = renderUnavailablePage()
		} else if ("engine" in databaseState) {
			// A database made by another engine, or a conversion that stopped
			// (db/engineConversion): its page on every path, `/recovery`
			// included. Recovery's restart reopens the folder, which is what
			// this state refuses.
			const { ENGINE_TRY_AGAIN_PATH, renderEngineBootPage } =
				await import("$lib/server/db/engineConversion/page")
			if (databaseState.engine.kind === "converting") {
				// One page for a conversion: the start-up status page.
				const { renderStartupStatusPage } = await import(
					"$lib/server/startup/statusPage"
				)
				response = renderStartupStatusPage({
					progress: startupProgress(),
					engine: databaseState.engine,
					now: new Date()
				})
			} else if (
				databaseState.engine.kind === "failed" &&
				event.request.method === "POST" &&
				event.url.pathname === ENGINE_TRY_AGAIN_PATH
			) {
				// "Try again" (a local peer's button): the attempt starts in this
				// process, and the redirect lands on the progress page.
				const { started } = await retryEngineConversion()
				if (!started)
					console.warn(
						"[db] Try again did not start a conversion (one is already running or there is nothing to retry)."
					)
				response = new Response(null, {
					status: 303,
					headers: { location: "/" }
				})
			} else {
				response = renderEngineBootPage(databaseState.engine)
			}
		} else if (
			event.url.pathname === "/recovery" ||
			event.url.pathname.startsWith("/recovery/")
		) {
			// The recovery routes are the one thing that still works in this
			// state, so they are the one thing not replaced by this page. They
			// are plain `+server.ts` endpoints, so no layout load runs and
			// nothing they touch needs the database — and each one re-checks
			// both this address rule and the database state for itself.
			response = await resolve(event)
		} else {
			response = renderDatabaseUnopenablePage(databaseState.error, {
				recoveryHref: "/recovery"
			})
		}
		// Returning here skips the header pass at the bottom of this function,
		// so the same baseline is applied to this response too.
		for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
			response.headers.set(name, value)
		}
		return response
	}

	if (!dev && typeof appVersion === "string") {
		// Fire-and-forget: don't let a slow/unreachable network delay this
		// (or any) request. Results populate event.locals on later requests.
		// Whether it is due at all — and whether this build is permitted to
		// ask GitHub anything in the first place — is maybeCheckForUpdates()'s
		// call, not this one's; a pre-release never reaches the network here.
		void maybeCheckForUpdates(appVersion)
	}

	if (
		!hasWarnedAboutAddressHeader &&
		!process.env.ADDRESS_HEADER &&
		event.request.headers.has("x-forwarded-for")
	) {
		hasWarnedAboutAddressHeader = true
		console.warn(
			"[Security] This request arrived with an X-Forwarded-For header, but ADDRESS_HEADER is not set — " +
				"login rate limiting is keying on the wrong address (most likely your reverse proxy's, bucketing every real user together). " +
				"If you are behind a reverse proxy or tunnel, set ADDRESS_HEADER=x-forwarded-for. " +
				"A claimed header is only trusted when the request's direct peer is on the local network, so this is safe to set on an " +
				"install that is also reached directly, and safe to leave set if the proxy is later removed. " +
				"See docs/hosting.md's reverse-proxy section."
		)
	}
	const updateState = getUpdateState()
	event.locals.latestReleaseTag = updateState.latestReleaseTag
	event.locals.isNewerReleaseAvailable = updateState.isNewerReleaseAvailable

	for (const handler of middleware) {
		await handler(event)
	}

	const response = await resolve(event)

	for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
		response.headers.set(name, value)
	}
	// A plugin's documents exist to be framed — by this app's own pages, in a
	// sandboxed iframe (frameHost). DENY refuses even that, so every frame
	// panel and every `sp-frame` showed a broken document; they may be framed
	// by this origin and nothing else.
	if (event.url.pathname.startsWith("/plugin-ui/"))
		response.headers.set("X-Frame-Options", "SAMEORIGIN")

	// Extend — never replace — the CSP SvelteKit generated, so its own
	// nonce/hash survives. This is what makes CSP_EXTRA_* actually work on a
	// prebuilt artifact: they are read in svelte.config.js at BUILD time, and
	// nothing passes them at build, so on every published Docker image and
	// desktop zip the baked-in value was empty and a user's .env setting was
	// silently inert. Non-HTML responses carry no CSP header, so this no-ops.
	for (const name of [
		"content-security-policy",
		"content-security-policy-report-only"
	]) {
		const existing = response.headers.get(name)
		if (existing) response.headers.set(name, mergeCspExtras(existing))
	}
	// Only advertise HSTS when this request actually arrived over HTTPS —
	// forcing it on a plain-http local/dev/LAN deployment would make the
	// browser refuse to fall back to http on a future visit.
	//
	// This used to test `event.url.protocol === "https:"`, which did NOT do
	// what the paragraph above says: under adapter-node that property reports
	// "https:" for plain-http requests whenever PROTOCOL_HEADER/ORIGIN are
	// unset, so every desktop and Docker install was advertising HSTS over
	// plain HTTP — pinning http://localhost:3000 to https in the visitor's
	// browser for a year. isRequestHttps() is the shared, measured answer, and
	// requires HTTPS to actually announce itself.
	if (isRequestHttps(event)) {
		response.headers.set(
			"Strict-Transport-Security",
			"max-age=31536000; includeSubDomains"
		)
	}

	return response
}
