/**
 * The pages and console text for a data folder the boot will not open because
 * of its database engine, and for the conversion that runs while it waits.
 *
 * Same shell as every other recovery page (`renderRecoveryDocument`); no
 * script. The one form is the failed page's "Try again". Every interpolated
 * value goes through `escapeHtml`.
 */
import { escapeHtml, renderRecoveryDocument } from "../unopenablePage"
import { DEV_ENGINE_CONVERSION_ENV } from "./state"
import type { EngineBootState, EngineConvertingState } from "./state"

/** The troubleshooting anchor the pages and the console name. */
export const ENGINE_TROUBLESHOOTING_DOC =
	"docs/troubleshooting.md#the-database-engine-doesnt-match"

/** 🚧★ Where the failed page's "Try again" form posts; only a local peer reaches it. */
export const ENGINE_TRY_AGAIN_PATH = "/recovery/engine-conversion"

const SWITCH_TEXT = `${DEV_ENGINE_CONVERSION_ENV}=1`
const SWITCH_HTML = `<code>${escapeHtml(SWITCH_TEXT)}</code>`

interface Copy {
	title: string
	headline: string
	calm: string
	/** The facts paragraph contents: HTML, already escaped. */
	facts: string
	/** Plain text of `facts`. */
	factsText: string
	/** Labelled places, label without its colon; values are raw. */
	places: [string, string][]
	/** The "What to do next" paragraphs, as HTML and as plain text; empty when the page has none. */
	next: { html: string; text: string }[]
	devLine: boolean
	/** The failed page's "Try again" form. */
	tryAgain: boolean
}

const DATA_DIR_LINE = {
	html: "Or point it at another data folder, such as a copy of this one, with <code>SERENE_PUB_DATA_DIR</code>.",
	text: "Or point it at another data folder, such as a copy of this one, with SERENE_PUB_DATA_DIR."
}

const TRY_AGAIN_LINE =
	"Try again starts the conversion again. Your database stays exactly as it is until a conversion has finished and been checked."

const LOW_MEMORY_LINE =
	"This machine has little memory for this; it may take long or stop. Nothing is changed if it stops."

const SLOW_DISK_LINE =
	"This can take a long time on a hard drive. Restarting starts the conversion over."

const STAGE_WORDS: Record<string, [number, string]> = {
	preflight: [1, "checking there is room to work"],
	copy: [2, "copying the database to work on"],
	export: [3, "copying your data out"],
	schema: [4, "writing down how the database is laid out"],
	restore: [5, "loading your data into the new engine"],
	verify: [6, "checking the copy against the original"],
	seal: [7, "saving the converted copy to disk"],
	archive: [8, "writing a backup in the old format"]
}

/** The conversion's stage in words ("Step N of 8: …." or "Finishing: …."): the converting detail's line and the launcher health's `detail`. */
export function engineConversionStageText(
	state: EngineConvertingState
): string {
	if (state.stage === "swap")
		return "Finishing: putting the converted database in place."
	const [n, words] = STAGE_WORDS[state.stage] ?? [0, state.stage]
	return `Step ${n} of 8: ${words}.`
}

/** The share of the current stage that is done, 0–100, or null when the stage reports none. */
export function engineConversionPercent(
	state: EngineConvertingState
): number | null {
	const p = state.progress
	if (!p || !(p.total > 0)) return null
	return Math.max(0, Math.min(100, Math.floor((p.done / p.total) * 100)))
}

/** The progress inside the current stage in words, or null when the stage reports none. Shown under the stage line and appended to the launcher health's `detail`. */
export function engineConversionProgressText(
	state: EngineConvertingState
): string | null {
	const p = state.progress
	const percent = engineConversionPercent(state)
	if (!p || percent === null) return null
	return p.phase === "data"
		? `Loading your data: ${percent}%.`
		: `Building indexes: ${p.done} of ${p.total}.`
}

/** A reason is a clause or a whole sentence; the page ends the sentence itself. */
const withoutFullStop = (reason: string): string => reason.replace(/\.+\s*$/, "")

function copyFor(state: EngineBootState): Copy {
	const base = {
		places: [
			["Data folder", state.dataDir],
			["Database", state.dbPath]
		] as [string, string][],
		devLine: false,
		tryAgain: false
	}

	if (state.kind === "converting") {
		const inside = engineConversionProgressText(state)
		const step =
			engineConversionStageText(state) + (inside ? ` ${inside}` : "")
		return {
			...base,
			title: "Serene Pub — moving to a newer database engine",
			headline:
				"Serene Pub is moving your pub to a newer database engine.",
			calm: "Your current database is not being changed; a copy is being converted.",
			facts:
				escapeHtml(step) +
				(state.lowMemory
					? `</p>\n<p>${escapeHtml(LOW_MEMORY_LINE)}`
					: ""),
			factsText: state.lowMemory ? `${step} ${LOW_MEMORY_LINE}` : step,
			places: [
				...base.places,
				["Original, kept afterwards as", state.keptAs],
				["Backup in the old format", state.archive]
			],
			next: []
		}
	}

	if (state.kind === "failed") {
		return {
			...base,
			title: "Serene Pub — the database conversion stopped",
			headline: "The database engine conversion stopped.",
			calm: "Nothing was changed; your database is exactly as it was.",
			facts: `The conversion stopped at the <strong>${escapeHtml(state.stage)}</strong> step: ${escapeHtml(withoutFullStop(state.reason))}.</p>\n<p>Serene Pub does not try again by itself.`,
			factsText: `The conversion stopped at the ${state.stage} step: ${withoutFullStop(state.reason)}. Serene Pub does not try again by itself.`,
			next: [{ html: escapeHtml(TRY_AGAIN_LINE), text: TRY_AGAIN_LINE }],
			tryAgain: true
		}
	}

	const cause = state.cause
	const action =
		cause.what === "engine"
			? "convert it"
			: cause.stage === "swap"
				? "finish it"
				: "deal with it"
	const next = [
		{
			html: `To let this development server ${action}, stop the server and start it again with ${SWITCH_HTML} set.`,
			text: `To let this development server ${action}, stop the server and start it again with ${SWITCH_TEXT} set.`
		},
		DATA_DIR_LINE
	]
	if (cause.what === "engine") {
		return {
			...base,
			title: "Serene Pub — this data folder needs converting",
			headline:
				"This data folder was made by a different database engine.",
			calm: "Nothing has been changed. A development server never converts a data folder by itself, so this one has not been opened, locked or written to.",
			facts: `The database here reports Postgres ${escapeHtml(cause.found)}; this build runs Postgres ${cause.running}.`,
			factsText: `The database here reports Postgres ${cause.found}; this build runs Postgres ${cause.running}.`,
			next,
			devLine: true
		}
	}
	return {
		...base,
		title: "Serene Pub — a database conversion did not finish",
		headline:
			"A database engine conversion in this data folder did not finish.",
		calm: "Nothing has been changed. A development server never resumes a conversion by itself, so this folder has not been opened, locked or written to.",
		facts: `It stopped at the <strong>${escapeHtml(cause.stage)}</strong> step.`,
		factsText: `It stopped at the ${cause.stage} step.`,
		next,
		devLine: true
	}
}

/**
 * The conversion's part of the start-up status page: an HTML fragment (the
 * calm line, the stage line, the low-memory line, where things are, the
 * troubleshooting pointer) that sits inside the `engine` start-up step's list
 * item. The converting state has no page of its own: `startup/statusPage.ts`
 * is the one page for it. Every interpolated value goes through `escapeHtml`.
 */
export function renderEngineConvertingDetail(
	state: EngineConvertingState
): string {
	const places: [string, string][] = [
		["Data folder", state.dataDir],
		["Database", state.dbPath],
		["Original, kept afterwards as", state.keptAs],
		["Backup in the old format", state.archive]
	]
	const placesHtml = places
		.map(
			([label, value]) =>
				`<dt>${escapeHtml(label)}</dt><dd><code>${escapeHtml(value)}</code></dd>`
		)
		.join("")
	const lowMemory = state.lowMemory
		? `<p>${escapeHtml(LOW_MEMORY_LINE)}</p>\n`
		: ""
	const progressText = engineConversionProgressText(state)
	const percent = engineConversionPercent(state)
	const progress =
		progressText !== null && percent !== null
			? `<p><progress max="100" value="${percent}" aria-label="${escapeHtml(progressText)}"></progress> ${escapeHtml(progressText)}</p>\n`
			: ""
	return `<p class="calm"><strong>${escapeHtml("Your current database is not being changed; a copy is being converted.")}</strong></p>
<p>${escapeHtml(engineConversionStageText(state))}</p>
${progress}<p>${escapeHtml(SLOW_DISK_LINE)}</p>
${lowMemory}<h3>Where things are</h3>
<dl>${placesHtml}</dl>
<p class="muted">More in <code>${escapeHtml(ENGINE_TROUBLESHOOTING_DOC)}</code>.</p>`
}

/** The page a LOCAL peer gets for the latched and failed states (the caller sends everyone else `renderUnavailablePage()`). Built with `renderRecoveryDocument` (status 503) and `escapeHtml` on every interpolated value. A converting state has no page here: it is the `engine` start-up step of the status page. */
export function renderEngineBootPage(
	state: Exclude<EngineBootState, EngineConvertingState>
): Response {
	const copy = copyFor(state)
	const calmHtml =
		state.kind === "latched"
			? `<strong>Nothing has been changed.</strong>${escapeHtml(copy.calm.slice("Nothing has been changed.".length))}`
			: `<strong>${escapeHtml(copy.calm)}</strong>`

	const form = copy.tryAgain
		? `<form method="post" action="${escapeHtml(ENGINE_TRY_AGAIN_PATH)}"><button class="primary" type="submit">Try again</button></form>\n`
		: ""
	const next =
		copy.next.length > 0
			? `<h2>What to do next</h2>\n${copy.next.map((line) => `<p>${line.html}</p>`).join("\n")}\n${form}`
			: ""
	const devLine = copy.devLine
		? `<p class="muted">This page appears only on a development server.</p>\n`
		: ""
	const places = copy.places
		.map(
			([label, value]) =>
				`<dt>${escapeHtml(label)}</dt><dd><code>${escapeHtml(value)}</code></dd>`
		)
		.join("")

	return renderRecoveryDocument({
		title: copy.title,
		body: `<h1>${escapeHtml(copy.headline)}</h1>

<p class="calm">${calmHtml}</p>

<p>${copy.facts}</p>

<h2>Where things are</h2>
<dl>${places}</dl>

${next}${devLine}<p class="muted">More in <code>${escapeHtml(ENGINE_TROUBLESHOOTING_DOC)}</code>.</p>`
	})
}

/** The console text the boot logs once, in the shape of `describeDatabaseUnopenable` (lines prefixed "[db] " then indented with 5 spaces). Same sentences as the page, plain text. */
export function describeEngineBootState(state: EngineBootState): string {
	const copy = copyFor(state)
	const labels = [...copy.places.map(([label]) => `${label}:`), "More:"]
	const width = Math.max(19, ...labels.map((label) => label.length + 1))
	const lines = [
		`[db] ${copy.headline}`,
		"",
		`     ${copy.calm}`,
		"",
		`     ${copy.factsText}`,
		...copy.places.map(
			([label, value]) => `     ${`${label}:`.padEnd(width)}${value}`
		),
		""
	]
	for (const line of copy.next) lines.push(`     ${line.text}`)
	if (copy.next.length > 0) lines.push("")
	lines.push(`     ${"More:".padEnd(width)}${ENGINE_TROUBLESHOOTING_DOC}`)
	return lines.join("\n")
}
