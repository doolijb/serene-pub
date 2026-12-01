import { describe, expect, it } from "vitest"
import { dumpStatements, rewriteDumpHeader, splitSql } from "./splitSql"

describe("splitSql", () => {
	it("splits on semicolons outside quotes", () => {
		expect(splitSql("select 1; select 'a;b'; select 2;")).toEqual([
			"select 1;",
			"select 'a;b';",
			"select 2;"
		])
	})

	it("handles doubled quotes", () => {
		expect(splitSql("select 'it''s; fine'; select 2;")).toEqual([
			"select 'it''s; fine';",
			"select 2;"
		])
	})

	it("honours backslash escapes in E'' strings", () => {
		expect(splitSql("select E'a\\'b;c'; select 2;")).toEqual([
			"select E'a\\'b;c';",
			"select 2;"
		])
	})

	it("honours backslash escapes only while standard_conforming_strings is off", () => {
		const off = splitSql(
			"SET standard_conforming_strings = off;\nselect 'a\\'b;c'; select 2;"
		)
		expect(off).toEqual([
			"SET standard_conforming_strings = off;",
			"select 'a\\'b;c';",
			"select 2;"
		])
		const on = splitSql(
			"SET standard_conforming_strings = off;\nSET standard_conforming_strings = on;\nselect 'a\\'; select 2;"
		)
		expect(on).toEqual([
			"SET standard_conforming_strings = off;",
			"SET standard_conforming_strings = on;",
			"select 'a\\';",
			"select 2;"
		])
		// Default is on: a single backslash does not escape.
		expect(splitSql("select 'a\\'; select 2;")).toEqual([
			"select 'a\\';",
			"select 2;"
		])
	})

	it("keeps semicolons inside quoted identifiers", () => {
		expect(
			splitSql('create table "semi;colon" (a int); select 1;')
		).toEqual(['create table "semi;colon" (a int);', "select 1;"])
	})

	it("keeps dollar-quoted bodies whole and does not mistake $1 for a tag", () => {
		const fn =
			"create function f() returns int as $$ select 1; select 2; $$ language sql;"
		const tagged =
			"create function g() returns int as $body$ select 1; $x$ ; $body$ language sql;"
		const params = "select $1; select $2;"
		expect(splitSql(`${fn} ${tagged} ${params}`)).toEqual([
			fn,
			tagged,
			"select $1;",
			"select $2;"
		])
	})

	it("skips line and nested block comments", () => {
		const text = "select 1 -- a; b\n; /* x; /* y; */ z; */ select 2;"
		expect(splitSql(text)).toEqual([
			"select 1 -- a; b\n;",
			"/* x; /* y; */ z; */ select 2;"
		])
	})

	it("drops comment-only chunks", () => {
		expect(
			splitSql("-- header\n-- more;\nselect 1;\n-- trailing\n")
		).toEqual(["-- header\n-- more;\nselect 1;"])
	})

	it("keeps a trailing statement without a semicolon", () => {
		expect(splitSql("select 1; select 2")).toEqual([
			"select 1;",
			"select 2"
		])
	})
})

const HEADER = [
	"--",
	"-- PostgreSQL database dump",
	"--",
	"",
	"SET statement_timeout = 0;",
	"SET lock_timeout = 0;",
	"SET client_encoding = 'SQL_ASCII';",
	"SET standard_conforming_strings = off;",
	"SELECT pg_catalog.set_config('search_path', '', false);",
	"SET check_function_bodies = false;",
	""
].join("\n")

describe("rewriteDumpHeader", () => {
	it("rewrites exactly the two header lines", () => {
		const out = rewriteDumpHeader(HEADER)
		expect(out).toBe(
			HEADER.replace("'SQL_ASCII'", "'UTF8'").replace(
				"standard_conforming_strings = off",
				"standard_conforming_strings = on"
			)
		)
		expect(out).toContain("SET statement_timeout = 0;")
	})

	it("rewrites only the first occurrence at line start", () => {
		const text = `select 'SET client_encoding = ''SQL_ASCII'';';\n${HEADER}SET client_encoding = 'SQL_ASCII';\n`
		const out = rewriteDumpHeader(text)
		// Not at line start: untouched.
		expect(
			out.startsWith("select 'SET client_encoding = ''SQL_ASCII'';';")
		).toBe(true)
		// First line-start occurrence rewritten, the second left alone.
		const lines = out
			.split("\n")
			.filter((l) => l.startsWith("SET client_encoding"))
		expect(lines).toEqual([
			"SET client_encoding = 'UTF8';",
			"SET client_encoding = 'SQL_ASCII';"
		])
	})
})

describe("dumpStatements", () => {
	it("splits the rewritten dump and keeps a single-backslash generated column intact", () => {
		const col =
			"CREATE TABLE public.t (\n    a text,\n    b boolean GENERATED ALWAYS AS ((a ~ '\\x1f'::text)) STORED\n);"
		const text = `${HEADER}${col}\nSELECT 1;\n`
		const stmts = dumpStatements(text)
		expect(stmts).toContain(col)
		expect(stmts[stmts.length - 1]).toBe("SELECT 1;")
		expect(stmts).toContain("SET standard_conforming_strings = on;")
		expect(stmts).toContain("SET client_encoding = 'UTF8';")
		expect(stmts).toContain(
			"SELECT pg_catalog.set_config('search_path', '', false);"
		)
	})

	it("equals splitSql of the rewritten text", () => {
		expect(dumpStatements(HEADER + "select 1;")).toEqual(
			splitSql(rewriteDumpHeader(HEADER + "select 1;"))
		)
	})
})
