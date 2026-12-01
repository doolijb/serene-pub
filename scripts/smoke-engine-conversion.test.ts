/**
 * The smoke test's own parts that need no server: the fixture's tar files are
 * extracted in plain JavaScript (no `tar` binary), to the same files `tar`
 * extracts, and nothing escapes the target folder. The full run is
 * `node scripts/smoke-engine-conversion.mjs <payload>` against a built bundle.
 */
import { afterEach, describe, expect, test } from "vitest"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gzipSync } from "node:zlib"
// @ts-expect-error a plain .mjs script with no declarations
import { extractTgz, listTree } from "./smoke-engine-conversion.mjs"

const FIXTURE = "src/lib/server/db/fixtures/0.5.3/tiny"
const dirs: string[] = []
const scratch = () => {
	const d = mkdtempSync(join(tmpdir(), "sp-smoke16-"))
	dirs.push(d)
	return d
}
afterEach(() => {
	for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true })
})

/** One ustar entry: a 512-byte header (name, mode, size, type, checksum) and the padded body. */
function tarEntry(name: string, body: string, type = "0"): Buffer {
	const header = Buffer.alloc(512)
	header.write(name, 0, "utf8")
	header.write("0000644\0", 100)
	header.write("0000000\0", 108)
	header.write("0000000\0", 116)
	header.write(Buffer.byteLength(body).toString(8).padStart(11, "0") + "\0", 124)
	header.write("00000000000\0", 136)
	header.write("        ", 148)
	header.write(type, 156)
	header.write("ustar\0" + "00", 257)
	const sum = [...header].reduce((a, b) => a + b, 0)
	header.write(sum.toString(8).padStart(6, "0") + "\0 ", 148)
	const data = Buffer.from(body)
	return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512)])
}

describe("extractTgz", () => {
	test("the database fixture comes out as tar extracts it, with PG_VERSION 16", () => {
		const mine = scratch()
		const theirs = scratch()
		const written = extractTgz(join(FIXTURE, "serene-pub.db.tgz"), mine)
		execFileSync("tar", ["xzf", join(FIXTURE, "serene-pub.db.tgz"), "-C", theirs, "--warning=no-all"], { stdio: "ignore" })
		expect(readFileSync(join(mine, "PG_VERSION"), "utf8").trim()).toBe("16")
		expect(listTree(mine)).toEqual(listTree(theirs))
		expect(written).toBe(1228)
		expect(readFileSync(join(mine, "base/1/112"))).toEqual(readFileSync(join(theirs, "base/1/112")))
	})

	test("the users' files come out under users/", () => {
		const mine = scratch()
		extractTgz(join(FIXTURE, "users.tgz"), mine)
		expect(existsSync(join(mine, "users/1/characters/1/avatar-bf87.png"))).toBe(true)
	})

	test("a leading slash is dropped and a name that climbs out of the folder is refused", () => {
		const root = scratch()
		const into = join(root, "into")
		mkdirSync(into)
		writeFileSync(join(root, "ok.tgz"), gzipSync(Buffer.concat([tarEntry("/a.txt", "hi"), Buffer.alloc(1024)])))
		extractTgz(join(root, "ok.tgz"), into)
		expect(readFileSync(join(into, "a.txt"), "utf8")).toBe("hi")
		writeFileSync(join(root, "bad.tgz"), gzipSync(Buffer.concat([tarEntry("../escape.txt", "x"), Buffer.alloc(1024)])))
		expect(() => extractTgz(join(root, "bad.tgz"), into)).toThrow(/leaves the data folder/)
		expect(existsSync(join(root, "escape.txt"))).toBe(false)
	})
})
