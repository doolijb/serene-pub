import { building } from "$app/environment"
import { eq } from "drizzle-orm"
import { db, dbReady } from "$lib/server/db"
import {
	describeDatabaseUnopenable,
	isDatabaseUnopenableError,
	type DatabaseUnopenableError
} from "$lib/server/db/errors"
import {
	activeEngineConversion,
	isEngineBootRefusal,
	type EngineBootState
} from "$lib/server/db/engineConversion/state"
import { describeEngineBootState } from "$lib/server/db/engineConversion/page"
import * as schema from "$lib/server/db/schema"
import { raiseHeldTableCheckNotice } from "$lib/server/db/tableCheckNotice"
import { runWithBootMarker } from "$lib/server/startup/bootMarkers"
import {
	endStartupProgress,
	finishStartupStep,
	listStartupStep,
	setStartupStepProgress,
	startStartupStep
} from "$lib/server/startup/progress"

/**
 * Ordered startup tasks that run once, after the database is ready.
 *
 * These used to live at the bottom of `db/index.ts`, which owned them only
 * because it happened to be the module everything imported. The database
 * module has no business knowing about plugins, pipelines or KoboldCPP
 * downloads; keeping them there made "what runs at startup, in what order, and
 * what happens when one fails" invisible unless you read a 500-line file that
 * is nominally about Drizzle. Here it is a list.
 *
 * **Failure policy.** Every task below is non-fatal by design: a subsystem that
 * cannot bootstrap must not stop the app from serving sessions. That was
 * already the trade each of these made individually; stating it once as
 * `critical` makes it a property of the list rather than a convention four
 * `try`/`catch` blocks happen to share. A task marked critical rejects
 * `appReady` — only `attic` is, and adding one is a deliberate act.
 *
 * Between the two sits `failsHealth`: the app keeps serving, but an instance
 * without this task is not one the launcher may call healthy — its health
 * route reports `failed` (`launcher/controlRoutes.ts`), so an update that
 * breaks it is rolled back instead of committed. `pipelines` is one: without
 * it nothing can generate, create a session or run an action.
 *
 * **Ordering is real, not incidental.** They run sequentially in array order:
 * the one-shot data migrations must land before anything reads the tables they
 * rewrite, and plugins load last so they see a fully bootstrapped core.
 */
export interface StartupTask {
	/** Log prefix, e.g. "plugins" — also what an error is attributed to. */
	name: string
	/** When true, a failure rejects `appReady` instead of being logged. */
	critical?: boolean
	/**
	 * When true, a failure is logged and the app keeps serving, but the
	 * launcher's health reports `failed` (see `getStartupFailures`).
	 */
	failsHealth?: boolean
	/**
	 * One-shot: skipped once this boot marker exists; written after a clean
	 * run — `startup/bootMarkers.ts`, ★P9.
	 */
	doneMarker?: string
	run: () => Promise<void>
}

export const startupTasks: StartupTask[] = [
	{
		/**
		 * The 0.5.3 upgrade's restore (`$lib/server/attic`): every row the
		 * migration stashed in the attic goes back in the 0.6 shape, in one
		 * transaction. First, before env-account recovery can touch a user in
		 * the emptied `users` table. **Critical**: a failure rolls the restore
		 * back and stops the boot rather than serving an empty app over
		 * somebody's data — the attic is still there, and the next start tries
		 * again. With no attic (every install but an upgrading 0.5.3) the restore
		 * is one catalog query. Once the accounts exist the task also raises the
		 * table-check notification the start that moved the database held
		 * (`db/tableCheckNotice.ts`): once, to every administrator, never
		 * stopping the boot; with nothing held it costs no query.
		 */
		name: "attic",
		critical: true,
		run: async () => {
			const { restoreFromAttic } = await import("$lib/server/attic/restore")
			const report = await restoreFromAttic(db)
			if (report && !report.alreadyRestored)
				console.log(
					`[attic] 0.5.3 data restored in the 0.6 shape; its upgrade notes are in Admin → History once the configurations are wired`
				)
			// Administrators' accounts exist from here on every start (restored from the attic on a 0.5.3 one).
			await raiseHeldTableCheckNotice(db)
		}
	},
	{
		/**
		 * Account recovery from the environment (26 §10, tier 3). First in the
		 * list: if an operator is booting specifically to get back into a
		 * locked-out instance, that should happen before anything else — and
		 * well before the `services` task can bring a tunnel up and make the
		 * instance reachable.
		 */
		name: "recovery",
		run: async () => {
			const { applyEnvironmentRecovery } = await import("./recovery")
			await applyEnvironmentRecovery()
		}
	},
	{
		// The message-model migration (20 §5): one-shot, idempotent, before
		// anything reads messages. After the first pass the store's runtime
		// mirror keeps the legacy table and the new model in step, so this
		// finds nothing.
		name: "messages",
		run: async () => {
			const { migrateMessages } = await import(
				"$lib/server/messages/store"
			)
			const { migrated } = await migrateMessages(db)
			if (migrated)
				console.log(`[messages] migrated ${migrated} legacy message(s)`)
		}
	},
	{
		/**
		 * A reply generating when the server stopped has no run left to finish
		 * or fail it: it would say "generating" until someone pressed Stop,
		 * refuse every Regenerate in its session, and never be embedded.
		 * Settled with the text that arrived, and handed to the embedding
		 * queue (`sessions/derelictReplies.ts`). Rows this process is
		 * generating are never taken, so a re-run on a live instance is safe.
		 */
		name: "replies",
		run: async () => {
			const { reconcileDerelictReplies } = await import(
				"$lib/server/sessions/derelictReplies"
			)
			const settled = await reconcileDerelictReplies({ db })
			if (settled)
				console.log(
					`[replies] settled ${settled} reply(s) left generating when the server stopped`
				)
		}
	},
	{
		/**
		 * 🚧 A line left reading **Speaking…** when the server stopped
		 * (`metadata.spoken.pending`, speech follow-ups A2): its speech run
		 * lived in memory, so nothing would ever clear the marker. Markers
		 * written before this process started, whose run is not in flight
		 * here, are cleared; an earlier recording is kept.
		 */
		name: "spoken-pending",
		run: async () => {
			const { clearDerelictSpokenPending } = await import(
				"$lib/server/speech/onMessageSettled"
			)
			const cleared = await clearDerelictSpokenPending(
				db,
				new Date(performance.timeOrigin)
			)
			if (cleared)
				console.log(
					`[speech] cleared ${cleared} Speaking… marker(s) left when the server stopped`
				)
		}
	},
	{
		/**
		 * 🚧 A scene summary left `running` or `review` when the server
		 * stopped has no run and no review behind it (both live in the
		 * activity store, in memory): it would read *Summarizing…* or *Ready
		 * to review* forever, and *Summarize all* would skip it. Settled to
		 * `none` (PROPOSAL-live-scenes §15 G8). Scenes this process is
		 * summarizing are never taken, so a re-run on a live instance is safe.
		 */
		name: "scene-summaries",
		run: async () => {
			const { reconcileDerelictSceneSummaries } = await import(
				"$lib/server/scenes/summaryStatus"
			)
			const { activityStore } = await import("$lib/server/utils/activityStore")
			const live = activityStore
				.getFor(0, true)
				.flatMap((a) => (a.kind === "scene_summarize" ? [a.sceneId] : []))
			const settled = await reconcileDerelictSceneSummaries(db, live)
			if (settled)
				console.log(
					`[scenes] settled ${settled} scene summary(s) left running or in review when the server stopped`
				)
		}
	},
	{
		/**
		 * The half of migration 0127 that SQL cannot do.
		 *
		 * 0127 projects the old embedding singleton into a connection and stars
		 * it, but it can neither re-encrypt the API key across key classes nor
		 * resolve the row's capabilities against the adapter manifest. This
		 * finishes both, exactly once — the quarantined envelope is consumed, so
		 * a second boot finds nothing to do.
		 */
		name: "embedding",
		run: async () => {
			const { migrateEmbeddingConnection } = await import(
				"$lib/server/embedding/migrateEmbeddingConnection"
			)
			const r = await migrateEmbeddingConnection(db)
			if (r.keysConverted)
				console.log(
					`[embedding] re-encrypted ${r.keysConverted} API key(s) under the connection key class`
				)
			if (r.keysFailed)
				console.warn(
					`[embedding] ${r.keysFailed} API key(s) could not be decrypted and were dropped — re-enter them on the connection`
				)
			if (r.capabilitiesResolved)
				console.log(
					`[embedding] resolved capabilities for ${r.capabilitiesResolved} embedding connection(s)`
				)
		}
	},
	{
		/**
		 * 🚧 The admin's per-host LLM lane widths (`llm_lane_widths`, perf-I,
		 * ★P2-b): handed to the LLM queue before anything can generate. Every
		 * boot, never one-shot. A failed read leaves every host on its derived
		 * default (1 local or managed, 4 known cloud).
		 */
		name: "llm-lane-widths",
		run: async () => {
			const { ensureLlmLaneWidthsLoaded } = await import(
				"$lib/server/connections/llmLaneWidths"
			)
			await ensureLlmLaneWidthsLoaded()
		}
	},
	{
		/**
		 * Pipeline tables: the type registry, and core's own published specs.
		 *
		 * Separate from the seed `sync()` in db/index.ts because the two are
		 * different kinds of thing. Seeded rows there are user-editable
		 * content, upserted so a user's edits survive; a published spec version
		 * is immutable by construction — it is what a run resolved against — so
		 * it is published once per document and never rewritten.
		 *
		 * A declaration this build changed publishes under a new hash and the
		 * slug's pointer moves (ruling 2026-09-10). The log says which, because
		 * a pointer moving under an unchanged pin is the one event here worth
		 * being able to correlate an incident with.
		 */
		name: "pipelines",
		failsHealth: true,
		run: async () => {
			const { bootstrapPipelines } = await import(
				"$lib/server/pipelines/boot/bootstrap"
			)
			const report = await bootstrapPipelines(db)
			// The 0.5.3 upgrade's last step, once the configurations it wires
			// have somewhere to go; it drops the attic. A no-op on every other
			// install.
			const { finishAtticUpgrade } = await import("$lib/server/attic/finish")
			const wired = await finishAtticUpgrade(db)
			if (wired)
				console.log(
					`[attic] 0.5.3 upgrade finished: configurations wired, ${wired.rebinds} turn order(s) set; the attic is gone`
				)
			if (report.types.republished.length)
				console.info(
					"[pipelines] these slugs now resolve to a new declaration: " +
						report.types.republished.join(", ")
				)
			if (report.entryProjection) {
				// A constraint with no way to see what violates it is worse
				// than no constraint, so the audit's findings are said out loud
				// rather than left in a report nobody reads.
				const { describeEntryProjection } = await import(
					"$lib/server/pipelines/boot/entryProjection"
				)
				for (const line of describeEntryProjection(
					report.entryProjection
				))
					console.warn(`[entries] ${line}`)
			}
		}
	},
	{
		/**
		 * ⏳ pr-6 (B §B-3, pass 11): every session owns a book — the ones made
		 * before pr-6 get theirs here, once; idempotent. Delete at the RC1
		 * squash.
		 */
		name: "own-books",
		run: async () => {
			const { ensureOwnBooks } = await import("$lib/server/lorebooks/ownBook")
			const r = await ensureOwnBooks(db)
			if (r.made || r.overlaysSet)
				console.log(
					`[own-books] ${r.made} session(s) given an own book, ${r.overlaysSet} overlay(s) set`
				)
		}
	},
	{
		/**
		 * 🚧 plan §33.3: a deleted parent's own book stays while a branch
		 * rides it and goes with the last one. This is the backstop for any
		 * delete path that skips that purge: every own book whose session is
		 * gone and that no live session's ancestry names is removed. Permanent;
		 * a second boot finds nothing. Not `failsHealth`: a book left over
		 * hides from every list and costs only space.
		 */
		name: "kept-own-books",
		run: async () => {
			const { purgeKeptOwnBooks } = await import("$lib/server/lorebooks/ownBook")
			const n = await purgeKeptOwnBooks(db)
			if (n) console.log(`[kept-own-books] ${n} orphaned session note book(s) removed`)
		}
	},
	{
		/**
		 * ⏳ plan §27 v2, S1 (steps 1–2): every seat gets the cast member its
		 * card is, and a session whose seats resolve to one member twice is
		 * settled (the merge rule). One transaction per session; a session
		 * that fails is logged and left, and the task reports it to the
		 * launcher's health (`failsHealth`), not to the boot. Lives as long as
		 * the attic does (its ETL writes seats without members); delete both
		 * at the RC1 squash.
		 * One-shot: a boot marker skips it once it has run clean (★P9).
		 */
		name: "seat-members",
		failsHealth: true,
		doneMarker: "seat-members",
		run: async () => {
			const { seatMembers } = await import("$lib/server/sessions/seatMembers")
			const r = await seatMembers(db)
			if (r.filled || r.minted || r.merged || r.unexplained)
				console.log(
					`[seat-members] ${r.filled} seat(s) given a cast member, ${r.minted} minted, ${r.merged} merged, ${r.unexplained} left without one`
				)
		}
	},
	{
		/**
		 * ⏳ plan §32 §8, §33.4: every card gets v1, every cast member a base
		 * version and every cast amendment the complete versions today's read
		 * needs (verified against it; what still reads differently is noted on
		 * the member's base), and every character seat the person who seated
		 * it. One transaction per card set and per book; a unit that fails is
		 * logged and left, and the task reports it to the launcher's health.
		 * Lives until the S5 drop.
		 * One-shot: a boot marker skips it once it has run clean (★P9).
		 */
		name: "character-versions",
		failsHealth: true,
		doneMarker: "character-versions",
		run: async () => {
			const { liftCharacterVersions } = await import(
				"$lib/server/characters/versionsLift"
			)
			const r = await liftCharacterVersions(db)
			if (r.cards || r.members || r.versions || r.noted || r.seats)
				console.log(
					`[character-versions] ${r.cards} card(s) given v1, ${r.members} cast member(s) lifted (${r.versions} dated version(s)), ${r.noted} read differently since the upgrade (noted), ${r.seats} seat(s) given their seater`
				)
		}
	},
	{
		/**
		 * ⏳ ★RF-1 at startup (owner 2026-11-10): every cast member still linked
		 * to a soft-deleted card (deleted before the ★3 card-less conversion, or
		 * copied in by the attic) is made card-less with the card's content, by
		 * the steps a card delete runs. After `seat-members` (seats are filled
		 * with the linked member first) and `character-versions` (the words it
		 * keeps are on versions). One transaction per card; a card that fails is
		 * logged and left, and the task reports it to the launcher's health.
		 * Delete at the RC1 squash, with the attic.
		 * One-shot: a boot marker skips it once it has run clean (★P9).
		 */
		name: "deleted-card-members",
		failsHealth: true,
		doneMarker: "deleted-card-members",
		run: async () => {
			const { deletedCardMembers } = await import(
				"$lib/server/cast/deletedCardMembers"
			)
			const r = await deletedCardMembers(db)
			if (r.members)
				console.log(
					`[deleted-card-members] ${r.members} cast member(s) of ${r.cards} deleted card(s) made card-less`
				)
		}
	},
	{
		/**
		 * ⏳ plan §34.1, seat-cast S4: every carded seat's stored keys move from
		 * card form (`session_cast:<cardId>`, `character:<cardId>`) to member
		 * form (`seated_member:<castMemberId>` / `seated-member:<id>` for a
		 * character seat, `player_seat:<seatId>` / `player-seat:<id>` for a
		 * player seat) — owner columns, proposals and the JSON stores holding
		 * seat refs. After `seat-members` (every live carded seat has its
		 * member) and `character-versions`. One transaction per session; a
		 * session that fails is logged and left, and the task reports it to the
		 * launcher's health (`failsHealth`). A restored backup reruns it. Lives
		 * until S5 drops card form.
		 */
		name: "seat-keys",
		failsHealth: true,
		run: async () => {
			const { seatKeys } = await import("$lib/server/sessions/seatKeys")
			const r = await seatKeys(db)
			const moved = Object.values(r.rekeyed).reduce((a, n) => a + n, 0)
			if (moved || r.copied || r.dropped || r.left)
				console.log(
					`[seat-keys] ${r.sessions} session(s): ${moved} row(s) or document(s) moved to member form, ${r.copied} copied, ${r.dropped} dropped, ${r.left} left in card form`
				)
		}
	},
	{
		/**
		 * ⏳ A live card-less player seat that holds a cast member and has no
		 * seat name is given the member's shown name (a move to a person left
		 * it nameless, and a nameless card-less seat is nobody's to write as).
		 * One transaction; a second boot writes nothing. After `seat-keys`.
		 */
		name: "seat-names",
		run: async () => {
			const { seatNames } = await import("$lib/server/sessions/seatNames")
			const r = await seatNames(db)
			if (r.named) console.log(`[seat-names] ${r.named} card-less seat(s) given their member's name`)
		}
	},
	{
		/**
		 * ⏳ hist-D2, plan `PLAN-history-one-per-date-2026-11-10` item 6:
		 * each old Dungeon Crawler cairn (a history entry in the session's
		 * own book) becomes a `deceased` cast version plus a
		 * `progress.fallen` item, and the epitaph is retyped in place to
		 * character lore bound to the matched member (world lore when none
		 * matches). After `seat-keys` (seats in member form, every member
		 * has a base version). One transaction per book; a book that fails
		 * is logged and left, and the task reports it to the launcher's
		 * health (`failsHealth`). Delete at the RC1 squash.
		 * One-shot: a boot marker skips it once it has run clean (★P9).
		 */
		name: "dc-cairns",
		failsHealth: true,
		doneMarker: "dc-cairns",
		run: async () => {
			const { dcCairns } = await import("$lib/server/sessions/dcCairns")
			const r = await dcCairns(db)
			if (r.cairns)
				console.log(
					`[dc-cairns] ${r.cairns} cairn(s) in ${r.sessions} session(s): ${r.versions} death version(s) written, ${r.alreadyDeceased} already deceased, ${r.unanchored} without a turn, ${r.fallenAdded} fallen added, ${r.characterLore} became character lore, ${r.worldLore} world lore`
				)
		}
	},
	{
		/**
		 * ⏳ hist-D2, plan item 6: a Dungeon Crawler session with no story
		 * clock gets its latest `crawl-time` value as the session clock,
		 * parts verbatim. After `dc-cairns`. One update per session; a
		 * session that fails is logged and left, and the task reports it to
		 * the launcher's health (`failsHealth`). Delete at the RC1 squash.
		 */
		name: "dc-crawl-clock",
		failsHealth: true,
		run: async () => {
			const { dcCrawlClock } = await import("$lib/server/sessions/dcCrawlClock")
			const r = await dcCrawlClock(db)
			if (r.clocksSet || r.noValue || r.unreadable)
				console.log(
					`[dc-crawl-clock] ${r.clocksSet} session clock(s) set, ${r.noValue} with no value, ${r.unreadable} unreadable`
				)
		}
	},
	{
		/**
		 * 🚧 A session with the *Summarize finished scenes* routine and a
		 * stored Summaries value of Never / On close gets the routine at Off /
		 * Review, and the stored value is cleared. After `pipelines` (genre
		 * registrations are projected at boot; only the resolver can say
		 * whether a session has the routine). A session that fails is logged
		 * and left, and the task reports it to the launcher's health.
		 */
		name: "summaries-to-routine",
		failsHealth: true,
		run: async () => {
			const { summariesToRoutine } = await import("$lib/server/sessions/summariesToRoutine")
			const r = await summariesToRoutine(db)
			if (r.converted || r.failed)
				console.log(`[summaries-to-routine] ${r.converted} of ${r.sessions} session(s) converted`)
		}
	},
	{
		// Plugins load after every core startup task, so a plugin sees a fully
		// bootstrapped core. On unless SP_PLUGINS_ENABLED turns it off.
		name: "plugins",
		run: async () => {
			const { bootstrapPlugins } = await import("$lib/server/plugins")
			await bootstrapPlugins(db)
		}
	},
	{
		/**
		 * 🚧 Every lorebook's **Timeline** switch from what it stores
		 * (`lorebooks/timelinePass.ts`): off only for a book with nothing dated,
		 * no history entry, no clock, the default calendar, one line, no kit or
		 * primer, and no session of a story-time (or unresolvable) genre reading
		 * or owning it. After `plugins`, so plugin genres resolve; a book left
		 * on stays on. One transaction; one-shot, a boot marker skips it once it
		 * has run clean, so a person's later switch stands.
		 */
		name: "timeline-switch",
		failsHealth: true,
		doneMarker: "timeline-switch",
		run: async () => {
			const { settleTimelineSwitches } = await import(
				"$lib/server/lorebooks/timelinePass"
			)
			const r = await settleTimelineSwitches(db)
			console.log(
				`[timeline-switch] ${r.on} lorebook(s) keep a timeline, ${r.off} do not, ${r.notesCopied} session note book(s) follow their lorebook`
			)
		}
	},
	{
		/**
		 * 🚧 A fork with no fork date on a lorebook that keeps a timeline is
		 * given the date of the newest thing it already reads from the lines it
		 * left, their present included (`lorebooks/forkDatesPass.ts`), so it
		 * reads the same rows on that day; failing that, the day before the
		 * first dated thing written on the fork itself. A fork with neither is
		 * left as it is; a book with no timeline is never touched. After
		 * `timeline-switch`, which settles which books keep a timeline.
		 * Runs at every start, with no boot marker: a fork left is looked at
		 * again, and a start with no such fork costs one select. One
		 * transaction per book; a book that fails is logged and skipped and
		 * the task then rejects, which the runner logs, and the next start
		 * retries it. Never `failsHealth`: nothing a lorebook holds may roll an
		 * update back.
		 */
		name: "fork-dates",
		run: async () => {
			const { dateDatelessForksAtBoot } = await import(
				"$lib/server/lorebooks/forkDatesPass"
			)
			await dateDatelessForksAtBoot(db)
		}
	},
	{
		/**
		 * Authored components (C6): recompile every one whose artifact was
		 * built by another toolchain or is gone from the component cache;
		 * a failure lands in `last_error` and that widget is not offered.
		 * Skipped with the extension subsystem off, and where the server has
		 * no compiler (Android) — rows are then left exactly as they are.
		 */
		name: "components",
		run: async () => {
			const { bootAuthoredComponents } = await import(
				"$lib/server/components/boot"
			)
			const r = await bootAuthoredComponents(db)
			if (r.recompiled.length)
				console.info(
					`[components] recompiled ${r.recompiled.length} authored component(s) for this toolchain`
				)
			for (const f of r.failed)
				console.warn(
					`[components] authored.${f.id} does not compile and is not offered: ${f.error}`
				)
		}
	},
	{
		/**
		 * The event map's laws over what is installed (PLAN-turn-order §B3):
		 * a listed event nothing fires (C28), a loop nothing stops (C29).
		 * After `plugins`, so a plugin's genres and listeners are judged too.
		 * Warnings, never a refusal — the owner reads them in the log.
		 */
		name: "eventMap",
		run: async () => {
			const { eventMapFindings } = await import(
				"$lib/server/pipelines/boot/eventMapCheck"
			)
			for (const line of await eventMapFindings(db))
				console.warn(`[eventMap] ${line}`)
		}
	},
	{
		/**
		 * The layouts core's genres ship (`GenreDecl.layouts`), one row each;
		 * a plugin genre's are its owner's (`syncPluginLayouts`, run by the
		 * `plugins` task and on every install, enable and disable).
		 *
		 * HERE, and not beside the other seeds in `db/index.ts`, because a
		 * genre is a ROW: `listSessionGenres` reads published create specs, and
		 * those are written by the `pipelines` task above. Seeding from
		 * db/index.ts would run before it and see nothing but the standard
		 * floor — the reconciler would appear to work while quietly seeding
		 * one genre forever.
		 *
		 * The standard genre is unioned in regardless, so the floor gets its
		 * default even on a build where pipelines bootstrap failed. The
		 * reconciler is idempotent and writes only what changed, and its prune
		 * of a core genre's rows is scoped to the genres it is handed, so a
		 * genre missing from this pass keeps the rows it has.
		 */
		name: "layout-presets",
		run: async () => {
			const { syncLayoutPresets } = await import(
				"$lib/server/db/layoutPresets"
			)
			const { listSessionGenres, STANDARD_GENRE_ID } = await import(
				"$lib/server/pipelines/entities/sessionGenres"
			)
			const genres = await listSessionGenres(db)
			// Provenance for the rows this pass writes (`seeded_by_version`),
			// the same stamp `syncWidgetStyles` takes. Deferred like every
			// other import in this task.
			const { appVersion } = await import(
				"$lib/shared/constants/version"
			)
			// Every genre the instance has: the reconciler seeds the core ones'
			// declared layouts and leaves a plugin genre's to its owner
			// (`syncPluginLayouts`). A layout it moves reaches no session (each
			// holds its copy) — only the **Updated** label, pushed to any tab
			// already connected (brief 6b; at a cold boot, none is).
			const { afterLayoutReconcile } = await import(
				"$lib/server/sessions/startedFromPush"
			)
			await afterLayoutReconcile(() =>
				syncLayoutPresets(
					[STANDARD_GENRE_ID, ...genres.map((g) => g.genreId)],
					{ version: appVersion || "0.0.0" }
				)
			)
		}
	},
	{
		/**
		 * ⏳ The boot pass to **panels** (`PLAN-session-panels-2026-10-14` §2;
		 * delete it at the 0.7 squash, with `panelsFromSlots` and the old
		 * slots): first every session layout row written before the copy model
		 * is made whole with exactly what the screen drew, then every stored
		 * session layout and every person's own saved layout that holds only
		 * the old slots gains `panels` (`panelsFromSlots`), the old slots left
		 * on the row, inert; then (step 3, PLAN-session-layout-simplify
		 * 2026-11-05 D14) every row still at panels version 1, or completed by
		 * step 1 this boot, is converted to panels version 2, carrying the
		 * Messages settings that moved to the Composer and Turn line (most rows
		 * converted earlier, in `dbReady`, before the settings prune). After BOTH reconcilers (`plugins` above runs
		 * `syncPluginLayouts`; `layout-presets` just ran), because the
		 * completion's base is one of their rows, and before sockets accept
		 * (they await `appReady`). Idempotent: a finished row is never
		 * selected again.
		 */
		name: "session-layouts",
		run: async () => {
			const { sessionLayoutPanels } = await import(
				"$lib/server/db/sessionLayoutPanels"
			)
			await sessionLayoutPanels()
		}
	},
	{
		/**
		 * Managed local processes: recover from however the last run ended,
		 * then start whatever is configured to start on its own.
		 *
		 * Last in the list on purpose — a tunnel that auto-starts is about to
		 * make this instance reachable from the internet, and it should not do
		 * that until every migration and bootstrap above has finished.
		 */
		name: "services",
		run: async () => {
			const { registerCoreServices } = await import(
				"$lib/server/services/register"
			)
			const { reconcileServices, installShutdownHandlers } = await import(
				"$lib/server/services"
			)
			const { getRegisteredServices } = await import(
				"$lib/server/services"
			)
			await registerCoreServices()
			installShutdownHandlers()
			await reconcileServices()
			// Printed unconditionally: which local processes this instance is
			// prepared to supervise is exactly the thing an admin reading a
			// startup log wants to confirm, and its absence is how you notice
			// the registry never ran.
			console.log(
				`Managed services: ${getRegisteredServices()
					.map((s) => s.id)
					.join(", ")}`
			)
		}
	},
	{
		// A download in flight when the server stopped has no writer left to
		// finish or fail it, so it would otherwise sit at "downloading" forever.
		name: "downloads",
		run: async () => {
			await db
				.update(schema.localModels)
				.set({
					status: "error",
					errorMessage: "Server restarted during download"
				})
				.where(eq(schema.localModels.status, "downloading"))
		}
	}
]

/**
 * Whether the database opened, and what to say if it did not.
 *
 * A *state* rather than a rejection, and that is the whole point of it. A
 * `dbReady` that rejected used to reject `appReady` with it, which every entry
 * point awaits — so the app answered every request with a stack trace, or from
 * a desktop shortcut with nothing at all, and the owner was never told that
 * their data was still sitting untouched in a directory with backups next to
 * it. Recorded here instead, the HTTP server comes up and can explain itself.
 *
 * `DatabaseUnopenableError` lands here as `error`; an `EngineBootRefusal` lands
 * here as `engine`, the page served instead of opening a database made by
 * another engine, while a conversion runs, or after one that stopped
 * (`db/engineConversion`).
 * Anything else still rejects `appReady` exactly as it did — an unrecognised
 * boot failure is not something to serve a friendly page about.
 */
export type DatabaseState =
	| { ok: true }
	| { ok: false; error: DatabaseUnopenableError }
	| { ok: false; engine: EngineBootState }

let databaseState: DatabaseState = { ok: true }

/**
 * Meaningful only after `appReady` has settled — every caller awaits that
 * first, so the optimistic initial value is never the one anybody reads.
 */
export function getDatabaseState(): DatabaseState {
	return databaseState
}

/**
 * The `critical` and `failsHealth` tasks that failed in the latest run of the
 * startup tasks.
 *
 * Read by the launcher's health route without awaiting anything, so it is
 * meaningful once `appReady` has settled; a recovery restart re-runs the tasks
 * and starts the list over.
 */
let startupFailures: string[] = []

export function getStartupFailures(): readonly string[] {
	return startupFailures
}

async function runStartupTasks(): Promise<void> {
	startupFailures = []
	if (building) return
	try {
		await dbReady
	} catch (error) {
		if (isEngineBootRefusal(error)) {
			databaseState = { ok: false, engine: error.state }
			console.error(describeEngineBootState(error.state))
			return
		}
		if (!isDatabaseUnopenableError(error)) throw error
		databaseState = { ok: false, error }
		console.error(describeDatabaseUnopenable(error))
		// Every task below queries the database. Running them would turn one
		// clear explanation into a screen of failures with a different cause
		// named in each.
		return
	}
	// The 0.5 data conversion is the `attic` task and the attic wiring that runs
	// at the end of the `pipelines` task. The attic exists exactly while that
	// conversion has work left, so its presence is what lists the step.
	// A failed look only costs the step's display, never the start.
	const oldData = await import("$lib/server/attic")
		.then(({ atticExists }) => atticExists(db))
		.catch(() => false)
	const lastOldDataTask = startupTasks.findIndex(
		(task) => task.name === "pipelines"
	)
	const finishTasks = oldData
		? startupTasks.length - (lastOldDataTask + 1)
		: startupTasks.length
	if (oldData) {
		listStartupStep("old-data")
		startStartupStep("old-data")
	} else {
		startStartupStep("finish")
		setStartupStepProgress("finish", 0, finishTasks)
	}
	let finishDone = 0
	for (const [position, task] of startupTasks.entries()) {
		try {
			await (task.doneMarker
				? runWithBootMarker(db, {
						name: task.name,
						doneMarker: task.doneMarker,
						run: task.run
					})
				: task.run())
		} catch (err) {
			if (task.critical || task.failsHealth) startupFailures.push(task.name)
			if (task.critical) {
				endStartupProgress("failed")
				throw err
			}
			console.warn(`[${task.name}] startup task failed:`, err)
		}
		if (oldData && position === lastOldDataTask) {
			finishStartupStep("old-data")
			startStartupStep("finish")
			setStartupStepProgress("finish", 0, finishTasks)
		} else if (!oldData || position > lastOldDataTask) {
			finishDone += 1
			setStartupStepProgress("finish", finishDone, finishTasks)
		}
	}
	finishStartupStep("finish")
	endStartupProgress("ok")
}

/**
 * Resolves once the database is ready and every startup task has run.
 *
 * This is what the app's entry points await — `hooks.server.ts` per request and
 * `attachSocketServer` before registering handlers — so nothing serves traffic
 * against a half-bootstrapped instance.
 *
 * Started here at module scope but deliberately **not** awaited at module
 * scope: doing so would make this an async module in a cycle with `db`, which
 * is the exact shape that deadlocks the production bundle (see db/index.ts).
 *
 * Reassignable only for `restartAfterRecovery()` below. Every consumer reads it
 * through the live binding — `hooks.server.ts` re-imports this module per
 * request — so a replacement is seen by the next request rather than by nobody.
 */
export let appReady: Promise<void> = runStartupTasks()

/**
 * Attach the socket server the moment startup finishes, not at the first page
 * render.
 *
 * The root layout's load attaches it too (`src/routes/+layout.server.ts`), and
 * for years that was the only place — so after a restart, a tab that was
 * already open reconnected to a server with no Socket.IO on it, got a 404 on
 * the WebSocket upgrade ("websocket error"), and only got in on a later retry
 * after some page render had attached it. The launcher's health poll loads
 * this module on a launcher-spawned server, so the socket server is up before
 * anyone asks. A recovery boot attaches from `restartAfterRecovery()` instead.
 */
async function attachSocketsAfterStartup(): Promise<void> {
	if (!databaseState.ok) return
	const httpServer = (globalThis as { __SERENE_PUB_HTTP_SERVER__?: unknown })
		.__SERENE_PUB_HTTP_SERVER__
	if (!httpServer) return
	try {
		const { attachSocketServer } = await import(
			"$lib/server/sockets/loadSockets.server"
		)
		await attachSocketServer(httpServer as Parameters<typeof attachSocketServer>[0])
	} catch (err) {
		// The layout load tries again on the first page render.
		console.warn("[sockets] Could not attach the socket server at startup:", err)
	}
}
appReady.then(attachSocketsAfterStartup, () => {})

/**
 * Whether the instance came up, and what stopped it if not.
 *
 * Its own type rather than `DatabaseState`, because the two answer different
 * questions once a recovery has happened: `DatabaseState` is what the app is
 * serving *now*, while this is what the attempt just did — and an attempt can
 * fail for a reason (a migration, a seed) that is not "the database will not
 * open" and has no business being reported as one.
 */
export type RecoveryRestart = { ok: true } | { ok: false; error: unknown }

/**
 * Come up properly, on an instance that booted into recovery mode.
 *
 * The other half of `reopenDatabase()`: that one gets the database open, this
 * one runs everything that was skipped because it could not be. Both are needed
 * and neither is enough — a restore that reopened the database but never ran
 * the startup tasks would give the owner an app with no plugins, no pipeline
 * specs, no layout presets and no managed services, which looks like a second,
 * stranger failure rather than a recovery.
 *
 * **Guarded to the recovery direction only.** It refuses on an instance whose
 * database is already fine, because re-running these tasks on a live instance
 * would reconcile managed services and reinstall shutdown handlers underneath a
 * running app for no reason. There is no path here that turns a healthy
 * instance into a restarting one.
 */
export async function restartAfterRecovery(): Promise<RecoveryRestart> {
	if (databaseState.ok) return { ok: true }

	const { reopenDatabase } = await import("$lib/server/db")
	const opened = await reopenDatabase()
	if (!opened.ok) {
		// Still broken. `databaseState` keeps an explanation so the recovery
		// page goes on saying something true, but the error handed BACK is this
		// attempt's — a migration that failed on a restored database is not the
		// boot failure that state is still carrying, and showing the old one
		// would send the owner after the wrong problem.
		if (isDatabaseUnopenableError(opened.error)) {
			databaseState = { ok: false, error: opened.error }
			console.error(describeDatabaseUnopenable(opened.error))
		} else {
			console.error(
				"[db] The database was replaced, but bringing it up failed:",
				opened.error
			)
		}
		return { ok: false, error: opened.error }
	}

	databaseState = { ok: true }
	appReady = runStartupTasks()
	await appReady

	// The socket server never attached, because there was nothing for its
	// handlers to query (see loadSockets.server.ts). Now there is.
	try {
		const { attachSocketServerAfterRecovery } = await import(
			"$lib/server/sockets/loadSockets.server"
		)
		await attachSocketServerAfterRecovery()
	} catch (error) {
		// A recovered instance with no sockets is still a recovered instance,
		// and a restart fixes it. Failing the recovery over this would not.
		console.warn(
			"[db] Recovered, but the socket server did not attach — restart Serene Pub:",
			error
		)
	}

	return { ok: true }
}

/**
 * Try again, from the failed engine page (owner ruling PG7: "The page has a
 * "Try again" button; nothing retries by itself.").
 *
 * Resolves as soon as the new attempt has started; by then
 * `activeEngineConversion()` is set for a conversion, or a swap was resumed
 * synchronously. The rest continues in the background and lands in
 * `databaseState`. `started: false` when the state is not the engine `failed`
 * state, when a conversion is already running, and in dev without the switch.
 */
export async function retryEngineConversion(): Promise<{ started: boolean }> {
	const before = databaseState
	if (before.ok || !("engine" in before) || before.engine.kind !== "failed") {
		return { started: false }
	}
	const failedBefore = before.engine

	const { beginEngineConversionRetry } = await import("$lib/server/db")
	if (!beginEngineConversionRetry()) return { started: false }

	const converting = activeEngineConversion()
	if (converting) databaseState = { ok: false, engine: converting }

	void finishEngineRetry(failedBefore)
	return { started: true }
}

/** The background half of Try again: what `runStartupTasks()` and `restartAfterRecovery()` do, for the new `dbReady`. */
async function finishEngineRetry(
	failedBefore: Extract<EngineBootState, { kind: "failed" }>
): Promise<void> {
	try {
		await dbReady
	} catch (error) {
		if (isEngineBootRefusal(error)) {
			databaseState = { ok: false, engine: error.state }
			console.error(describeEngineBootState(error.state))
		} else if (isDatabaseUnopenableError(error)) {
			databaseState = { ok: false, error }
			console.error(describeDatabaseUnopenable(error))
		} else {
			console.error("[db] The conversion stopped unexpectedly:", error)
			databaseState = {
				ok: false,
				engine: {
					...failedBefore,
					reason: "the conversion stopped unexpectedly"
				}
			}
		}
		return
	}

	databaseState = { ok: true }
	appReady = runStartupTasks()
	try {
		await appReady
		const { attachSocketServerAfterRecovery } = await import(
			"$lib/server/sockets/loadSockets.server"
		)
		await attachSocketServerAfterRecovery()
	} catch (error) {
		console.warn(
			"[db] The database was converted, but bringing the app up failed — restart Serene Pub:",
			error
		)
	}
}
