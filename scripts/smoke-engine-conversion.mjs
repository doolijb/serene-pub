#!/usr/bin/env node
// scripts/smoke-engine-conversion.mjs — does a built bundle convert a 0.5 database on its first start?
//
//   node scripts/smoke-engine-conversion.mjs <payload-dir> [--timeout-minutes <n>]
//
// <payload-dir> is the bundle's app payload (scripts/dist-layout.js appDir):
// the directory holding build/, node_modules/ and drizzle/. The script lays
// the small Postgres 16 fixture (src/lib/server/db/fixtures/0.5.3/tiny: the
// database folder, the users' files, meta.json) in a temp data folder, starts
// THAT payload's `build/index.js` with this process's Node (so CI runs it with
// the bundle's own Node, like scripts/onnx-smoke.mjs), waits for the control
// route to answer `ready`, then checks what the first start has to leave:
//   - meta.json `engineConversion` is `done`, with no failure;
//   - the database folder's PG_VERSION reads 18;
//   - the kept original (`serene-pub.db.pg16-<id>`) and the old-format archive
//     (`backups/<archive>`) exist.
// It stops the server through `POST /api/launcher/shutdown`, removes the temp
// folder, and checks the payload's file list is what it was before the start.
//
// The fixture is read from the checkout, not from the bundle: run this from the
// repository root of the job that built the bundle. It extracts the fixture's
// .tgz files in plain JavaScript (no `tar` binary: GNU tar reads `C:` as a
// remote host). It needs no network. Exit codes: 0 ran, 1 failed (one plain
// sentence on stderr), 2 usage.
//
// Intended CI step (release.yml, after "Smoke-test local ONNX in the bundle"):
//   "$PAYLOAD/node" scripts/smoke-engine-conversion.mjs "$PAYLOAD"

import { spawn } from "node:child_process"
import fs from "node:fs"
import http from "node:http"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import zlib from "node:zlib"

const here = path.dirname(fileURLToPath(import.meta.url))
const FIXTURE_DIR = path.resolve(here, "../src/lib/server/db/fixtures/0.5.3/tiny")
const USAGE = "Usage: node scripts/smoke-engine-conversion.mjs <payload-dir> [--timeout-minutes <n>]"

class SmokeFailure extends Error {}
const fail = (sentence) => {
	throw new SmokeFailure(sentence)
}

// ── tar, in plain JavaScript ─────────────────────────────────────────────

/** A NUL-terminated string out of a tar header field. */
const field = (buf, start, length) => {
	const slice = buf.subarray(start, start + length)
	const end = slice.indexOf(0)
	return slice.subarray(0, end === -1 ? length : end).toString("utf8")
}

/** `key=value` records of a pax extended header. */
function paxRecords(body) {
	const out = {}
	let at = 0
	while (at < body.length) {
		const space = body.indexOf(0x20, at)
		if (space === -1) break
		const size = Number.parseInt(body.subarray(at, space).toString("utf8"), 10)
		if (!Number.isFinite(size) || size <= 0) break
		const record = body.subarray(space + 1, at + size - 1).toString("utf8")
		const eq = record.indexOf("=")
		if (eq !== -1) out[record.slice(0, eq)] = record.slice(eq + 1)
		at += size
	}
	return out
}

/**
 * Extracts a gzipped tar into `into`: regular files and directories only (the
 * fixture holds nothing else). Leading slashes are dropped, as `tar` does, and
 * a name that climbs out of `into` is refused.
 */
export function extractTgz(tgzPath, into) {
	const data = zlib.gunzipSync(fs.readFileSync(tgzPath))
	const root = path.resolve(into)
	let written = 0
	let pendingName = null
	let at = 0
	while (at + 512 <= data.length) {
		const header = data.subarray(at, at + 512)
		if (header.every((b) => b === 0)) break
		let name = field(header, 0, 100)
		const prefix = field(header, 345, 155)
		if (prefix && field(header, 257, 5) === "ustar") name = `${prefix}/${name}`
		const size = Number.parseInt(field(header, 124, 12).trim() || "0", 8)
		const type = String.fromCharCode(header[156] || 0x30)
		const body = data.subarray(at + 512, at + 512 + size)
		at += 512 + Math.ceil(size / 512) * 512
		if (type === "L") {
			pendingName = field(body, 0, body.length)
			continue
		}
		if (type === "x") {
			if (paxRecords(body).path) pendingName = paxRecords(body).path
			continue
		}
		if (type === "g") continue
		if (pendingName !== null) {
			name = pendingName
			pendingName = null
		}
		const relative = name.replace(/^[/\\]+/, "")
		if (!relative) continue
		const target = path.resolve(root, relative)
		if (target !== root && !target.startsWith(root + path.sep)) {
			fail(`The fixture holds a path that leaves the data folder: ${name}.`)
		}
		if (type === "5") {
			fs.mkdirSync(target, { recursive: true })
		} else if (type === "0" || type === "\0") {
			fs.mkdirSync(path.dirname(target), { recursive: true })
			fs.writeFileSync(target, body)
			written++
		} else {
			fail(`The fixture holds an entry of type '${type}' (${name}) that the smoke test does not extract.`)
		}
	}
	return written
}

// ── the payload's file list ──────────────────────────────────────────────

/** Every path under `dir` (relative, sorted), directories included. Reads names only. */
export function listTree(dir) {
	const out = []
	;(function walk(d) {
		for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
			const p = path.join(d, entry.name)
			out.push(path.relative(dir, p))
			if (entry.isDirectory()) walk(p)
		}
	})(dir)
	return out.sort()
}

// ── the server ───────────────────────────────────────────────────────────

function freePort() {
	return new Promise((resolve, reject) => {
		const s = net.createServer()
		s.once("error", reject)
		s.listen(0, "127.0.0.1", () => {
			const { port } = s.address()
			s.close(() => resolve(port))
		})
	})
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** One request to the control routes: loopback, `Host` 127.0.0.1, no `Origin`, the run's bearer token. */
function control(method, route, runtime) {
	return new Promise((resolve) => {
		const req = http.request(
			{
				host: "127.0.0.1",
				port: runtime.port,
				path: `/api/launcher/${route}`,
				method,
				headers: { Authorization: `Bearer ${runtime.token}` },
				timeout: 10_000
			},
			(res) => {
				const chunks = []
				res.on("data", (c) => chunks.push(c))
				res.on("end", () => {
					let body = null
					try {
						body = JSON.parse(Buffer.concat(chunks).toString("utf8"))
					} catch {
						// A non-JSON answer is reported as no answer.
					}
					resolve({ status: res.statusCode, body })
				})
			}
		)
		req.on("error", () => resolve(null))
		req.on("timeout", () => req.destroy())
		req.end()
	})
}

const readJson = (p) => {
	try {
		return JSON.parse(fs.readFileSync(p, "utf8"))
	} catch {
		return null
	}
}

function parseArgs(argv) {
	let timeoutMinutes = 10
	const positional = []
	for (let i = 0; i < argv.length; i++) {
		if (argv[i] === "--timeout-minutes") {
			timeoutMinutes = Number(argv[++i])
			if (!(timeoutMinutes > 0)) return null
		} else if (argv[i].startsWith("--")) return null
		else positional.push(argv[i])
	}
	if (positional.length !== 1) return null
	return { payload: path.resolve(positional[0]), timeoutMs: timeoutMinutes * 60_000 }
}

async function run(opts) {
	const { payload } = opts
	for (const need of ["build/index.js", "node_modules", "drizzle"]) {
		if (!fs.existsSync(path.join(payload, need))) fail(`The payload ${payload} has no ${need}.`)
	}
	for (const need of ["serene-pub.db.tgz", "users.tgz", "meta.json"]) {
		if (!fs.existsSync(path.join(FIXTURE_DIR, need))) {
			fail(`The fixture file ${need} is missing from ${FIXTURE_DIR}; run this from a checkout of the repository.`)
		}
	}
	const before = listTree(payload)

	const root = fs.mkdtempSync(path.join(os.tmpdir(), "serene-pub-smoke-"))
	let server = null
	let exited = null
	let tail = ""
	try {
		// The layout a 0.5 install leaves: <root>/data/{serene-pub.db/, meta.json, users/}.
		const dataDir = path.join(root, "data")
		const dbPath = path.join(dataDir, "serene-pub.db")
		fs.mkdirSync(dbPath, { recursive: true })
		extractTgz(path.join(FIXTURE_DIR, "serene-pub.db.tgz"), dbPath)
		extractTgz(path.join(FIXTURE_DIR, "users.tgz"), dataDir)
		fs.copyFileSync(path.join(FIXTURE_DIR, "meta.json"), path.join(dataDir, "meta.json"))
		const fixtureVersion = fs.readFileSync(path.join(dbPath, "PG_VERSION"), "utf8").trim()
		if (fixtureVersion !== "16") fail(`The fixture database is Postgres ${fixtureVersion}, not 16.`)

		// `CI=true` makes the server open ~/SerenePubData and ignore the data
		// folder below, so it is removed from the child's environment.
		const env = { ...process.env }
		delete env.CI
		Object.assign(env, {
			SERENE_PUB_DATA_DIR: root,
			AUTO_OPEN_CLIENT: "0",
			HOST: "127.0.0.1",
			PORT: String(await freePort())
		})
		server = spawn(process.execPath, ["build/index.js"], {
			cwd: payload,
			env,
			stdio: ["ignore", "pipe", "pipe"]
		})
		const keep = (chunk) => {
			tail = (tail + chunk.toString("utf8")).slice(-4000)
		}
		server.stdout.on("data", keep)
		server.stderr.on("data", keep)
		const exit = new Promise((resolve) =>
			server.once("exit", (code, signal) => {
				exited = { code, signal }
				resolve()
			})
		)

		// Wait for ready. The runtime file appears once the server listens; the
		// conversion then runs behind `starting`.
		const runtimePath = path.join(root, "runtime.json")
		const deadline = Date.now() + opts.timeoutMs
		let state = "no answer"
		for (;;) {
			if (exited) {
				const last = tail.trim().split("\n").pop()
				fail(`The server exited (${exited.signal ?? `code ${exited.code}`}) before it was ready; its last line was: ${last}`)
			}
			if (Date.now() > deadline) {
				fail(`The server was not ready after ${Math.round(opts.timeoutMs / 60_000)} minutes (last health state: ${state}).`)
			}
			const runtime = readJson(runtimePath)
			if (runtime?.token && runtime?.port) {
				const answer = await control("GET", "health", runtime)
				if (answer?.status === 200 && answer.body) {
					state = answer.body.state
					if (state === "ready") {
						if ((answer.body.failedTasks ?? []).length) {
							fail(`The server reported ready with failed start-up tasks: ${answer.body.failedTasks.join(", ")}.`)
						}
						break
					}
					if (state === "failed" || state === "recovery") {
						fail(`The server's health state is ${state}, not ready.`)
					}
				}
			}
			await sleep(1000)
		}

		// Stop it: the control route, then a wait for the exit. SIGTERM is the
		// Unix fallback; a Windows process is never force-ended.
		const runtime = readJson(runtimePath)
		const reply = runtime ? await control("POST", "shutdown", runtime) : null
		const stopped = Promise.race([exit, sleep(120_000).then(() => "late")])
		if (!reply || reply.status >= 300) {
			if (process.platform === "win32") fail("The shutdown route did not answer and a Windows server is not force-ended.")
			server.kill("SIGTERM")
		}
		if ((await stopped) === "late") {
			if (process.platform === "win32") fail("The server did not exit within two minutes of the shutdown request.")
			server.kill("SIGTERM")
			if ((await Promise.race([exit, sleep(60_000).then(() => "late")])) === "late") {
				fail("The server did not exit after the shutdown request and SIGTERM.")
			}
		}

		// What the first start has to have left.
		const record = readJson(path.join(dataDir, "meta.json"))?.engineConversion
		if (!record) fail("meta.json holds no engine conversion record after the first start.")
		if (record.failure) fail(`The engine conversion failed at stage '${record.stage}': ${JSON.stringify(record.failure)}.`)
		if (record.stage !== "done") fail(`The engine conversion record is at stage '${record.stage}', not done.`)
		const version = fs.readFileSync(path.join(dbPath, "PG_VERSION"), "utf8").trim()
		if (version !== "18") fail(`The database folder reads Postgres ${version} after the first start, not 18.`)
		if (!record.keptAs || !fs.existsSync(path.join(dataDir, record.keptAs))) {
			fail("The kept original database folder is missing after the first start.")
		}
		if (!record.archive || !fs.existsSync(path.join(dataDir, "backups", record.archive))) {
			fail("The old-format archive is missing from backups after the first start.")
		}
	} finally {
		if (server && !exited) {
			// Reached only on a failure path; the server is asked to stop, never forced.
			if (process.platform !== "win32") server.kill("SIGTERM")
			await Promise.race([new Promise((r) => server.once("exit", r)), sleep(60_000)])
		}
		if (exited || !server) fs.rmSync(root, { recursive: true, force: true })
		else console.error(`smoke-engine-conversion: the server is still running; its temp folder ${root} was left in place.`)
	}

	const after = listTree(payload)
	const added = after.filter((p) => !before.includes(p))
	const removed = before.filter((p) => !after.includes(p))
	if (added.length || removed.length) {
		fail(
			`The start changed the payload's file list (${added.length} added, ${removed.length} removed; first: ${(added[0] ?? removed[0]).replaceAll("\\", "/")}).`
		)
	}
}

async function main() {
	const opts = parseArgs(process.argv.slice(2))
	if (!opts) {
		console.error(USAGE)
		return 2
	}
	const started = Date.now()
	try {
		await run(opts)
	} catch (err) {
		console.error(`smoke-engine-conversion: ${err instanceof SmokeFailure ? err.message : `Unexpected failure: ${err?.message ?? err}`}`)
		return 1
	}
	console.log(`smoke-engine-conversion: the first start converted the 0.5 database to Postgres 18 in ${Math.round((Date.now() - started) / 1000)} s and stopped cleanly.`)
	return 0
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
	process.exitCode = await main()
}
