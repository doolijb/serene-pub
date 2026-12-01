/**
 * The start-up status page, the page for a start-up that stopped, and the two
 * facts they need from the environment.
 *
 * Served by `hooks.server.ts` to a local peer only (ruling 2 of 2026-09-09,
 * `db/recoveryAccess.ts`); everyone else gets the bare 503. Same shell as every
 * recovery page; no script, the `Refresh` header is the only refresh. Opens no
 * database: it reads the start-up progress record and the engine conversion's
 * state, both held in memory. Every interpolated value goes through
 * `escapeHtml`; the stopped page shows no error text.
 */
import fs from "node:fs"
import path from "node:path"
import {
	escapeHtml,
	renderRecoveryDocument
} from "$lib/server/db/unopenablePage"
import { renderEngineConvertingDetail } from "$lib/server/db/engineConversion/page"
import {
	recordedSuspectTables,
	type EngineConvertingState
} from "$lib/server/db/engineConversion/state"
import { readLauncherEnv } from "$lib/server/launcher/launcherEnv"
import { getAppDataDir } from "$lib/server/utils/appDataDir"
import { STARTUP_STEP_LABELS, startupStepLabel } from "./progress"
import type { StartupProgress, StartupStepRecord } from "./progress"

/**
 * ⏳ Transitional: whether requests wait through start-up instead of being
 * answered from the progress record. True on the Android shell: it counts its
 * 120 s limit by poll passes with no read timeout, so a hanging request stops
 * the count and it waits through any migration; a 503 every 500 ms would end in
 * "Server startup timed out." after two minutes, and its Restart ends Node
 * mid-migration (the PGlite WAL hazard). Expires when the Android lane teaches
 * the shell to read the status page.
 */
export function requestsWaitDuringStartup(
	env: NodeJS.ProcessEnv = process.env
): boolean {
	return env.SERENE_PUB_PLATFORM === "android"
}

/** Where the start-up log is: the launcher's `logs/server.log` when it started this process, else the terminal or service that did. */
export type StartupLogPlace =
	| { kind: "file"; path: string }
	| { kind: "terminal" }

/** The launcher writes the server's output to `<data folder>/logs/server.log` and sets `SERENE_PUB_LAUNCHER_VERSION`; without it the output goes where the process was started. */
export function startupLogPlace(
	env: NodeJS.ProcessEnv = process.env
): StartupLogPlace {
	if (readLauncherEnv(env).launcherVersion)
		return {
			kind: "file",
			path: path.join(getAppDataDir(), "logs", "server.log")
		}
	return { kind: "terminal" }
}

function runningFor(startedAt: string | null, now: Date): string {
	const started = startedAt ? Date.parse(startedAt) : NaN
	if (Number.isNaN(started)) return "Running"
	const total = Math.max(0, Math.floor((now.getTime() - started) / 1000))
	if (total < 60) return `Running for ${total} s`
	if (total < 3600)
		return `Running for ${Math.floor(total / 60)} min ${total % 60} s`
	return `Running for ${Math.floor(total / 3600)} h ${Math.floor((total % 3600) / 60)} min`
}

function stateWords(step: StartupStepRecord, now: Date): string {
	switch (step.state) {
		case "done":
			return "Done"
		case "running":
			return runningFor(step.startedAt, now)
		case "pending":
			return "Waiting"
		case "skipped":
			return "Not started"
		case "failed":
			return "Stopped"
	}
}

function stepWords(
	step: StartupStepRecord,
	progress: StartupProgress | null
): string {
	if (step.key === "finish" && step.progress)
		return `${STARTUP_STEP_LABELS.finish} (${step.progress.done} of ${step.progress.total})`
	return startupStepLabel(step.key, progress)
}

/** The tables the table check named, from `meta.json` in the data folder (`<app data>/data`, the folder `db/drizzle.config.ts` opens outside CI; under `CI=true` it opens another folder and this reads nothing). Never throws; [] when there is nothing to read. */
function readSuspectTables(): string[] {
	try {
		const meta: unknown = JSON.parse(
			fs.readFileSync(
				path.join(getAppDataDir(), "data", "meta.json"),
				"utf8"
			)
		)
		const record =
			meta && typeof meta === "object"
				? (meta as { engineConversion?: unknown }).engineConversion
				: null
		return recordedSuspectTables(
			record && typeof record === "object"
				? (record as Parameters<typeof recordedSuspectTables>[0])
				: null
		)
	} catch {
		return []
	}
}

/** Under a finished `engine` step: the tables the table check named, and what to keep. */
function renderTableCheckWarning(tables: string[]): string {
	if (tables.length === 0) return ""
	const code = tables.map((t) => `<code>${escapeHtml(t)}</code>`)
	const names =
		code.length === 1
			? code[0]
			: `${code.slice(0, -1).join(", ")} and ${code[code.length - 1]}`
	const found =
		code.length === 1
			? `The check after the move found that the index of ${names} lists rows that the table's file no longer holds, so some of its rows may be missing.`
			: `The check after the move found that the indexes of ${names} list rows that the tables' files no longer hold, so some of their rows may be missing.`
	return `\n<p class="muted">${found} Everything that could be read was converted. The original and the old-format backup are kept: do not delete them until this has been looked at. Admin › History has the details.</p>`
}

function stepList(
	progress: StartupProgress | null,
	now: Date,
	engine: EngineConvertingState | null
): string {
	const steps = progress?.steps ?? []
	if (steps.length === 0) return ""
	const items = steps.map((step) => {
		const detail =
			step.key === "engine" && step.state === "running" && engine
				? `\n${renderEngineConvertingDetail(engine)}`
				: step.key === "engine" && step.state === "done"
					? renderTableCheckWarning(readSuspectTables())
					: ""
		return `<li><strong>${escapeHtml(stepWords(step, progress))}</strong> <span class="state">— ${escapeHtml(stateWords(step, now))}</span>${detail}</li>`
	})
	return `<ul class="startup-steps">\n${items.join("\n")}\n</ul>\n\n`
}

/** What a local peer gets while start-up runs: the start-up steps with their states, and the conversion's detail under a running `engine` step. Status 503, `Refresh: 5`. */
export function renderStartupStatusPage({
	progress,
	engine,
	now
}: {
	progress: StartupProgress | null
	engine: EngineConvertingState | null
	now: Date
}): Response {
	const response = renderRecoveryDocument({
		title: "Serene Pub — starting",
		body: `<h1>Serene Pub is starting.</h1>

${stepList(progress, now, engine)}<p class="muted">This page refreshes by itself.</p>`
	})
	response.headers.set("Refresh", "5")
	return response
}

/** What a local peer gets once a start-up stopped: the step that did not finish, the steps, where the log is. Status 503, no `Refresh`: nothing retries by itself. */
export function renderStartupStoppedPage({
	progress,
	logPlace
}: {
	progress: StartupProgress | null
	logPlace: StartupLogPlace
}): Response {
	const steps = progress?.steps ?? []
	const failed = steps.find((step) => step.state === "failed")
	const failedLine = failed
		? `<p><strong>${escapeHtml(startupStepLabel(failed.key, progress))}</strong> did not finish.</p>\n\n`
		: ""
	const logLine =
		logPlace.kind === "file"
			? `<p>The start-up log says why: <code>${escapeHtml(logPlace.path)}</code>. <strong>View Logs</strong> in the tray menu opens its folder.</p>`
			: "<p>The start-up log says why: it is the output of the terminal or service that started Serene Pub.</p>"
	return renderRecoveryDocument({
		title: "Serene Pub — start-up stopped",
		body: `<h1>Serene Pub could not finish starting.</h1>

${failedLine}${stepList(progress, new Date(), null)}<p>Serene Pub does not try again by itself.</p>

${logLine}`
	})
}
