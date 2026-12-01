import { describe, expect, it } from "vitest"
import {
	compareVerification,
	type ExportManifest,
	type ProbeReport,
	type RestoreReport,
	type VerificationFacts
} from "./verify"

const SECRET_HASH = "deadbeefcafef00d0123456789abcdef"

function facts(): VerificationFacts {
	return {
		tables: {
			"public.a": { rows: 3, rowHash: SECRET_HASH },
			"public.b": { rows: 2, rowHash: "bbbb" }
		},
		sequences: { "public.a_id_seq": { lastValue: "3", isCalled: true } },
		ledger: { rows: 4, hash: "ledgerhash" },
		catalog: {
			indexes: { a_pkey: "i1" },
			columns: { "public.a.id": "c1" },
			constraints: { a_pkey: "k1" },
			enums: { "public.e": "e1" },
			views: { "public.v": "v1" },
			triggers: { t1: "tr1" },
			extensions: { plpgsql: "1" },
			functions: { "public.f()": "fn" },
			sequenceOwners: { "public.a_id_seq": "public.a.id" }
		}
	}
}

function trio() {
	const exported: ExportManifest = {
		format: 1,
		database: "postgres",
		serverVersion: "16.4",
		pageBytes: 4 * 1024 * 1024,
		ledgerMissing: false,
		tables: [
			{
				schema: "public",
				name: "a",
				columns: ["id"],
				file: "0.copy",
				rows: 3,
				bytes: 30,
				pages: [
					{ offset: 0, length: 20, rows: 2 },
					{ offset: 20, length: 10, rows: 1 }
				]
			},
			{
				schema: "public",
				name: "b",
				columns: ["id"],
				file: "1.copy",
				rows: 2,
				bytes: 10,
				pages: [{ offset: 0, length: 10, rows: 2 }]
			}
		],
		textBytes: 40,
		facts: facts()
	}
	const restored: RestoreReport = {
		statements: {
			pre: { total: 10, failed: 0 },
			post: { total: 5, failed: 0 }
		},
		errors: [],
		pagesLoaded: 3,
		pageMismatches: 0,
		database: "postgres",
		serverVersionNum: 180002,
		encoding: "UTF8",
		facts: facts(),
		closedCleanly: true
	}
	const probe: ProbeReport = {
		opened: true,
		tables: {
			a: { present: true, rows: 3 },
			missing: { present: false, rows: null }
		}
	}
	return { exported, restored, probe }
}

type Trio = ReturnType<typeof trio>

function run(mutate: (t: Trio) => void, nullProbe = false) {
	const t = trio()
	mutate(t)
	return compareVerification(
		t.exported,
		t.restored,
		nullProbe ? null : t.probe
	)
}

/** One flipped thing: not ok, a problem naming the check, no row value in any detail. */
function expectProblem(mutate: (t: Trio) => void, check: string) {
	const r = run(mutate)
	expect(r.ok).toBe(false)
	expect(r.problems.some((p) => p.check === check)).toBe(true)
	for (const p of r.problems) expect(p.detail).not.toContain(SECRET_HASH)
	return r
}

describe("compareVerification", () => {
	it("passes a matching trio", () => {
		const t = trio()
		expect(compareVerification(t.exported, t.restored, t.probe)).toEqual({
			ok: true,
			problems: []
		})
	})

	it("flags a restore error", () => {
		expectProblem((t) => {
			t.restored.errors.push({
				phase: "data",
				what: "a",
				message: "boom"
			})
		}, "restore errors")
	})

	it("flags a page mismatch", () => {
		expectProblem((t) => {
			t.restored.pageMismatches = 1
		}, "page row counts")
	})

	it("flags page rows that do not sum to the table rows", () => {
		expectProblem((t) => {
			t.exported.tables[0].pages[0].rows = 1
		}, "page rows sum")
	})

	it("flags a missing table", () => {
		expectProblem((t) => {
			delete t.restored.facts.tables["public.b"]
		}, "tables")
	})

	it("flags an extra table", () => {
		expectProblem((t) => {
			t.restored.facts.tables["public.c"] = { rows: 0, rowHash: "x" }
		}, "tables")
	})

	it("flags a row count", () => {
		expectProblem((t) => {
			t.restored.facts.tables["public.a"].rows = 4
		}, "table rows")
	})

	it("flags a row hash without printing it", () => {
		const r = expectProblem((t) => {
			t.restored.facts.tables["public.a"].rowHash = "other"
		}, "table row hash")
		expect(JSON.stringify(r.problems)).not.toContain("other")
	})

	it("flags a sequence value", () => {
		expectProblem((t) => {
			t.restored.facts.sequences["public.a_id_seq"].lastValue = "9"
		}, "sequence value")
	})

	it("flags a sequence is_called", () => {
		expectProblem((t) => {
			t.restored.facts.sequences["public.a_id_seq"].isCalled = false
		}, "sequence is_called")
	})

	it("flags a missing sequence", () => {
		expectProblem((t) => {
			delete t.restored.facts.sequences["public.a_id_seq"]
		}, "sequences")
	})

	it("flags a ledger hash", () => {
		expectProblem((t) => {
			t.restored.facts.ledger = { rows: 4, hash: "x" }
		}, "ledger hash")
	})

	it("flags a ledger present on one side only", () => {
		expectProblem((t) => {
			t.restored.facts.ledger = null
		}, "ledger")
		expectProblem((t) => {
			t.exported.facts.ledger = null
		}, "ledger")
	})

	it("accepts both ledgers null", () => {
		const r = run((t) => {
			t.exported.facts.ledger = null
			t.restored.facts.ledger = null
		})
		expect(r).toEqual({ ok: true, problems: [] })
	})

	const lists = [
		"indexes",
		"columns",
		"constraints",
		"enums",
		"views",
		"triggers",
		"extensions",
		"functions",
		"sequenceOwners"
	] as const
	for (const list of lists) {
		it(`flags catalog ${list}: missing, extra, changed`, () => {
			const key = Object.keys(trio().restored.facts.catalog[list])[0]
			const check = `catalog ${list}`
			const missing = expectProblem((t) => {
				delete t.restored.facts.catalog[list][key]
			}, check)
			expect(
				missing.problems.some((p) => p.detail.includes("missing"))
			).toBe(true)
			const extra = expectProblem((t) => {
				t.restored.facts.catalog[list]["zz_extra"] = "x"
			}, check)
			expect(
				extra.problems.some((p) => p.detail.includes("not exported"))
			).toBe(true)
			const changed = expectProblem((t) => {
				t.restored.facts.catalog[list][key] = "changed"
			}, check)
			expect(
				changed.problems.some((p) => p.detail.includes("differs"))
			).toBe(true)
		})
	}

	it("flags a database that is not postgres", () => {
		expectProblem((t) => {
			t.restored.database = "other"
		}, "database")
	})

	it("flags a major version that is not 18", () => {
		expectProblem((t) => {
			t.restored.serverVersionNum = 170005
		}, "server version")
	})

	it("flags a non-UTF8 encoding", () => {
		expectProblem((t) => {
			t.restored.encoding = "SQL_ASCII"
		}, "encoding")
	})

	it("flags a close that was not clean", () => {
		expectProblem((t) => {
			t.restored.closedCleanly = false
		}, "clean close")
	})

	it("flags a null probe", () => {
		const r = run(() => {}, true)
		expect(r.ok).toBe(false)
		expect(r.problems.some((p) => p.check === "probe")).toBe(true)
	})

	it("flags a probe that did not open", () => {
		expectProblem((t) => {
			t.probe.opened = false
		}, "probe")
	})

	it("flags a probe row count that differs from the restore", () => {
		expectProblem((t) => {
			t.probe.tables.a.rows = 99
		}, "probe rows")
	})

	it("accepts a probe table that is absent", () => {
		const r = run((t) => {
			t.probe.tables = { missing: { present: false, rows: null } }
		})
		expect(r).toEqual({ ok: true, problems: [] })
	})
})
