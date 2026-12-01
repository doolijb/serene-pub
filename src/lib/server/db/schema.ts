import { relations, sql } from "drizzle-orm"
// ⚠ RELATIVE, not `$lib/...`, and it must stay that way. `drizzle-kit generate`
// requires this file through its own CJS loader, which knows nothing about
// SvelteKit's aliases — a `$lib` import here fails with MODULE_NOT_FOUND and
// no migration can be generated at all until it is changed back.
import { PromptFormats } from "../../shared/constants/PromptFormats"
import type { ShownSprite } from "../../shared/sprites"
import type { RetoldFlags } from "../../shared/lorebooks/retold"
import type { KnowledgeKind } from "../../shared/lorebooks/knowledgeKinds"
import type { CharacterTimbreInput } from "../../shared/characters/timbre"
import type { CharacterLikenessInput } from "../../shared/characters/likeness"
import type { RenderMode } from "../../shared/constants/completionTemplates"
import {
	pgTable,
	integer,
	bigint,
	text,
	real,
	boolean,
	uniqueIndex,
	index,
	json,
	type AnyPgColumn,
	numeric,
	timestamp,
	varchar,
	uuid,
	check,
	primaryKey,
	jsonb,
	unique,
	foreignKey
} from "drizzle-orm/pg-core"

// ─── Enumerated value types ───────────────────────────────────────────────────

export type NodeState = "active" | "deceased" | "missing" | "departed"
export type NodeVisibility = "normal" | "legendary" | "hidden"
export type RelationshipVisibility = "secret" | "acknowledged" | "public"
import { SessionTypes } from "../../shared/constants/SessionTypes"
import type { ConnectionIdentity } from "../../shared/connections/identity"
import type { MediaFrame } from "../../shared/media/frame"
import type {
	EnabledWhen,
	StatusText,
	StoryCalendar,
	Stroke
} from "@serene-pub/sdk"
import type {
	TunnelMode,
	TunnelProvider,
	TunnelStatus
} from "../../shared/constants/Tunnels"

export const users = pgTable(
	"users",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Stable seed identity, e.g. "sampling-default". NULL for user-created
		 *  rows — see db/defaults.ts for why matching on id was unsafe. */
		seedKey: text("seed_key").unique(),
		username: text("username").notNull(),
		displayName: text("display_name"),
		theme: text("theme").notNull().default("hamlindigo"), // Remove next
		darkMode: boolean("dark_mode").notNull().default(true), // Remove next
		isAdmin: boolean("is_admin").notNull().default(false),
		/**
		 * When this account last completed a sign-in. NULL means it never has.
		 *
		 * Load-bearing rather than informational: an account cannot be made an
		 * admin until it has been signed into at least once (27 §5). A
		 * freshly-created or invited account is an unproven claim about who
		 * holds it — granting it admin before anyone has demonstrated they can
		 * actually get in means a mistyped username or an intercepted invite
		 * hands over the instance.
		 */
		lastLoginAt: timestamp("last_login_at"),
		/**
		 * The IANA time zone (e.g. "America/Los_Angeles") real-world times are
		 * shown in for this account. NULL until the browser reports its own zone
		 * on first load; the account settings can change it. Story time never
		 * reads it — that is the session or lorebook timeline's concern.
		 */
		timeZone: text("time_zone"),
		/**
		 * The account's avatar — the picture drawn wherever the account itself
		 * is (the rail, the Users view, sharing, conversations). A role
		 * pointer, a real FK `ON DELETE SET NULL`, exactly like
		 * `characters.avatar_media_id`. ⚠ Not a persona's avatar: a persona is
		 * a character the user voices, and wears its own.
		 */
		avatarMediaId: integer("avatar_media_id").references(() => files.id, {
			onDelete: "set null"
		}),
		isDeleted: boolean("is_deleted").notNull().default(false),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => sql`(CURRENT_TIMESTAMP)`)
	},
	(t) => [
		// Without this, a check-then-insert race in users.ts's create handler
		// could let two concurrent signups with the same username both
		// succeed, after which username-keyed lookups (login, auth) resolve
		// nondeterministically.
		uniqueIndex("users_username_unique").on(t.username)
	]
)

export const userRelations = relations(users, ({ many, one }) => ({
	lorebooks: many(lorebooks),
	characters: many(characters),
	sessions: many(sessions),
	sessionGuests: many(sessionGuests),
	tags: many(tags),
	userSettings: one(userSettings),
	passphrases: many(passphrases),
	/** The file behind `avatarMediaId`; read sites join `{ uuid, rev, frame }`
	 *  only, as `charactersRelations.avatarMedia` does. */
	avatarMedia: one(files, {
		fields: [users.avatarMediaId],
		references: [files.id]
	})
}))

export const userSettings = pgTable(
	"user_settings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		theme: text("theme").notNull().default("lamplight"),
		darkMode: boolean("dark_mode").notNull().default(true),
		showHomePageBanner: boolean("show_home_page_banner").default(true),
		/** 🚧 Starred starts (ruled 2026-10-19): a favourite genre, and a favourite preset per genre — pre-selected on the start form. */
		startFavourites: json("start_favourites").$type<{
			genre?: string
			presetByGenre?: Record<string, number>
		} | null>(),
		/**
		 * 🚧 This user's **idle cron timeout** for their sessions (R11),
		 * minutes — at most the system's; null = the system's.
		 */
		cronIdleTimeoutMinutes: integer("cron_idle_timeout_minutes"),
		/** 🚧 This user's **most cron runs in a row** (R11) — at most the system's; null = the system's. */
		cronMaxRunsInRow: integer("cron_max_runs_in_row"),
		// ⚠ No `enable_easy_persona_creation`: a persona IS a character, so the
		// one switch below governs both surfaces.
		enableEasyCharacterCreation: boolean("enable_easy_character_creation")
			.notNull()
			.default(true),
		showAllCharacterFields: boolean("show_all_character_fields")
			.notNull()
			.default(false),
		/** 🚧 Show advanced controls (2026-11-10): the per-user switch that shows the less everyday controls on sessions, lorebooks and characters. A preference, never a permission. */
		showAdvancedControls: boolean("show_advanced_controls")
			.notNull()
			.default(false),
		/**
		 * A *shipped* default background — `/backgrounds/defaults/x.webp`, a
		 * static asset, not user data. Survives 28: there is nothing to move
		 * into `media`, because these files ship with the app and belong to no
		 * user.
		 */
		backgroundImagePath: text("background_image_path"),
		/**
		 * An *uploaded* background — a role, expressed as a pointer at `media`.
		 * Plain integer, not an FK: see the note on `media`.
		 *
		 * At most one of this and `backgroundImagePath` is set; this one wins
		 * when both are, and setting either clears the other.
		 */
		backgroundMediaId: integer("background_media_id"),
		backgroundOpacity: integer("background_opacity").notNull().default(75),
		// Personal viewing preference — independent of who owns the underlying
		// CharaVault account (a single admin-configured, instance-wide
		// credential; see systemSettings.charaVaultEmail). Only has any effect
		// when ENABLE_UNSAFE_CHARACTER_BROWSING is set.
		charaVaultIncludeNsfw: boolean("chara_vault_include_nsfw")
			.notNull()
			.default(false),
		/**
		 * 🚧 How spoken lines play for THIS person (owner ruling 2026-10-28:
		 * the session decides whether audio is made, the listener how it
		 * plays): `auto` (the newest line plays as it arrives, under the
		 * session's *Make and play*), `click` (a player, never by itself),
		 * `never` (no player at all). Playback only — never synthesis.
		 */
		spokenPlayback: text("spoken_playback").notNull().default("auto"),
		/**
		 * This user's language (R5). ISO 639-1, from `LANGUAGES`.
		 *
		 * **Nullable, and that is the whole design.** NULL is not "English" —
		 * it is *"whatever the instance's default is"*, so an admin who changes
		 * `system_settings.default_language` moves every user who never made a
		 * choice, and nobody who did. A NOT NULL column defaulting to `'en'`
		 * would have written an explicit English preference for every existing
		 * account at migration time, permanently pinning them away from the
		 * server default they were supposed to inherit.
		 *
		 * Resolution lives in `$lib/server/i18n`, never inline: this column is
		 * one of two inputs and reading it alone gives the wrong answer.
		 */
		language: text("language"),
		/**
		 * Off means never keep a derived form on disk — re-derive on every
		 * request (0182).
		 *
		 * The display form is NOT a derived form for this purpose. It is the
		 * default client-side representation of a file and is never culled; only
		 * `variants.cache` rows answer to this setting.
		 */
		derivedMediaCacheEnabled: boolean("derived_media_cache_enabled")
			.notNull()
			.default(true),
		/**
		 * 🚧 This person's **lore write mode** (plan A22, ruled 2026-09-30):
		 * how their sessions may write to the lorebooks they own — `full`,
		 * `review` or `off` (`$lib/shared/lorebooks/loreWriteMode.ts`).
		 *
		 * **Nullable, exactly as `language` is**: NULL follows the instance's
		 * `system_settings.lore_write_mode_default`, so an admin moving the
		 * default moves everyone who never chose, and "use the instance
		 * default" is writing NULL back. Read through `loreWriteModeFor`, never
		 * alone.
		 */
		loreWriteMode: text("lore_write_mode"),
		/**
		 * 🚧 This person's **library write mode** (M2c path B): what a core
		 * genre's library outlets (`create-character`, `create-lorebook`, …) do
		 * when they act for them — `full` lands it (Back takes it back), `review`
		 * proposes it in the session, `off` refuses. Nullable: NULL reads
		 * `full` (the default since 2026-11-12). Read through `libraryWriteModeFor`, never alone.
		 */
		libraryWriteMode: text("library_write_mode"),
		/**
		 * 🚧 This person's default **On revision** for sessions they start
		 * (PLAN-rulesets §28): `overwrite` or `branch`. Nullable as
		 * `lore_write_mode` is: NULL follows
		 * `system_settings.on_revision_default`.
		 */
		onRevisionDefault: text("on_revision_default"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => sql`(CURRENT_TIMESTAMP)`)
	},
	(table) => [
		uniqueIndex("user_settings_user_id_unique").on(table.userId),
		check(
			"user_settings_lore_write_mode_check",
			sql`${table.loreWriteMode} IS NULL OR ${table.loreWriteMode} IN ('full', 'review', 'off')`
		),
		check(
			"user_settings_library_write_mode_check",
			sql`${table.libraryWriteMode} IS NULL OR ${table.libraryWriteMode} IN ('full', 'review', 'off')`
		),
		check(
			"user_settings_on_revision_default_check",
			sql`${table.onRevisionDefault} IS NULL OR ${table.onRevisionDefault} IN ('overwrite', 'branch')`
		)
	]
)

export const userSettingsRelations = relations(userSettings, ({ one }) => ({
	user: one(users, {
		fields: [userSettings.userId],
		references: [users.id]
	})
}))

export const passphrases = pgTable(
	"passphrases",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		hash: text("hash").notNull(),
		salt: varchar("salt", { length: 512 }).notNull(),
		iterations: numeric("iterations").notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		invalidatedAt: timestamp("invalidated_at")
	},
	(t) => [uniqueIndex("unique_user_passphrases").on(t.userId)]
)

export const passphrasesRelations = relations(passphrases, ({ one }) => ({
	user: one(users, {
		fields: [passphrases.userId],
		references: [users.id]
	})
}))

export const userTokens = pgTable("user_tokens", {
	id: uuid("id")
		.primaryKey()
		.default(sql`(gen_random_uuid ())`),
	// Nullable: onDelete "set null" on a notNull column is a contradiction
	// Postgres can't actually satisfy — it would throw the moment the
	// cascade fired on a real hard delete. In practice usersDelete deletes
	// these rows outright (see users.ts) rather than relying on this FK, but
	// the constraint itself still needs to be satisfiable.
	userId: integer("user_id").references(() => users.id, {
		onDelete: "set null"
	}),
	token: text("token").notNull(),
	createdAt: timestamp("created_at").notNull().defaultNow(),
	expiresAt: timestamp("expires_at").notNull(),
	browser: varchar("browser", { length: 256 }).notNull(),
	os: varchar("os", { length: 256 }).notNull(),
	/**
	 * When this session cleared the second factor (26 §10). NULL means it has
	 * not — for a user with TOTP enabled, that is "authenticated by password
	 * but not yet fully authenticated".
	 *
	 * No token reissuance is needed on verification: the PASETO cookie only
	 * ever carried a reference to this row, never session state, so the row is
	 * the single place the fact needs to live.
	 *
	 * A timestamp rather than a boolean on purpose — it is what makes step-up
	 * re-authentication possible later (a sensitive action requiring a *fresh*
	 * verification, not "logged in at some point") without a schema change.
	 */
	mfaVerifiedAt: timestamp("mfa_verified_at")
})

export const usersTokenRelations = relations(userTokens, ({ many, one }) => ({
	user: one(users, {
		fields: [userTokens.userId],
		references: [users.id]
	})
}))

export const samplingConfigs = pgTable(
	"sampling_configs",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Stable seed identity, e.g. "sampling-default". NULL for user-created
		 *  rows — see db/defaults.ts for why matching on id was unsafe. */
		seedKey: text("seed_key").unique(),
		name: text("name").notNull(), // Name for this sampling config (for selection)
		isImmutable: boolean("is_immutable").notNull().default(false), // Is this the built-in config? Then we don't want to allow mutation/deletion

		/**
		 * Which vocabulary this config speaks — the same shape id the provider that
		 * consumes it declares (`S.textGen`, `S.imageGen`). It is what makes a config
		 * safe to offer for a slot: a picker filters by it, so an image node is never
		 * shown a config full of text samplers.
		 */
		shape: text("shape").notNull().default("core:shape/text-gen@1"),

		/**
		 * The parameters, keyed by the camelCase names the adapters' key maps use.
		 *
		 * Untyped JSON, not columns: a config's parameters vary by modality, and
		 * naming every possible sampler parameter its own column would leave a
		 * wall of nulls for any config that is not a text sampler. Keys the shape
		 * does not declare are kept here rather than rejected, so a row written by
		 * a newer build, or a UI-only flag like `contextTokensUnlocked`,
		 * round-trips intact. `resolveSamplingValues` is what keeps unknown keys
		 * off the wire.
		 */
		values: json("values")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),

		/**
		 * Which keys are actually in play. A value with its key absent from here is
		 * remembered but not sent, which is what lets a sampler be switched off and
		 * back on without losing what it was set to.
		 */
		enabled: json("enabled").notNull().default([]).$type<string[]>()
	},
	(t) => [
		/**
		 * A name is unique WITHIN A MODALITY, not globally.
		 *
		 * "Default" is a fair name for a text preset and for an image one, and
		 * forcing them apart would make the built-ins read like workarounds. Two
		 * image configs both called "Default (Image)" is the case worth refusing:
		 * every picker in the app shows a config by name alone, so the person
		 * choosing one cannot tell them apart, and users clone configs constantly.
		 *
		 * MODALITY IS PARSED FROM `shape`, not stored. A column would be a second
		 * source of truth on a row that already answers the question, and a CASE
		 * mapping would be a second copy that drifts. `split_part` is the exact
		 * inverse of `shapeOfModality()` (shared/constants/ConnectionTypes.ts),
		 * which builds `core:shape/<modality>@<version>` from a template — so the
		 * grammar this relies on is asserted by the code that writes it. Version
		 * tolerant: `@2` buckets with `@1`. An unknown plugin shape buckets into
		 * its own namespace, which is the safe direction.
		 *
		 * ⚠ Nothing here touches `CapabilityId`. A modality is a coarse filing
		 * category and a capability set is what a connection can do; this codebase
		 * has already been burned making one scalar carry both.
		 *
		 * `lower` because "Default" and "default" are one name to a person.
		 * `btrim` because NewNameModal's zod trims for VALIDATION and then hands
		 * `onConfirm` the untrimmed string, so " Default" reaches the table intact.
		 *
		 * ⚠ These two expressions are duplicated verbatim in the migration's
		 * de-duplication pass. If one is edited, the other must be — a partition
		 * that does not match the index groups rows differently, and CREATE INDEX
		 * then fails on exactly the installs that needed the repair.
		 */
		uniqueIndex("sampling_configs_modality_name_unique").on(
			sql`split_part(split_part(${t.shape}, '/', 2), '@', 1)`,
			sql`lower(btrim(${t.name}))`
		)
	]
)

export const samplingRelations = relations(samplingConfigs, () => ({}))

/**
 * A completion template: what wraps each block of a prompt, as DATA.
 *
 * Modelled on `samplingConfigs` above for the seedKey/isImmutable conventions,
 * and for the same reason — these are rows a person may add to, sitting beside
 * rows core ships and refuses to let anyone edit.
 *
 * ## Why a row can only ever describe framing
 *
 * There is no scripting surface here on purpose. Every field is a literal
 * string, a boolean, or a list of literal strings; the renderer
 * (`PromptBlockFormatter.makeBlock`) is a concatenation. A template that could
 * compute is a template that could be made to do something other than format,
 * and these are admin-authored.
 *
 * That closure is what keeps the one dangerous format safe. `split_chat`
 * emits `<@role:user>` markers and PARSES THEM BACK OUT, neutralising literal
 * markers in user content on the way — a guard that only holds while the
 * emitter, the pattern and the parser stay in step by hand. Its row therefore
 * carries EMPTY framing and its emitter reads nothing from here: an admin can
 * see the template exists and reference it, and cannot define a marker the
 * neutraliser does not know about. It is `isSelectable: false` for the same
 * reason — it is a transport bridge, not a text format anyone chooses.
 */
export const completionTemplates = pgTable(
	"completion_templates",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Stable seed identity, e.g. "completion-template-vicuna". NULL for
		 *  user-created rows — see db/defaults.ts for why matching on id was
		 *  unsafe. */
		seedKey: text("seed_key").unique(),
		/**
		 * The stable identifier `connections.prompt_format` holds, and the
		 * target of that foreign key.
		 *
		 * ⚠ A SECOND identity column beside `seedKey`, deliberately. `seedKey`
		 * is NULL on every row a user made, and a NULL cannot be a foreign-key
		 * target — but a user's own template still has to be referenceable by a
		 * connection. `id` could have served instead, and does not: every layer
		 * above this (the pipeline payload, the render receipt, the adapters,
		 * sixteen parity goldens) carries the format as the STRING "vicuna",
		 * and re-keying all of it to an integer is a change with no user
		 * visible at the end of it.
		 */
		key: text("key").notNull().unique(),
		name: text("name").notNull(),
		/** Built-in? Then no edit and no delete. ⚠ Required on every seeded row:
		 *  db/defaults.ts re-applies a seed's full contents on EVERY boot, and
		 *  the only thing that stops that reverting a user's edits is that the
		 *  server refuses to accept edits to an immutable row at all. */
		isImmutable: boolean("is_immutable").notNull().default(false),
		/**
		 * `flat` — one completion string. `role_array` — the legacy
		 * split-chat bridge, retired once chat wire mode builds `messages[]`
		 * structurally.
		 *
		 * ⚠ An explicit column, not inferred from `promptFormat` by a substring
		 * test (`/split/i.test(promptFormat)` against the format's NAME): a
		 * template someone names "my split format" would otherwise silently
		 * switch the entire pipeline to role-array output.
		 */
		renderMode: text("render_mode")
			.notNull()
			.default("flat")
			.$type<RenderMode>(),
		/**
		 * `{ system: {prefix, suffix}, user: {...}, ... }` — what wraps a block,
		 * per role, exhaustive over `BlockRole`.
		 *
		 * JSON rather than fourteen columns, following `sampling_configs.values`
		 * next door: six roles times two framings plus a fallback pair is a wall
		 * of columns that has to grow by migration every time the role
		 * vocabulary does, and the SDK's plugin surface can extend it. The set
		 * stays closed where closure is enforceable — in `CompletionTemplate`
		 * and at the save boundary — rather than in the column list.
		 *
		 * ⚠ EMPTY for `split_chat`, which is not an oversight. See the
		 * docblock above this table.
		 */
		roles: json("roles")
			.notNull()
			.default({})
			.$type<Record<string, { prefix: string; suffix: string }>>(),
		/** Framing for a role outside `BlockRole` — reachable only from an
		 *  untyped caller, and never empty-by-accident as a result. */
		fallbackRole: json("fallback_role")
			.notNull()
			.default({ prefix: "", suffix: "" })
			.$type<{ prefix: string; suffix: string }>(),
		/**
		 * What to stop generation on, BEFORE the character and persona names a
		 * session adds.
		 *
		 * On the row because a format's stop strings are a property of the
		 * format, not a switch statement elsewhere. `server/connections/stops.ts`
		 * reads this column, tags each entry `format`, and holds them back on a
		 * chat wire, where a request carries none of these markers.
		 */
		stopStrings: json("stop_strings")
			.notNull()
			.default([])
			.$type<string[]>(),
		/** Whether a connection's format picker may offer it. */
		isSelectable: boolean("is_selectable").notNull().default(true)
	},
	(t) => [
		// Every picker sorts built-ins first and then by name, the way
		// /admin/sampling does.
		index("completion_templates_selectable_idx").on(t.isSelectable)
	]
)

export const completionTemplatesRelations = relations(
	completionTemplates,
	() => ({})
)

export const connections = pgTable("connections", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	name: text("name").notNull(), // Connection name (e.g., ollama, llama, sessiongpt)
	type: text("type").notNull(), // Connection type/category (e.g., ollama, sessiongpt, etc)
	/**
	 * What kind of model sits behind this connection (20 §14):
	 * `text-gen | embeddings | image-gen | ner | tts | …` — an open vocabulary
	 * whose contract is the SDK's connection *shapes* (`S.textGen`,
	 * `S.embeddings`). A provider node's declared shape filters the picker and
	 * the binding refuses a mismatch (F17), so a text node can only ever bind
	 * a text connection.
	 */
	modality: text("modality").notNull().default("text-gen"),
	/**
	 * What this connection can actually do (0175).
	 *
	 * `{ resolved, overrides?, probe? }` — see `StoredCapabilities`. `resolved` is
	 * a CACHE: the effective set that `satisfies()` reads, recomputed from the
	 * adapter's declaration, the preset, the last probe and the user's toggles.
	 * It is cached rather than derived on read because that read happens for every
	 * connection against every slot in the config picker, and deriving it would
	 * mean dynamically importing the adapter module — defeating the lazy loading
	 * exactly where it costs most.
	 *
	 * The durable intent is `overrides` and `probe`; `resolved` can always be
	 * rebuilt from those plus the static manifest.
	 *
	 * Its own column rather than a key in `extraJson`, which is the ADAPTER's bag:
	 * that one holds the encrypted apiKey the crypto path walks, and every
	 * connection form spreads it verbatim. Capabilities are core's, cross-cutting,
	 * and read by code that has no business in an adapter's private state.
	 */
	capabilities: json("capabilities")
		.notNull()
		.default({})
		.$type<Record<string, unknown>>(),
	/**
	 * Which named service this was created from — a slug, never the numeric
	 * `value` (an ordering artifact that has already skipped an index).
	 *
	 * Persisted because a preset supplies capability DEFAULTS, and without it
	 * there is no way to recompute them on edit, no source of defaults for a
	 * capability that ships later, and nothing for "reset to preset defaults" to
	 * reset to. NULL means custom, which is the honest answer for every row that
	 * predates this column.
	 */
	preset: text("preset"),
	baseUrl: text("base_url"), // Base URL or endpoint for API
	// Ollama-specific options
	extraJson: json("extra_json")
		.notNull()
		.default({})
		.$type<Record<string, any>>(), // Additional JSON options for the connections, api keys, etc.
	tokenCounter: text("token_counter").notNull().default("estimate"),
	/**
	 * Which completion template wraps this connection's prompt blocks.
	 *
	 * ⚠ A FOREIGN KEY, and `set null` rather than cascade — the
	 * `connection_defaults` precedent above, for the reason given there: "the
	 * template you picked is gone" and "you never picked one" are different
	 * sentences to a person. It was bare `text()` with no key at all, so
	 * deleting a template left every connection naming it pointing at nothing.
	 *
	 * ⚠ It references `completion_templates.key`, NOT `id`. The column holds
	 * `"vicuna"` on installs going back to 0.1 and that string rides the whole
	 * pipeline payload; keying the reference to the id would have meant
	 * rewriting sixteen parity goldens to buy nothing.
	 *
	 * The default is `PromptFormats.DEFAULT`, spelled once. Three states reach
	 * `completionTemplateOf` and all three answer the same way: NULL (never
	 * set), `""` (cleared — this column has no check constraint), and a key
	 * whose row is gone.
	 */
	promptFormat: text("prompt_format")
		.default(PromptFormats.DEFAULT)
		.references(() => completionTemplates.key, { onDelete: "set null" }),
	/**
	 * A note the user writes to THEMSELVES about this connection — "use this
	 * one for prose, the other for extraction". Surfaced beside the row in the
	 * connection pickers, which is the moment the reminder is worth anything;
	 * a note only reachable from the edit form is a note nobody reads.
	 *
	 * ⚠ DISPLAY-ONLY. A note is a note, never metadata. Nothing parses it,
	 * nothing branches on it, no feature reads it and no capability is inferred
	 * from it — `capabilities` above is where a machine-readable claim about
	 * this connection belongs, and it is a machine-readable column precisely so
	 * this one never has to be. The moment something acts on the free text,
	 * people stop writing notes and start writing incantations, and we have
	 * acquired an undocumented configuration language with no validation, no
	 * migration path and no way to tell a typo from an opinion.
	 *
	 * `varchar` and not `text`, alone in this table, for the length cap and
	 * nothing else: the picker renders every note on every row, and a pasted
	 * transcript is the normal accident rather than the exotic one. 4000 is
	 * generous for prose and small enough that the list stays a list. Nullable
	 * with no default — "wrote nothing" and "wrote an empty string" are the
	 * same fact here, so the client normalizes blank to NULL rather than
	 * storing two spellings of it.
	 */
	notes: varchar("notes", { length: 4000 }),
	/**
	 * When this endpoint's model list was last reconciled against what the
	 * service reports, and what went wrong if the last attempt could not.
	 *
	 * The two are a pair: `models_synced_at` moves on every attempt, and
	 * `models_sync_error` is NULL after a successful one. A row whose error
	 * is set therefore reads "last checked at T, and the host could not be
	 * listed then" — the sentence the sidebar shows beside the endpoint. A
	 * failed listing touches no model row (see `syncConnectionModels`), so
	 * an unreachable host never marks anything missing by accident.
	 */
	modelsSyncedAt: timestamp("models_synced_at"),
	modelsSyncError: text("models_sync_error")
})

/**
 * One MODEL on an endpoint — the second half of the (endpoint, model) pair.
 *
 * `connections` stays the ENDPOINT (its id, and every foreign key pointing at
 * it, is untouched — see the table above), and this table holds the models
 * reachable through it. Selection everywhere is a PAIR, and both halves are
 * required: connections have no default model.
 *
 * Rows, not a JSON array on the connection: `connection_defaults.connection_model_id`
 * and the pipeline config's connection slot both REFERENCE a model, and a
 * reference needs an id a foreign key can clear — an array index cannot fill
 * that role.
 *
 * `prompt_format`, `token_counter` and `context_window` are OVERRIDES: NULL
 * means "whatever the endpoint says". `capabilities` is the same shape
 * `connections.capabilities` uses — see `layerCapabilities` (connections/models.ts) for how
 * the model's `{overrides, probe}` layer over the endpoint's.
 *
 * See docs/data-model-notes.md#connection_models for the full split rationale.
 */
export const connectionModels = pgTable(
	"connection_models",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * The endpoint. `cascade`, and it is the one FK here that is not
		 * `set null`: a model without an endpoint is not a model with a missing
		 * setting, it is an unreachable row. The distinction
		 * `connection_defaults` draws between "cleared" and "never set" has no
		 * counterpart here — there is no sentence to preserve.
		 */
		connectionId: integer("connection_id")
			.notNull()
			.references(() => connections.id, { onDelete: "cascade" }),
		/**
		 * What the ADAPTER sends: `llama3.1:8b`, `gpt-4o`, `Mistral-7B.gguf`.
		 * An adapter reads it off the merged pair, never off the endpoint.
		 */
		model: text("model").notNull(),
		/**
		 * What a PERSON sees. Defaults to `model` at every write path, so a row
		 * nobody renamed reads the way it always did, and somebody running four
		 * quantisations of one model can tell them apart by something other than
		 * a filename suffix.
		 */
		name: text("name").notNull(),
		/**
		 * Whether a picker may offer it. Not a delete: a model pulled off the
		 * host for a week should stop being offered without taking the
		 * per-model capability overrides and the selections naming it down with
		 * it.
		 */
		enabled: boolean("enabled").notNull().default(true),
		/**
		 * This MODEL's capability layer, in the same `{resolved, overrides,
		 * probe}` shape the endpoint's column holds (`StoredCapabilities`).
		 *
		 * Its own column and not a merge into the endpoint's, because the two
		 * answer different questions: the endpoint's says what the PROTOCOL can
		 * express (an OpenAI-compatible host can carry images at all), the
		 * model's says what THIS checkpoint does (a 7B text model behind that
		 * same host cannot see). Before the split those were one set, so
		 * probing a vision model taught the endpoint vision and every text
		 * model behind it inherited the claim.
		 *
		 * `resolved` is a CACHE here too, with the endpoint's rationale
		 * verbatim: the picker reads every pair against every slot, and
		 * deriving would mean importing an adapter module per row.
		 */
		capabilities: json("capabilities")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * How many tokens this model can actually hold, or NULL for "the
		 * sampling config decides".
		 *
		 * ⚠ Read at exactly one place — `dispatchStep`, above
		 * `sampling.contextTokens`. The summarizer and the graph builder do not
		 * read it: both pin 4096 outright, and their own comments say widening
		 * them is a decision for those contracts rather than a side effect of a
		 * schema change.
		 *
		 * A property of the MODEL and not of the node, which is the same rule
		 * 17 §1a states — a step does not get its own window; a model has one.
		 */
		contextWindow: integer("context_window"),
		/**
		 * What the HOST said about this model — context window, price per
		 * million tokens, parameter size, quantisation, size on disk.
		 * `ModelFacts` (`$lib/shared/connections/modelFacts.ts`), sparse.
		 *
		 * Written only by `syncConnectionModels`, from the listing, on insert and
		 * on every successful re-listing. Never written by a person and never
		 * read by the resolver.
		 *
		 * ⚠ **Not `context_window` above.** That is the admin's OVERRIDE and the
		 * one thing `dispatchStep` reads; this is the host's claim, and the two
		 * answer different questions (NOMENCLATURE R5 — reconcile at the seam,
		 * never merge). A host revising its catalogue must not silently move a
		 * window somebody set by hand, and a person capping a window must not
		 * make the app forget what the model can really hold.
		 *
		 * ⚠ Absent fields mean UNKNOWN and render as `—`. A bag is `{}` for the
		 * many services whose listing is `{id, object, created, owned_by}` —
		 * there is nothing there worth a column, and inventing one would be the
		 * guessing every other status surface in this app refuses to do.
		 */
		facts: json("facts")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * What this model is FOR — `text-gen`, `embeddings`, `image-gen` — as
		 * the host said, or NULL when it said nothing. The same vocabulary as
		 * `connections.modality` and `local_models.modality` (NOMENCLATURE §10).
		 *
		 * Unlike `facts`, this one IS routed on: one endpoint can serve several
		 * modalities (an Ollama host chats and embeds; a managed KoboldCPP chats
		 * and draws), and the endpoint's capability layers answer for the HOST.
		 * `capabilityRefusal` refuses a transform of another modality, so an
		 * embedding model is never offered for chat. NULL is ungated.
		 *
		 * Written by `syncConnectionModels` from the adapter's listing (replaced
		 * on every successful re-listing, like `facts`), and by
		 * `ensureConnectionModel` for a caller that reads the same registry the
		 * listing does — the managed KoboldCPP's Use-for handlers. Never by a person.
		 */
		modality: text("modality"),
		/**
		 * 🚧 What this GENERATING model reads and writes, as sets of media kinds
		 * (O3, 0109) — `["text","image"]` reads pictures, `["text","audio"]`
		 * writes a spoken reply. The model page's **What it's for** choices
		 * (Writes replies · Draws pictures · Speaks · Hears · Sees) write
		 * them; a probe that reports what the loaded model does (KoboldCPP's
		 * `/api/extra/version`) fills them where the admin said nothing.
		 *
		 * The capability check is `in ⊆ reads` and `out ⊆ writes`
		 * (`modelKindsAllow`). NULL is "not stated" for that half and gates
		 * nothing — the endpoint's capability layers judge it, as they always
		 * did. Embedding and NER models keep the single `modality` above
		 * (one active per modality) and leave both NULL.
		 *
		 * ⚠ Not `facts` (what the HOST said) and not `capabilities` (what the
		 * PROTOCOL can express per model): this is what the model is FOR.
		 */
		reads: json("reads").$type<string[] | null>(),
		writes: json("writes").$type<string[] | null>(),
		/**
		 * This model's completion template, overriding the endpoint's.
		 *
		 * ⚠ `prompt_format` and a reference to `completion_templates.KEY`, not
		 * an id — matching the endpoint column exactly. The brief for this table
		 * asked for `completion_template_id`; keying the override to the id
		 * while the endpoint keys to the key would mean this merge had to
		 * TRANSLATE between two spellings of one reference, and the merge runs
		 * on the hot path with no database of its own. `set null` follows the
		 * endpoint's reasoning: "the template you picked is gone" and "you never
		 * picked one" are different sentences.
		 *
		 * NULL means the endpoint's, which is what every backfilled row holds.
		 */
		promptFormat: text("prompt_format").references(
			() => completionTemplates.key,
			{ onDelete: "set null" }
		),
		/** This model's tokenizer, or NULL for the endpoint's. */
		tokenCounter: text("token_counter"),
		/**
		 * Per-model adapter options — the ADAPTER's bag, exactly as
		 * `connections.extra_json` is, and merged OVER it.
		 *
		 * ⚠ No api key lives here. The crypto path
		 * (`utils/tokenCrypto.ts`) walks `connections.extra_json` and only that
		 * one; a key written here would sit in plaintext. The model sockets
		 * refuse the field for that reason rather than trusting the convention.
		 */
		extraJson: json("extra_json")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		/** Display order within the endpoint. Ties break on `name`. */
		sortOrder: integer("sort_order").notNull().default(0),
		/**
		 * When the service STOPPED listing this model, or NULL while it still
		 * does (or while nothing has ever checked).
		 *
		 * Set by `syncConnectionModels` when a successful listing of the
		 * endpoint omits this identifier, kept at its FIRST value
		 * across repeated syncs so the sidebar can say "not listed since
		 * Tuesday" rather than "not listed as of just now", and cleared the
		 * moment a listing names it again. A missing model is unavailable
		 * everywhere: the resolver refuses it at dispatch, the star refuses
		 * it, and every picker shows it greyed with the reason — the row is
		 * kept, not deleted, so the selections and overrides naming it survive
		 * the model coming back.
		 *
		 * ⚠ Only a SUCCESSFUL listing writes this. An unreachable host is a
		 * connection problem, not evidence about any model, and marking a
		 * whole endpoint missing because it was asleep would be exactly the
		 * silent unconfiguring this column exists to make visible.
		 */
		missingSince: timestamp("missing_since"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		/**
		 * One row per model identifier per endpoint. `importFromProbe` re-run
		 * against the same host is the normal case, not the exotic one, and it
		 * relies on this to be idempotent rather than on having remembered what
		 * it inserted last time.
		 */
		uniqueIndex("connection_models_endpoint_model").on(
			t.connectionId,
			t.model
		),
		// Neither identifier may be EMPTY — `connection_defaults_sides_check`'s
		// rule at the system of record. An empty `model` is a row an adapter
		// would send as no model at all, which on most services means "the
		// server's default" and on the rest is an error; either way it is not
		// what the person who saved it meant.
		check(
			"connection_models_identifiers_check",
			sql`${t.model} <> '' AND ${t.name} <> ''`
		)
	]
)

export const connectionModelsRelations = relations(
	connectionModels,
	({ one }) => ({
		connection: one(connections, {
			fields: [connectionModels.connectionId],
			references: [connections.id]
		})
	})
)

/**
 * Logit bias tokens: one logit bias entry's text as one tokenizer's token ids
 * (plan logit-bias L6, ruled L-a 2026-10-05).
 *
 * A cache. A word in a sampling config's `logitBias` list is biased by its
 * token ids, which only the connection's tokenizer can give — a request to the
 * model's server, or a local encoder — so each text is tokenized once per
 * (connection, model, tokenizer) and read from here after that
 * (`connections/logitBiasTokens.ts`). An `[ids]` entry is never stored: it has
 * no tokenizer to ask.
 *
 * - `model` is the pair's model identifier (`''` when the pair has none).
 * - `tokenizer_fingerprint` says WHICH tokenizer answered: the service and the
 *   model its server reported loaded, or `local:<encoder id>`. ⚠ Not local
 *   discovery's fingerprint (a probe request; NOMENCLATURE §10).
 * - `tokenized_text` is what the tokenizer was handed, after the syntax rules
 *   (`readLogitBiasText`): a word with its leading space, exact text verbatim.
 *
 * Stale rows go when a connection's or a model's identifier or tokenizer is
 * edited, and with the connection by cascade.
 */
export const logitBiasTokens = pgTable(
	"logit_bias_tokens",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		connectionId: integer("connection_id")
			.notNull()
			.references(() => connections.id, { onDelete: "cascade" }),
		model: text("model").notNull(),
		tokenizerFingerprint: text("tokenizer_fingerprint").notNull(),
		tokenizedText: text("tokenized_text").notNull(),
		tokenIds: integer("token_ids").array().notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("logit_bias_tokens_lookup").on(
			t.connectionId,
			t.model,
			t.tokenizerFingerprint,
			t.tokenizedText
		)
	]
)

/**
 * The instance default connection per capability. The ONLY store for one.
 *
 * A table rather than a pair of columns per capability, because the capability
 * space is open — a plugin may introduce a transform — so columns would mean a
 * migration each time and a schema that grows with the vocabulary.
 *
 * Only TRANSFORMS are ever registered here. There is no such thing as a default
 * tool-calling connection: a feature qualifies a request, it is not something a
 * node goes looking for a connection to provide.
 *
 * ## The key is the transform's two SIDES, not its id (0183)
 *
 * It was one `capability` column holding the whole id, `text+image->text`. That
 * makes the output side — the half every grouping on the admin screen and every
 * sampling-vocabulary lookup actually asks about — reachable only by pattern
 * matching a string. `input` and `output` hold comma-delimited `IoKind` lists
 * instead, so the question is an equality on an indexed column.
 *
 * The id is still what the rest of the app says out loud; see
 * `$lib/shared/capabilities/sides.ts` for the correspondence and for why the
 * order inside a side is not alphabetical.
 *
 * ## Why not a JSON column, which is the other shape this could have taken
 *
 * A blob keyed by capability would hold exactly the same pairs and lose both
 * foreign keys, and those keys are load-bearing three times over. `set null`
 * rather than cascade, deliberately, in each case:
 *
 *   1. Deleting a connection CLEARS the defaults pointing at it. In a blob the
 *      id would simply stay, dangling, and the next run would resolve a default
 *      to a row that is not there.
 *   2. It is what makes "the default was cleared" distinguishable from "no
 *      default was ever set" — a row with a null `connection_id` versus no row.
 *      Those are two different sentences to a person: one says the connection
 *      you picked is gone, the other says you never picked one.
 *   3. Clearing rather than deleting the ROW is why nothing needs an
 *      auto-fallback on delete. The fact that somebody configured this
 *      capability survives; only the target is missing, and it is asked for
 *      by name.
 */
export const connectionDefaults = pgTable(
	"connection_defaults",
	{
		/**
		 * What goes IN, comma-delimited: `text`, or `text,image` for vision.
		 *
		 * ⚠ The order is `IO_KINDS` DECLARATION order — text, image, audio,
		 * video, document, embedding — and NOT alphabetical. Vision stores
		 * `"text,image"`, never `"image,text"`. That is the SDK's own rule (see
		 * `side()` in `capabilities.ts`: "text leads, so vision reads
		 * `text+image->text`"), and a row sorted the other way is a perfectly
		 * valid primary key that matches nothing forever.
		 */
		input: text("input").notNull(),
		/** What comes OUT, same rules — `text`, `image`, `embedding`. */
		output: text("output").notNull(),
		connectionId: integer("connection_id").references(
			() => connections.id,
			{
				onDelete: "set null"
			}
		),
		samplingConfigId: integer("sampling_config_id").references(
			() => samplingConfigs.id,
			{ onDelete: "set null" }
		),
		/**
		 * WHICH MODEL on that endpoint (0114). NULL means the endpoint's
		 * default model — which is what every row this migration touched holds,
		 * and what keeps the backfill behaviour-preserving.
		 *
		 * `set null` and not cascade, for the third reason this table's header
		 * gives: deleting a model must not delete the registration. "The model
		 * you picked is gone, the endpoint is still set" is a recoverable state
		 * that resolves to the endpoint's default and keeps generating; deleting
		 * the row would take the ENDPOINT choice with it and turn a model
		 * deletion into an unconfigured capability.
		 *
		 * ⚠ It is NOT keyed to `connection_id`, and nothing here checks that the
		 * two agree. The pair is validated where it is WRITTEN
		 * (`connections:setDefault`, `resolveCapabilityTarget`), because a check
		 * constraint cannot span two tables and a trigger would be a fourth
		 * place that decides what a pair means.
		 */
		connectionModelId: integer("connection_model_id").references(
			() => connectionModels.id,
			{ onDelete: "set null" }
		)
	},
	(t) => [
		// `(input, output)` is a PAIR, not one `capability` column holding the
		// whole transform id. Splitting it is what makes the output side
		// QUERYABLE: "which defaults produce images" is `WHERE output = 'image'`
		// rather than `LIKE '%->image'` against a string no index helps with.
		//
		// The id remains the canonical IN-MEMORY form — `capabilityDefaults()`
		// is still keyed by it, and so is everything downstream. The conversion
		// lives at the storage boundary in `connections/capabilityDefaults.ts`
		// and in `$lib/shared/capabilities/sides.ts`, and nowhere else.
		primaryKey({ columns: [t.input, t.output] }),
		index("connection_defaults_output_idx").on(t.output),
		// Neither side may be EMPTY (0184).
		//
		// An empty side satisfies the primary key perfectly and matches nothing
		// forever, because nothing ever asks for a capability with an empty side —
		// so the row is unmatchable rather than merely wrong, and an unmatchable
		// row on a lookup table is worse than an absent one: the absent one reads
		// as "not set up" and says where to set it. 0183 deleted the degenerate
		// rows it found and `capabilityDefaults.ts` refuses to write one; this is
		// the same rule at the system of record, so a writer arriving by any other
		// path cannot create one either.
		check(
			"connection_defaults_sides_check",
			sql`${t.input} <> '' AND ${t.output} <> ''`
		)
	]
)

export const connectionDefaultsRelations = relations(
	connectionDefaults,
	({ one }) => ({
		connection: one(connections, {
			fields: [connectionDefaults.connectionId],
			references: [connections.id]
		}),
		connectionModel: one(connectionModels, {
			fields: [connectionDefaults.connectionModelId],
			references: [connectionModels.id]
		}),
		samplingConfig: one(samplingConfigs, {
			fields: [connectionDefaults.samplingConfigId],
			references: [samplingConfigs.id]
		})
	})
)

/**
 * **Loadouts** — the third model layer (plan I12, DESIGN-image-generation
 * §11–§14): what each kind of work runs on. A loadout carries the **pair**
 * `(connection, model)`, a **sampling config** by reference (it owns no
 * knobs — sampling stays keyed by shape, 09-02), and a **workflow** when the
 * pair's drawing sheet takes a template payload. It never carries prompts,
 * parameters, a template or settings: those say what the STEP means.
 *
 * A loadout whose pair is empty is **unfilled**: a node naming it falls back
 * to the transform's default loadout at run time. A loadout may be **merged**
 * into a parent (`merged_into`): resolution follows the chain to its root and
 * ignores the child's own pair, sampling and workflow while it is merged.
 *
 * The transform DEFAULT is the loadout flagged by the
 * `(default_for_input, default_for_output)` pair — the same comma-delimited
 * sides `connection_defaults` was keyed by, unique per pair. Since I12 this is
 * the only store `connections/capabilityDefaults.ts` reads; the old table is
 * kept, unread, for the 0.6 upgrade one-shot (`boot/loadoutsFromDefaults.ts`).
 *
 * Members never see any of it, and a session never picks one.
 */
export const loadouts = pgTable(
	"loadouts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * A shipped loadout's declared id (`core:loadout/reply@1`,
		 * `acme.rp:loadout/extract@1`). NULL on a loadout a person made.
		 */
		seedKey: text("seed_key").unique(),
		/** Typed by a person for `pub` loadouts; the id's name segment otherwise. */
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		/** Free prose: what is recommended and why. Read-only on a shipped one. */
		description: text("description"),
		/** `core`, a plugin id, or `pub` (a person's). */
		owner: text("owner").notNull().default("pub"),
		/**
		 * The transform this loadout does (`text->text`, `text->image`) — the
		 * job it is FOR. Needed even while unfilled: it says which default an
		 * unfilled loadout falls back to, and which output kind groups it.
		 */
		transform: text("transform").notNull().default("text->text"),
		connectionId: integer("connection_id").references(
			() => connections.id,
			{
				onDelete: "set null"
			}
		),
		connectionModelId: integer("connection_model_id").references(
			() => connectionModels.id,
			{ onDelete: "set null" }
		),
		samplingConfigId: integer("sampling_config_id").references(
			() => samplingConfigs.id,
			{ onDelete: "set null" }
		),
		/**
		 * A `workflows` row (lane A4): only meaningful when the pair's drawing
		 * sheet takes a template payload (ComfyUI). Deleting the workflow
		 * clears it; the loadout keeps its pair.
		 */
		workflowId: integer("workflow_id").references(
			(): AnyPgColumn => workflows.id,
			{ onDelete: "set null" }
		),
		/**
		 * The workflow's dials as this loadout sets them (lane E2): variable
		 * name → value. Layered over the workflow's own defaults and under a
		 * step's override at dispatch; a key absent here reads the default.
		 * NULL = every dial at its default.
		 */
		workflowValues:
			json("workflow_values").$type<Record<string, unknown>>(),
		/** `fast` | `cheap` | `best` — a shipped declaration's soft preference. */
		tier: text("tier"),
		/** The transform this loadout is the default for (both sides or neither). */
		defaultForInput: text("default_for_input"),
		defaultForOutput: text("default_for_output"),
		/** The parent loadout this one is merged into; a cycle is refused on write. */
		mergedInto: integer("merged_into").references(
			(): AnyPgColumn => loadouts.id,
			{ onDelete: "set null" }
		),
		/**
		 * Meaningful only on a `text->audio` loadout: its **loadout voice**, the
		 * voicebank entry that narrates. Null = the loadout's first enabled entry
		 * (filled in by `ensureLoadoutVoice`).
		 */
		defaultVoiceId: integer("default_voice_id").references(
			(): AnyPgColumn => voicebankVoices.id,
			{ onDelete: "set null" }
		),
		/**
		 * Meaningful only on a `text->audio` loadout: the entry every speaker
		 * without a voice of its own gets. Null = **Auto**.
		 */
		otherSpeakersVoiceId: integer("other_speakers_voice_id").references(
			(): AnyPgColumn => voicebankVoices.id,
			{ onDelete: "set null" }
		),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("loadouts_owner_slug_unique").on(t.owner, t.slug),
		uniqueIndex("loadouts_default_pair_unique").on(
			t.defaultForInput,
			t.defaultForOutput
		),
		check(
			"loadouts_default_pair_check",
			sql`(${t.defaultForInput} IS NULL) = (${t.defaultForOutput} IS NULL)`
		)
	]
)

export const loadoutsRelations = relations(loadouts, ({ one }) => ({
	connection: one(connections, {
		fields: [loadouts.connectionId],
		references: [connections.id]
	}),
	connectionModel: one(connectionModels, {
		fields: [loadouts.connectionModelId],
		references: [connectionModels.id]
	}),
	samplingConfig: one(samplingConfigs, {
		fields: [loadouts.samplingConfigId],
		references: [samplingConfigs.id]
	})
}))

export type SelectLoadout = typeof loadouts.$inferSelect
export type InsertLoadout = typeof loadouts.$inferInsert

export const connectionsRelations = relations(connections, ({ many }) => ({
	/** The models reachable through this endpoint. An endpoint can reach many. */
	models: many(connectionModels)
}))

/**
 * Stop scripts attached to a connection (18 §4b) — the rides-along pattern.
 *
 * Stop behavior is usually a property of the *model*, not the story: "this
 * endpoint leaks ChatML", "this one echoes the speaker line" travel with the
 * endpoint, and every pipeline that runs against the connection — core's and
 * any extension's — inherits the guards with no wiring. Legal here because
 * stops are order-free (a min-reduction, 18 §5), so merging the connection's
 * set with a pipeline's chain needs no precedence rule.
 *
 * Only `core:script:text/stop@1` rows may attach — the entity layer refuses
 * anything else, because entity attachment is limited to operations whose
 * content actually flows through the entity (18 §4b's scope guard). `position`
 * is display order only; verdicts do not care.
 */
export const connectionScripts = pgTable(
	"connection_scripts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		connectionId: integer("connection_id")
			.notNull()
			.references(() => connections.id, { onDelete: "cascade" }),
		scriptId: integer("script_id")
			.notNull()
			.references(() => pipelineScripts.id, { onDelete: "cascade" }),
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("connection_scripts_pair_idx").on(
			t.connectionId,
			t.scriptId
		),
		index("connection_scripts_script_idx").on(t.scriptId)
	]
)

/**
 * The shape rules a stored story clock obeys, on every table that carries the
 * five `story_clock_*` columns (`lorebooks`, `lorebook_branches`, `sessions`,
 * `session_messages`, `attribute_values`).
 *
 * They are `clockColumns` / `clockProblem` (`state/storyTime.ts`) said to the
 * database, so a writer that skips those helpers is refused rather than
 * storing a clock no reader can order: the calendar narrows left to right (a
 * day needs a month, a month or a time of day needs a year — no year is no
 * clock at all), a time of day is 24-hour, and a minute needs an hour. The
 * same discipline as `entry_amendments_date_check` and the presence checks.
 *
 * ⚠ Calendar fit (a month 13, a day 31 in a 30-day month) is NOT here and
 * cannot be: it depends on the book's declared calendar, which is a JSON
 * column on another row. `assertDateLands` owns that half.
 */
function storyClockChecks(
	table: string,
	t: Record<
		| "storyClockYear"
		| "storyClockMonth"
		| "storyClockDay"
		| "storyClockHour"
		| "storyClockMinute",
		AnyPgColumn
	>
) {
	return clockShapeChecks(`${table}_story_clock`, {
		year: t.storyClockYear,
		month: t.storyClockMonth,
		day: t.storyClockDay,
		hour: t.storyClockHour,
		minute: t.storyClockMinute
	})
}

/**
 * The same four shape rules as `storyClockChecks`, for a clock whose five
 * columns carry a prefix (`scenes.opened_story_clock_*` /
 * `closed_story_clock_*`). `name` is the constraint-name stem.
 */
function clockShapeChecks(
	name: string,
	t: Record<"year" | "month" | "day" | "hour" | "minute", AnyPgColumn>
) {
	return [
		check(
			`${name}_day_check`,
			sql`(${t.month} IS NOT NULL OR ${t.day} IS NULL)`
		),
		check(
			`${name}_year_check`,
			sql`(${t.year} IS NOT NULL OR (${t.month} IS NULL AND ${t.hour} IS NULL))`
		),
		check(
			`${name}_hour_check`,
			sql`(${t.hour} IS NULL OR ${t.hour} BETWEEN 0 AND 23)`
		),
		check(
			`${name}_minute_check`,
			sql`(${t.minute} IS NULL OR (${t.hour} IS NOT NULL AND ${t.minute} BETWEEN 0 AND 59))`
		)
	]
}

export const lorebooks = pgTable(
	"lorebooks",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		// Stable, DB-generated identity for export/import dedup — never
		// user-edited or regenerated. Backfills automatically on migration
		// (default value applies to existing rows too), so there's no app-side
		// generation or backfill script anywhere. Matches the existing
		// userTokens.id column's exact pattern.
		uuid: uuid("uuid")
			.notNull()
			.default(sql`(gen_random_uuid ())`),
		name: text("name").notNull(),
		description: text("description").notNull().default(""),
		/**
		 * The book's **cover image** — its one picture, drawn square in the
		 * list and before its name in the header. A role pointer, a real FK
		 * `ON DELETE SET NULL` like `characters.avatar_media_id`; the file is
		 * **lorebook-owned media** (`files.lorebook_id`), so it never shows in
		 * a card's gallery. ⚠ Not a cast member's face.
		 */
		coverMediaId: integer("cover_media_id").references(() => files.id, {
			onDelete: "set null"
		}),
		/**
		 * 🚧 The book's own **lore write mode** (owner ruling 2026-10-21:
		 * "Personal > Lorebook > Session"): how much sessions may write to THIS
		 * book — `full` · `review` · `off`. It only ever tightens: a session
		 * writes at the stricter of its owner's own mode
		 * (`user_settings.lore_write_mode`, else the pub's) and this one
		 * (`bookLoreWriteMode`). `full`, the default, leaves the owner's mode
		 * as the answer, so every book that existed before reads as it did.
		 */
		loreWriteMode: text("lore_write_mode").notNull().default("full"),
		/**
		 * 🚧 The **book kind** (PLAN-lorebook-kinds §B, ruled 2026-10-21):
		 * `book` — a lorebook, the default and every row before kinds — or
		 * `starter_kit`, an **admin kit**: a static template an admin saved or
		 * cloned, copied whole into a new lorebook (or a session's notes) when
		 * someone starts from it (`lorebooks/starterKits.ts`). A kit is never
		 * read into a session, never written by one, never shared and never on
		 * anyone's shelf as a book; its owner (`user_id`, the admin who made it)
		 * edits it in place with the ordinary lorebook sockets. ⚠ Shipped kits
		 * (an SDK primer) are not rows at all. A session's notes are not a
		 * kind: they are `session_id`.
		 */
		kind: text("kind").notNull().default("book"),
		extraJson: json("extra_json")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }), // FK to users.id
		// Monotonic per-lorebook counter for {{char:N}} token numbers — never
		// decrements, even after a binding is deleted, so a number is never
		// reused within a lorebook (same never-reuse guarantee as before,
		// just scoped per lorebook instead of derived from the binding row's
		// own global id). Every binding-creation call site atomically
		// increments this via an UPDATE...RETURNING in the same transaction
		// as the insert — see deriveNextBindingToken() in
		// lorebookBindingToken.ts.
		nextBindingNumber: integer("next_binding_number").notNull().default(1),
		/**
		 * The book's declared story calendar (`StoryCalendar`, SDK
		 * `storyTime.ts`): month names and lengths, weekdays, a leap rule, eras
		 * and a year label. NULL = **free-form**, the bottom rung and every
		 * book's default — dates are labels that sort, spelled as they always
		 * were, and nothing rolls over (DESIGN-story-time §0, P5).
		 *
		 * ⚠ Spelling and stepping only. Ordering never reads it: dates are
		 * validated against it at entry, so the parts' own order is the order
		 * of days and there is still one comparator.
		 */
		storyCalendar: json("story_calendar").$type<StoryCalendar | null>(),
		/**
		 * 🚧 The book's **Timeline** switch (owner, 2026-11-14). On: dates on
		 * entries, dated changes, history entries, the calendar and the story
		 * clock work as `docs/lorebook-time.md` says. Off: the book is read as
		 * it stands now, written undated, and its story time does not move;
		 * nothing dated is deleted, so switching on brings it all back. Lines
		 * are not part of it. Read only through `lorebooks/timeline.ts`.
		 * `lorebooks/timelinePass.ts` sets it once for existing books from what
		 * they store.
		 */
		timelineEnabled: boolean("timeline_enabled").notNull().default(true),
		/** Main's clock. A branch's is on `lorebook_branches`. */
		/**
		 * The story's clock — where the story currently stands on this line
		 * (DESIGN-story-time §3), in the book's own calendar. All NULL = no
		 * stored clock: the present is the newest history entry on the line,
		 * which is what it always was. A pin is a history entry; the clock is
		 * not a pin and is never drawn as one. ⚠ A branch never inherits
		 * main's clock (`state/storyTime.ts`).
		 */
		storyClockYear: integer("story_clock_year"),
		storyClockMonth: integer("story_clock_month"),
		storyClockDay: integer("story_clock_day"),
		/** Optional time of day on the clock, 24-hour. */
		storyClockHour: integer("story_clock_hour"),
		storyClockMinute: integer("story_clock_minute"),
		/**
		 * 🚧 The book's **primary ruleset** (PLAN-rulesets §4, §31): the rules
		 * its world is told by. Never NULL — "no ruleset" and Story are one
		 * state, so every book that existed before rulesets reads Story by
		 * this column's default, and that default IS the upgrade (0104; no
		 * approval: Story is the book as it already was). A session attached
		 * at creation adopts it.
		 */
		primaryRuleset: text("primary_ruleset")
			.notNull()
			.default("core:ruleset/freeform@1"),
		/**
		 * 🚧 The ruleset version this book adopted (§23): a pin, compared with
		 * the registry's to say "update available" — never moved on its own.
		 * NULL = no pin yet (follows the installed version).
		 */
		rulesetVersion: text("ruleset_version"),
		/**
		 * 🚧 Set only on a **session's own notes** (PLAN-rulesets §26, ruled
		 * 2026-10-16; the *own book*, said in the UI as Session notes): the book
		 * a session writes world structure to when it has no lorebook, or may
		 * not write the one it has. Managed by the session alone
		 * (`$lib/server/lorebooks/ownBook.ts`): created on the first write,
		 * hidden from every listing and picker (`session_id IS NULL` there),
		 * readable and writable by the session's members and nobody else.
		 * "Create lorebook from session" clears it, which is the whole of
		 * making it a real book.
		 *
		 * 🚧 A plain int, no FK (0146, ★cv-time-1; owner: "the notes outlive
		 * the parent while any patron rides them"): `sessions:delete` purges
		 * the book (`purgeOwnBookOf`) unless a live session's
		 * `branch_ancestry` names the deleted session — a branch still reads
		 * its never-surfaced notes — and the last such branch's delete purges
		 * it. A boot sweep removes any own book whose session is gone and that
		 * no live ancestry names. Identity ids are never reused, so the
		 * unique index below still holds.
		 */
		sessionId: integer("session_id"),
		/**
		 * 🚧 The real book a session's own notes overlay (§26): set while the
		 * session reads an attached lorebook it may not write (Review, Off, a
		 * book it does not own), so these notes are the session's DIFF on it
		 * and a reading takes the union. NULL on every real book, and on
		 * notes that are the session's whole world. Cascade: the overlay
		 * means nothing without its book.
		 */
		overlayOf: integer("overlay_of").references(
			(): AnyPgColumn => lorebooks.id,
			{ onDelete: "cascade" }
		),
		/**
		 * 🚧 A **surfaced book**'s session (owner ★B-3, 2026-11-08): the
		 * session whose own notes **Share as a lorebook** turned into this
		 * book. Only that session, its branches and its next chapters read it
		 * directly; any other new session starts on a copy. Set only by
		 * `shareAsLorebook`; NULL on every other book (and on books shared
		 * before this column: nothing recorded where they came from). SET
		 * NULL: when the session goes the book becomes an ordinary lorebook.
		 */
		surfacedFromSessionId: integer("surfaced_from_session_id").references(
			(): AnyPgColumn => sessions.id,
			{ onDelete: "set null" }
		),
		/**
		 * 🚧 The book's **lorebook annex** (M0, SHAPES L9): owner →
		 * document, the session annex's model (`sessions.annex`) at book scope —
		 * world-level engine state that is neither an attribute nor prose.
		 * Written through `core:outlet/set-lorebook-annex@1` and the fields an
		 * owner declares `annexField({ scope: 'lorebook' })`; a write from a
		 * session is a `lore_imprints` row (subject `annex`). ⚠ Not an entry,
		 * not a save.
		 */
		annex: jsonb("annex")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/** 🚧 Who, besides pipelines, may see each lorebook annex value: owner → key → participant references (as `sessions.annex_audiences`). */
		annexAudiences: jsonb("annex_audiences")
			.notNull()
			.default({})
			.$type<Record<string, Record<string, string[]>>>(),
		/** 🚧 (M2b) Each owner's **annex document version** on this book, `{ owner: count }` (`sessions/annexVersions.ts`); `set-lorebook-annex`'s `base` compares against it. */
		annexVersions: jsonb("annex_versions")
			.notNull()
			.default({})
			.$type<Record<string, number>>(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => sql`(CURRENT_TIMESTAMP)`)
	},
	(table) => [
		index("lorebooks_user_id_idx").on(table.userId),
		// A session's own notes, found by their session — and the session
		// delete's cascade. Partial: every real book is NULL here.
		uniqueIndex("lorebooks_session_id_idx")
			.on(table.sessionId)
			.where(sql`${table.sessionId} IS NOT NULL`),
		index("lorebooks_overlay_of_idx")
			.on(table.overlayOf)
			.where(sql`${table.overlayOf} IS NOT NULL`),
		check(
			"lorebooks_kind_check",
			sql`${table.kind} IN ('book', 'starter_kit')`
		),
		check(
			"lorebooks_lore_write_mode_check",
			sql`${table.loreWriteMode} IN ('full', 'review', 'off')`
		),
		// Unique per-owner, not globally — two different users legitimately
		// importing the same shared lorebook file must each be able to own a
		// row stamped with that file's uuid.
		uniqueIndex("lorebooks_uuid_idx").on(table.userId, table.uuid),
		...storyClockChecks("lorebooks", table)
	]
)

export const lorebooksRelations = relations(lorebooks, ({ many, one }) => ({
	/**
	 * Every entry of every declared type.
	 *
	 * ⚠ The three relations this replaces — `worldLoreEntries`,
	 * `characterLoreEntries`, `historyEntries` — are gone rather than
	 * repointed. A Drizzle relation is a table, not a table plus a predicate,
	 * so a repointed `worldLoreEntries` would have returned history too and
	 * every `with: { worldLoreEntries: true }` in the codebase would have gone
	 * on compiling while quietly meaning something else. Removing them makes
	 * each of those a type error instead, which is the only way a rename of
	 * this size is safe.
	 */
	lorebookEntries: many(lorebookEntries),
	scenes: many(scenes),
	user: one(users, {
		fields: [lorebooks.userId],
		references: [users.id]
	}),
	lorebookBindings: many(lorebookBindings),
	lorebookTags: many(lorebookTags),
	/** The file behind `coverMediaId`, joined `{ uuid, rev, frame }`. */
	coverMedia: one(files, {
		fields: [lorebooks.coverMediaId],
		references: [files.id]
	})
}))

/**
 * The digest a GENERATED `embed_text_hash` column stores: sha-256 of the text's
 * UTF-8, first 16 hex characters — `textDigest` in
 * `embedding/vectorizationQueue.ts`, and the digest every vector's source hash
 * records.
 *
 * ⚠ `decode(replace(…, '\', '\\'), 'escape')` is the text's UTF-8 bytes, as
 * `convert_to(…, 'UTF8')` gives them — which Postgres marks STABLE and so
 * refuses in a generated column. Doubling every backslash leaves `escape`
 * decoding nothing else, and the server encoding is UTF-8, so the bytes and
 * the hash are the same (`lorebook_entries.embed_text_hash` spells it inline).
 */
const embedTextDigest = (text: string) =>
	sql.raw(
		`left(encode(sha256(decode(replace(${text}, '\\', '\\\\'), 'escape')), 'hex'), 16)`
	)

export const lorebookBindings = pgTable(
	"lorebook_bindings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		/**
		 * 🚧 The **cast member lock**: while true no run changes this member's
		 * words, durable sheet or art; read only through
		 * `castMemberLockedAgainstRuns` (`shared/lorebooks/runLocks.ts`).
		 */
		castMemberLock: boolean("cast_member_lock").notNull().default(false),
		/**
		 * The person who made this cast member (a guest naming their seat, the
		 * owner adding one by hand or for someone, a copy's or an import's
		 * maker); null when a run or a plugin made it, or for a member stored
		 * before the column. Not the book's owner.
		 */
		createdBy: integer("created_by").references(() => users.id, {
			onDelete: "set null"
		}),
		/**
		 * The shared card a guest's copy was made from (`copySharedCard`), set
		 * only there. Read only to refuse a second copy and to hide the offer.
		 * Not `character_id` (the member is card-less; this is no link). Never
		 * read for content, never joined to show the sharer anything, never
		 * read by a client: the cast rows the lorebook events send carry null
		 * (`castMemberRowsOf`). Null for every other member, and for copies made
		 * before the column (not back-filled).
		 */
		copiedFromCharacterId: integer("copied_from_character_id").references(
			() => characters.id,
			{ onDelete: "set null" }
		),
		// ⚠ No `persona_id`: a persona is a character, so a persona binding IS
		// a character binding and `character_id` is the only bound arc.
		// The member's **cast tag**, `{{char:N}}` — the one spelling every
		// writer stores (0200 normalized the deprecated `{char:N}`), unique in
		// its book (`lorebook_bindings_binding_unique`). N comes from
		// `lorebooks.next_binding_number` and is never reissued. See
		// `utils/castTags.ts`.
		binding: text("binding").notNull(),
		// ── Narrative-graph fields (merged in from the former narrativeNodes
		// table — every binding is also this character's graph presence now;
		// see plan doc for the merge rationale) ──────────────────────────────
		sceneId: integer("scene_id").references(() => scenes.id, {
			onDelete: "set null"
		}),
		historyEntryId: integer("history_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		// Display name — kept in sync with the bound character's own name when
		// characterId is set (see syncLorebookBindings* helpers);
		// user/LLM-set directly for unbound/background rows.
		name: text("name").notNull().default(""),
		nodeState: text("node_state")
			.notNull()
			.default("active")
			.$type<NodeState>(),
		nodeVisibility: text("node_visibility")
			.notNull()
			.default("normal")
			.$type<NodeVisibility>(),
		// Kept in sync with the bound character's own aliases, same as `name`
		// above.
		aliases: json("aliases").notNull().default([]).$type<string[]>(),
		// Identities absorbed via narrativeGraph:mergeNode ("absorb"), kept
		// deliberately separate from `aliases` — `aliases` is a one-directional
		// sync target from the bound character (see above), a full
		// REPLACE on every entity edit; an absorbed name written directly into
		// `aliases` would silently vanish the next time that sync fires. This
		// column is never touched by the sync helpers, so an absorbed identity
		// survives regardless of how many times the bound entity is edited
		// afterward. Every consumer that reads `aliases` for name-matching or
		// display must union it with this column — see
		// availableSceneCast.ts's collectAliases().
		absorbedAliases: json("absorbed_aliases")
			.notNull()
			.default([])
			.$type<string[]>(),
		summary: text("summary"),
		/**
		 * The **sprite set** this cast member is shown in (DESIGN-sprites §2.2)
		 * — a set NAME on whichever card the member resolves to, never an id,
		 * because a card-swap amendment must resolve the same name against the
		 * NEW card's sets. The base value; `cast_amendments.fields.spriteSet`
		 * overlays it at dates, like every other amendable cast field. Null =
		 * the card's default set. A name the resolved card has no set by is
		 * kept as written and falls back to the default set at render — the
		 * receipt says so; nothing clears it.
		 */
		spriteSet: text("sprite_set"),
		// ── Retold fields (PLAN-cast-retold-fields-2026-10-13) ───────────────
		// The card is a starter; a member may tell some of its fields in its
		// own words. Each column below is read INSTEAD of the card's value only
		// while `retold[field] === true`; otherwise the card reads through and
		// the column is kept untouched (toggling off hides, never discards).
		// All of them, and `retold` itself, are amendable at dates.
		description: text("description"),
		personality: text("personality"),
		scenario: text("scenario"),
		firstMessage: text("first_message"),
		alternateGreetings: json("alternate_greetings")
			.notNull()
			.default([])
			.$type<string[]>(),
		exampleDialogues: text("example_dialogues"),
		/**
		 * The member's **face** — the picture this member is drawn with while
		 * `retold.face` is true: a gallery image of the member's card, or a
		 * lorebook-owned upload (`files.lorebook_id`). ⚠ Not a *portrait* (the
		 * picture pipeline) and not the card's *avatar*. SET NULL, the
		 * `characters.avatarMediaId` precedent: deleting a file must not
		 * delete the member wearing it.
		 */
		faceMediaId: integer("face_media_id").references(() => files.id, {
			onDelete: "set null"
		}),
		/**
		 * Which card fields this member **retells** — `true` = the member's own
		 * column is read, `false`/absent = the card's value reads through.
		 * `{}` (the default) leaves every session read byte-identical to the
		 * card. ⚠ Not an *override* (config scope), not an *amendment* (a dated
		 * overlay — these flags are themselves amendable), not *diverged*.
		 */
		retold: json("retold").notNull().default({}).$type<RetoldFlags>(),
		/**
		 * The member's **own name** and **own nickname** in this book
		 * (playtest §0-D, ruled 2026-11-04): shown over the card's, in this
		 * book only; the card keeps its own. NULL = the card's reads through
		 * (a blank save stores NULL). Read only through
		 * `shared/lorebooks/memberIdentity.ts`; `name` above is the synced
		 * shown name, which applies these. Not amendable, not a retold field
		 * (no flag), and refused on a provided book (`markedBook`).
		 */
		ownName: text("own_name"),
		ownNickname: text("own_nickname"),
		embedding: real("embedding").array(),
		embeddingModel: text("embedding_model"),
		/**
		 * The hash of the text `embedding` was computed over — the vector's
		 * own fact. Staleness is this disagreeing with `embed_text_hash`.
		 */
		embeddingSourceHash: text("embedding_source_hash"),
		/**
		 * The hash of what the embedding queue embeds for this member NOW —
		 * `bindingEmbedText`: the name, and the summary under it when there
		 * is one. GENERATED, so no writer can leave it behind. Not a second
		 * `embedding_source_hash` (NOMENCLATURE R1): that one is what the
		 * vector was made from, this is what it would be made from now.
		 */
		embedTextHash: text("embed_text_hash")
			.notNull()
			.generatedAlwaysAs(
				embedTextDigest(
					`CASE WHEN coalesce("summary", '') <> '' THEN "name" || chr(10) || "summary" ELSE "name" END`
				)
			),
		vectorizedAt: timestamp("vectorized_at"),
		// Parent binding — set when this row is an alias/child of another
		// (2-level max), from graph-merge operations.
		parentNodeId: integer("parent_node_id").references(
			(): AnyPgColumn => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		/**
		 * 🚧 The attached book's member this own-book row holds a session's
		 * writes about (plan §27 A); null on every other row. ⚠ Not
		 * `lorebooks.overlay_of` (the own BOOK's attached book): the same
		 * relation one level down, member to member.
		 */
		overlayOf: integer("overlay_of").references(
			(): AnyPgColumn => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		/**
		 * 🚧 The member's own timbre, the same shape as a card's
		 * `characters.extensions.serenepub.timbre` (`CharacterTimbreInput`,
		 * `$lib/shared/characters/timbre`), read over its card's; null = the
		 * card's reads through. Members carry voice, own over card (owner
		 * 2026-11-05). Readers come in S2.
		 */
		timbre: json("timbre").$type<CharacterTimbreInput | null>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(table) => ({
		// One binding per person per book (ruling 2026-09-12: cast members
		// arrive from the session on their own, so a second row for the same
		// person was never a decision a user made).
		//
		// PARTIAL, not composite. A plain (lorebook_id, character_id) unique
		// index could never fire for the rows that need it excluded:
		// `character_id` is NULL on a background row, NULL is distinct from
		// NULL, and the index is not nullsNotDistinct — so every unbound
		// duplicate would pass it while the bound ones were constrained by
		// accident. Excluding the NULL side is what makes the constraint real.
		// Background rows (no character) stay unconstrained, which is correct:
		// they are named, not bound, and their names dedupe through
		// resolveOrCreateBindingByName.
		uniqueCharacterBinding: uniqueIndex(
			"lorebook_bindings_character_unique"
		)
			.on(table.lorebookId, table.characterId)
			.where(sql`"character_id" IS NOT NULL`),
		// One member per cast tag per book (A16). Without it an entry save
		// could mint a blank member on the tag of one a merge had absorbed,
		// and undoMerge then put the absorbed one back beside it — two
		// members answering to one `{{char:N}}`. 0200 renumbered the
		// duplicates this refuses before it was created.
		uniqueTag: uniqueIndex("lorebook_bindings_binding_unique").on(
			table.lorebookId,
			table.binding
		),
		lorebookIdIdx: index("lorebook_bindings_lorebook_id_idx").on(
			table.lorebookId
		),
		characterIdIdx: index("lorebook_bindings_character_id_idx").on(
			table.characterId
		),
		// Foreign-key targets a scene, history entry or parent delete sets
		// null (plan D). Partial — most members carry none.
		sceneIdIdx: index("lorebook_bindings_scene_id_idx")
			.on(table.sceneId)
			.where(sql`${table.sceneId} IS NOT NULL`),
		historyEntryIdIdx: index("lorebook_bindings_history_entry_id_idx")
			.on(table.historyEntryId)
			.where(sql`${table.historyEntryId} IS NOT NULL`),
		parentNodeIdIdx: index("lorebook_bindings_parent_node_id_idx")
			.on(table.parentNodeId)
			.where(sql`${table.parentNodeId} IS NOT NULL`),
		overlayOfIdx: index("lorebook_bindings_overlay_of_idx")
			.on(table.overlayOf)
			.where(sql`${table.overlayOf} IS NOT NULL`)
	})
)

export const lorebookBindingsRelations = relations(
	lorebookBindings,
	({ one, many }) => ({
		lorebook: one(lorebooks, {
			fields: [lorebookBindings.lorebookId],
			references: [lorebooks.id]
		}),
		character: one(characters, {
			fields: [lorebookBindings.characterId],
			references: [characters.id]
		}),
		/** Entries anchored to this binding — character lore's privacy anchor. */
		anchoredEntries: many(lorebookEntries),
		/** Scenes this binding appears in, via the scene_characters join. */
		sceneAppearances: many(sceneCharacters),
		// ── Narrative-graph relations (merged in from the former
		// narrativeNodes table — see the merge plan) ────────────────────────
		scene: one(scenes, {
			fields: [lorebookBindings.sceneId],
			references: [scenes.id]
		}),
		historyEntry: one(lorebookEntries, {
			fields: [lorebookBindings.historyEntryId],
			references: [lorebookEntries.id]
		}),
		parentNode: one(lorebookBindings, {
			fields: [lorebookBindings.parentNodeId],
			references: [lorebookBindings.id],
			relationName: "nodeAliases"
		}),
		aliasChildren: many(lorebookBindings, { relationName: "nodeAliases" }),
		/** 🚧 The member's cast versions (plan §32 §1). */
		versions: many(characterVersions),
		outgoingRelationships: many(narrativeRelationships, {
			relationName: "fromNode"
		}),
		incomingRelationships: many(narrativeRelationships, {
			relationName: "toNode"
		})
	})
)

// Audit log for narrativeGraph:mergeNode ("absorb") — a consolidating,
// destructive operation (deletes the absorbed row, rewrites its
// references onto the survivor). This is what makes that safe: enough of
// the absorbed row's state and every rewrite/deletion performed is
// recorded here to reverse a mistaken absorb via narrativeGraph:undoMerge.
export const bindingMergeLogs = pgTable(
	"binding_merge_logs",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		// Nullable: once the survivor is itself deleted or absorbed elsewhere,
		// the log entry stays as a record; undo is unavailable.
		survivorId: integer("survivor_id").references(
			() => lorebookBindings.id,
			{
				onDelete: "set null"
			}
		),
		// Full field snapshot of the absorbed row (including its own binding
		// token) — enough to re-INSERT it verbatim on undo.
		absorbedSnapshot: json("absorbed_snapshot")
			.notNull()
			.$type<Record<string, unknown>>(),
		// Relationship rows whose fromNodeId/toNodeId were rewritten from the
		// absorbed id to the survivor's — {id, oldFromNodeId, oldToNodeId} so
		// undo can point them back. Either id is null where that end of the
		// edge is an entry rather than a binding: a merge rewrites the cast
		// endpoints of an edge and leaves the entry ones alone.
		relationshipRewrites: json("relationship_rewrites")
			.notNull()
			.default([])
			.$type<
				{
					id: number
					oldFromNodeId: number | null
					oldToNodeId: number | null
				}[]
			>(),
		// Full row snapshots of relationships deleted outright (self-loops
		// created by the rewrite, or third-party duplicates) — undo re-inserts
		// these rather than trying to re-derive them.
		deletedRelationships: json("deleted_relationships")
			.notNull()
			.default([])
			.$type<Record<string, unknown>[]>(),
		// Pre-merge cast for every scene whose rows referenced the absorbed id —
		// undo restores these recorded values directly rather than
		// reverse-computing the rewrite.
		//
		// ⚠ The two halves are NOT the same kind of thing.
		// `participantCharacters` is the stored decision, read off
		// `scene_characters`, and undo writes it back. `mentionedCharacters` is
		// the value DERIVED from annotations at the moment of the merge, frozen
		// here because a merge log is a point-in-time record and re-deriving it
		// later would answer about a vocabulary this merge never saw. Undo does
		// NOT write it back: the derivation reverts on its own once the absorbed
		// binding is recreated and its lent aliases are stripped, so restoring
		// rows nothing reads would be work that only looks like an answer.
		sceneSnapshots: json("scene_snapshots").notNull().default([]).$type<
			{
				sceneId: number
				participantCharacters: number[]
				mentionedCharacters: number[]
			}[]
		>(),
		// Exact strings appended to the survivor's absorbedAliases by this
		// merge — undo removes precisely these, not a guess.
		absorbedAliasesAdded: json("absorbed_aliases_added")
			.notNull()
			.default([])
			.$type<string[]>(),
		// characterLoreEntries reassigned from the absorbed row to the
		// survivor — undo moves these back to the recreated absorbed row.
		reassignedCharacterLoreEntryIds: json(
			"reassigned_character_lore_entry_ids"
		)
			.notNull()
			.default([])
			.$type<number[]>(),
		// lorebookBindings rows whose parentNodeId pointed at the absorbed row,
		// reassigned to the survivor — without this, those alias-children would
		// otherwise be silently orphaned (parentNodeId SET NULL by the FK) when
		// the absorbed row is deleted, and undo would have no way to restore the
		// link. Undo moves these back to point at the recreated absorbed row.
		reassignedChildNodeIds: json("reassigned_child_node_ids")
			.notNull()
			.default([])
			.$type<number[]>(),
		// The merge's **undo notes** for cast tags (A16): one per lore text
		// column the merge rewrote from the absorbed member's `{{char:N}}` to
		// the survivor's — `utils/castTags.ts` `CastTagRewrite`. Only the text
		// BEFORE is kept: its tags where the absorbed member stood are the
		// positions the merge rewrote, and undo puts them back while the text
		// around them is unchanged (an edit since keeps the survivor's tag and
		// is counted). A delete writes its member's name into `before` as into
		// the row; an undo appends notes here for text it restored naming this
		// merge's absorbed member. Empty on logs written before A16.
		tagRewrites: json("tag_rewrites").notNull().default([]).$type<
			{
				site: string
				id: number
				column: string
				from: number
				to: string
				before: unknown
			}[]
		>(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(table) => [
		index("binding_merge_logs_lorebook_id_idx").on(table.lorebookId),
		// The survivor's delete sets it null (plan D).
		index("binding_merge_logs_survivor_id_idx")
			.on(table.survivorId)
			.where(sql`${table.survivorId} IS NOT NULL`)
	]
)

export const bindingMergeLogsRelations = relations(
	bindingMergeLogs,
	({ one }) => ({
		lorebook: one(lorebooks, {
			fields: [bindingMergeLogs.lorebookId],
			references: [lorebooks.id]
		}),
		user: one(users, {
			fields: [bindingMergeLogs.userId],
			references: [users.id]
		}),
		survivor: one(lorebookBindings, {
			fields: [bindingMergeLogs.survivorId],
			references: [lorebookBindings.id]
		})
	})
)

// Sticky "not a duplicate" dismissals for the proactive duplicate-review
// affordance (see availableSceneCast.ts's findDuplicateCandidates) — a
// dismissed pair is never re-flagged for this lorebook, even across
// future graph builds. Always stored with bindingIdA < bindingIdB so a
// pair is looked up the same way regardless of which order it was found.
export const dismissedDuplicatePairs = pgTable(
	"dismissed_duplicate_pairs",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		bindingIdA: integer("binding_id_a")
			.notNull()
			.references(() => lorebookBindings.id, { onDelete: "cascade" }),
		bindingIdB: integer("binding_id_b")
			.notNull()
			.references(() => lorebookBindings.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(table) => ({
		uniquePair: uniqueIndex("dismissed_duplicate_pairs_unique").on(
			table.lorebookId,
			table.bindingIdA,
			table.bindingIdB
		)
	})
)

export const tags = pgTable(
	"tags",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		name: text("name").notNull(), // Tag name (unique per user, case-insensitive)
		description: text("description"),
		colorPreset: text("color_preset")
			.notNull()
			.default("preset-filled-primary-500") // Color preset for the tag
	},
	(table) => [
		index("tags_user_id_idx").on(table.userId),
		uniqueIndex("tags_user_id_name_unique").on(
			table.userId,
			sql`lower(${table.name})`
		)
	]
)

export const tagsRelations = relations(tags, ({ many, one }) => ({
	user: one(users, {
		fields: [tags.userId],
		references: [users.id]
	}),
	characterTags: many(characterTags),
	lorebookTags: many(lorebookTags),
	sessionTags: many(sessionTags)
}))

export const characterTags = pgTable(
	"character_tags",
	{
		characterId: integer("character_id")
			.notNull()
			.references(() => characters.id, { onDelete: "cascade" }), // FK to characters.id
		tagId: integer("tag_id")
			.notNull()
			.references(() => tags.id, { onDelete: "cascade" }) // FK to tags.id
	},
	(t) => [
		// Without this, nothing stopped the same (characterId, tagId) pair
		// being inserted repeatedly (a double-click/retry), silently
		// duplicating the association and inflating counts anywhere that
		// renders a tag list — matches the composite unique PKs already used
		// on sessionCharacters/sessionPersonas/sessionGuests for the same reason.
		uniqueIndex("character_tags_unique").on(t.characterId, t.tagId)
	]
)

export const characterTagsRelations = relations(characterTags, ({ one }) => ({
	character: one(characters, {
		fields: [characterTags.characterId],
		references: [characters.id]
	}),
	tag: one(tags, {
		fields: [characterTags.tagId],
		references: [tags.id]
	})
}))

// ⚠ No `persona_tags`: a persona is a character, so its labels are that
// character's labels and `character_tags` above is the only join.

/**
 * A named group of a card's **sprites** — an outfit, an age, a form
 * (DESIGN-sprites §1, §3.1). SillyTavern calls this a *sprite folder
 * override*; RisuAI has only the one flat list, which imports as the default
 * set.
 *
 * ⚠ **Sprites belong to the CARD** (§2.1): art is the reusable asset's, it
 * travels in a CHARX, and a card shared by two books shows the same art in
 * both. What a *cast member* decides is which set is shown, by the amendable
 * cast field `spriteSet` — a set NAME, resolved against whichever card the
 * member resolves to, which is why `name` is unique per character and is the
 * key other rows use.
 *
 * Exactly one set per character is the default (`is_default`, enforced by the
 * partial unique index). It is created the first time a card gains a sprite.
 *
 * 🚧 A set belongs to a card **or** to a cast member (`cast_member_id`;
 * members carry sprites, own over card, owner 2026-11-05) — exactly one.
 */
export const spriteSets = pgTable(
	"sprite_sets",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "cascade"
		}),
		/**
		 * 🚧 A cast member's own set (members carry sprites, own over card,
		 * owner 2026-11-05); exactly one of `character_id` / `cast_member_id`
		 * is set.
		 */
		castMemberId: integer("cast_member_id").references(
			() => lorebookBindings.id,
			{ onDelete: "cascade" }
		),
		name: text("name").notNull(),
		isDefault: boolean("is_default").notNull().default(false),
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("sprite_sets_character_name_idx").on(t.characterId, t.name),
		uniqueIndex("sprite_sets_one_default_idx")
			.on(t.characterId)
			.where(sql`${t.isDefault}`),
		uniqueIndex("sprite_sets_cast_member_name_idx").on(
			t.castMemberId,
			t.name
		),
		uniqueIndex("sprite_sets_cast_member_one_default_idx")
			.on(t.castMemberId)
			.where(sql`${t.isDefault}`),
		check(
			"sprite_sets_one_owner_check",
			sql`(${t.characterId} IS NULL) <> (${t.castMemberId} IS NULL)`
		)
	]
)

/**
 * One **sprite**: a labelled image a card can show (DESIGN-sprites §0, §3.1).
 *
 * `label` is the **sprite label** exactly as the card authored it, trimmed
 * and case-folded — never mapped onto a fixed vocabulary, because real packs
 * hold `swimsuit` and `sleeping` beside `joy`. Several rows under one label
 * are **variants** (SillyTavern's `joy.png`, `joy-2.png`), ordered by
 * `position`.
 *
 * `file_id` is a **role pointer** into `files` — a real FK, `ON DELETE SET
 * NULL`, exactly like `characters.avatar_media_id` (see the `files` doc for
 * why a role is an inbound FK and provenance is not). A row whose file is gone
 * is an **empty sprite**: a slot the editor shows waiting for an image.
 */
export const sprites = pgTable(
	"sprites",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		spriteSetId: integer("sprite_set_id")
			.notNull()
			.references(() => spriteSets.id, { onDelete: "cascade" }),
		label: text("label").notNull(),
		position: integer("position").notNull().default(0),
		fileId: integer("file_id").references((): AnyPgColumn => files.id, {
			onDelete: "set null"
		}),
		/** Where it came from: `card` · `upload` · `sillytavern` · `generated`. */
		source: text("source").notNull().default("upload"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("sprites_set_label_position_idx").on(
			t.spriteSetId,
			t.label,
			t.position
		),
		index("sprites_file_idx").on(t.fileId)
	]
)

export const spriteSetsRelations = relations(spriteSets, ({ one, many }) => ({
	character: one(characters, {
		fields: [spriteSets.characterId],
		references: [characters.id]
	}),
	castMember: one(lorebookBindings, {
		fields: [spriteSets.castMemberId],
		references: [lorebookBindings.id]
	}),
	sprites: many(sprites)
}))

export const spritesRelations = relations(sprites, ({ one }) => ({
	spriteSet: one(spriteSets, {
		fields: [sprites.spriteSetId],
		references: [spriteSets.id]
	}),
	file: one(files, {
		fields: [sprites.fileId],
		references: [files.id]
	})
}))

/**
 * 🚧 A cast member's **gallery**: the pictures the member has as its own, one
 * row per (member, file). The file is a **role** (like a sprite's `file_id`),
 * never provenance. Ordered by `position`, as a card's gallery is by
 * `files.position`. A file deleted takes its rows (no empty gallery slot,
 * unlike an empty sprite); the member deleted takes its rows.
 *
 * Not the card's gallery (`files.character_id`), and not lorebook-owned media
 * (`files.lorebook_id`, a book's uploads). `files` is unique on (user, hash),
 * so one image cannot sit in a card's gallery and two members' galleries
 * through a column on `files` — hence a link table. Owner ★2, 2026-11-08;
 * plan §34.2.
 */
export const castMemberFiles = pgTable(
	"cast_member_files",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		castMemberId: integer("cast_member_id")
			.notNull()
			.references(() => lorebookBindings.id, { onDelete: "cascade" }),
		fileId: integer("file_id")
			.notNull()
			.references((): AnyPgColumn => files.id, { onDelete: "cascade" }),
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("cast_member_files_member_file_uq").on(
			t.castMemberId,
			t.fileId
		),
		index("cast_member_files_file_idx").on(t.fileId)
	]
)

export const castMemberFilesRelations = relations(
	castMemberFiles,
	({ one }) => ({
		castMember: one(lorebookBindings, {
			fields: [castMemberFiles.castMemberId],
			references: [lorebookBindings.id]
		}),
		file: one(files, {
			fields: [castMemberFiles.fileId],
			references: [files.id]
		})
	})
)

export const lorebookTags = pgTable(
	"lorebook_tags",
	{
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }), // FK to lorebooks.id
		tagId: integer("tag_id")
			.notNull()
			.references(() => tags.id, { onDelete: "cascade" }) // FK to tags.id
	},
	(t) => [uniqueIndex("lorebook_tags_unique").on(t.lorebookId, t.tagId)]
)

export const lorebookTagsRelations = relations(lorebookTags, ({ one }) => ({
	lorebook: one(lorebooks, {
		fields: [lorebookTags.lorebookId],
		references: [lorebooks.id]
	}),
	tag: one(tags, {
		fields: [lorebookTags.tagId],
		references: [tags.id]
	})
}))

export const sessionTags = pgTable(
	"session_tags",
	{
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }), // FK to sessions.id
		tagId: integer("tag_id")
			.notNull()
			.references(() => tags.id, { onDelete: "cascade" }) // FK to tags.id
	},
	(t) => [uniqueIndex("session_tags_unique").on(t.sessionId, t.tagId)]
)

export const sessionTagsRelations = relations(sessionTags, ({ one }) => ({
	session: one(sessions, {
		fields: [sessionTags.sessionId],
		references: [sessions.id]
	}),
	tag: one(tags, {
		fields: [sessionTags.tagId],
		references: [tags.id]
	})
}))

/**
 * A user-made grouping of characters in the library.
 *
 * **Not a tag.** A tag is a many-to-many label and a character wears as many as
 * it likes; a folder is exclusive — one character, at most one folder — and it
 * is what the library list is *grouped by*. The two answer different questions
 * and a character having both is normal.
 *
 * **Not the message-model metaphor.** `messages` is an *envelope* (see its
 * note); the word folder is this table's now.
 *
 * Flat by ruling: no `parentId`, so a folder never holds another folder, and it
 * holds only characters — a lorebook or a session cannot be put in one. The
 * character side of the relation is `characters.folder_id`, `ON DELETE SET
 * NULL`: deleting a folder returns its characters to the top level rather than
 * deleting them, which is the only behaviour a confirm dialog can honestly
 * promise.
 */
export const characterFolders = pgTable(
	"character_folders",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		/** Ordering within the owner's library. Ties fall back to name. */
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(table) => [
		index("character_folders_user_id_idx").on(table.userId),
		// Per-owner, not global — two users may each have a "Villains".
		uniqueIndex("character_folders_user_name_unique").on(
			table.userId,
			table.name
		)
	]
)

export const characterFoldersRelations = relations(
	characterFolders,
	({ one, many }) => ({
		user: one(users, {
			fields: [characterFolders.userId],
			references: [users.id]
		}),
		characters: many(characters)
	})
)

export const characters = pgTable(
	"characters",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		// Stable, DB-generated identity for export/import dedup — see lorebooks.uuid.
		uuid: uuid("uuid")
			.notNull()
			.default(sql`(gen_random_uuid ())`),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }), // FK to users.id
		name: text("name").notNull(),
		nickname: text("nickname"), // Optional nickname
		characterVersion: text("character_version").default("1.0"), // Version of the character schema
		description: text("description").notNull(),
		personality: text("personality"), // Persona field
		scenario: text("scenario"),
		firstMessage: text("first_message"),
		alternateGreetings: json("alternate_greetings")
			.notNull()
			.default([])
			.$type<string[]>(), // JSON array of alternate greetings
		exampleDialogues: json("example_dialogues")
			.notNull()
			.default([])
			.$type<string[]>(), // JSON/text
		/**
		 * The card's strokes — its description and personality as an ordered
		 * list of small pieces of prose (`Stroke`, `@serene-pub/sdk`). Array
		 * order is position.
		 *
		 * Non-empty: the strokes are the source, and `description` /
		 * `personality` are the **compiled cache** (`compileStrokes`, written on
		 * every save by `applyStrokesToCard`) so embeddings, search, side
		 * characters, macros and `embedTextHash` keep reading plain prose.
		 * Empty: the legacy shape — the prose columns are the truth.
		 */
		strokes: jsonb("strokes").notNull().default([]).$type<Stroke[]>(),
		metadata: json("metadata")
			.notNull()
			.default({})
			.$type<Record<string, any>>(), // JSON/text for extra fields
		/**
		 * The character's avatar — a role, expressed as a pointer at `files`
		 * (28).
		 *
		 * A REAL foreign key, `ON DELETE SET NULL` (0109), and the distinction
		 * against `files`'s own no-FK ruling is role versus provenance.
		 * `files.character_id` is EVIDENCE: it says which character a file came
		 * from, and a stale id there is the feature — it keeps an orphan
		 * groupable. This is the other direction and the other kind of fact: the
		 * entity naming the one file it currently wears. A role whose file is
		 * gone is not evidence of anything, it is a broken image, and there is
		 * nothing to keep groupable about it. Same line the codebase already
		 * draws at `pipeline_run_artifacts.entity_id` (evidence, no FK).
		 *
		 * SET NULL rather than CASCADE, obviously: deleting a file must not
		 * delete the character wearing it.
		 */
		avatarMediaId: integer("avatar_media_id").references(() => files.id, {
			onDelete: "set null"
		}),
		creatorNotes: text("creator_notes"), // Notes from the character creator
		creatorNotesMultilingual: json("creator_notes_multilingual").$type<
			Record<string, string>
		>(),
		groupOnlyGreetings: json("group_only_greetings").$type<string[]>(), // JSON array of greetings for group sessions
		postHistoryInstructions: text("post_history_instructions"), // Instructions for post-history processing
		source: json("source").notNull().default([]).$type<string[]>(), // JSON array of sources (e.g., URLs, books)
		// `assets` (a JSON array of card asset descriptors) was dropped by 28:
		// nothing ever wrote it — buildCharacterCardV3 emits no `assets` field
		// and the card parser never populated it — and nothing ever read it.
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at")
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => new Date()),
		lorebookId: integer("lorebook_id").references(() => lorebooks.id, {
			onDelete: "set null"
		}), // Optional FK to lorebooks.id
		extensions: json("extensions")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		aliases: json("aliases").notNull().default([]).$type<string[]>(),
		summary: text("summary"),
		creator: text("creator"), // Card creator/author, per Character Card V3 spec
		category: text("category"), // Serene Pub-specific grouping/filter tag
		isFavorite: boolean("is_favorite").notNull().default(false), // 1 if favorite, 0 otherwise
		/**
		 * "One of your personas" — a character this user plays.
		 *
		 * **A library fact, not a session one.** This says the character is one
		 * the user is willing to voice; WHO IS VOICING WHOM IN A SESSION is
		 * `session_personas`, and nothing here changes a session's cast. A
		 * character with this false can still be attached as a session's
		 * persona — doing so sets this flag rather than being refused.
		 *
		 * Set automatically the first time a character is attached as a
		 * session's persona (every `sessionPersonas` insert goes through
		 * `markCharacterAsPersona`), on a persona-catalog import, on an ST
		 * persona import and by the setup wizard; togglable by hand. **Never
		 * cleared automatically** — un-flagging is always a decision the user
		 * made, because clearing it on the last session detach would silently
		 * empty the persona picker.
		 */
		isPersona: boolean("is_persona").notNull().default(false),
		/**
		 * The persona a new session starts with — at most one per user, by the
		 * partial unique index below.
		 *
		 * Setting it also sets `isPersona` (the two move together in one
		 * transaction that clears the user's previous default first, so the
		 * partial index can never be tripped by the intermediate state).
		 */
		isDefaultPersona: boolean("is_default_persona")
			.notNull()
			.default(false),
		/**
		 * The library folder this character is filed under, or NULL for the top
		 * level. `ON DELETE SET NULL` — deleting a folder keeps its characters.
		 */
		folderId: integer("folder_id").references(() => characterFolders.id, {
			onDelete: "set null"
		}),
		isDeleted: boolean("is_deleted").notNull().default(false),
		embedding: real("embedding").array(),
		embeddingModel: text("embedding_model"),
		/** The hash of the text `embedding` was computed over (see `lorebookBindings`). */
		embeddingSourceHash: text("embedding_source_hash"),
		/**
		 * The hash of what the embedding queue embeds for this character now
		 * — `characterEmbedText`: the name, a newline, the description.
		 * GENERATED. Nothing else on the card is embedded, so a folder, an
		 * avatar, a persona flag or a soft delete never moves it.
		 */
		embedTextHash: text("embed_text_hash")
			.notNull()
			.generatedAlwaysAs(
				embedTextDigest(`"name" || chr(10) || "description"`)
			),
		vectorizedAt: timestamp("vectorized_at")
	},
	(table) => [
		index("characters_user_id_idx").on(table.userId),
		// Unique per-owner, not globally — see lorebooks_uuid_idx.
		uniqueIndex("characters_uuid_idx").on(table.userId, table.uuid),
		// At most one default persona per user. PARTIAL: without the
		// predicate this would allow exactly one non-default character per
		// user, which is the opposite constraint.
		uniqueIndex("characters_default_persona_unique")
			.on(table.userId)
			.where(sql`"is_default_persona"`),
		index("characters_folder_id_idx").on(table.folderId)
	]
)

export const charactersRelations = relations(characters, ({ many, one }) => ({
	user: one(users, {
		fields: [characters.userId],
		references: [users.id]
	}),
	lorebook: one(lorebooks, {
		fields: [characters.lorebookId],
		references: [lorebooks.id]
	}),
	/**
	 * The avatar file behind `avatarMediaId`, so a payload can carry the
	 * address a browser actually caches against.
	 *
	 * Read sites join only `{ uuid, rev }`: an avatar URL is built from those
	 * two, and `/media/{id}` is one string for every revision of the file, so a
	 * row that changes in place cannot dislodge what a browser already holds.
	 */
	avatarMedia: one(files, {
		fields: [characters.avatarMediaId],
		references: [files.id]
	}),
	/** The library folder this character is filed under, if any. */
	folder: one(characterFolders, {
		fields: [characters.folderId],
		references: [characterFolders.id]
	}),
	characterTags: many(characterTags),
	/** The card's sprite sets — its art, DESIGN-sprites §2.1. */
	spriteSets: many(spriteSets),
	/** 🚧 The card's versions (plan §32 §1). */
	versions: many(characterVersions),
	sessionCharacters: many(sessionCharacters),
	sessionPersonas: many(sessionPersonas),
	sessionMessages: many(sessionMessages)
}))

// `character_gallery_images` / `persona_gallery_images` were folded into
// `media` by 28: a gallery image is a media row stamped with the parent's id
// and ordered by `position`. The two tables existed only to hold that
// ordering, and every helper in utils/index.ts was written twice to match.

/**
 * ⚠ THERE IS NO `personas` TABLE, and a new one would be this schema's worst
 * duplication: a persona is not a different KIND of row, it is a character the
 * user voices, so a second table holds the same shape twice and every reader
 * has to be written twice with it.
 *
 * The word survives wherever it names the *role*: `characters.is_persona` (a
 * library fact), `session_personas` (who is voicing whom — the fact that
 * actually varies per session), `messages.persona_id`, `{{persona}}`.
 */

// Sessions (group or 1:1)
export const sessions = pgTable(
	"sessions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		name: text("name"), // Optional session/group name
		/**
		 * Starred by its owner: the Sessions view's Favourites chip. The
		 * owner's own mark (like `characters.is_favorite`), not shared with
		 * guests.
		 */
		isFavorite: boolean("is_favorite").notNull().default(false),
		isGroup: boolean("is_group").notNull(), // 1 for group session, 0 for 1:1
		/**
		 * The session's genre (24 §3) — a genre id (`core:genre/chat`), or
		 * transitionally a plugin's shape-bearing input-type id. Every session
		 * has one; the default is the F29 floor, which is also the backfill
		 * for every session created before genres existed. Creation validates
		 * the cast and fields against the genre's declared shape.
		 */
		genreId: text("genre_id").notNull().default("core:genre/story"),
		/** The session preset this session was born from (23 §9); null = ad-hoc. */
		presetId: integer("preset_id"),
		/**
		 * 🚧 When a person last interacted with this session (PLAN-layering
		 * D7, ruled 2026-10-20): a member's line, an action a person fired, a
		 * form answer, an owner's setting change — never opening or reading
		 * it. What the idle cron timeout counts from (R11). Null: nobody has
		 * since the column existed.
		 */
		lastInteractionAt: timestamp("last_interaction_at"),
		/**
		 * 🚧 How many routine runs this session has had since that interaction
		 * — what *most cron runs in a row* caps (R11); reset to 0 by the next
		 * interaction.
		 */
		routineRunsSinceInteraction: integer("routine_runs_since_interaction")
			.notNull()
			.default(0),
		/**
		 * 🚧 Runs per routine group since the last interaction, by routine group
		 * key — what a routine group's run limit counts (RG2).
		 */
		routineGroupRuns: jsonb("routine_group_runs")
			.$type<Record<string, number>>()
			.notNull()
			.default({}),
		/**
		 * 🚧 Keep running while nobody is playing — null is off; n ≥ 1 runs
		 * routines on the system clock for at most n minutes after the last
		 * interaction (RN2).
		 */
		idleRunMinutes: integer("idle_run_minutes"),
		/**
		 * 🚧 Whether this session reads its **world attributes** — the stats
		 * its lorebook and cast members bring (sheets on them, and every slot
		 * the world's timeline holds values for). On by default: a world's
		 * attributes are an opt-in that starts ticked (ruled 2026-09-25).
		 * Read only when the genre allows custom attributes; per-slot picks
		 * (`session_attribute_picks`) refine it.
		 */
		worldAttributes: boolean("world_attributes").notNull().default(true),
		/**
		 * Values for the genre's declared `fields` (19 §1), keyed by field
		 * name. Rendered in session settings from the shape's SettingsSchema and
		 * supplied back through the input node's published document — the
		 * whole round trip. Keys the genre does not declare are dropped at the
		 * supply side, so a genre switch cannot smuggle stale facts.
		 */
		genreFields: json("genre_fields")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		sessionType: text("session_type")
			.notNull()
			.default(SessionTypes.ROLEPLAY), // "roleplay" | "summarize"
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => sql`(CURRENT_TIMESTAMP)`),
		scenario: text("scenario"),
		/**
		 * The session's own settings json, core's and read-only from the
		 * pipeline layer: `playerLabel` and `scenes` (each written by its own
		 * `jsonb_set` writer). 🚧 pr-6s2 (C4): core's runtime state lives under
		 * annex owner `core` (`sessions/coreAnnex.ts`), and the branch marker
		 * on the `branch_of_*` columns.
		 */
		metadata: json("metadata")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		/**
		 * The session's pipeline-owned json (PLAN-turn-order §4.3, R6):
		 * whatever a genre, a plugin or a user-authored spec wants to keep on
		 * this session, namespaced by owner key (`core`, `acme.rp`,
		 * `user:<slug>`). Written by `core:outlet/set-session-annex@1` alone;
		 * read by `core:query/session-annex@1` and by every run's settings
		 * document — pipelines only. A person gets their own view
		 * (`annexViewFor`, R57), never this column.
		 *
		 * 🚧 (ST3, 2026-11-11) It holds declared fields only: core's runtime
		 * values live in their own columns below (`turn_order`, `turn_tally`,
		 * `lane_reads`, `ruleset_decks`), and what a turn changed in it is
		 * filed per key in `session_imprints`.
		 *
		 * The counterpart of `metadata`, which is core's own and read-only
		 * from the pipeline layer. The split is
		 * the whole point: a spec that wants to remember something has
		 * somewhere to put it that core will never reinterpret, and core has
		 * somewhere no spec can corrupt. Docs discourage narrative data here:
		 * a scene's facts belong in the history or a lorebook, where a person
		 * can see and edit them.
		 */
		annex: jsonb("annex")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * Who, besides pipelines, may see each annex value (R57, V1): owner →
		 * key → participant references. A key with no entry is pipelines
		 * only (R59). Beside `annex` rather than inside it, so every pipeline
		 * reads the bare values; written by `set-session-annex` from the key's
		 * annex declaration (its `see`), and read per reader — a person's screen and
		 * widgets, or the AI's view — through `visibleTo`. Never sent raw.
		 */
		annexAudiences: jsonb("annex_audiences")
			.notNull()
			.default({})
			.$type<Record<string, Record<string, string[]>>>(),
		/**
		 * 🚧 (M2a a8; a column since M2b) Each owner's **annex document version**,
		 * `{ owner: count }`: moved by every write of that owner's document
		 * (`sessions/annexVersions.ts`); `set-session-annex`'s `base` compares
		 * against it. Was the core runtime key `annexVersions` (converted once at
		 * boot by this migration's data upgrade).
		 */
		annexVersions: jsonb("annex_versions")
			.notNull()
			.default({})
			.$type<Record<string, number>>(),
		/**
		 * 🚧 (ST3, 2026-11-11: "Move to columns") Core's **runtime values**,
		 * once keys of the `core` annex document. Each has one writer and is
		 * never sent to a client (both excluded-column lists in
		 * `sockets/sessions.ts`); NULL until first written. ⚠ Not annex: no
		 * pipeline reads or writes them.
		 *
		 *  - `turn_order` — `TurnOrderV1`, written by `writeTurnOrder` alone
		 *    (`sessions/turnOrder.ts`). Bookkeeping: Back never takes it.
		 *  - `turn_tally` — `TurnTallyV1`, written by `writeLaneTally` /
		 *    `writeTurnTally` (`pipelines/routines/turnTally.ts`); Back
		 *    replays it over the history that is left.
		 *  - `lane_reads` — `{ "<userId>": { "<canonical lane>": <message id> } }`,
		 *    written by `markLaneRead` (`channels/attention.ts`). Bookkeeping.
		 *  - `ruleset_decks` — `{ [methodKey]: DeckState }`, written by the
		 *    ruleset resolver (`rulesets/resolve.ts`); every draw files a
		 *    `deck` session imprint, so a deck follows Back, swipe and
		 *    regenerate.
		 */
		turnOrder: jsonb("turn_order").$type<Record<string, unknown>>(),
		turnTally: jsonb("turn_tally").$type<Record<string, unknown>>(),
		laneReads: jsonb("lane_reads").$type<Record<string, Record<string, number>>>(),
		rulesetDecks: jsonb("ruleset_decks").$type<Record<string, Record<string, unknown>>>(),
		/**
		 * 🚧 The session's **turn order option** (programme 2.3, TC2): the key
		 * of the registration on `core:event/turn-order-asked@1` this session
		 * runs. NULL is the one marked `default`. Written at create, copied by
		 * a branch, set by `setTurnOrderOption` (`sessions/settings.ts`), which
		 * checks the key against the session's registrations on the event. A
		 * key that does not resolve runs the default, and the run says so.
		 */
		turnOrderOption: text("turn_order_option"),
		/**
		 * 🚧 The session's **composer states** (owner ruling 2026-10-15):
		 * which channel lanes' composers the genre closed, for whom, and what
		 * each waits on — channel (canonical, or `*`) → who (`user:<id>`, or
		 * `*`) → `{ open: false, reason? }` (SDK `ComposerStatesV1`). Absent
		 * is open. Written by `core:outlet/set-composer-state@1` alone; core
		 * opens and closes nothing on its own. Read by the send door
		 * (`composerClosureFor`) and by the page, which hands the composer the
		 * viewer's closures (`ConversationComposerV1.closed`).
		 */
		composerStates: jsonb("composer_states")
			.notNull()
			.default({})
			.$type<
				Record<string, Record<string, { open: false; reason?: string }>>
			>(),
		lorebookId: integer("lorebook_id").references(() => lorebooks.id, {
			onDelete: "set null"
		}),
		/**
		 * Which line of the book this session runs on. NULL = main.
		 *
		 * A session reads its line at its own story clock: `sessionReadingOf`
		 * builds the reading from this column, the session's clock
		 * (`momentOf(session)`) and, when the session has no clock of its
		 * own, the line's present (`linePresentOf`); a branch session's
		 * reading also carries its session cuts. Retrieval reads entries
		 * through that reading: a row on the line, and a dated row (a history
		 * entry) only when dated at or before the earlier of the reading's
		 * moment and its step's fork cut (`entryOnReadingSql`).
		 *
		 * `set null` rather than cascade: deleting a branch must not delete the
		 * sessions played on it. `amendments:deleteBranch` moves them first, to
		 * the line the deleted one left (`survivingLineOf`), a stored clock
		 * past the deleted line's fork date going back to it
		 * (`clockPastDeleted`); the `set null` is the backstop, and an
		 * overwrite import, which deletes every line, takes them to main.
		 */
		lorebookBranchId: integer("lorebook_branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "set null" }
		),
		/**
		 * The session's **story clock** (DESIGN-story-time P3, 2026-09-28;
		 * owner ruling 15 before it): the session's own now on its line. The
		 * same five columns the book and each branch carry, so `clockOf` /
		 * `clockColumns` read and write all three.
		 *
		 * All NULL = no clock of its own: the session **follows its line's
		 * present** (the line's clock, else its newest history entry), which
		 * is what a session always read. Stored only when the owner sets it in
		 * session settings or a pipeline advances it (`advance-story-clock`);
		 * the first set or step starts FROM the line's present.
		 *
		 * A stored clock is where the session's story stands: the durable
		 * stats it inherits are those dated at or before it (the day; a time
		 * of day cuts nothing), and the story's now — the prompt's current
		 * date, `age` — IS it. Moving it never moves the book's or the line's
		 * present: a session travelling back must not drag the line with it.
		 */
		storyClockYear: integer("story_clock_year"),
		storyClockMonth: integer("story_clock_month"),
		storyClockDay: integer("story_clock_day"),
		storyClockHour: integer("story_clock_hour"),
		storyClockMinute: integer("story_clock_minute"),
		drafts: json("drafts")
			.$type<Record<string, string>>()
			.notNull()
			.default({}),
		/**
		 * The **state version** (plans/29 R-15 *Staleness and order*; 30
		 * §U5f): a counter every applied state change moves by one, under
		 * `pg_advisory_xact_lock(hashtext('stateVersion'), id)`, so two
		 * writers landing together get two numbers — turn order, as a
		 * number. A proposal carries the version it was made against
		 * (`state_proposals.base_version`); accept compares. Stamped on every
		 * `attribute_values` row the write makes.
		 */
		stateVersion: integer("state_version").notNull().default(0),
		/**
		 * 🚧 The session's **backdrop** (DESIGN-image-generation §6.4, ruling
		 * §9.4): the picture the Backdrop widget shows behind or beside the
		 * Stage — a role pointer at `files.id`, like the user's own
		 * `user_settings.background_media_id`. An FK with `ON DELETE SET NULL`
		 * (the `characters.avatarMediaId` precedent): deleting the file
		 * clears the backdrop instead of leaving a stale id. Written by
		 * `core:outlet/set-backdrop@1` and by a person's `sessions:setBackdrop`.
		 * ⚠ Not the app background, not a message attachment.
		 */
		backdropMediaId: integer("backdrop_media_id").references(
			() => files.id,
			{ onDelete: "set null" }
		),
		/**
		 * 🚧 The session's **primary ruleset** (PLAN-rulesets §4, §31): adopted
		 * from its lorebook when one is attached at creation, else the genre's
		 * pick. Never NULL — Story is the default, and the state of every
		 * session made before rulesets. Its own notes take the same.
		 */
		primaryRuleset: text("primary_ruleset")
			.notNull()
			.default("core:ruleset/freeform@1"),
		/**
		 * 🚧 The ruleset version this session started on (§23): sessions keep
		 * the version they began with until upgraded. NULL = no pin yet.
		 */
		rulesetVersion: text("ruleset_version"),
		/**
		 * 🚧 How strictly the ruleset is played (UI: _How strict_): `prose`
		 * (voice and sheet index only, no dice — the default, and all a genre
		 * with no proposing call can run, §31), `mechanics` (the handler
		 * resolves what the genre's call proposes), `scripts`.
		 */
		rigour: text("rigour").notNull().default("prose"),
		/**
		 * 🚧 **On revision** (PLAN-rulesets §28, ruled 2026-10-16): what a
		 * delete or retake of the latest turn does to the timeline.
		 * `overwrite` (default) — the tail goes and everything anchored to it
		 * is retracted by the cascade; `branch` — a session branch is forked
		 * before the revised turn and play goes on there, the old tail kept on
		 * the old session. Genre-agnostic; new sessions start at the owner's
		 * `user_settings.on_revision_default`, else the instance's.
		 */
		onRevision: text("on_revision").notNull().default("overwrite"),
		/**
		 * 🚧 **Ruleset settings** (UI: _Rules options_; PLAN-rulesets §8, W3-A
		 * 2026-10-16): the values this session chose for each ruleset's
		 * settings, by ruleset id then setting name —
		 * `{ 'core:ruleset/vis-itineris@1': { degrees: 'classic' } }`. A setting
		 * left unsaid plays its default; a preset is one way to fill these,
		 * never stored by name. Keyed by ruleset so a session that changes
		 * ruleset and back keeps what it chose. Written by
		 * `sessions:setRulesetSettings`, read by `rulesets/conventions.ts`.
		 */
		rulesetSettings: jsonb("ruleset_settings")
			.$type<Record<string, Record<string, string>>>()
			.notNull()
			.default({}),
		/**
		 * 🚧 **The settle line** (pr-6 B4, pass 4, ruled 2026-10-24): the
		 * newest message Back and every retraction may not reach — what is
		 * at or before it is in the lorebook now. NULL: nothing is settled.
		 * Moved forward only, by `settleThrough` (`sessions/settle.ts`), at a
		 * generated write (one with `sources`) or a person's touch. Plain int,
		 * no FK: the line outlives the row it names. Every story lane is
		 * settled through it and compaction folds through it; a lane can be
		 * settled further, in `settledByLane`.
		 */
		settledMessageId: integer("settled_message_id"),
		/** 🚧 ★ (cpl-D3, CP10 2026-11-21) Each story lane's settle point where it is ahead of `settledMessageId`, by story lane slug (`main`, `side`). NULL: no lane is ahead. Written only by `settleThrough`, only in a genre with more than one story lane; an entry at or below `settledMessageId` is dropped as it is written. */
		settledByLane: jsonb("settled_by_lane").$type<Record<string, number>>(),
		/**
		 * 🚧 **Archived** (pr-6 R-k, ruled 2026-10-24): set when the owner
		 * archives the session — read-only until reopened, which clears it.
		 * NULL: a live session. Written by the owner's Archive / Unarchive.
		 */
		archivedAt: timestamp("archived_at", { withTimezone: true }),
		/**
		 * 🚧 **The branch marker** (DC walk 6, 2026-10-17; pr-6s2 C4: kept
		 * on columns): the session this one was branched from. Plain int, no FK — the marker outlives the session
		 * it names. NULL: not a branch. Written by `branchSession` alone; read
		 * with `branchOfSession` (`$lib/shared/sessions/branchOf.ts`).
		 */
		branchOfSessionId: integer("branch_of_session_id"),
		/** 🚧 The last message the branch kept, in that session. Plain int, no FK; set with `branchOfSessionId`. */
		branchOfMessageId: integer("branch_of_message_id"),
		/** 🚧 That session's name at the branch — a parent renamed or deleted later still reads as what it was called. */
		branchOfName: text("branch_of_name"),
		/**
		 * 🚧 The branch's ancestors, nearest first; `mark` is the write-order
		 * mark taken at the fork. Null = not a branch, or a branch made before
		 * S4. Plan §32 §5b, §33.2. 🚧 `lineId` — the line the ancestor read
		 * its own notes on at the fork, set only when it read them alone on a
		 * line; missing reads main (★s4-fold2-1).
		 */
		branchAncestry: jsonb("branch_ancestry").$type<
			{ sessionId: number; mark: number; lineId?: number }[] | null
		>(),
		/**
		 * 🚧 The branch still rides its parent's line and forks its own at its
		 * first book write. Plan §32 §5a.
		 */
		lineOnFirstWrite: boolean("line_on_first_write")
			.notNull()
			.default(false)
	},
	(table) => [
		// 🚧 "Which sessions have ancestor X":
		// `branch_ancestry @> '[{"sessionId": X}]'`. Plan §33.2.
		index("sessions_branch_ancestry_idx")
			.using("gin", table.branchAncestry.op("jsonb_path_ops"))
			.where(sql`${table.branchAncestry} IS NOT NULL`),
		index("sessions_user_id_idx").on(table.userId),
		check(
			"sessions_rigour_check",
			sql`${table.rigour} IN ('prose', 'mechanics', 'scripts')`
		),
		check(
			"sessions_on_revision_check",
			sql`${table.onRevision} IN ('overwrite', 'branch')`
		),
		// A branch delete sets this NULL on every session played on the line;
		// partial because almost every session is on main.
		index("sessions_lorebook_branch_id_idx")
			.on(table.lorebookBranchId)
			.where(sql`${table.lorebookBranchId} IS NOT NULL`),
		// "The sessions reading this book", and the book delete's SET NULL
		// (plan D).
		index("sessions_lorebook_id_idx")
			.on(table.lorebookId)
			.where(sql`${table.lorebookId} IS NOT NULL`),
		...storyClockChecks("sessions", table)
	]
)

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
	user: one(users, {
		fields: [sessions.userId],
		references: [users.id]
	}),
	sessionMessages: many(sessionMessages),
	sessionPersonas: many(sessionPersonas),
	sessionCharacters: many(sessionCharacters),
	sessionGuests: many(sessionGuests),
	lorebook: one(lorebooks, {
		fields: [sessions.lorebookId],
		references: [lorebooks.id]
	}),
	sessionTags: many(sessionTags),
	scenes: many(scenes)
}))

// Session messages
/**
 * ⚠ LEGACY (20 §1, ruled 2026-08-26). The message model is now `messages` +
 * `message_parts` below; this table is maintained in lockstep by the message
 * store (`server/messages/store.ts`) so readers not yet migrated keep working,
 * and goes read-only once they move. Do not add new writers — every write goes
 * through the store, which mirrors here.
 */
export const sessionMessages = pgTable(
	"session_messages",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		// Nullable + set null (not cascade): this is who SENT the message, not
		// who owns the session it's in — a message can easily belong to a session
		// owned by a different user (a guest's message in someone else's
		// session). Cascading a user delete here would silently wipe messages
		// out of sessions that user doesn't even own; nulling authorship instead
		// (matching characterId/personaId below) preserves the session's history.
		userId: integer("user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "set null"
		}), // nullable
		// The character the user VOICED this message as. The column name says
		// the ROLE; the row it points at is a character.
		personaId: integer("persona_id").references(() => characters.id, {
			onDelete: "set null"
		}), // nullable
		/**
		 * 🚧 The speaker's cast member (★27-7, owner 2026-11-05: a column, not
		 * a metadata stamp) — the member behind `character_id` / `persona_id`;
		 * null until S2's writers fill it and S4's boot pass backfills.
		 */
		castMemberId: integer("cast_member_id").references(
			() => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		role: text("role").notNull(), // 'user', 'character', 'system', etc
		/**
		 * Filter lane within a session (20 §7, R6) — mirrored to
		 * `messages.channel`, which this row is now authoritative for.
		 *
		 * Every message written before channels existed is on `main`, and every genre
		 * that declares no extra lanes keeps writing there, so a history read
		 * scoped to `main` returns exactly what an unscoped read returned. The
		 * column exists on the legacy table because the legacy table is what
		 * every prompt-facing read still selects from: scoping the *mirror*
		 * would have meant filtering a limited window through a second table,
		 * which is both a join per read and the wrong window.
		 */
		channel: text("channel").notNull().default("main"),
		// True for a manually-triggered Narrator response (narration/environment
		// flavor, not a character) — characterId/personaId stay null, role stays
		// "assistant" so existing history-building code keeps including it.
		isNarratorResponse: boolean("is_narrator_response")
			.notNull()
			.default(false),
		content: text("content").notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at")
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => new Date()),
		isEdited: boolean("is_edited").notNull().default(false), // 1 if edited, 0 otherwise
		metadata: json("metadata").notNull().default({}).$type<{
			isGreeting?: boolean
			/**
			 * On a branched session's copy of its parent's history: the id of
			 * the message it copies — the ORIGINAL, never another copy — set by
			 * `branchSession`. The copy is a new row with a larger id, so this
			 * is what gives it its place in play (`inPlayOrder`).
			 */
			copyOf?: number
			/**
			 * 🚧 A **table row**'s anchor (PLAN-rulesets §30): the message it
			 * belongs to — a Dungeon Crawler roll line's Narrator row. Stamped
			 * by the host's create-message commit from `tableLine`; deleting
			 * the anchor deletes the row (`messages/store.ts`), and a branch
			 * remaps it to the anchor's copy.
			 */
			anchorMessageId?: number
			swipes?: {
				currentIdx: number | null
				history: string[]
				reasoningHistory?: (string | null)[]
				/**
				 * The sprite each swipe showed, parallel to `history` exactly as
				 * `reasoningHistory` is (DESIGN-sprites §3.3). `null` where a swipe
				 * showed none.
				 */
				spriteHistory?: (ShownSprite | null)[]
			}
			/**
			 * The **shown sprite** of the active swipe — mirrors
			 * `swipes.spriteHistory[currentIdx]`, denormalised like `reasoning`
			 * below because that is what the renderer reads. The set is recorded
			 * WITH the label: a line shows what the speaker wore when they said
			 * it, not what they wear now.
			 */
			sprite?: ShownSprite | null
			// The model's reasoning trace (native, e.g. Ollama `think: true`, or
			// lifted out of the text) for the message's currently-active swipe —
			// mirrors swipes.reasoningHistory[currentIdx], kept denormalized here
			// since that's what SessionMessage.svelte reads.
			reasoning?: string | null
			narratorInstructions?: string // Optional extra focus text for a Narrator response generation
			narratorName?: string // Display name resolved at generation time for a Narrator response message (e.g. "Narrator")
			/**
			 * The form this row ANSWERS (plans/29 R-15 *Staleness and order*;
			 * U5f): stamped by the host's create-message commit when the run
			 * was fired for a form — never by a spec or a client. An answer
			 * to a form on row R does not move the conversation on from R:
			 * the staleness head for R's forms excludes rows carrying R here
			 * (`stalenessHead`), so three questions on one row can each be
			 * answered in turn.
			 */
			answersForm?: { messageId: number; blockId: string }
			/**
			 * The participant reference the row was spoken as, where no
			 * column names it: `envoy:<slug>` on an envoy's line, 🚧
			 * `player-seat:<id>` on a person's line from a card-less player seat (stamped
			 * at the send; the turn order reads it as that seat's turn).
			 */
			speaker?: string
			/**
			 * When the row was last finished being written, completed or
			 * stopped (ISO-8601). The message shows it when present, else
			 * its creation time. Set only by `stampReplyWritten`.
			 */
			replyWrittenAt?: string
		}>(), // JSON for extra info
		isGenerating: boolean("is_generating").notNull().default(false), // 1 if processing, 0 otherwise
		/**
		 * ⏳ The retired stage enum — `'queued' | 'loading' | 'generating'`.
		 * Replaced by `generationStatus` (R-19, U5h, 2026-09-16): nothing
		 * writes it any more; the client reads it as a fallback for one
		 * release, then the column goes.
		 */
		generationStage: text("generation_stage"),
		/**
		 * What the run filling this row is doing right now (R-19): the last
		 * status a node set — *{speaker} is typing* — as a locale map with
		 * its variables filled, for the client to resolve. Written by the
		 * live row while the row generates and cleared with `isGenerating`;
		 * only meaningful while generating. Never a stage enum: a status is
		 * prose the pipeline chose, not a state the queue reports.
		 */
		generationStatus: jsonb("generation_status").$type<StatusText | null>(),
		/**
		 * How the last generation on this row ended, when it did not end
		 * normally (R-15 / R-17, 2026-09-16): `stopped` — a person stopped the
		 * reply and the row holds the partial text. Null for a reply that
		 * finished, a row never generated, and a row a later regenerate, swipe
		 * or continue re-drove (the claim clears it). Beside `error` rather than
		 * inside it: a stop is not a fault. Written by the run-end finalisation
		 * (`liveRow.finish`) and by the message's own Stop, whichever released
		 * the row; read by the client where it marks the row stopped.
		 */
		generationOutcome: text("generation_outcome"), // 'stopped' | null
		// `connection` is connection identity — see
		// `$lib/server/connections/visibility.ts`. It is written here rather than
		// into `message` because this row is RE-SERVED on every reload, and only a
		// key can be taken away from a non-admin on the way out; a name inside the
		// sentence would be re-served forever. `persistGenerationErrorRow` is the
		// only writer.
		error: json("error").$type<{
			message: string
			/**
			 * Set when `message` ends with the suggestion to ask an
			 * administrator: the sentence without it, which an administrator is
			 * shown in its place.
			 */
			plainMessage?: string
			code?: string
			connection?: ConnectionIdentity
		} | null>(),
		queueItemId: text("queue_item_id"), // UUID of the current llmQueue item, nullable
		isHidden: boolean("is_hidden").notNull().default(false), // Whether this message is processed or not
		debugMeta: json("debug_meta").$type<Record<string, any>>(),
		embedding: real("embedding").array(),
		embeddingModel: text("embedding_model"),
		/** The hash of the text `embedding` was computed over (see `lorebookBindings`). */
		embeddingSourceHash: text("embedding_source_hash"),
		/**
		 * The hash of what the embedding queue embeds for this message now —
		 * `messageEmbedText`: its content. GENERATED. Host bookkeeping, never
		 * posted to a widget (`MESSAGE_HOST_FIELDS`).
		 */
		embedTextHash: text("embed_text_hash")
			.notNull()
			.generatedAlwaysAs(embedTextDigest(`"content"`)),
		vectorizedAt: timestamp("vectorized_at"),
		/**
		 * 🚧 The session's story clock as it stood when this row was written
		 * (PROPOSAL-live-scenes §6/§8, ★2): stamped at write from
		 * `readSessionStoryClock`, never moved afterwards. All NULL = the
		 * session had no clock (or the row predates stamping). Read for day
		 * marks between messages and for a scene's dates.
		 */
		storyClockYear: integer("story_clock_year"),
		storyClockMonth: integer("story_clock_month"),
		storyClockDay: integer("story_clock_day"),
		storyClockHour: integer("story_clock_hour"),
		storyClockMinute: integer("story_clock_minute"),
		/**
		 * 🚧 **The forward stack** (RF fix 5, owner ruling 2026-10-23: Back
		 * rewinds the history, Forward restores it, a new write replaces
		 * it; NOMENCLATURE §24 **rewound turn**). NULL: the row is in the
		 * live history. A number: **Back** took it out — it was the `n`th
		 * turn rewound, counted from the live tail (1 = the turn rewound
		 * first, the newest one). **Forward** restores the rows of the
		 * highest number. While set the row is also `is_hidden` (the prompt
		 * never reads it) and every reader of the history leaves it out
		 * (`liveMessageWhere`, `messages/store.ts`); a new write while any row
		 * of the session holds one deletes them for good
		 * (`discardForwardStack`, `sessions/rewind.ts`) — the one deletion
		 * that stays on by default. Never a second copy of the row.
		 */
		rewindOrdinal: integer("rewind_ordinal"),
		/**
		 * 🚧 What **Back** took back from this row, for **Forward** to put
		 * back with the same ids (`RewoundTakenV1`, `sessions/rewind.ts`):
		 * whether it was hidden before, and the one retraction rule's
		 * `RetractedState` (values, configurations, proposals, clock moves,
		 * zone snapshots, lore imprints, session imprints, the notes'
		 * entries); on the turn's first row also the turn tally as it stood.
		 * ⏳ A record written before ST3 carries `annexDeltas`, `seatBenches`
		 * and `conversions` instead of session imprints; Forward converts them
		 * as it revives the record (`reviveRetractedState`).
		 * NULL whenever `rewind_ordinal` is. Server-only: a rewound row
		 * never reaches a client, and a live row carries nothing here.
		 */
		rewindTaken: json("rewind_taken").$type<Record<
			string,
			unknown
		> | null>(),
		/**
		 * 🚧 The session and message where a branch's copied line was first
		 * played (the root play); null on a line played here. Plain ints, no
		 * FK. Plan §32 §1.
		 */
		originSessionId: integer("origin_session_id"),
		originMessageId: integer("origin_message_id")
	},
	// The single hottest query in the app — every session load filters by this.
	(table) => [
		...storyClockChecks("session_messages", table),
		index("session_messages_session_id_idx").on(table.sessionId),
		// 🚧 The forward stack's reads (RF fix 5): is anything rewound here,
		// and which rows Forward restores.
		index("session_messages_session_rewind_idx").on(
			table.sessionId,
			table.rewindOrdinal
		),
		// The channel-scoped read (20 §7). Redundant with the above while every
		// session has one lane, and the reason a lane can be added later
		// without the read degrading to a filter over the whole session.
		index("session_messages_session_channel_idx").on(
			table.sessionId,
			table.channel
		),
		index("session_messages_cast_member_idx")
			.on(table.castMemberId)
			.where(sql`${table.castMemberId} IS NOT NULL`),
		// Paged reads, turn direction, the boundary watcher and RAG all filter
		// by session and order by id with a limit (★P8, 2026-11-13).
		index("session_messages_session_id_id_idx").on(
			table.sessionId,
			table.id
		),
		// The rows still generating — the boot's derelict-reply pass and the
		// per-session "is anything running" reads. Tiny: almost every row is
		// settled (★P8).
		index("session_messages_generating_idx")
			.on(table.sessionId)
			.where(sql`${table.isGenerating}`)
	]
)

export const sessionMessagesRelations = relations(
	sessionMessages,
	({ one }) => ({
		session: one(sessions, {
			fields: [sessionMessages.sessionId],
			references: [sessions.id]
		}),
		user: one(users, {
			fields: [sessionMessages.userId],
			references: [users.id]
		}),
		character: one(characters, {
			fields: [sessionMessages.characterId],
			references: [characters.id]
		}),
		persona: one(characters, {
			fields: [sessionMessages.personaId],
			references: [characters.id],
			relationName: "sessionMessageVoice"
		})
	})
)

/**
 * What the built-ins did to a session, for the next reply to read (R-15,
 * ruled 2026-09-15, built 2026-09-16).
 *
 * Every state-altering write core implements — delete, hide, edit, swipe,
 * branch, and the stop the run-level guarantee performs, plus a regenerate /
 * swipe / continue's rewrite — writes one row here at the write, carrying the
 * event it emitted and what was lost or replaced. The next reply run reads
 * the unconsumed rows, publishes them on its inlet's `sessionChanges` port
 * (newest fifty, oldest first) and — once it has produced a reply — marks
 * them consumed with its run id, so a pipeline sees each change exactly once
 * and a preview sees them without consuming. The mark also nulls the content
 * the payload carried (`lost.content`, `previous.content`): it existed for
 * that one reader, and the row keeps the event and the ids without holding
 * the line indefinitely (U5b review W4).
 *
 * `message_id` carries no foreign key on purpose, like `pipeline_run_artifacts`:
 * a deleted message's change is precisely the row whose subject is gone.
 * `run_id` is the run that performed the write (the built-in's own receipt),
 * a text uuid like `pipeline_runs.run_id`, and `consumed_by_run_id` the reply
 * run that read it — text too, because it may be stamped before that run's
 * receipt row exists.
 */
export const sessionChanges = pgTable(
	"session_changes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** The event id — `core:event/message-deleted@1`. */
		event: text("event").notNull(),
		/** The message the change was about; null for a branch. No FK — see above. */
		messageId: integer("message_id"),
		/** The event's payload, as the SDK's `SessionChangePayload` shapes it. */
		payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
		/** The run that performed the write, when one did. */
		runId: text("run_id"),
		at: timestamp("at").notNull().defaultNow(),
		/** The reply run that read this change, once one has. */
		consumedByRunId: text("consumed_by_run_id")
	},
	(t) => [
		// The read: this session's unconsumed rows, newest first.
		index("session_changes_session_unconsumed_idx").on(
			t.sessionId,
			t.consumedByRunId,
			t.id
		)
	]
)

/**
 * The message model (20 §1, ruled 2026-08-26): a message is an *envelope* —
 * identity, position, lane — and its content lives in `message_parts`,
 * addressed by (step, revision, ordinal). ⚠ Not a *folder*: that word names the
 * library grouping (`character_folders`), and one word cannot mean both.
 *
 *  - **step accumulates**: phases of a stepped activity render side by side.
 *  - **revision excludes**: alternatives of one step; exactly one shows.
 *  - Today's swipes are revisions of step 0 — the degenerate coordinates,
 *    not a different mode.
 *
 * **The freeze rule:** only the latest step is swipeable; generating step N+1
 * freezes step N's selection at the revision that produced it. Step-back is
 * destructive to later steps, confirmed.
 *
 * **The map invariant:** `active_revisions` ⇄ parts stay in sync because the
 * message store is the single writer; a key with no matching parts is a bug
 * the store's tests pin, never a state to tolerate.
 */
export const messages = pgTable(
	"messages",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/**
		 * Filter lane within a session; the genre declares the set (20 §7).
		 *
		 * ⚠ **Mirrored from `session_messages.channel`**, which is where the
		 * prompt-facing reads select from and therefore where the lane has to
		 * live. The store is the single writer of both.
		 */
		channel: text("channel").notNull().default("main"),
		/** Namespaced activity kind — `core:chat`, `core:narration`, a plugin's. */
		kind: text("kind").notNull().default("core:chat"),
		/**
		 * Row-shape version. Nullable with NO database default, written "1.0"
		 * by every creating code path (migration included) — the null/value
		 * split is the upgrade hook for a future shape change.
		 */
		version: text("version"),
		userId: integer("user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		/** The character the user voiced this as — see `sessionMessages`. */
		personaId: integer("persona_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		/** 🚧 The speaker's cast member — see `sessionMessages.castMemberId`. */
		castMemberId: integer("cast_member_id").references(
			() => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		/** Resolved-at-write display name — retires `isNarratorResponse`. */
		speakerLabel: text("speaker_label"),
		/** Prompt-side role: user | assistant | system. */
		role: text("role").notNull(),
		/** Lifecycle of the *latest* step; earlier steps are frozen-settled. */
		status: text("status").notNull().default("settled"),
		// `connection` is connection identity — see
		// `$lib/server/connections/visibility.ts`. It is written here rather than
		// into `message` because this row is RE-SERVED on every reload, and only a
		// key can be taken away from a non-admin on the way out; a name inside the
		// sentence would be re-served forever. `persistGenerationErrorRow` is the
		// only writer.
		error: json("error").$type<{
			message: string
			/** The message without its suggestion to ask an administrator, when it ends with one. */
			plainMessage?: string
			code?: string
			connection?: ConnectionIdentity
		} | null>(),
		/** Which revision shows, per step — `{"0": 1}`. See the freeze rule. */
		activeRevisions: json("active_revisions")
			.notNull()
			.default({ "0": 0 })
			.$type<Record<string, number>>(),
		/** Namespaced per-plugin data — the surface/`match` key (20 §1). */
		extras: json("extras")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		isHidden: boolean("is_hidden").notNull().default(false),
		isEdited: boolean("is_edited").notNull().default(false),
		/**
		 * 🚧 **Mirrored from `session_messages.rewind_ordinal`** (pr-6 A4,
		 * the forward stack): NULL while the row is in the live history.
		 * The store is its single writer (`mirrorRow`); readers test it
		 * through `liveMessageWhere(schema.messages.rewindOrdinal)` and never
		 * sub-select the legacy table.
		 */
		rewindOrdinal: integer("rewind_ordinal"),
		debugMeta: json("debug_meta").$type<Record<string, any>>(),
		queueItemId: text("queue_item_id"),
		/**
		 * 🚧 The session and message where a branch's copied line was first
		 * played (the root play); null on a line played here. Plain ints, no
		 * FK. Plan §32 §1.
		 */
		originSessionId: integer("origin_session_id"),
		originMessageId: integer("origin_message_id"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("messages_session_id_idx").on(t.sessionId),
		index("messages_session_channel_idx").on(t.sessionId, t.channel),
		index("messages_session_rewind_idx").on(t.sessionId, t.rewindOrdinal),
		index("messages_cast_member_idx")
			.on(t.castMemberId)
			.where(sql`${t.castMemberId} IS NOT NULL`),
		// Same paged-read shape as `session_messages` (★P8, 2026-11-13).
		index("messages_session_id_id_idx").on(t.sessionId, t.id)
	]
)

/**
 * ⏳ One side of an **annex delta**, the whole-document change record that
 * `session_imprints` replaced (ST3, 2026-11-11): an owner's annex document and
 * its audiences (`document: null` = the owner had none). Kept only to read a
 * `rewind_taken` record written before the upgrade, which Forward converts to
 * per-key imprints as it revives it.
 */
export interface AnnexDeltaSide {
	document: Record<string, unknown> | null
	audiences: Record<string, string[]> | null
}

/**
 * 🚧 **A session imprint** (ST3, 2026-11-11; the name is provisional until the
 * owner rules it — keep it here alone): one change a turn made to a session
 * row, kept so it can be taken back — the sibling of `lore_imprints`, with the
 * same shape and the same one retraction rule (`lorebooks/imprints.ts`), where
 * a session row is always reverted. One row per write, never per turn:
 *
 *  - `seat-bench` — key `<character|player>:<seat id>`, before/after the
 *    seat's benched flag (`set-seat-bench@1`);
 *  - `ruleset-conversion` — key the ruleset id, before/after the session's
 *    `ruleset_version` (`convertSessionRuleset`);
 *  - `deck` — key the deck's method key, before/after its `DeckState` in
 *    `sessions.ruleset_decks` (a draw);
 *  - `annex` — key `<owner>/<key>` of the session annex, before/after the
 *    key's value, with `owner_version` and the key's audience before/after.
 *
 * Anchored to the turn's message (`message_id`, a plain int as on
 * `lore_imprints`: a delete retracts it inside its own transaction). A write
 * with no anchor files none: it is permanent at once. `before` / `after` are
 * wrapped `{ v }`, NULL where there was no value. `settled`: at or before the
 * session's settle line, `before` gone, nothing takes it back.
 *
 * ⚠ Not a lore imprint (a change to a lorebook row), not a receipt, not the
 * `annex-changed` event's payload.
 */
export const sessionImprints = pgTable(
	"session_imprints",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** The turn's message — plain, no key (see above). */
		messageId: integer("message_id"),
		/** The run that wrote it (`pipeline_runs.run_id`); NULL for a person's write. */
		runId: text("run_id"),
		/** `seat-bench` · `ruleset-conversion` · `deck` · `annex`. */
		subjectKind: text("subject_kind").notNull(),
		/** Which one, per kind (above). */
		subjectKey: text("subject_key").notNull(),
		before: jsonb("before").$type<{ v: unknown } | null>(),
		after: jsonb("after").$type<{ v: unknown } | null>(),
		/** `annex` only: the owner's version that wrote it (G1); NULL when the writer named none. */
		ownerVersion: text("owner_version"),
		/** `annex` only: who could see the key before and after (NULL = pipelines only). */
		audienceBefore: jsonb("audience_before").$type<string[] | null>(),
		audienceAfter: jsonb("audience_after").$type<string[] | null>(),
		/** `standing` — in force; `settled` — at or before the settle line (`before` gone). */
		status: text("status").notNull().default("standing"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("session_imprints_message_idx")
			.on(t.messageId)
			.where(sql`${t.messageId} IS NOT NULL`),
		index("session_imprints_subject_idx").on(t.sessionId, t.subjectKind, t.subjectKey, t.id),
		check(
			"session_imprints_subject_kind_check",
			sql`${t.subjectKind} IN ('seat-bench', 'ruleset-conversion', 'deck', 'annex')`
		),
		check(
			"session_imprints_status_check",
			sql`${t.status} IN ('standing', 'settled')`
		)
	]
)

/**
 * Everything renderable. Self-ordering: (step, revision, ordinal) lives on the
 * row, so render order is reconstructible from parts alone. `content` is the
 * text for textual types; `data` carries structure (block trees, field
 * schemas, asset refs). An unknown `type` (plugin absent) renders as a
 * collapsed labeled section — uninstalling strands nothing (20 §2).
 */
export const messageParts = pgTable(
	"message_parts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		messageId: integer("message_id")
			.notNull()
			.references(() => messages.id, { onDelete: "cascade" }),
		step: integer("step").notNull().default(0),
		revision: integer("revision").notNull().default(0),
		ordinal: integer("ordinal").notNull().default(0),
		/** `core:markdown | core:reasoning | core:section | core:image | …` */
		type: text("type").notNull(),
		content: text("content"),
		data: json("data").$type<Record<string, unknown> | null>()
	},
	(t) => [
		uniqueIndex("message_parts_addr_idx").on(
			t.messageId,
			t.step,
			t.revision,
			t.ordinal
		),
		// "Which parts name file F" — the attachments plan's access branch
		// and the tray sweep's "is this file referenced" ask it by
		// `data->>'assetId'` (the file id, as text), so it is an expression
		// index, partial to the few parts that carry one.
		index("message_parts_asset_idx")
			.on(sql`(${t.data}->>'assetId')`)
			.where(sql`${t.data}->>'assetId' IS NOT NULL`)
	]
)

/**
 * A logical file and its metadata (0182).
 *
 * **THE ONLY TABLE READ TO BUILD A CLIENT PAYLOAD.** One row per logical file,
 * one uuid shared by every representation of it; the bytes live in `variants`.
 * A render site loads this row, builds a URL, and stops — the HTTP handler
 * works out which variant that means and derives it if it is missing. Putting a
 * variant lookup back on that path is the one change this split exists to
 * prevent.
 *
 * **Why the split.** One row per representation could not answer the question a
 * render site actually asks. A payload needed the original row AND a second
 * query for its thumbnail; a thumbnail had to leave all four provenance columns
 * NULL so `mediaFor(character)` would not return it; and `visibility` had to be
 * written twice to keep a derivative in step. Three symptoms of one table doing
 * two jobs.
 *
 * **Provenance, not role.** The `userId`/`characterId`/`sessionId`/
 * `messageId` columns say what a file *belongs to*; they never say what it is
 * *for*. Roles are read off inbound relations instead — a character's avatar is
 * `characters.avatarMediaId` pointing at a row here, an emotion sprite will be
 * whatever the emotions row points at. That inverse is deliberate: the number
 * of roles grows over time, the number of parent kinds does not, so a new role
 * costs a column on the thing that owns it and never a migration here.
 *
 * **No foreign keys, no cascade, no set null** (28 §2, ruled) — ON THE COLUMNS
 * OF THIS TABLE. Deleting a character leaves its files behind, still stamped
 * with that character's id — which is the whole point. A stale id keeps an
 * orphan *groupable*, so "these 34 files belonged to a character you deleted"
 * stays an answerable question and deleting them stays a safe operation. Under
 * cascade the rows vanish and the files become an unattributable pile.
 *
 * **That ruling is about provenance, and does not reach a role pointer.**
 * `characters.avatar_media_id` points INTO this table and is a real foreign
 * key, `ON DELETE SET NULL`. The two are
 * different kinds of fact: a provenance column is evidence and a stale one is
 * useful, whereas a role names the one file an entity currently wears and a
 * stale one is just a broken image. Read the direction before citing the
 * ruling — outbound from `files` is provenance, inbound is a role.
 *
 * The cost, stated so it is not a surprise: outside those two role pointers the
 * database enforces nothing about file references — a `messages` asset id or a
 * `display_variant_id` can dangle. Integrity there lives in the application and
 * in the cleanup tool.
 *
 * A path is NEVER serialised to a non-admin client — a path only exists on a
 * `variants` row that no payload builder ever loads, so this is structural
 * rather than a rule someone has to remember.
 */
export const files = pgTable(
	"files",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * The public address — `/media/{uuid}`. ONE uuid per logical file,
		 * shared across variants; `rev` below carries cache invalidation, so the
		 * uuid itself never has to change. A uuid that rotated per-variant could
		 * not be shared, and sharing it is what lets a render site address the
		 * thumbnail of a file it holds without a second query.
		 */
		uuid: uuid("uuid")
			.notNull()
			.unique()
			.default(sql`(gen_random_uuid ())`),

		/**
		 * Cache token. `/media/{uuid}?v=…&r={rev}` is immutable for a year, so
		 * the URL string has to change whenever the bytes behind it do.
		 *
		 * Bumped ONLY when an EXISTING variant's bytes change, or when
		 * `display_variant_id` is re-pointed. Deriving a variant that did not
		 * exist does not bump (nothing already served changed) and neither does
		 * culling one (the others' bytes are untouched).
		 *
		 * The handler IGNORES the value it is sent. `rev`'s job is to make the
		 * string differ, not to be validated — rejecting a stale `r` would turn
		 * a client holding an old URL into a broken image instead of a stale
		 * one.
		 */
		rev: integer("rev").notNull().default(0),

		/**
		 * Which variant a bare `/media/{uuid}` serves — a STORED POINTER, never
		 * a request-time comparison.
		 *
		 * Smallest-wins among equal-fidelity representations has to be decided
		 * once and remembered: if the handler compared sizes live, deriving a
		 * smaller variant would change what an already-cached immutable URL
		 * serves without changing the URL. Re-pointing this IS such a change,
		 * so it bumps `rev` — the one deliberate exception to "deriving does not
		 * bump", and consistent with the rule, because served bytes changed.
		 *
		 * MAY POINT AT THE ORIGINAL ROW. When the upload is already web-safe
		 * (png/jpeg/webp/gif) it IS the display form and no second copy exists;
		 * the two roles are not mutually exclusive.
		 *
		 * Plain integer, not an FK — the same ruling as the provenance columns,
		 * and here it also avoids a cycle: `variants.file_id` points back, so a
		 * real FK in both directions would make the first insert of either row
		 * impossible without a deferred constraint. `cullVariant` is what keeps
		 * this pointing at something that exists.
		 */
		displayVariantId: integer("display_variant_id"),

		/**
		 * The display variant's mime and byte length, denormalised.
		 *
		 * Written in the same statement as `display_variant_id`, never apart.
		 * They exist ONLY because a payload must be one row: mime and bytes are
		 * variant-level facts that six client consumers read, and either joining
		 * for them or dropping them were both worse. Do not "clean up" this
		 * duplication — doing so puts a query back on the render path.
		 */
		displayMime: text("display_mime"),
		displayBytes: integer("display_bytes"),

		// ---- Provenance. Plain integers by ruling; no FKs, no cascade, so a
		// stale id keeps an orphan groupable. A VARIANT HAS NONE OF THESE — that
		// is what makes a variant structurally unreachable by a provenance
		// query, and it replaces the old trick of leaving a thumbnail's four
		// columns NULL so `mediaFor(character)` would not match it.
		userId: integer("user_id").notNull(),
		// ⚠ No `persona_id`: a persona is a character, so a persona's files are
		// stamped with that character's id.
		characterId: integer("character_id"),
		sessionId: integer("session_id"),
		messageId: integer("message_id"),
		/** A file uploaded into a private **conversation** (PLAN-private-messages,
		 *  2026-10-12): `canViewMedia` lets every member read it. */
		conversationId: integer("conversation_id"),
		/** A lorebook-owned file — uploaded as a cast member's face
		 *  (`lorebook_bindings.face_media_id`; PLAN-cast-retold-fields). */
		lorebookId: integer("lorebook_id"),

		/** scoped | private — see MEDIA_VISIBILITY. Lives here and only here, so
		 *  there is no per-variant copy to fall out of step. */
		visibility: text("visibility").notNull().default("scoped"),

		/** image | document | audio | video | other. Derived from the original's
		 *  mime at insert and stored, so "every document" is an index scan
		 *  rather than a string parse. */
		kind: text("kind").notNull(),

		/**
		 * sha256 of the ORIGINAL bytes, hex. FILE IDENTITY — this is what a
		 * re-upload matches on. Each variant row carries its own hash for its
		 * own bytes; the duplication with the original variant's hash is
		 * deliberate, because identity and an ETag are different questions.
		 */
		hash: text("hash").notNull(),

		/** The uploader's filename. Display metadata — never resolved, never any
		 *  part of a path. */
		filename: text("filename"),

		width: integer("width"),
		height: integer("height"),
		/**
		 * Milliseconds, when the source has a time dimension. Integer ms rather
		 * than float seconds because GIF frame delays are centiseconds and an
		 * exact comparison is the point; the SDK's `MediaRef.duration` is
		 * seconds, so the boundary divides.
		 *
		 * NON-NULL IS THE SIGNAL THAT TIME EXISTS, and that is what makes a
		 * silent flatten detectable. Populated for an animated GIF at upload;
		 * NULL for audio/video, which need a probe this project has no codec
		 * for.
		 */
		durationMs: integer("duration_ms"),

		/**
		 * 🚧 What an audio or video file SAYS, when a transcription step has
		 * heard it (O9, 0109) — cached here so a file is heard once, whichever
		 * reply needs its words. NULL until heard. On the FILE, not the part:
		 * the same voice note shown in two sessions says the same words.
		 * ⚠ Not a part's `alt` (what a person wrote ABOUT the file).
		 */
		transcript: text("transcript"),

		/**
		 * The region of the ORIGINAL that a thumbnail is cut from — see
		 * `$lib/shared/media/frame`.
		 *
		 * Source pixels, whole numbers, and NULL means the default rule
		 * applies (largest square, anchored to the top edge). Null is stored
		 * rather than the rule's output, so changing the rule reaches every
		 * image nobody has cropped by hand.
		 *
		 * On the FILE because it describes the picture, not one encoding of
		 * it: the character form and the Media panel both edit
		 * this one value and every surface showing that avatar agrees.
		 * Non-destructive — the original and display variants stay whole, so a
		 * lightbox shows everything and re-cropping never compounds.
		 */
		frame: jsonb("frame").$type<MediaFrame | null>(),

		/** Ordering within its group — replaces the gallery tables' only real
		 *  function (drag-to-reorder). */
		position: integer("position").notNull().default(0),

		/**
		 * How this was made, when something made it (0173).
		 *
		 * The columns above record provenance as *relationships*, because that
		 * is what access and cleanup are decided by — and none of them can say
		 * "SDXL, 25 steps, CFG 5, seed 819442027, this prompt", which is the
		 * whole question a person asks about a generated image afterwards: they
		 * got one they liked and want another like it.
		 *
		 * Opaque on purpose. The fields worth keeping differ per backend and
		 * will keep changing, and nothing branches on any of it — written once
		 * at generation, read back for display. NOT authoritative for anything;
		 * access is decided above, and NULL (an image somebody uploaded) is the
		 * common case.
		 *
		 * On the FILE, not a variant: it describes how the logical image came to
		 * exist, which no re-encode of it changes.
		 */
		meta: json("meta").$type<Record<string, unknown> | null>(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		// Dedupe is per-user, not per-instance: instance-wide would make one
		// user's upload observable to another by hash timing, and would put a
		// blob's lifetime under an account that does not reference it. No
		// `variant` in the key any more — a variant is not a file.
		uniqueIndex("files_user_hash_unique").on(t.userId, t.hash),
		index("files_character_idx").on(t.characterId),
		index("files_session_idx").on(t.sessionId),
		index("files_message_idx").on(t.messageId),
		check(
			"files_visibility_check",
			sql`${t.visibility} IN ('scoped', 'private')`
		)
	]
)

/**
 * The bytes actually on disk (0182). Never queried to build a payload.
 *
 * `is_original` and `cache` are separate questions and one row can answer both
 * in the combination that matters: a web-safe upload is the original AND the
 * display form, so `is_original` true with `cache` false. The display form is
 * NOT a cache entry — it is the default client-side representation of the file,
 * and the derived-form cleanup must never touch it.
 *
 * ## Culling, which is the one place this can destroy user data
 *
 * Three risk classes, and note which of them is not cache:
 *
 *   - the DISPLAY form — `cache` FALSE, whether it is a converted WebP or the
 *     original itself. Never touched by the derived-form sweep.
 *   - the ORIGINAL (`is_original`, `cache` false) — cullable, but only by the
 *     explicit destructive action, and IRREPLACEABLE once gone. A request for
 *     it afterwards falls back to the display form rather than 404ing.
 *   - derived forms — `cache` TRUE. Freely cullable, always re-derivable.
 *
 * **NEVER CULL THE LAST SURVIVING REPRESENTATION OF A FILE, and that is
 * enforced in `cullVariant` rather than in the UI.** Lazy derivation is what
 * makes the general form necessary: on a freshly uploaded file that has never
 * been requested, the original is the ONLY row *and* the display target, so
 * culling it would leave the file with nothing. A UI-only guard cannot hold
 * that, because "cull originals" and "cull cache" are two clicks and an admin
 * may make them in either order — checked per call, in code, the order stops
 * mattering. Culling the display target additionally requires another
 * full-fidelity row to re-point at, and re-pointing bumps `files.rev`, because
 * the bare URL's bytes just changed.
 */
export const variants = pgTable(
	"variants",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),

		/** Its file. No FK, matching the provenance ruling above — deletion is
		 *  explicit in `deleteFile`, which is the only thing allowed to leave a
		 *  file with no variants. */
		fileId: integer("file_id").notNull(),

		/**
		 * A CLOSED enum — see `MediaVariant`. It reaches a path builder, so free
		 * text here is a path-traversal surface; the CHECK below is the backstop
		 * for the validation the route does at the boundary.
		 */
		variant: text("variant").notNull(),

		mime: text("mime").notNull(),
		bytes: integer("bytes").notNull(),
		/** Relative to the data dir. THE ONLY PLACE A PATH LIVES — never
		 *  serialised to a non-admin client. Never spread this row into a
		 *  response.
		 *
		 *  NULL on a **same-as variant** and only there (the CHECK below): that
		 *  row owns no bytes, so nothing may ever unlink a path through it. */
		path: text("path"),
		/**
		 * 🚧 A **same-as variant** (★P10, 2026-11-13): this row's bytes ARE
		 * that variant's — same file, same bytes on disk — so it carries the
		 * source's id instead of a path of its own. Written when the source is
		 * already its own thumbnail (a whole-frame WebP within the thumb edge),
		 * so the next request finds a row instead of re-reading the source.
		 * No FK, like `file_id`; `removeVariant` drops the same-as rows that
		 * name a row it removes. ⚠ Not the display pointer
		 * (`files.display_variant_id`, which picks a variant for the bare URL).
		 */
		sameAsVariantId: integer("same_as_variant_id"),
		/** sha256 of THESE bytes. The ETag the route serves. */
		hash: text("hash").notNull(),
		width: integer("width"),
		height: integer("height"),

		/** The bytes the user or the backend actually gave us. Irreplaceable. */
		isOriginal: boolean("is_original").notNull().default(false),
		/** Safe to cull, because it can be re-derived. FALSE on an original and
		 *  FALSE on a converted display form. */
		cache: boolean("cache").notNull().default(false),

		/**
		 * full | reduced. Only `full` rows compete for the display pointer.
		 *
		 * Everything stored today is lossless or an untouched original, so
		 * smallest-wins is free — but the moment somebody adds a lossy payload
		 * transcode, "serve the smallest" would start shipping degraded images
		 * to every user, and it would read as a caching bug rather than a
		 * selection bug. This column is what stops that.
		 */
		fidelity: text("fidelity").notNull().default("full"),

		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		// One row per (file, variant): the race backstop for concurrent
		// derivation, and what makes `onConflictDoNothing` correct.
		uniqueIndex("variants_file_variant_unique").on(t.fileId, t.variant),
		index("variants_file_idx").on(t.fileId),
		// The cleanup sweep's whole query is "every cullable row".
		index("variants_cache_idx").on(t.cache),
		check(
			"variants_variant_check",
			sql`${t.variant} IN ('original', 'display', 'thumb', 'fitted')`
		),
		check(
			"variants_fidelity_check",
			sql`${t.fidelity} IN ('full', 'reduced')`
		),
		// A row owns a path or names a source, never both, never neither: a
		// same-as variant that owned a path would let a cull or a re-cut
		// unlink the source's bytes ([C6]).
		check(
			"variants_same_as_check",
			sql`(${t.path} IS NULL) = (${t.sameAsVariantId} IS NOT NULL)`
		)
	]
)

/**
 * **Tray items** — files uploaded into a session's composer and not yet sent
 * (PLAN-composer-attachments §4.1). A person's tray items for one session are
 * their **tray**. ⚠ Not a *held import* (one import file waiting on one
 * question, `imports/heldImports.ts`), not the downloads tray, not the layout
 * editor's widget tray.
 *
 * A row exists from `attachments:begin`; the bytes reach disk only through
 * `createMedia` at `attachments:finish`, which is when `file_id` is set. Send
 * turns ready items into `core:image` / `core:file` parts and deletes the
 * rows. Unsent rows expire after a day (`attachments/tray.ts` sweep).
 *
 * Cascades on user and session, unlike file provenance: a tray belongs to a
 * live composer. Deleting a row NEVER deletes its file — only the sweep or a
 * remove does, and only when `fresh` and nothing references the file.
 */
export const trayItems = pgTable(
	"tray_items",
	{
		/** The `trayItemId` on the wire; unguessable. */
		id: uuid("id")
			.primaryKey()
			.default(sql`(gen_random_uuid ())`),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** The session whose composer holds this tray — or null when the tray
		 *  belongs to a private conversation (exactly one of the two is set). */
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		/** The private **conversation** whose composer holds this tray
		 *  (PLAN-private-messages, 2026-10-12). */
		conversationId: integer("conversation_id").references(
			() => conversations.id,
			{ onDelete: "cascade" }
		),
		/** The file it became; null while chunks are arriving. Plain int — the
		 *  files table's no-FK provenance ruling. */
		fileId: integer("file_id"),
		/** True when THIS upload created the file (not a dedupe hit) — the
		 *  only case a sweep or a remove may delete the file. */
		fresh: boolean("fresh").notNull().default(false),
		/** Display only — never part of a path. */
		filename: text("filename"),
		/** Declared at begin; the stored size once ready. */
		bytes: integer("bytes").notNull(),
		/** uploading | ready | refused */
		status: text("status").notNull().default("uploading"),
		/** The sentence a refused item shows. */
		refusal: text("refusal"),
		/** Tray order — the order the parts are written in on Send. */
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("tray_items_user_session_idx").on(t.userId, t.sessionId),
		index("tray_items_user_conversation_idx").on(
			t.userId,
			t.conversationId
		),
		index("tray_items_file_idx").on(t.fileId),
		check(
			"tray_items_status_check",
			sql`${t.status} IN ('uploading', 'ready', 'refused')`
		),
		check(
			"tray_items_scope_check",
			sql`num_nonnulls(${t.sessionId}, ${t.conversationId}) = 1`
		)
	]
)

// `session_assets` was folded into `media` by 28 — a session attachment is a
// file stamped with a `sessionId` — and `media` became `files` + `variants` by
// 0182. `$lib/server/messages/assets.ts` keeps the old function names as thin
// wrappers so message code did not have to move either time.

export const messagesRelations = relations(messages, ({ one, many }) => ({
	session: one(sessions, {
		fields: [messages.sessionId],
		references: [sessions.id]
	}),
	parts: many(messageParts)
}))

export const messagePartsRelations = relations(messageParts, ({ one }) => ({
	message: one(messages, {
		fields: [messageParts.messageId],
		references: [messages.id]
	})
}))

// Many-to-many: sessions <-> the characters their users voice. Each row is
// one **player seat** (a person's place at the table, with or without a
// card), beside the character seats of `session_characters`.
//
// THE PERSONA FACT THAT VARIES. `characters.is_persona` says a character is one
// the user is willing to play; this table says who is actually speaking as whom
// in one session, which is the only question a prompt ever asks.
export const sessionPersonas = pgTable(
	"session_personas",
	{
		// 🚧 The player seat's own id: what a `player_seat` stat owner and a
		// `player-seat:<id>` reference name (`state/owners.ts`). A player
		// seat need not voice a card.
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		// Column name kept: it names the ROLE (the character being voiced),
		// which did not move when the table behind it became `characters`.
		personaId: integer("persona_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		/**
		 * 🚧 The player seat's cast member — its card's member in the
		 * session's book; null for a card-less player seat.
		 */
		castMemberId: integer("cast_member_id").references(
			() => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		position: integer("position").default(0), // Position in the session
		// 🚧 The bench (owner 2026-11-10, benched seats): false = benched — in the session, out of play. Written only by `setSeatBench` (`sessions/seats.ts`) and the seat writer's revive. Mirrors `session_characters.is_active`.
		isActive: boolean("is_active").notNull().default(true),
		// Soft-delete: set when this participant is removed from the session so
		// past messages can still resolve a speaker name. Null = active.
		removedAt: timestamp("removed_at"),
		// Snapshot of the voiced character's name at removal time, for the case
		// where that character is later deleted globally (personaId nulls out
		// via onDelete: "set null") and no live name is available anymore.
		removedName: text("removed_name"),
		// 🚧 Seat name (of this player seat): the player's character name in THIS session, set
		// without a card. When set it wins over the voiced card's name and
		// the player label wherever a speaker is named. Null = none.
		seatName: text("seat_name"),
		// 🚧 Whose player seat this is: the player who sits in it. Needed for a seat
		// with no card, whose user cannot be read off `persona_id`. Null on
		// rows from before it (read the voiced card's owner then).
		userId: integer("user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		/**
		 * 🚧 The seat's **portrait** (2026-10-17): the one picture every
		 * widget draws for this player seat — the sheet head, the faces
		 * strip, Scene Portraits, the avatar on their replies — as a file
		 * id, set by `set-owner-face`. Null: the voiced card's art, else
		 * nothing. A card-less seat (the Dungeon Crawler's) has no other
		 * picture to show, which is why this lives on the seat and not the
		 * card. ⚠ Not the user's avatar, not a sprite.
		 */
		portraitMediaId: integer("portrait_media_id").references(
			() => files.id,
			{
				onDelete: "set null"
			}
		)
	},
	(table) => [
		uniqueIndex("session_personas_pk").on(table.sessionId, table.personaId),
		// canViewCharacter() looks up sessionPersonas by personaId alone.
		index("session_personas_persona_id_idx").on(table.personaId),
		index("session_personas_cast_member_idx").on(
			table.sessionId,
			table.castMemberId
		)
	]
)

/**
 * 🚧 The session's **lane register** (owner ruling 2026-10-17, lanes by
 * person on the server): one row per lane of a channel the genre declared
 * `lanes: 'personal'` (`ChannelDecl.lanes`), naming whose it is. Core
 * allocates a person's lane on their first `core:query/channel-lane@1` or
 * send, under the same session-scoped advisory lock `nextLane` takes, and
 * the host sends a personal lane's rows — history, pushes, the layout's
 * claim — to its person and the session's owner alone. A shared channel's
 * lanes are the genre's and have no row here. Replaces the Dungeon
 * Crawler's annex map (`dungeon-crawler-lanes`) and its client-side hiding.
 * `lane` is the number; the canonical channel string is
 * `formatChannel({ slug, lane })` (lane 1 = the bare slug).
 */
export const channelLanes = pgTable(
	"channel_lanes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		slug: text("slug").notNull(),
		lane: integer("lane").notNull(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.defaultNow()
	},
	(table) => [
		uniqueIndex("channel_lanes_lane_uq").on(
			table.sessionId,
			table.slug,
			table.lane
		),
		uniqueIndex("channel_lanes_person_uq").on(
			table.sessionId,
			table.slug,
			table.userId
		)
	]
)

export const sessionPersonasRelations = relations(
	sessionPersonas,
	({ one }) => ({
		session: one(sessions, {
			fields: [sessionPersonas.sessionId],
			references: [sessions.id]
		}),
		persona: one(characters, {
			fields: [sessionPersonas.personaId],
			references: [characters.id]
		})
	})
)

// Many-to-many: sessions <-> characters — and the session's seated **envoys**.
//
// THE CAST. A row is one seat: a library character (`character_id`) or an
// envoy the session's genre or an installed action brings with it
// (`envoy_slug`; plans/29 R-18, built 2026-09-16 as U5g). Never both — the
// CHECK says so. A genre's envoy is its bare key, an action's is
// `<plugin>.<key>` (a dot marks the namespace), so the two never collide.
// An envoy seat has no library row behind it: its name, image, prompts and
// origin are the declaration's, read off the genre's create-spec row and
// the installed actions' (`declaredEnvoys`).
export const sessionCharacters = pgTable(
	"session_characters",
	{
		/** 🚧 The character seat's own id (plan §27 A). */
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		/**
		 * 🚧 The seated cast member — written beside `character_id` by the one
		 * seat writer (`sessions/seats.ts`); null for an envoy and for a
		 * departed card-less row.
		 */
		castMemberId: integer("cast_member_id").references(
			() => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		/**
		 * 🚧 Who seated this character seat — acting rights (sending as,
		 * firing turns, hand edits) follow the seater (owner 2026-11-05: "The
		 * person who seated it"). Written only by `sessions/seats.ts`; filled
		 * for existing seats by the character-versions boot pass from the
		 * held card's owner. Plan §33.4.
		 */
		seatedByUserId: integer("seated_by_user_id").references(
			() => users.id,
			{
				onDelete: "set null"
			}
		),
		/**
		 * ⏳ Set on a seat the seat-members boot pass departed because another
		 * seat of the session resolved to the same cast member: the surviving
		 * seat. S4 re-stamps this seat's lines to the survivor's card and
		 * merges its values, then clears nothing; S5 drops the column.
		 */
		mergedInto: integer("merged_into").references(
			(): AnyPgColumn => sessionCharacters.id,
			{ onDelete: "set null" }
		),
		/**
		 * The seated envoy's slug — `mascot` for a genre's, `acme.master` for
		 * an action's — or null for a character's seat. ⚠ "At most one of
		 * the two", not "exactly one": `character_id` already nulls out when
		 * a character is deleted globally (`onDelete: set null`) on a row
		 * that keeps `removed_name`, and a CHECK demanding one of them set
		 * would make that cascade fail on every session the character sat
		 * in. A row with neither is that departed character.
		 */
		envoySlug: text("envoy_slug"),
		position: integer("position").default(0), // Position in the session
		isActive: boolean("is_active").notNull().default(true), // 1 if active in session, 0 if not
		// Soft-delete: set when this participant is removed from the session so
		// past messages can still resolve a speaker name. Null = active.
		removedAt: timestamp("removed_at"),
		// Snapshot of the character's name at removal time, for the case where
		// the character is later deleted globally (characterId nulls out via
		// onDelete: "set null") and no live name is available anymore.
		removedName: text("removed_name")
	},
	(table) => [
		uniqueIndex("session_characters_pk").on(
			table.sessionId,
			table.characterId
		),
		// canViewCharacter() looks up sessionCharacters by characterId alone.
		index("session_characters_character_id_idx").on(table.characterId),
		// NOT unique: 0.6 data can hold two seats resolving to one member; a
		// unique one (partial on `removed_at IS NULL`) comes in S4, after the merge.
		index("session_characters_cast_member_idx").on(
			table.sessionId,
			table.castMemberId
		),
		// One seat per envoy per session (NULLs are distinct, so character
		// seats are untouched by it).
		uniqueIndex("session_characters_envoy_idx").on(
			table.sessionId,
			table.envoySlug
		),
		check(
			"session_characters_one_seat_check",
			sql`NOT (${table.characterId} IS NOT NULL AND ${table.envoySlug} IS NOT NULL)`
		)
	]
)

export const sessionCharactersRelations = relations(
	sessionCharacters,
	({ one }) => ({
		session: one(sessions, {
			fields: [sessionCharacters.sessionId],
			references: [sessions.id]
		}),
		character: one(characters, {
			fields: [sessionCharacters.characterId],
			references: [characters.id]
		})
	})
)

// Many-to-many: sessions <-> users (guests)
export const sessionGuests = pgTable(
	"session_guests",
	{
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		isPlayer: boolean("is_player").notNull().default(true)
	},
	(table) => ({
		pk: uniqueIndex("session_guests_pk").on(table.sessionId, table.userId)
	})
)

export const sessionGuestsRelations = relations(sessionGuests, ({ one }) => ({
	session: one(sessions, {
		fields: [sessionGuests.sessionId],
		references: [sessions.id]
	}),
	user: one(users, {
		fields: [sessionGuests.userId],
		references: [users.id]
	})
}))

/**
 * Singleton table for system-wide settings
 */
export const systemSettings = pgTable(
	"system_settings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		// `active_embedding_connection_id` lived here and is gone (0127). Its own
		// comment said it would move "when the embedding path reads a capability
		// default and that setter is written" — both are now true. The one active
		// embedding connection is the `text->embedding` row in
		// `connection_defaults`, written by `connections:setDefault` like every
		// other star, and the re-embed that column's note asked for rides on it
		// (`embedding/reindex.ts`).
		lockConnection: boolean("lock_connection").notNull().default(false),
		// The instance default connection and sampling config lived here as
		// `default_connection_id` / `default_sampling_id`, and the per-modality
		// image pair joined them in 0172. All of it is in `connection_defaults` now,
		// keyed by capability (0181): a column pair per capability does not scale to
		// an open capability space, every new one would have been a migration, and
		// while both spellings existed every star press had to write both.
		lockSamplingConfig: boolean("lock_sampling_config")
			.notNull()
			.default(false),
		lockContextConfig: boolean("lock_context_config")
			.notNull()
			.default(false),
		lockPromptConfig: boolean("lock_prompt_config")
			.notNull()
			.default(false),
		isAccountsEnabled: boolean("is_accounts_enabled")
			.notNull()
			.default(false),
		/**
		 * Every account must carry a second factor (27 §4). Enforced through the
		 * setup gate, so a user without one is walked through enrolment rather
		 * than locked out.
		 */
		requireTwoFactor: boolean("require_two_factor")
			.notNull()
			.default(false),
		/**
		 * SHA-256 of the last `SERENE_PUB_RECOVERY_KEY` that was applied (26 §10,
		 * tier 3). One column is the entire one-time-use mechanism: on boot, a key
		 * whose hash differs from this is applied and recorded; a key that matches
		 * has already been used and is ignored, so the variables can sit in `.env`
		 * inertly instead of reverting the user's password on every restart.
		 *
		 * A hash, not the key: it is an operator-chosen secret and there is no
		 * reason to keep it readable at rest.
		 */
		recoveryKeyHash: text("recovery_key_hash"),
		/**
		 * 🚧 **Idle cron timeout**, the system's maximum (R11; PLAN-layering D7):
		 * how long a session may go without a person's interaction before its
		 * system-clock routines stop running. Minutes; each user's own setting is
		 * at most this, each session's at most the owner's. 🚧 Default 3 days
		 * (the plan's example), for the owner to confirm.
		 */
		cronIdleTimeoutMinutes: integer("cron_idle_timeout_minutes")
			.notNull()
			.default(4320),
		/**
		 * 🚧 **Most cron runs in a row**, the system's maximum (R11): how many
		 * system-clock routine runs a session may have since its last
		 * interaction. 🚧 Default 12 (the plan's example).
		 */
		cronMaxRunsInRow: integer("cron_max_runs_in_row").notNull().default(12),
		// `vectorization_enabled` and `embedding_model_name` lived here and are gone
		// (0127). **The star is the switch**: embeddings are on when something is
		// registered for `text->embedding` in `connection_defaults` and off when
		// nothing is, so unstarring or deleting the connection turns them off by
		// itself. The three spellings this collapses — a boolean here, a model name
		// here, and the endpoint halves in `vectorization_configs` — each had to be
		// written "in step" by every handler that touched any of them.
		// `embedding_model_dimensions`, dead since then, went too (lorebooks plan
		// Phase D): the embedding connection carries the dimensions.
		/**
		 * The scripts kill switch (18 §10, §13.3 — ruled: default **on**). Unlike
		 * plugins, nothing executes until an admin authors or imports a script, so
		 * this is a recovery lever rather than a gate: off returns every run to
		 * vanilla instantly, with every chain and attachment kept in place.
		 */
		scriptsEnabled: boolean("scripts_enabled").notNull().default(true),
		contextDebuggingEnabled: boolean("context_debugging_enabled")
			.notNull()
			.default(false),
		/**
		 * 🚧 **Turn off step time limits** (Admin › Diagnostics; owner 2026-11-15,
		 * lane dbg-1): a diagnostic switch, off by default. While on, runs that
		 * start pass `stepTimeLimitsOff` to the executor, which then applies no
		 * step `timeoutMs` and no ceiling; Stop still ends every run. Limits
		 * enforced inside a call stay on whatever this says: script and plugin
		 * sandbox deadlines, tool hooks, the connection's idle watchdog. Read
		 * only through `stepTimeLimitsOff()` (`pipelines/runtime/callTether.ts`).
		 */
		stepTimeLimitsOff: boolean("step_time_limits_off").notNull().default(false),
		/**
		 * Compile prompts through the pipeline instead of `PromptBuilder`.
		 *
		 * Off by default and deliberately so: the two paths are byte-identical
		 * across the parity corpus, which is a strong claim about the cases someone
		 * wrote fixtures for and says nothing about a lorebook nobody imagined.
		 * `npm run pipeline:compare` answers that for a given instance, and this
		 * flag is what an admin flips once it has.
		 *
		 * Only the *prompt* changes hands. Queueing, streaming, persistence, swipes
		 * and thinking extraction stay with the code that already handles them —
		 * the pipeline hands over a compiled payload at the one seam every adapter
		 * funnels through, so everything downstream is untouched legacy code.
		 */
		/**
		 * ⚠ Transitional, and **not a long-term choice an admin makes**.
		 *
		 * There is no legacy-versus-pipeline switch in the destination: pipelines
		 * become the only path that compiles a reply. This gates the changeover
		 * while the remaining specs are built, and comes out with the last of them.
		 * Nothing new should branch on it.
		 */
		pipelinesEnabled: boolean("pipelines_enabled").notNull().default(false),
		// Admin-configured CharaVault account, shared instance-wide across all
		// users (not a per-user credential). Never sent to the client — see
		// systemSettingsGet's column exclusions.
		charaVaultEmail: text("chara_vault_email"),
		charaVaultEncryptedToken: text("chara_vault_encrypted_token"),
		charaVaultTokenIv: text("chara_vault_token_iv"),
		charaVaultTokenAuthTag: text("chara_vault_token_auth_tag"),
		/**
		 * The instance's language (R5) — the admin's choice at setup, and the value
		 * every user who has not picked one of their own inherits.
		 *
		 * NOT NULL with an English default, unlike `user_settings.language`, and
		 * the asymmetry is deliberate: this is the bottom of the resolution chain,
		 * so it is the one place an answer must always exist. See that column for
		 * why the *user* end must be able to say "unset".
		 */
		defaultLanguage: text("default_language").notNull().default("en"),
		/**
		 * Whether the server may call an outside translation service to fill in UI
		 * strings it has no translation for.
		 *
		 * **Off by default, and it stays off until an admin turns it on.** Turning
		 * it on is a decision to send this app's *interface strings* — never
		 * session content, characters or lore; see `server/i18n/translate.ts` for
		 * what is actually sent — to whichever engine is configured. On a
		 * self-hosted install that is a network egress an operator may not want, so
		 * it is not something an upgrade may switch on for them.
		 *
		 * Setting the language to English needs none of this: English is the source
		 * language, so nothing is ever translated and nothing is ever sent.
		 */
		autoTranslateEnabled: boolean("auto_translate_enabled")
			.notNull()
			.default(false),
		/**
		 * Which engine `translate` uses. `google` (keyless) or `libre`.
		 *
		 * `libre` plus `autoTranslateEndpoint` is the answer for an operator who
		 * wants translation without a third party: point it at their own
		 * LibreTranslate and nothing leaves the network.
		 *
		 * The engines needing an API key (`deepl`, `yandex`) are not offered: a
		 * key is a secret, and a secret column is an encryption scheme, a
		 * never-send-to-client exclusion and a rotation story — none of which
		 * this lane builds, and all of which a half-done version would imply.
		 */
		autoTranslateEngine: text("auto_translate_engine")
			.notNull()
			.default("google"),
		/**
		 * Base URL for the `libre` engine. NULL means the library's public default.
		 * Ignored by the `google` engine, which has no configurable endpoint.
		 */
		autoTranslateEndpoint: text("auto_translate_endpoint"),
		/**
		 * Take a backup once a day (ruled 2026-09-10).
		 *
		 * On by default. Until this existed the only automatic backup was the one
		 * taken in front of a migration, which protects an upgrade and nothing
		 * else — an install that never upgrades never had a backup at all, and the
		 * failure this whole area exists for (a force-quit leaving PGlite
		 * unopenable) does not wait for a version bump.
		 *
		 * Not a retention policy: nothing is culled and nothing is ever deleted
		 * automatically. Off simply stops new ones being taken.
		 */
		backupDaily: boolean("backup_daily").notNull().default(true),
		/**
		 * Also archive `<dataDir>/users/` — media and avatars — beside the dump.
		 *
		 * **Off by default**, and that is the ruling rather than a guess: a dump is
		 * the database, measured in megabytes, while a user's media library has no
		 * ceiling at all, and a daily backup that silently doubles as a daily copy
		 * of every image on the instance is not a default anybody asked for.
		 *
		 * On, it matters more than its size suggests: `files` rows are FK'd from
		 * avatars (0109), so a database restored without the bytes those rows name
		 * points at media that was never archived.
		 */
		backupIncludeUserFiles: boolean("backup_include_user_files")
			.notNull()
			.default(false),
		/**
		 * 🚧 The instance's **lore write mode** (plan A22, ruled 2026-09-30): what
		 * every user who has not chosen one of their own follows
		 * (`user_settings.lore_write_mode` NULL). **Full** by ruling
		 * (PLAN-rulesets §27, 2026-10-16: trust the narrator — the timeline
		 * makes every change reversible). Migration 0104 moved only the column
		 * default: an existing instance's row keeps the mode it holds.
		 */
		loreWriteModeDefault: text("lore_write_mode_default")
			.notNull()
			.default("full"),
		/**
		 * 🚧 The instance's default **On revision** (PLAN-rulesets §28) for
		 * everyone whose `user_settings.on_revision_default` is NULL.
		 */
		onRevisionDefault: text("on_revision_default")
			.notNull()
			.default("overwrite"),
		/**
		 * Private **messages between people** (PLAN-private-messages, ruled
		 * 2026-10-12 Q7: on by default). Only meaningful once accounts are on; off
		 * hides the Messages rail item everywhere and makes every `conversations:*`
		 * handler refuse. Data stays.
		 */
		messagingEnabled: boolean("messaging_enabled").notNull().default(true),
		/**
		 * 🚧 **Keep spoken audio** (speech build S8, design §12): how long a
		 * spoken line's audio file (`files.meta.spoken`) is kept before the
		 * schedule-tick sweep reclaims it — `forever`, `archived` (until its
		 * session is archived), or a whole number of days as digits (`"30"`).
		 * Spoken audio is a derived form: it can always be spoken again.
		 */
		keepSpokenAudio: text("keep_spoken_audio").notNull().default("forever"),
		/**
		 * 🚧 The last good copy of each `serene-pub-gguf-list` file the server
		 * reads (audio.cpp build, S3b): file name (`audio.yaml`,
		 * `audio-families.yaml`) → `{ text, fetchedAt }`. Read when the fetch at
		 * boot fails; the copy shipped under `server/audio/snapshot/` covers a
		 * first boot offline. A cache, never authored: losing it costs one fetch.
		 */
		ggufListCache: jsonb("gguf_list_cache")
			.notNull()
			.default({})
			.$type<Record<string, { text: string; fetchedAt: string }>>(),
		/**
		 * 🚧 **Boot markers** (★P9, 2026-11-13): one key per one-off startup
		 * task that has finished a clean run — marker key → when it was
		 * written (ISO). The next boot skips that task and logs one line
		 * saying so. Written and read only through `startup/bootMarkers.ts`;
		 * a task that throws or reports a unit it left writes none. Clearing
		 * a key re-runs its task on the next boot. ⚠ Not a setting: nobody
		 * edits it, and no screen shows it.
		 */
		bootMarkers: jsonb("boot_markers")
			.notNull()
			.default({})
			.$type<Record<string, string>>(),
		/**
		 * **The pub's owner slug**: the namespace every id an administrator
		 * makes in the app starts with (`<owner>:genre/…`, `<owner>:spec/…`,
		 * `<owner>:ruleset/…`). Null until the administrator states it the first
		 * time something is made; no default and no boot pass stores one. Written
		 * only by `writeOwnerSlug` in `server/admin/ownerSlug.ts`; read by the
		 * five paths that mint an id under it and by the admin-only
		 * `systemSettings:getOwnerSlug`. Never sent by `systemSettings:get`:
		 * members never receive it. Changing it affects only new items.
		 */
		ownerSlug: text("owner_slug")
	},
	(t) => [
		check(
			"system_settings_lore_write_mode_default_check",
			sql`${t.loreWriteModeDefault} IN ('full', 'review', 'off')`
		),
		check(
			"system_settings_on_revision_default_check",
			sql`${t.onRevisionDefault} IN ('overwrite', 'branch')`
		)
	]
)

export const systemSettingsRelations = relations(systemSettings, ({ one }) => ({
	// `defaultConnection` and `defaultSamplingConfig` were here. Their columns
	// are gone (0181); the relation to walk is `connectionDefaults`, whose row
	// is keyed by capability rather than assumed to be the text one.
}))

/**
 * Machine-translated UI strings, cached forever (R5).
 *
 * ## Why a table and not a file
 *
 * The auto-translation path has no catalog to author against: a source string
 * is discovered when a component first renders it, which means the set of
 * strings is only fully known at runtime and grows as the UI does. So the cache
 * has to be writable at runtime, and it has to be shared — a second user
 * opening the same screen must not pay for the same translation again.
 *
 * ## Why it never expires
 *
 * A row keys on the exact source text. Editing an English string in a component
 * changes the key, so the old row is simply never looked up again and the new
 * text is translated on first render. There is no staleness to invalidate,
 * which is why there is no TTL and no revision column — the source *is* the
 * version. Rows for text nobody renders any more are dead weight measured in
 * kilobytes, and deleting them would need a reachability analysis over every
 * `.svelte` file to be safe.
 *
 * **Nothing user-authored is ever stored here.** Only strings that came from a
 * `t()` call in this app's own source; see `server/i18n/translate.ts`.
 */
export const uiTranslations = pgTable(
	"ui_translations",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** ISO 639-1 target. Never `en` — English is the source language. */
		language: text("language").notNull(),
		/**
		 * SHA-256 of `source`, hex.
		 *
		 * The unique index is on this rather than on `source` itself because a
		 * btree index entry is capped near 2700 bytes and a source string has
		 * no declared maximum — a long paragraph would fail the *insert*, at
		 * runtime, on whichever install happened to render it.
		 */
		sourceKey: text("source_key").notNull(),
		/** Kept verbatim: without it a row is unreadable to a human debugging. */
		source: text("source").notNull(),
		translated: text("translated").notNull(),
		/** Which engine produced it, so a bad batch can be found and deleted. */
		engine: text("engine").notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("ui_translations_language_source_key_unique").on(
			t.language,
			t.sourceKey
		)
	]
)

export const ollamaSettings = pgTable("ollama_settings", {
	id: integer("id").primaryKey().default(1),
	ollamaManagerEnabled: boolean("ollama_manager_enabled")
		.notNull()
		.default(false),
	ollamaManagerBaseUrl: text("ollama_base_url")
		.notNull()
		.default("http://localhost:11434/")
})

export const koboldCppSettings = pgTable("koboldcpp_settings", {
	id: integer("id").primaryKey().default(1),
	koboldCppManagerEnabled: boolean("koboldcpp_manager_enabled")
		.notNull()
		.default(false),
	koboldCppManagerBaseUrl: text("koboldcpp_base_url")
		.notNull()
		.default("http://localhost:5001"),
	koboldCppManagerModelsDir: text("koboldcpp_models_dir"),
	/**
	 * Where image models live, or NULL to use `koboldcpp_models_dir`.
	 *
	 * NULL is the upgrade contract, not a missing value: an install that has one
	 * flat directory today keeps finding every model it already has, in place,
	 * with nothing moved. Fresh installs are seeded <appdata>/models/image beside
	 * the existing models/llm; an existing row is deliberately left NULL and never
	 * backfilled, because backfilling would point new downloads somewhere the
	 * user's existing models are not.
	 *
	 * Reads fall back across both directories (modelsDir.ts). Writes never do.
	 */
	koboldCppImageModelsDir: text("koboldcpp_image_models_dir"),
	koboldCppManagedMode: text("koboldcpp_managed_mode"), // null | "managed" | "external"
	koboldCppManagedBinaryVariant: text("koboldcpp_managed_binary_variant"),
	koboldCppManagedBinaryDir: text("koboldcpp_managed_binary_dir"),
	koboldCppManagedPort: integer("koboldcpp_managed_port")
		.notNull()
		.default(5001),
	koboldCppManagedAdminPassword: text("koboldcpp_managed_admin_password"),
	koboldCppManagedModelTtlSecs: integer("koboldcpp_managed_model_ttl_secs")
		.notNull()
		.default(300),
	/**
	 * Keep the text and the image model loaded together when the card has
	 * room (owner ruling 2026-11-11). Measured, never guessed: the free
	 * graphics memory after the resident model, against what the other needs
	 * (`koboldcpp/coLoad.ts`); no figure, no co-load. Off: one slot, the two
	 * swap as before.
	 */
	koboldCppManagedCoLoad: boolean("koboldcpp_managed_co_load")
		.notNull()
		.default(true),
	koboldCppManagedSubprocessTimeoutSecs: integer(
		"koboldcpp_managed_subprocess_timeout_secs"
	)
		.notNull()
		.default(1800),
	koboldCppManagedReleaseTag: text("koboldcpp_managed_release_tag")
})

/**
 * audio.cpp, run by Serene Pub — its settings row.
 *
 * One row, found by "oldest first" (`ensureAudioCppSettings`), never by a fixed
 * id: nothing seeds it at a hardcoded id.
 */
export const audiocppSettings = pgTable("audiocpp_settings", {
	/** Identity, no fixed value. The oldest row is THE row. */
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	/** Whether Serene Pub runs audio.cpp at all. */
	enabled: boolean("enabled").notNull().default(false),
	/** Directory the unpacked release lives in. */
	binaryDir: text("binary_dir"),
	/** Release asset name installed. */
	binaryVariant: text("binary_variant"),
	/** Release tag installed. */
	releaseTag: text("release_tag"),
	/** audio.cpp's own 8080 collides with llama.cpp in local discovery. */
	port: integer("port").notNull().default(5002),
	/** NULL = `<models>/audio`. */
	modelsDir: text("models_dir"),
	/** Derived from the installed variant. */
	backend: text("backend").$type<
		"cpu" | "vulkan" | "cuda" | "metal" | "rocm"
	>(),
	/** NULL = audio.cpp's default device. */
	deviceIndex: integer("device_index"),
	/** CPU threads; NULL = audio.cpp's default. */
	threads: integer("threads"),
	/** NULL = Serene Pub's rule: 2 on GPU builds, 1 on CPU. */
	maxLoadedModels: integer("max_loaded_models"),
	/** Unload a model after this many ms idle; NULL = no idle unload. */
	idleUnloadMs: integer("idle_unload_ms"),
	/** 0 = never stop for idleness (KoboldCPP's equivalent is 1800 secs). */
	subprocessTimeoutMinutes: integer("subprocess_timeout_minutes")
		.notNull()
		.default(30),
	/** Hash of the server.json the process was last spawned with. */
	configHash: text("config_hash"),
	/**
	 * Package ids (`PackageRow.id`) written into server.json. A package is
	 * *downloaded* when its files are on disk and *enabled* when listed here;
	 * there is no per-package row.
	 */
	enabledPackageIds: jsonb("enabled_package_ids")
		.notNull()
		.default([])
		.$type<string[]>(),
	/**
	 * The installed binary was checked against a published checksum. False =
	 * none was published (shown as "unverified"); null = nothing installed.
	 */
	binaryVerified: boolean("binary_verified"),
	createdAt: timestamp("created_at").notNull().defaultNow(),
	updatedAt: timestamp("updated_at")
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
})

/**
 * The container a local model file is written in. A property of the BYTES, so
 * it is read off the file (`formatForFilename`) and never guessed at.
 *
 * Not a list of engines. `.gguf` is not owned by KoboldCPP — llama.cpp opens
 * the same bytes — so which engines can load a row is derived from
 * `(format, modality)` in `$lib/server/localModels/registry`, not stored.
 */
export type LocalModelFormat = "gguf" | "onnx" | "safetensors"

// Every model file this install has on disk, whatever ends up loading it —
// downloaded through the UI or placed in a models directory by hand. Rows for
// manually-placed files are created on discovery during a directory scan.
// Models with status != "complete" (still downloading, or errored) are excluded
// from the available models list.
//
// ONE registry, not one per vendor. It was `local_models`, and the vendor
// in the name was the only thing about it that was vendor-specific: embedding
// and NER models need the same filename-unique, provenance-carrying,
// download-status-tracking row, and a second table would mean a second scan
// protocol to keep in step with this one.
//
// ## The asymmetry the columns are shaped around
//
// **`format` is detectable from the file; `modality` is not.** The extension
// tells you the container and tells you nothing about what the model is FOR —
// the curated image models at huggingface.co/koboldcpp/imgmodel are every one
// of them `.gguf`, indistinguishable by name from a text LLM sitting beside
// them. So `format` carries no provenance because it needs none, and the
// undetectable half of the row is what `kindSource`'s trust ordering guards.
//
// Two keys, both partial. A GGUF or safetensors file is ONE row by `filename`
// alone, so one file named `foo.gguf` in EACH of the two KoboldCPP folders is a
// single row whose kind/size/description are whichever directory the scan wrote
// last (the scan derives `modality` from the folder, so a key that included it
// would insert a second row for a reclassified file). The damage is bounded to
// metadata, because `resolveModelPath` tries the kind's own directory FIRST: the
// text connection still loads llm/foo.gguf and the image connection still loads
// image/foo.gguf. Renaming one fixes the display. An ONNX row is one per
// (Hub id, `modality`): the same Hub id can be downloaded for embeddings and for
// ner, and each has its own cache directory.
export const localModels = pgTable(
	"local_models",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		filename: text("filename").notNull(),
		modelName: text("model_name").notNull(),
		modelUrl: text("model_url"),
		downloadUrl: text("download_url"),
		description: text("description"),
		quantization: text("quantization"),
		sizeBytes: bigint("size_bytes", { mode: "number" }),
		status: text("status").notNull().default("downloading"), // "downloading" | "complete" | "error"
		errorMessage: text("error_message"),
		/**
		 * The file's container — see {@link LocalModelFormat}.
		 *
		 * ⚠ The DEFAULT exists so the column could be added NOT NULL to a table
		 * that already had rows; it is not a fallback anybody should lean on. Every
		 * writer passes `formatForFilename(filename)`, and an `.onnx` row that took
		 * the default would claim to be a GGUF.
		 */
		format: text("format")
			.notNull()
			.default("gguf")
			.$type<LocalModelFormat>(),
		/**
		 * "text" | "image" | "embeddings" | "unknown" — which of koboldcpp's loaders
		 * can open this file: the text model, the image model, or the co-resident
		 * embeddings slot (`--embeddingsmodel`). Embedding GGUFs share the text
		 * models directory (`modelsDirFor`). Never inferred from the extension: the
		 * curated image models at huggingface.co/koboldcpp/imgmodel are every one of
		 * them .gguf. `classifyModelFile` reads the GGUF header instead — an
		 * `<arch>.pooling_type` key marks an embedding model whatever its
		 * architecture — and answers "unknown" rather than guessing.
		 *
		 * ⚠ NOT a second spelling of `modality`, and the two cannot drift apart
		 * because `modalityForKind` is the only thing that projects one into the
		 * other. `kind` is a LOADER lane; `modality` is the ROLE.
		 */
		kind: text("kind")
			.notNull()
			.default("text")
			.$type<"text" | "image" | "embeddings" | "unknown">(),
		/**
		 * "user" | "detected" | "declared" | "assumed", in descending trust. A scan
		 * may overwrite anything below "user"; nothing automatic overwrites "user".
		 */
		kindSource: text("kind_source")
			.notNull()
			.default("assumed")
			.$type<"user" | "detected" | "declared" | "assumed">(),
		/**
		 * What this model is FOR: `text-gen | embeddings | image-gen | ner | tts |
		 * …` — the same open vocabulary `connections.modality` documents, reused
		 * verbatim so a connection of a given modality can be pointed at a local
		 * model of the same one. Not narrowed with `$type`, for the same reason
		 * `connections.modality` is not either: a closed union here would be a
		 * second, parallel vocabulary.
		 *
		 * NULL means "nobody knows yet" — the same open state `kind: "unknown"` is,
		 * and where the backfill left every unknown row. It is NOT "text-gen unless
		 * told otherwise": an unreadable file offered as a working text model fails
		 * at load time with nothing on screen to say why.
		 */
		modality: text("modality"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(table) => [
		uniqueIndex("local_models_filename_idx")
			.on(table.filename)
			.where(sql`${table.format} <> 'onnx'`),
		uniqueIndex("local_models_onnx_filename_modality_idx")
			.on(table.filename, table.modality)
			.where(sql`${table.format} = 'onnx'`)
	]
)

export type SelectLocalModel = typeof localModels.$inferSelect
export type InsertLocalModel = typeof localModels.$inferInsert

/**
 * Scenes: discrete story moments within a session, used as the foundation for
 * vectorization and causal graph construction.
 */
export const scenes = pgTable(
	"scenes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		// Session is nullable — session deletion sets this to null; scenes persist until lorebook is deleted
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "set null"
		}),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		// History entry this scene contributes to — cascade so scenes don't outlive their entry.
		// NULL = not yet compiled (§0-B, 2026-11-04): a scene opens filed under
		// nothing; compiling the history entry of its date (`historyEntryOfDate`)
		// files it there. (The by-date compile, S-B2, creates that entry when the
		// book has none.)
		historyEntryId: integer("history_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "cascade" }
		),
		name: text("name"),
		/**
		 * 🚧 ★4b (2026-11-04): the name is the automatic one (`Scene N` [` · <place>`]
		 * [` · <date>`]), so its leading `Scene N` is numbered at render by the
		 * scene's position on its lane (`sceneDisplayNames`) — never stored
		 * renumbered. False: a person's own name, shown as stored.
		 */
		nameIsDefault: boolean("name_is_default").notNull().default(false),
		/**
		 * 🚧 The **scene lock**: a person switched it on; while true no run
		 * writes, deletes or archives this scene (its summary, notes, name and
		 * cast as runs write them); a person's hand edit, Apply and Take back
		 * still do. The one reader is `sceneLockedAgainstRuns`
		 * (`shared/lorebooks/runLocks.ts`).
		 */
		sceneLock: boolean("scene_lock").notNull().default(false),
		// The IDs of sessionMessages included in this scene
		selectedMessageIds: json("selected_message_ids")
			.notNull()
			.default([])
			.$type<number[]>(),
		summary: text("summary"),
		// Scene cast lives in the `scene_characters` join table now — see it
		// for why the old participant_characters/mentioned_characters JSON
		// arrays had to go. Read/write them through
		// src/lib/server/utils/sceneCast.ts, which projects the join rows back
		// into the `number[]` shape the socket payloads and client still use.
		//
		// When this scene's cast was last genuinely resolved to binding ids.
		// NULL means "never resolved" — which is NOT the same as "resolved and
		// nobody was in it", and that distinction is the whole point: without
		// it, a legitimately castless scene is indistinguishable from an
		// unprocessed one and would be re-extracted on every single build.
		// Written by scene create/update (only when the payload actually
		// carries cast — a rename must not mark a scene resolved) and by
		// graph-build apply. Used for cost disclosure, never as a gate.
		castResolvedAt: timestamp("cast_resolved_at"),
		embedding: real("embedding").array(),
		embeddingModel: text("embedding_model"),
		// Whether this scene has been processed into the causal graph
		graphed: boolean("graphed").notNull().default(false),
		/**
		 * The line this scene was captured on. NULL = shared, which is every
		 * scene captured before there were lines and every scene on main.
		 *
		 * A scene is a session's output, so it belongs to the line the session
		 * ran on — two lines playing the same fork forward produce two
		 * histories, and neither is the other's.
		 */
		branchId: integer("branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "cascade" }
		),
		/**
		 * 🚧 Live scenes (PROPOSAL-live-scenes §3/§8/§14 B). A scene is the
		 * run of `channel` messages between two boundaries: it opens at
		 * `openedAtMessageId` and stays the **open scene** until
		 * `closedAtMessageId` is set. NULL on both = a scene captured by tick
		 * selection (`scenes:create`), which reads `selectedMessageIds`.
		 *
		 * The boundary ids carry no FK on purpose: a deleted boundary message
		 * must not silently reopen a closed scene (SET NULL would) nor delete
		 * it (CASCADE would). Readers resolve the range by id order on the
		 * channel, so a missing endpoint still bounds it.
		 */
		channel: text("channel").notNull().default("main"),
		openedAtMessageId: integer("opened_at_message_id"),
		closedAtMessageId: integer("closed_at_message_id"),
		/** The session's story clock when the scene opened (all NULL = none). */
		openedStoryClockYear: integer("opened_story_clock_year"),
		openedStoryClockMonth: integer("opened_story_clock_month"),
		openedStoryClockDay: integer("opened_story_clock_day"),
		openedStoryClockHour: integer("opened_story_clock_hour"),
		openedStoryClockMinute: integer("opened_story_clock_minute"),
		/** The session's story clock when the scene closed (all NULL = open or none). */
		closedStoryClockYear: integer("closed_story_clock_year"),
		closedStoryClockMonth: integer("closed_story_clock_month"),
		closedStoryClockDay: integer("closed_story_clock_day"),
		closedStoryClockHour: integer("closed_story_clock_hour"),
		closedStoryClockMinute: integer("closed_story_clock_minute"),
		/** 🚧 `none | running | review | done | failed` — the summary step only. */
		summaryStatus: text("summary_status")
			.notNull()
			.default("none")
			.$type<SceneSummaryStatus>(),
		/** The summarize-scene spec that last processed this scene (receipt). */
		processedBySpecId: text("processed_by_spec_id"),
		/**
		 * 🚧 Who saved the scene's `done` summary: `routine` (the scene summaries
		 * routine, under Full: not yet the record, Back may undo it, it never
		 * settles) or `person`. NULL reads as a person's, so every row stored
		 * before this column behaves as before. It stays `routine` when Back
		 * resets a routine-saved summary to `none`, which lets the routine take
		 * the scene again. Written by the one scene-summary writer
		 * (`sockets/scenes.ts`).
		 */
		summaryOrigin: text("summary_origin").$type<SceneSummaryOrigin>(),
		/**
		 * 🚧 Scene notes (`core:outlet/note-scene@1`, ★S4 2026-11-10): facts a
		 * run noted in the scene that are not story lines (a death, a treaty, a
		 * clock jump), oldest first. `runId` is `run:<id>`'s id, `messageId`
		 * the turn's message the note is anchored to, `at` when it was written
		 * (ISO). NULL = none. Read beside the summary by the scene's summarize
		 * request and by Compile; never history, never messages. The one
		 * writer is `appendSceneNote` (`scenes/liveScenes.ts`).
		 */
		notes: jsonb("notes").$type<
			Array<{ text: string; runId: string | null; messageId: number | null; at: string }>
		>(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`),
		updatedAt: timestamp("updated_at", { withTimezone: true })
			.notNull()
			.default(sql`(CURRENT_TIMESTAMP)`)
			.$onUpdate(() => sql`(CURRENT_TIMESTAMP)`)
	},
	(table) => [
		// One open scene per session and channel (§8): a live scene is one
		// with an opening boundary and no closing one.
		uniqueIndex("scenes_open_per_session_channel")
			.on(table.sessionId, table.channel)
			.where(
				sql`${table.closedAtMessageId} IS NULL AND ${table.openedAtMessageId} IS NOT NULL`
			),
		...clockShapeChecks("scenes_opened_story_clock", {
			year: table.openedStoryClockYear,
			month: table.openedStoryClockMonth,
			day: table.openedStoryClockDay,
			hour: table.openedStoryClockHour,
			minute: table.openedStoryClockMinute
		}),
		...clockShapeChecks("scenes_closed_story_clock", {
			year: table.closedStoryClockYear,
			month: table.closedStoryClockMonth,
			day: table.closedStoryClockDay,
			hour: table.closedStoryClockHour,
			minute: table.closedStoryClockMinute
		}),
		index("scenes_lorebook_id_idx").on(table.lorebookId),
		index("scenes_session_id_idx").on(table.sessionId),
		index("scenes_history_entry_id_idx").on(table.historyEntryId),
		// Branch deletes cascade through this; partial because shared rows
		// (NULL = main) are the great majority and are never looked up by it.
		index("scenes_branch_id_idx")
			.on(table.branchId)
			.where(sql`${table.branchId} IS NOT NULL`)
	]
)

export const scenesRelations = relations(scenes, ({ one, many }) => ({
	session: one(sessions, {
		fields: [scenes.sessionId],
		references: [sessions.id]
	}),
	lorebook: one(lorebooks, {
		fields: [scenes.lorebookId],
		references: [lorebooks.id]
	}),
	historyEntry: one(lorebookEntries, {
		fields: [scenes.historyEntryId],
		references: [lorebookEntries.id]
	}),
	lorebookBindings: many(lorebookBindings),
	characters: many(sceneCharacters)
}))

export type SceneCharacterRole = "participant" | "mentioned"

/**
 * 🚧 A scene's summary step (PROPOSAL-live-scenes §14 B, §15 G8): `none`
 * (never run, or out of date after a moved boundary), `running`, `review`
 * (the run finished and its result waits for the person in the Scene
 * summary window — the Activity card's *Ready to review*), `done` (a
 * summary applied, or written by hand), `failed`. Plain text with no CHECK
 * (`0113`), so a new state needs no migration.
 */
export type SceneSummaryStatus =
	| "none"
	| "running"
	| "review"
	| "done"
	| "failed"

/** Who saved a scene's `done` summary (`scenes.summary_origin`); NULL reads as `person`. */
export type SceneSummaryOrigin = "person" | "routine"

/**
 * Which characters are in a scene, and how — replacing the untyped
 * `participant_characters` / `mentioned_characters` JSON arrays.
 *
 * Those arrays had no FK, no type constraint and no index, and every one of
 * those gaps produced a real bug:
 *   - No FK → a deleted binding left a dangling id, which graphBuilder had to
 *     silently warn-and-skip, and which deleteNode had to hand-clean by
 *     loading every scene in the lorebook. ON DELETE cascade does both.
 *   - No type constraint → the column physically held ids OR pre-merge name
 *     strings OR nothing, so "is this scene's cast resolved?" was answered by
 *     sniffing array shapes at runtime. `binding_id integer` cannot hold a
 *     name.
 *   - No index → "which scenes feature X" meant loading every scene and
 *     filtering in JS, in four separate places.
 *
 * UNIQUE is (scene, binding, ROLE) and the role component is load-bearing: a
 * character legitimately appears as both participant and mentioned (absorb
 * remaps each array independently, and narrativeGraph.absorb's tests assert
 * the survivor lands in both), so a role-less constraint would reject real
 * data at migration time.
 *
 * `ordinal` preserves the arrays' observable order. Export serialization
 * writes the cast in stored order, and lorebook import compares exported
 * bytes to detect "unchanged vs conflict" — reordering would silently mark
 * every lorebook conflicted on re-import.
 */
export const sceneCharacters = pgTable(
	"scene_characters",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sceneId: integer("scene_id")
			.notNull()
			.references(() => scenes.id, { onDelete: "cascade" }),
		bindingId: integer("binding_id")
			.notNull()
			.references(() => lorebookBindings.id, { onDelete: "cascade" }),
		role: text("role").notNull().$type<SceneCharacterRole>(),
		ordinal: integer("ordinal").notNull().default(0)
	},
	(table) => [
		uniqueIndex("scene_characters_unique").on(
			table.sceneId,
			table.bindingId,
			table.role
		),
		index("scene_characters_scene_id_idx").on(table.sceneId),
		index("scene_characters_binding_id_idx").on(table.bindingId)
	]
)

export const sceneCharactersRelations = relations(
	sceneCharacters,
	({ one }) => ({
		scene: one(scenes, {
			fields: [sceneCharacters.sceneId],
			references: [scenes.id]
		}),
		binding: one(lorebookBindings, {
			fields: [sceneCharacters.bindingId],
			references: [lorebookBindings.id]
		})
	})
)

/**
 * 🚧 Where a **scene cue** stands (PROPOSAL-live-scenes §4, lane D):
 * `pending` — a time action moved the clock and the cue waits for the
 * channel lane's next line (`at_message_id` NULL); `open` — offered at its
 * line as Suggested mode's *New scene?* chip; `accepted` — a scene opened
 * there; `dismissed` — *Not here*, never offered at that line again;
 * `placed` — Automatic mode placed the boundary itself.
 */
export type SceneCueState =
	| "pending"
	| "open"
	| "accepted"
	| "dismissed"
	| "placed"

/**
 * 🚧 **Scene cues** (PROPOSAL-live-scenes §4, lane D, 2026-10-13): one row
 * per boundary trigger that fired at a line of a session's channel lane —
 * the record the **boundary watcher** (`scenes/boundaryWatcher.ts`) writes,
 * deterministic and never a model. In Suggested mode an `open` cue is the
 * conversation's *New scene?* chip; *Not here* dismisses every cue at the
 * line, and the unique index is what keeps the same trigger at the same line
 * from being offered again. In Automatic mode the watcher places the
 * boundary and marks the cue `placed`.
 *
 * Cascades with its session and its line: a cue at a deleted message is
 * gone with it. A `pending` cue (a time action, waiting for the lane's next
 * line) has no line yet; one per lane and trigger.
 *
 * ⚠ Not a scene (the run between two boundaries) and not a state proposal
 * (a model's change to a value): a cue is a person's question waiting, or a
 * boundary Automatic mode placed.
 */
export const sceneCues = pgTable(
	"scene_cues",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** The channel lane, canonical (`main`, `phone:2`). */
		channel: text("channel").notNull().default("main"),
		/** The line the next scene would open at; NULL while `pending`. */
		atMessageId: integer("at_message_id").references(
			() => sessionMessages.id,
			{ onDelete: "cascade" }
		),
		/** The boundary trigger that fired (`dayCrossed`, `timeAction`, …, 🚧 `judged`). */
		trigger: text("trigger").notNull(),
		/**
		 * 🚧 The judged duty's one-line reason (pr-6s2, pass 7; trigger
		 * `judged`) — what its chip says. NULL for every other trigger.
		 */
		reason: text("reason"),
		state: text("state").notNull().default("open").$type<SceneCueState>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		decidedAt: timestamp("decided_at")
	},
	(table) => [
		// The same trigger at the same line is one cue — and a dismissed one
		// stays, so it is never offered again.
		uniqueIndex("scene_cues_line_trigger")
			.on(
				table.sessionId,
				table.channel,
				table.atMessageId,
				table.trigger
			)
			.where(sql`${table.atMessageId} IS NOT NULL`),
		// One waiting time action per lane and trigger.
		uniqueIndex("scene_cues_pending")
			.on(table.sessionId, table.channel, table.trigger)
			.where(sql`${table.atMessageId} IS NULL`),
		index("scene_cues_session_state_idx").on(table.sessionId, table.state),
		index("scene_cues_at_message_id_idx").on(table.atMessageId)
	]
)

/**
 * Narrative relationships: versioned, typed connections between narrative nodes.
 * Multiple rows between the same pair of nodes record how the relationship evolved over time.
 *
 * Examples:
 *   Year 1: Aria → Kael  (neutral)       "just met"
 *   Year 2: Aria → Kael  (life_debt)     "Aria saved Kael from burning building"
 *   Year 5: Aria → Kael  (ally)          "Kael repaid the debt; now genuine friends"
 */
export const narrativeRelationships = pgTable(
	"narrative_relationships",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		/**
		 * The cast half of an endpoint — a `lorebookBindings.id` (formerly
		 * `narrativeNodes.id`; only the FK target moved in the merge).
		 *
		 * ⚠ **Nullable, and paired with `from_entry_id` under a CHECK:** an
		 * endpoint is a cast binding or an entry, never both and never neither.
		 * A road between two places is an edge whose two endpoints are entries,
		 * so this column is one endpoint kind of two.
		 */
		fromNodeId: integer("from_node_id").references(
			() => lorebookBindings.id,
			{ onDelete: "cascade" }
		),
		toNodeId: integer("to_node_id").references(() => lorebookBindings.id, {
			onDelete: "cascade"
		}),
		/**
		 * The entry half of an endpoint. Cascades: an edge to a deleted place
		 * is not an edge, it is a dangling half.
		 */
		fromEntryId: integer("from_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "cascade" }
		),
		toEntryId: integer("to_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "cascade" }
		),
		// History entry this relationship state was established in (optional)
		historyEntryId: integer("history_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{
				onDelete: "set null"
			}
		),
		// Scene that establishes/changes this relationship (optional)
		sceneId: integer("scene_id").references(() => scenes.id, {
			onDelete: "set null"
		}),
		// Relationship type: ally | enemy | rival | mentor | family | romantic | neutral | complicated | life_debt | etc.
		relationshipType: text("relationship_type")
			.notNull()
			.default("neutral"),
		// Description of the relationship at this point in time
		description: text("description").notNull().default(""),
		/**
		 * The relationship's own name — "the rusted iron door", "the King's
		 * Road". Empty is unnamed. The wire, the SDK and the UI call it `name`,
		 * exactly as an entry's `title` column is `name` on the wire.
		 *
		 * ⚠ Something you can stand in is a place, not a named relationship: a
		 * long road is a `core:entry/location` of its own, joined to its towns
		 * by ordinary relationships.
		 */
		title: text("title").notNull().default(""),
		/**
		 * The relationship type read from the `to` end ("leads south to"),
		 * where `relationship_type` is read from the `from` end ("leads north
		 * to"). NULL is one way. A symmetric wording repeats itself ("connects
		 * to" / "connects to"). So one two-way door is ONE row, with one name
		 * and one description that cannot drift apart.
		 *
		 * ⚠ Never on a cast↔cast row (`narrative_relationships_reverse_check`):
		 * a cast tie's other side is its own **perspective** row.
		 */
		reverseRelationshipType: text("reverse_relationship_type"),
		/**
		 * NULL for every ordinary row. Set only on a cast→entry row: such a
		 * row is a **knowledge tie** (`was_told`, `knows`, `has_been_there`,
		 * or `kept_from` for the opposite). A knowledge tie is left out of the
		 * relationship graph, tie ranking, the ties in a prompt, the link hop,
		 * lore links, the Timeline, embeddings and ruleset ties, and is carried
		 * by export / import / copies. Its only writer is
		 * `lorebooks/entryKnowledge.ts`.
		 */
		knowledgeKind: text("knowledge_kind").$type<KnowledgeKind>(),
		/**
		 * 🚧 **From the rules** (PLAN-rulesets-functions T2–T4, 2026-10-23):
		 * the run (`pipeline_runs.run_id`, the SDK's own run id) whose ruleset
		 * outlet last wrote this row as a **projection** — a held tie side's
		 * field that reads onto the lorebook (`readsOnto`) landing here. NULL
		 * is a row drawn and worded by hand.
		 *
		 * ⚠ The held entry owns the truth (T3): this row's projected words are
		 * written in place, never as a new dated version, and its history is
		 * read from the receipts of the runs that wrote it — never a second
		 * versioned source. A plain text column, no FK, as `pipeline_runs`
		 * keeps its own references: a pruned run must not unmake the row.
		 */
		rulesRunId: text("rules_run_id"),
		// Who can see this relationship — see RelationshipVisibility type
		visibility: text("visibility")
			.notNull()
			.default("acknowledged")
			.$type<RelationshipVisibility>(),
		// Current state: active | resolved | broken | evolved
		status: text("status").notNull().default("active"),
		// Why this relationship changed (for non-initial entries)
		reason: text("reason"),
		/**
		 * The line this edge was drawn on. NULL = shared.
		 *
		 * An edge is already dated through `history_entry_id`, so it needs no
		 * amendment table. A **cast tie** that changes is a NEW dated edge with
		 * the old one `status: ended`. A **place relationship** (an entry at
		 * either end) is edited in place — rewording or renaming it never mints
		 * a new row, so its id stays stable — while a way that *appears* later is
		 * still its own row, dated by its history entry. The branch column is
		 * what keeps one line's new edge out of another's reading.
		 */
		branchId: integer("branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "cascade" }
		),
		embedding: real("embedding").array(),
		embeddingModel: text("embedding_model"),
		/**
		 * The hash of the text `embedding` was computed over (see
		 * `lorebookBindings`).
		 *
		 * ⚠ No `embed_text_hash` beside it: what a relationship embeds names
		 * both members (`relationshipEmbedText`), which a generated column
		 * cannot read, so the queue hashes that text where it reads it.
		 * Renaming a member moves the text of every relationship naming it.
		 */
		embeddingSourceHash: text("embedding_source_hash"),
		vectorizedAt: timestamp("vectorized_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(table) => [
		index("narrative_relationships_from_node_id_idx").on(table.fromNodeId),
		index("narrative_relationships_to_node_id_idx").on(table.toNodeId),
		index("narrative_relationships_from_entry_id_idx").on(
			table.fromEntryId
		),
		index("narrative_relationships_to_entry_id_idx").on(table.toEntryId),
		index("narrative_relationships_lorebook_id_idx").on(table.lorebookId),
		// Branch deletes cascade through this; partial, as on `scenes`.
		index("narrative_relationships_branch_id_idx")
			.on(table.branchId)
			.where(sql`${table.branchId} IS NOT NULL`),
		// A history entry's or scene's delete sets these null (plan D).
		index("narrative_relationships_history_entry_id_idx")
			.on(table.historyEntryId)
			.where(sql`${table.historyEntryId} IS NOT NULL`),
		index("narrative_relationships_scene_id_idx")
			.on(table.sceneId)
			.where(sql`${table.sceneId} IS NOT NULL`),
		// Exactly one endpoint kind per side. Without it a row could name a
		// binding AND an entry — two answers to "what is this end of the edge"
		// — or neither, which is an edge attached to nothing.
		check(
			"narrative_relationships_from_endpoint_check",
			sql`(${table.fromNodeId} IS NULL) <> (${table.fromEntryId} IS NULL)`
		),
		check(
			"narrative_relationships_to_endpoint_check",
			sql`(${table.toNodeId} IS NULL) <> (${table.toEntryId} IS NULL)`
		),
		// No entry linked to itself. Entry ends only: a cast self-loop can
		// arrive in a 0.5.x import and only the cast merge deletes those, so
		// the writers refuse a NEW one (`utils/relationshipGuards.ts`).
		check(
			"narrative_relationships_entry_self_check",
			sql`${table.fromEntryId} IS NULL OR ${table.toEntryId} IS NULL OR ${table.fromEntryId} <> ${table.toEntryId}`
		),
		// A reverse relationship type needs an entry at one end at least: a
		// cast tie's other side is its own perspective row.
		check(
			"narrative_relationships_reverse_check",
			sql`${table.reverseRelationshipType} IS NULL OR ${table.fromEntryId} IS NOT NULL OR ${table.toEntryId} IS NOT NULL`
		),
		// A knowledge tie runs from a cast binding to an entry, with a known kind
		// and no reverse wording.
		check(
			"narrative_relationships_knowledge_check",
			sql`${table.knowledgeKind} IS NULL OR (${table.knowledgeKind} IN ('was_told','knows','has_been_there','kept_from') AND ${table.fromNodeId} IS NOT NULL AND ${table.toEntryId} IS NOT NULL AND ${table.reverseRelationshipType} IS NULL)`
		),
		// One entry↔entry link per pair, relationship type, name, line and
		// date (case aside). Two differently named doors between the same
		// rooms stay legal; the same unnamed "leads to" twice on one line at
		// one date does not. Cast rows stay unconstrained: their versions are
		// several rows per pair. A MIRROR (the same words from the far end) is
		// the writers' to refuse — no index can see it.
		uniqueIndex("narrative_relationships_entry_pair_uq")
			.on(
				table.lorebookId,
				table.fromEntryId,
				table.toEntryId,
				sql`lower(${table.relationshipType})`,
				sql`lower(${table.title})`,
				sql`coalesce(${table.branchId}, 0)`,
				sql`coalesce(${table.historyEntryId}, 0)`
			)
			.where(
				sql`${table.fromEntryId} IS NOT NULL AND ${table.toEntryId} IS NOT NULL`
			)
	]
)

export const narrativeRelationshipsRelations = relations(
	narrativeRelationships,
	({ one }) => ({
		lorebook: one(lorebooks, {
			fields: [narrativeRelationships.lorebookId],
			references: [lorebooks.id]
		}),
		fromNode: one(lorebookBindings, {
			fields: [narrativeRelationships.fromNodeId],
			references: [lorebookBindings.id],
			relationName: "fromNode"
		}),
		toNode: one(lorebookBindings, {
			fields: [narrativeRelationships.toNodeId],
			references: [lorebookBindings.id],
			relationName: "toNode"
		}),
		fromEntry: one(lorebookEntries, {
			fields: [narrativeRelationships.fromEntryId],
			references: [lorebookEntries.id],
			relationName: "fromEntry"
		}),
		toEntry: one(lorebookEntries, {
			fields: [narrativeRelationships.toEntryId],
			references: [lorebookEntries.id],
			relationName: "toEntry"
		}),
		historyEntry: one(lorebookEntries, {
			fields: [narrativeRelationships.historyEntryId],
			references: [lorebookEntries.id]
		}),
		scene: one(scenes, {
			fields: [narrativeRelationships.sceneId],
			references: [scenes.id]
		})
	})
)

export const setup = pgTable("setup", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	userId: integer("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" })
		.unique(),
	ragStepComplete: boolean("rag_step_complete").notNull().default(false)
})

export const setupRelations = relations(setup, ({ one }) => ({
	user: one(users, {
		fields: [setup.userId],
		references: [users.id]
	})
}))

/**
 * ⚠ `vectorization_configs` is GONE (0127), and nothing replaces it.
 *
 * It was a singleton holding one embedding endpoint: `mode` (local or api), a
 * base URL, an encrypted key, a model name, a measured width, and the idle TTL.
 * Every one of those is a property of a CONNECTION — which is what an embedding
 * endpoint is now, a `connections` row with `modality = 'embeddings'` — and the
 * TTL rode onto that row's `extra_json` with them. `mode` needed no home at all:
 * it only ever answered "which half of this table is live", and the connection's
 * TYPE answers that.
 *
 * The shape is worth remembering rather than just deleting, because it is the
 * shape that made embeddings unlike every other backend in the app: one row, so
 * one endpoint, so switching model was a bespoke verb instead of moving a star,
 * and an admin could not keep two configured and choose.
 */

export const customThemes = pgTable("custom_themes", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	name: text("name").notNull().unique(),
	label: text("label").notNull(),
	css: text("css").notNull(),
	cssKey: text("css_key").notNull().default(""),
	uploadedBy: integer("uploaded_by").references(() => users.id, {
		onDelete: "set null"
	}),
	isPubTheme: boolean("is_pub_theme").notNull().default(false),
	createdAt: timestamp("created_at").notNull().defaultNow(),
	updatedAt: timestamp("updated_at")
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
})

export const customThemesRelations = relations(customThemes, ({ one }) => ({
	uploader: one(users, {
		fields: [customThemes.uploadedBy],
		references: [users.id]
	})
}))

// ─── Pipelines (0.6) ──────────────────────────────────────────────────────────
//
// Storage for the pipeline system described in the extensibility docs (02 §2).
// These tables run *beside* the existing prompt/context config tables through
// 0.7–0.8; nothing here replaces or reads them yet. Retained means frozen: the
// old path keeps working and stops changing (08 §5a).
//
// The governing idea is that **rows are the system of record** and a pipeline
// document is a deterministic projection of them (F3). Import writes rows,
// export reads rows, and `import(export(rows))` has to be the identity — which
// is why the shape here mirrors the document's shape closely enough to be
// checked rather than argued about.
//
// Anything the constitution names is a column; anything a node definition defines
// stays in jsonb. That line is what keeps a plugin's config out of the schema
// while leaving every law queryable.

/** A pipeline's stable identity. Versions hang off it; "replace" moves a pointer. */
export const pipelineSpecs = pgTable("pipeline_specs", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	/** `ns:name` — the authored id, unique per instance and PK-agnostic across them. */
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	/** NULL for core specs; the owning plugin otherwise (12 §3b). */
	sourcePluginId: integer("source_plugin_id"),
	/**
	 * Publishing is a pointer move, never an overwrite (02 §3). A run in flight
	 * keeps the version it started on, and a receipt's claim to describe a
	 * specific version stays true.
	 */
	activeVersionId: integer("active_version_id"),
	/**
	 * 🚧 **Instance values** (R50, 2026-10-21; lane F1, 0110): the
	 * administrator's values for this pipeline on this instance — what the
	 * pipeline view writes for a pipeline no genre registers (a card action:
	 * portrait, likeness), and where the data upgrade put the configuration
	 * the pub had selected for one. Read under the genre layer, over the
	 * declared defaults: declared defaults < instance values < genre < preset
	 * < session. The shape of a registration's `values` (`{ [nodeKey]: {
	 * [slot]: value | { [path]: value } } }`); NULL when none. Replaces the
	 * pub-selected configuration (`pipeline_config_selections`, unread since
	 * 0110; the tables go at the RC1 squash).
	 */
	instanceValues:
		json("instance_values").$type<
			Record<string, Record<string, unknown>>
		>(),
	createdAt: timestamp("created_at").notNull().defaultNow()
})

export const pipelineSpecVersions = pgTable(
	"pipeline_spec_versions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		semver: text("semver").notNull(),
		engineRange: text("engine_range"),
		/**
		 * draft | published | retired.
		 *
		 * ⚠ **`retired` now also means superseded** (ruling 2026-09-10). A slug
		 * resolves to whatever `pipeline_specs.active_version_id` points at, so
		 * republishing an edited document under an unchanged semver inserts a
		 * new row, moves the pointer, and retires the row it moved off. The old
		 * row stays for the receipts that pinned its hash. Every reader asking
		 * for `status = 'published'` therefore still gets exactly one row per
		 * slug, which is why the pointer move retires rather than leaving two.
		 */
		status: text("status").notNull().default("draft"),
		/**
		 * The document hash. Two instances that compiled the same authoring
		 * source land on the same string, which is what makes an import
		 * verifiable rather than trusted.
		 *
		 * It is also **the key a slug resolves through**: a version is
		 * identified by `(spec, semver, hash)`, not by `(spec, semver)`, so an
		 * edited document publishes as a new row instead of overwriting the one
		 * a run is holding.
		 */
		canonicalHash: text("canonical_hash").notNull(),
		schemaVersion: integer("schema_version").notNull().default(1),
		/** Clones remember their origin, so an upstream diff is possible later. */
		derivedFromSpecVersionId: integer("derived_from_spec_version_id"),
		migratedFrom: text("migrated_from"),
		/** The genre declaration a create pipeline carries (24 §3; renamed from `mode`). */
		genre: json("genre").$type<Record<string, any> | null>(),
		/**
		 * The usage lock (24 §4), as columns so dispatch by (genre, event) is
		 * a SELECT: the input node's declared { genre, event }.
		 */
		inputGenre: text("input_genre"),
		inputEvent: text("input_event"),
		/**
		 * The events this version's inlet is locked over, when it is locked
		 * over several (PLAN-turn-order §4.1, A7).
		 *
		 * `.inlet(key, node, { genre, events: [...] })` is how one document
		 * answers N events — the turn-order spec answers nine — and
		 * `input_event` holds one string. Rather than overload that column,
		 * the list lives here and `input_event` stays null for a multi-event
		 * lock. Every eligibility check reads both: an event answers when it
		 * IS `input_event` or is in this list.
		 */
		inputEvents: json("input_events").$type<string[] | null>(),
		/**
		 * 🚧 The events this pipeline **suits** (PLAN-layering D3) — hints
		 * for pickers, never a lock: what replaced the inlet lock's events.
		 * Stored as the document states it (new form only) so a document read
		 * back hashes as it was written. The `input_*` columns stay ⏳ for a
		 * package built against the old lock.
		 */
		suits: json("suits").$type<string[] | null>(),
		/** 🚧 The events this pipeline **emits** (R6), as the document states them. */
		emits: json("emits").$type<string[] | null>(),
		/**
		 * Contributed surfaces (19 §3–§4) — the version's `contributes` block,
		 * stored like `mode` so function routing and the trigger UI are
		 * SELECTs over rows, never document loads.
		 */
		contributes: json("contributes").$type<Record<string, any> | null>(),
		/**
		 * Catalogue claims (23 §2) — {zone?, role?, mode?}, stored like `mode`
		 * and `contributes` so the admin's sorting is a SELECT, never a
		 * document load. Claims, not identity: they may change on republish.
		 */
		taxonomy: json("taxonomy").$type<Record<string, any> | null>(),
		/**
		 * Set on a version row whose stored rows the one-shot rename
		 * (2026-09-16, plans/30 §U3) rewrote in place — node kinds, definition
		 * ids, clause kinds — while its `canonical_hash` kept naming the
		 * document as it was hashed before. The boot after the migration
		 * publishes the same content under its new hash and this row retires;
		 * a receipt pinned to the old hash still opens it, and the inspector
		 * reads this to say *renamed*, not *changed*.
		 */
		renamedAt: timestamp("renamed_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		publishedAt: timestamp("published_at")
	},
	(t) => [
		// The content hash is part of the key. Without it an in-place edit had
		// nowhere to land but on top of the row a receipt already named.
		uniqueIndex("pipeline_spec_versions_spec_semver_idx").on(
			t.specId,
			t.semver,
			t.canonicalHash
		)
	]
)

/**
 * An admin's unpublished edit of a spec — one per (spec, admin) (PLAN-pipeline-
 * canvas §4.1). The document is compiled but may be invalid, which is exactly
 * why it is not a `pipeline_spec_versions` row: a version validates or it is
 * not written. `findings` is the last `validate()` result, stored beside it so
 * the editor opens on what was wrong without re-running the laws.
 */
export const pipelineDrafts = pgTable(
	"pipeline_drafts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** The version the draft started from; no FK — a version row may be culled later. */
		basedOnVersionId: integer("based_on_version_id"),
		document: json("document").notNull().$type<Record<string, any>>(),
		findings: json("findings")
			.notNull()
			.default([])
			.$type<Record<string, any>[]>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [uniqueIndex("pipeline_drafts_spec_user_idx").on(t.specId, t.userId)]
)

/**
 * Composite steps — a run of steps an admin lifted out of a spec and saved to
 * the pipeline library (PLAN-pipeline-canvas-and-genre-authoring §5). `slug`
 * is `<owner>:composite/<name>`; `document` is the `CompositeDoc` (nodes,
 * clauses and the reads it needs from outside, keys relative) the canvas
 * inserts back under a chosen key.
 */
export const pipelineComposites = pgTable("pipeline_composites", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	slug: text("slug").notNull().unique(),
	label: text("label").notNull(),
	userId: integer("user_id")
		.notNull()
		.references(() => users.id, { onDelete: "cascade" }),
	document: json("document").notNull().$type<Record<string, any>>(),
	nodeCount: integer("node_count").notNull(),
	createdAt: timestamp("created_at").notNull().defaultNow(),
	updatedAt: timestamp("updated_at")
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
})

/**
 * Blocks — `async`, `map` and `loop`.
 *
 * ⚠ Not in 02 §2, which carries `block_*` columns on the node row only. That
 * predates the loop ruling (13 §1): a loop has a `max` and a predicate port
 * reference of its own, and neither belongs on any one of its member nodes.
 * Blocks also nest, so a block needs a parent. Filed as a docs finding rather
 * than left as a silent divergence.
 */
/**
 * A **clause** (R-14, ruled 2026-09-15; _was_ `pipeline_blocks`): a container
 * of nodes with a repetition or branching rule of its own — `gather` (several
 * chains collected; _was_ `async`), `each` (once per item; _was_ `map`), `loop`
 * (while a predicate holds), `junction` (the branches whose predicates fired;
 * _was_ `route`). Renamed with every stored row rewritten in one migration,
 * 2026-09-16 (plans/30 §U3).
 */
export const pipelineClauses = pgTable(
	"pipeline_clauses",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specVersionId: integer("spec_version_id")
			.notNull()
			.references(() => pipelineSpecVersions.id, { onDelete: "cascade" }),
		clauseId: text("clause_id").notNull(),
		kind: text("kind").notNull(), // gather | each | loop | junction
		/** Nesting: a clause inside a clause. NULL at the spine. */
		parentClauseId: text("parent_clause_id"),
		/**
		 * Which of the parent's chains it sits in — the document's `clauseChain`.
		 * NULL at the spine. Without it a nested clause matches no level in the
		 * executor and never runs (lair pass F2).
		 */
		parentClauseChain: text("parent_clause_chain"),
		mode: text("mode"), // parallel | sequential, for gather
		/** Mandatory for each and loop — repetition without a bound is not expressible (F9). */
		max: integer("max"),
		/** For each: where the items come from. For loop: the predicate port. */
		overRef: json("over_ref").$type<Record<string, any> | null>(),
		repeatWhile: json("repeat_while").$type<Record<string, any> | null>(),
		/** junction only — the value the branches are chosen on, a stored port reference (20 §10). */
		onRef: json("on_ref").$type<Record<string, any> | null>(),
		/** junction only — each branch's declared predicate, keyed by chain name. */
		branches: json("branches").$type<Record<string, any> | null>(),
		position: integer("position").notNull().default(0)
	},
	(t) => [
		uniqueIndex("pipeline_clauses_version_clause_idx").on(
			t.specVersionId,
			t.clauseId
		),
		check(
			"pipeline_clauses_kind_check",
			sql`${t.kind} IN ('gather', 'each', 'loop', 'junction')`
		),
		// Repetition without a bound is not expressible (F9, 13 §1). Enforced
		// here as well as at publish, because the row is the system of record
		// and an unbounded loop reaching it through any other path is the one
		// failure the whole design refuses to allow. Gather and junction are
		// exempt because neither repeats: a gather runs each chain once, a
		// junction fires a subset of its branches once (20 §10).
		check(
			"pipeline_clauses_bounded_check",
			sql`${t.kind} IN ('gather', 'junction') OR ${t.max} IS NOT NULL`
		)
	]
)

export const pipelineNodes = pgTable(
	"pipeline_nodes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specVersionId: integer("spec_version_id")
			.notNull()
			.references(() => pipelineSpecVersions.id, { onDelete: "cascade" }),
		/**
		 * Explicit and unique per version. Overrides, receipts, lenses and
		 * `ctx.state` all key on it — generating it from position would orphan
		 * every user's tuning the first time a node is inserted above (F21).
		 */
		nodeKey: text("node_key").notNull(),
		/**
		 * The closed taxonomy, enforced by the database rather than by review
		 * (F1): `inlet · query · task · oracle · outlet` (R-13, ruled
		 * 2026-09-14; _was_ `input · provider · consumer` until the one-shot
		 * rename of 2026-09-16).
		 */
		kind: text("kind").notNull(),
		/** The node definition's slug, `core:query/vector-search` (_was_ `type_id`). */
		definitionId: text("definition_id").notNull(),
		definitionVersion: integer("definition_version").notNull().default(1),
		config: json("config")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		/** Resolved at publish and stored, so a reference is readable off the row (16 §5b-i). */
		resolvedRefs: json("resolved_refs").$type<Record<
			string,
			string
		> | null>(),
		clauseId: text("clause_id"),
		clauseKind: text("clause_kind"),
		clauseChain: text("clause_chain"),
		toggleable: boolean("toggleable").notNull().default(false),
		enabledDefault: boolean("enabled_default").notNull().default(true),
		budgetTokens: integer("budget_tokens"),
		budgetCalls: integer("budget_calls"),
		position: integer("position").notNull(),
		/**
		 * The session-settings mark (PLAN-turn-order §4.11, R28): `{ session:
		 * true }` shows the node's controls in session settings, and `swaps`
		 * lists the definition ids a session may seat instead of the pin.
		 * Stored so every reader — the settings form, `setSessionNodeRebind`,
		 * `sessions:nodeSwapOptions` — reads it off the published spec, for a
		 * plugin's spec exactly as for core's. Null = admin panel only.
		 */
		expose: json("expose").$type<{
			session?: boolean
			swaps?: string[]
		} | null>(),
		/**
		 * What this placement's rendered keys mean — the spec's own `renders`
		 * (owner rulings 2026-10-13, ★2/★5): `{ characterLore:
		 * 'acme:var/ranked-lore@1' }` re-points a key the definition's
		 * `variables` slot renders at another variable, which then decides the
		 * layouts offered, the default row and the floor. Stored so the
		 * document reads back as it was hashed. Null = the definition's own.
		 */
		renders: json("renders").$type<Record<string, string> | null>()
	},
	(t) => [
		uniqueIndex("pipeline_nodes_version_key_idx").on(
			t.specVersionId,
			t.nodeKey
		),
		// F1 in the database. The five kinds are closed; a sixth is a schema
		// change and a constitutional argument, not a row somebody inserts.
		// (`entry` is the registry's non-pipeline member and never a node.)
		check(
			"pipeline_nodes_kind_check",
			sql`${t.kind} IN ('inlet', 'query', 'task', 'oracle', 'outlet')`
		)
	]
)

/**
 * Edges FK to nodes, so a dangling edge is structurally impossible rather than
 * a lint finding somebody has to run.
 */
export const pipelineEdges = pgTable(
	"pipeline_edges",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specVersionId: integer("spec_version_id")
			.notNull()
			.references(() => pipelineSpecVersions.id, { onDelete: "cascade" }),
		/**
		 * The node an edge leaves, where it leaves a node.
		 *
		 * Nullable since clauses became referenceable. An `each` or `gather` clause
		 * publishes an aggregate result (`branch-results@1`), and a spec that
		 * consumes it — a summarize pipeline merging its drafts, for instance —
		 * writes an edge whose source is the **clause**, not any node inside it. The
		 * document model always allowed that; this table could not store it, so the
		 * first spec to consume an each's output failed at publish with a message
		 * about a node that does not exist. See `from_clause_id`.
		 */
		fromNodeId: integer("from_node_id").references(() => pipelineNodes.id, {
			onDelete: "cascade"
		}),
		/**
		 * The clause an edge leaves, for a clause's aggregate output.
		 *
		 * The clause *id* rather than a row id, matching how `pipeline_nodes` and
		 * every other clause reference key on the authored id (F21): clauses belong
		 * to a spec version, and an edge is re-resolved from the document on publish.
		 */
		fromClauseId: text("from_clause_id"),
		fromPort: text("from_port").notNull(),
		toNodeId: integer("to_node_id")
			.notNull()
			.references(() => pipelineNodes.id, { onDelete: "cascade" }),
		toPort: text("to_port").notNull(),
		edgeShape: text("edge_shape"),
		/**
		 * Nullable rather than `NOT NULL DEFAULT false`, and that is not fussiness:
		 * the document distinguishes "this edge does not stream" from "streaming was
		 * never decided for this edge", and collapsing the two makes
		 * `import(export(rows))` stop being the identity. Caught by C1 against real
		 * rows, which is the only place it shows up.
		 */
		streaming: boolean("streaming"),
		/** True when derived from chain order rather than an explicit reference. */
		implicit: boolean("implicit")
	},
	(t) => [
		// Exactly one source. Both set would give the resolver two answers for
		// one edge; neither set is an edge from nothing, which is the state the
		// old `NOT NULL` was there to prevent and which must stay prevented now
		// that the column is nullable.
		check(
			"pipeline_edges_one_source_check",
			sql`(${t.fromNodeId} IS NULL) <> (${t.fromClauseId} IS NULL)`
		)
	]
)

/** Compile-time fragment includes, expanded at publish into namespaced rows (16 §3a). */
export const pipelineIncludes = pgTable("pipeline_includes", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	specVersionId: integer("spec_version_id")
		.notNull()
		.references(() => pipelineSpecVersions.id, { onDelete: "cascade" }),
	key: text("key").notNull(),
	fragmentId: text("fragment_id").notNull()
})

/**
 * Author-shipped presets. Execution-affecting, so they round-trip with the
 * document (F4) — a preset that survives export but not import is a pipeline
 * that behaves differently on the far side for reasons nobody can see.
 */
export const pipelinePresets = pgTable(
	"pipeline_presets",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specVersionId: integer("spec_version_id")
			.notNull()
			.references(() => pipelineSpecVersions.id, { onDelete: "cascade" }),
		/** Referenced programmatically by extension sync and core defaults (12 §3b). */
		slug: text("slug").notNull(),
		label: text("label").notNull(),
		description: text("description"),
		/**
		 * Who owns it, so an update replaces the right rows and uninstalling a
		 * preset pack leaves the pipeline alone (12 §3b). The slug is the
		 * authored identity; the FK is resolved locally where one exists.
		 */
		ownerSlug: text("owner_slug"),
		ownerPluginId: integer("owner_plugin_id"),
		isDefault: boolean("is_default").notNull().default(false)
	},
	(t) => [
		uniqueIndex("pipeline_presets_version_slug_idx").on(
			t.specVersionId,
			t.slug
		)
	]
)

export const pipelinePresetValues = pgTable("pipeline_preset_values", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	presetId: integer("preset_id")
		.notNull()
		.references(() => pipelinePresets.id, { onDelete: "cascade" }),
	nodeKey: text("node_key").notNull(),
	/** params | prompts | template | sampling | settings — never `connection` (12 §3a, F20). */
	slot: text("slot").notNull(),
	path: text("path"),
	value: json("value").$type<any>()
})

/**
 * The session's overrides, per pipeline (12 §2 as simplified 2026-08-24).
 *
 * Three layers remain: the pipeline's author defaults, the selected config's
 * values, and this table — **session scope only**. The instance's tuning lives
 * in the config itself (edited as a thing with a name, duplicated when
 * shipped); there is no per-user layer. A session's overrides stay a separate
 * table because they are arguably the session's content, and must never
 * travel with an exported document.
 *
 * **The reason is export.** A preset is execution-affecting and round-trips (F4);
 * a user's overrides are their configuration and, at session scope, arguably their
 * content. One table means every export is a `WHERE scope_kind <> …` away from
 * shipping somebody's tuning — or, on the day someone forgets the predicate, their
 * session-scoped prompt edits — to whoever they sent a pipeline to. Two tables make
 * *"does this travel with the document"* a structural fact rather than a clause
 * somebody has to remember. Resolution reads both and projects preset rows in at
 * `scopeKind: 'config'` (spelled `'preset'` until 2026-09-26), so the five-layer chain is still one ordered walk (see
 * `pipelines/config.ts`).
 *
 * **Keyed on the spec, not the spec version.** F21 makes node keys explicit and
 * stable precisely so a user's tuning survives the pipeline being edited above it;
 * hanging overrides off a version would throw all of it away on every publish,
 * which is the failure F21 exists to prevent.
 */
export const pipelineNodeOverrides = pgTable(
	"pipeline_node_overrides",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		/**
		 * Always `session` (ruled 2026-08-24). Kept as a column rather than dropped
		 * because the address index and every reader key on it, and because the
		 * closed set is enforced by the CHECK below — a second scope arriving in
		 * a later design lands as data, not as a schema rewrite.
		 */
		scopeKind: text("scope_kind").notNull(),
		/**
		 * The user or session. Zero at instance scope rather than NULL: this column is
		 * half of the uniqueness rule, and under Postgres' default NULL handling two
		 * instance-scope rows for the same path would both be accepted — so "there is
		 * one instance value for this path" would stop being true exactly where it
		 * matters most.
		 */
		scopeId: integer("scope_id").notNull().default(0),
		nodeKey: text("node_key").notNull(),
		/** connection | sampling | template | prompts | params | settings (12 §2). */
		slot: text("slot").notNull(),
		/** The field within the slot. Empty string for whole-slot values. */
		path: text("path").notNull().default(""),
		value: json("value").$type<any>(),
		/** Who wrote it — for the audit trail, never for resolution. */
		updatedBy: integer("updated_by").references(() => users.id, {
			onDelete: "set null"
		}),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("pipeline_node_overrides_addr_idx").on(
			t.specId,
			t.scopeKind,
			t.scopeId,
			t.nodeKey,
			t.slot,
			t.path
		),
		index("pipeline_node_overrides_scope_idx").on(
			t.specId,
			t.scopeKind,
			t.scopeId
		),
		// The closed set, in the database. `preset` and `author` reaching this
		// table through any path would give the resolver two answers for one layer.
		check(
			"pipeline_node_overrides_scope_check",
			sql`${t.scopeKind} = 'session'`
		)
	]
)

/**
 * Which preset a scope has selected (12 §3).
 *
 * **The selection stores a slug, not a preset id**, and that is the whole point of
 * 12 §3b. Presets hang off a *spec version*; a selection that pointed at a row id
 * would dangle the moment the pipeline published 1.1.0, and every user who had
 * chosen "Lore-heavy" would silently land back on the default — on an upgrade,
 * which is when they are least able to tell what changed. A slug is the identity
 * that survives, so the same name resolves against whichever version is live.
 *
 * A slug with no matching preset resolves to nothing rather than to an error:
 * 12 §3b retires presets instead of deleting them, and a selection pointing
 * at a retired one keeps working. Falling back is what happens when a slug
 * is genuinely gone.
 */
export const pipelineConfigSelections = pgTable(
	"pipeline_config_selections",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		scopeKind: text("scope_kind").notNull(), // pub | session (ruled 2026-08-24: no user layer)
		scopeId: integer("scope_id").notNull().default(0),
		/**
		 * The author preset a scope selected, where it selected one.
		 *
		 * Nullable since configs landed: a scope now selects a *config*, and
		 * the two are different choices that can both be absent. Kept rather
		 * than dropped because author presets still ship with documents and a
		 * scope that had chosen one has not stopped choosing it.
		 */
		presetSlug: text("preset_slug"),
		/**
		 * The selected **config**, which is what a scope actually picks now.
		 *
		 * A row id here where `presetSlug` deliberately avoids one, and the
		 * difference is not an inconsistency — it is the reason the slug rule
		 * existed. Presets hang off a spec *version*, so an id would dangle the
		 * moment a pipeline republished. Configs hang off the **spec**, survive
		 * republishing by construction, and are renameable by an admin — which
		 * makes a name the unstable identifier here and the id the stable one.
		 *
		 * `ON DELETE SET NULL` is load-bearing rather than tidy. NULL is defined
		 * to mean *"fall back to the shipped default"*, so deleting a config a
		 * scope had selected returns that scope to core's default automatically.
		 * The alternative — a code path that checks whether the referenced row
		 * still exists — is a check every read has to remember, and the first
		 * read that forgets resolves a session against nothing.
		 */
		configId: integer("config_id").references(() => pipelineConfigs.id, {
			onDelete: "set null"
		}),
		updatedBy: integer("updated_by").references(() => users.id, {
			onDelete: "set null"
		}),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("pipeline_config_selections_addr_idx").on(
			t.specId,
			t.scopeKind,
			t.scopeId
		),
		check(
			"pipeline_config_selections_scope_check",
			sql`${t.scopeKind} IN ('pub', 'session')`
		)
	]
)

/**
 * A **named, swappable configuration for one pipeline** (12 §3).
 *
 * Many per pipeline, one selected per scope. This is what the Prompt Configs
 * sidebar becomes: "Session Prompts", "Session Prompts: Narrator", "Summarize: World"
 * stop being six hand-written tables and become six *namespaces*, each holding
 * as many configs as a user cares to keep.
 *
 * ## Why this is one generic pair and not seven concrete tables
 *
 * The tables it replaces store their steps as **flat columns** —
 * `batch_system_prompt`, `synth_connection_id`,
 * `perspective_sampling_config_id`. That shape enumerates a pipeline's nodes by
 * hand, so adding a graph step is a migration, and an extension shipping its own
 * pipeline cannot add columns to core's tables at all. A plugin namespace is
 * therefore unreachable by construction, not merely unimplemented.
 *
 * Keyed per node instead, the same rows describe core's five graph steps and a
 * plugin's three, with no schema change for either.
 *
 * ## Keyed on the spec, never on the spec version
 *
 * The natural instinct is a foreign key to `pipeline_nodes`, since that is where
 * a node "is". It would be wrong, and expensively: node rows belong to a spec
 * *version*, publishing is a pointer move to a new version (02 §3), and every
 * config would therefore be orphaned by the next release. F21 makes node keys
 * explicit and stable for exactly this reason — so a user's tuning survives the
 * pipeline being edited above it. `pipeline_node_overrides` already keys this
 * way, and the two must agree or the resolver reads one of them wrongly.
 */
export const pipelineConfigs = pgTable(
	"pipeline_configs",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		/**
		 * Stable seed identity for the rows core ships, NULL for anything an
		 * admin made — the same rule `db/defaults.ts` runs under, and for the
		 * same reason: matching a seeded row on `id` overwrote a user's config
		 * once already.
		 */
		seedKey: text("seed_key").unique(),
		name: text("name").notNull(),
		/** Core's shipped config: selectable and copyable, never edited in place. */
		isImmutable: boolean("is_immutable").notNull().default(false),
		/** The one a scope falls back to when it has selected nothing. */
		isDefault: boolean("is_default").notNull().default(false),
		/**
		 * Whether this preset may be chosen, site-wide. Admin's switch.
		 *
		 * A pipeline has no enabled state — it is present or it is not — but a
		 * preset does, because presets are what a non-admin picks from and an
		 * instance owner decides what that list contains. Disabling one leaves
		 * every session already on it running: it stops being *offered*, which is
		 * a different thing from being withdrawn, and withdrawing a preset out
		 * from under a live session is not something a checkbox should do.
		 */
		enabled: boolean("enabled").notNull().default(true),
		/**
		 * Which of the mode's actions sessions on this preset include (19 §3).
		 *
		 * An array of function keys. **NULL is not the empty array** and the
		 * difference is load-bearing: NULL means this preset states nothing
		 * and the companion rule decides (mode-owner's namespace on, foreign
		 * off), so a companion arriving in a later update reaches every session
		 * whose preset never had a view. `[]` means somebody said *none*.
		 *
		 * The preset decides what is *included*; a session decides which of its
		 * included actions are switched on, and an admin may additionally turn
		 * on something outside the set for one session. Three layers, resolved in
		 * that order — the same shape as every other setting here.
		 */
		includedActions: json("included_actions").$type<string[] | null>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_configs_spec_idx").on(t.specId),
		uniqueIndex("pipeline_configs_spec_name_idx").on(t.specId, t.name)
	]
)

/**
 * Which of a mode's functions a session actually has (19 §3).
 *
 * §3 rules that a contribution from the **mode owner's own namespace** is a
 * *companion* — present by default, toggleable — and a foreign one is an
 * *attachment*, per-user opt-in. Both halves of that were design until this
 * table: every session of a mode rendered every trigger contributed to it, with
 * no way to say otherwise. This is the "otherwise".
 *
 * ## Rows are exceptions, absence is the rule
 *
 * A row exists only where somebody's choice **differs from the default** for
 * that function, and turning a function back to its default deletes the row
 * (reset-is-delete, the same discipline as the config layer and session presets).
 * So a session with no rows behaves exactly as it did before this table existed,
 * and — more usefully — a contributor changing sides later, or a new companion
 * arriving in an update, reaches every session that never had an opinion.
 *
 * ## Keyed by mode, deliberately
 *
 * A choice about `narrate` was made about *this mode's* narrate. Mode upgrades
 * move along the same bare type (`crawl@1 → crawl@2`, 19 §6), and a version
 * that retires an action should not leave a stale row deciding anything —
 * while a version that keeps it should keep the user's answer. Storing the
 * full mode id and matching on it gives the first for free; carrying answers
 * across an upgrade is a deliberate step in `upgradeSessionMode`, not an
 * accident of the key.
 *
 * `enabled` is `notNull` because a row *is* a stated position. "No opinion" is
 * spelled by having no row, and a nullable third state would make two
 * spellings for it.
 */
export const sessionFunctions = pgTable(
	"session_functions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** The full genre id the choice was made under. */
		genreId: text("genre_id").notNull(),
		/**
		 * The action's identity — `<spec slug>#<key>`, `core:spec/story-narrate#narrate`
		 * (U5c review, W1): enablement is per action, so two actions sharing a
		 * key switch independently. Identity only (plans/31 V2): the bare-key
		 * reading of a row is gone, and the column keeps its name because a
		 * rename would buy nothing but a migration.
		 */
		functionKey: text("function_key").notNull(),
		enabled: boolean("enabled").notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("session_functions_session_mode_fn_idx").on(
			t.sessionId,
			t.genreId,
			t.functionKey
		)
	]
)

/**
 * The actions a person has met — the *new* marker's memory (plans/29 R-15
 * `quick`; plans/30 U5c, built 2026-09-16).
 *
 * A newly installed action lands in its venue's overflow with a *new* mark
 * and is never silently hidden; the mark clears once the person has opened
 * the overflow (or the `/` palette) that listed it. Per **user**, not per
 * session: an action is new to a person until they have seen it anywhere,
 * and a mark that came back in every session would teach nothing.
 *
 * A row *is* the fact "this person has seen this action"; there is no
 * un-seeing, so no `enabled` column and delete is the only reset. Keyed by
 * `<spec slug>#<action key>` — the action's identity across installs — so
 * a spec republished under a new hash keeps its mark clear, and a spec
 * removed and reinstalled is not new again. Core's own verbs are never
 * marked (they were always there) and never written here.
 */
export const seenActions = pgTable(
	"seen_actions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** `<spec slug>#<action key>` — `core:spec/story-narrate#narrate`. */
		actionKey: text("action_key").notNull(),
		seenAt: timestamp("seen_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("seen_actions_user_action_idx").on(t.userId, t.actionKey)
	]
)

/**
 * A binding: which spec serves a **subject** for sessions of a genre, at a
 * scope (19 §3; plans/31 V2, ruled 2026-09-17 — one identity for an action).
 *
 * `subject` is one of two things, told apart by its grammar:
 *
 *  · an **action identity** `<spec slug>#<key>` — the declaration a press
 *    names. Its only eligible spec is its declarer, so the row is where a
 *    session's **enabled-when override** for that action lives; the spec
 *    column says the declarer for the same reason `session_functions` says
 *    the genre — so a row can never apply to something it was not made for;
 *  · a **core event id** `core:event/…@1` — what core emits. The eligible
 *    specs are the bucket, the published versions whose inlet lock is
 *    (genre, event), and the row selects among them: a session choosing
 *    which pipeline takes its turns is a row on `core:event/message-respond@1`.
 *
 * Resolution is session > preset (for an event subject) > pub, then the
 * default rule (companion namespace first); a row is only ever a *choice among
 * the eligible*, so `resolveSubjectVerdict` re-checks eligibility at read and
 * a binding whose spec left the bucket falls through rather than routing wrong.
 * Nothing bare: a row written before V2 under a function key is rewritten by
 * the boot (`reprojectBindingSubjects`) to the identity of its sole declarer
 * or dropped with a notice.
 *
 * `specId` rather than slug, cascading: a deleted spec deletes its bindings,
 * and the scope falls back to default resolution automatically — the same
 * "NULL means inherit" posture `pipeline_config_selections.configId` records,
 * spelled as row-absence because the whole row is the choice.
 */
export const pipelineBindings = pgTable(
	"pipeline_bindings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** `pub` or `session` — the check below is the whole rule (the user layer was retired 2026-08-24). */
		scopeKind: text("scope_kind").notNull(),
		/** Zero at pub scope — half of the uniqueness rule (see node overrides). */
		scopeId: integer("scope_id").notNull().default(0),
		/** Which sessions this binding shapes — bindings are genre-scoped like presets. */
		genreId: text("genre_id").notNull(),
		/** An action identity `<spec slug>#<key>`, or a core event id `core:event/…@1`. */
		subject: text("subject").notNull(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		/**
		 * The session's **enabled-when override** for this subject (plans/29
		 * R-15; U5e, 2026-09-17): the junction clause's predicate shape over
		 * the session's published values, in list form (`EnabledWhen[]`),
		 * validated with the SDK's `enabledWhenFindings` at the write. Beats
		 * the action's own `enabledWhen` and the genre's default while set;
		 * null is no override. Read at session scope only; an instance-scope
		 * row never carries one.
		 */
		enabledWhen: jsonb("enabled_when").$type<EnabledWhen[] | null>(),
		updatedBy: integer("updated_by").references(() => users.id, {
			onDelete: "set null"
		}),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("pipeline_bindings_addr_idx").on(
			t.scopeKind,
			t.scopeId,
			t.genreId,
			t.subject
		),
		check(
			"pipeline_bindings_scope_check",
			sql`${t.scopeKind} IN ('pub', 'session')`
		)
	]
)

/**
 * "The session scope may swap it" (19 §5): a node-type rebind.
 *
 * A scope's substitution of which **type** fills a node position in a spec —
 * the next-speaker strategy swap is the first use: the respond spec pins
 * `turn-manual`, and a session that wants round-robin rebinds the `speaker`
 * node. Applied when the document is loaded for a run, guarded by shape
 * compatibility (the substitute must publish the same `main` shape as the
 * pinned type — the swap-list membership rule made a load-time check), so a
 * stale rebind degrades to the pinned type rather than mis-wiring the run.
 *
 * `definitionId` carries the full pin (`ns:kind/name@N`) as text rather than a
 * registry-row FK: the registry re-projects pre-1.0 (rows are deleted and
 * re-inserted at boot), and a rebind must survive that the way spec pins do.
 */
export const pipelineNodeRebinds = pgTable(
	"pipeline_node_rebinds",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		specId: integer("spec_id")
			.notNull()
			.references(() => pipelineSpecs.id, { onDelete: "cascade" }),
		scopeKind: text("scope_kind").notNull(), // pub | session
		scopeId: integer("scope_id").notNull().default(0),
		nodeKey: text("node_key").notNull(),
		/** The substitute's pinned definition id, e.g. `core:task/turn-round-robin@1`. */
		definitionId: text("definition_id").notNull(),
		updatedBy: integer("updated_by").references(() => users.id, {
			onDelete: "set null"
		}),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("pipeline_node_rebinds_addr_idx").on(
			t.specId,
			t.scopeKind,
			t.scopeId,
			t.nodeKey
		),
		check(
			"pipeline_node_rebinds_scope_check",
			sql`${t.scopeKind} IN ('pub', 'session')`
		)
	]
)

/**
 * One tuned value inside a config, addressed exactly like every other layer.
 *
 * `(node_key, slot, path)` is the same address `pipeline_node_overrides` uses,
 * which is what lets a config be projected into the five-layer chain as the
 * `preset` layer rather than resolved by a second, parallel walk (12 §2).
 *
 * ## What does *not* live here
 *
 * Connections and sampling configs are separate entities with their own rules,
 * referenced per provider node — never copied in. A row at `slot='connection'`
 * or `slot='sampling'` holds the *id of* a `connections` / `sampling_configs`
 * row, so choosing "my precise preset" once changes every pipeline that points
 * at it, and an admin moving the instance connection still reaches everyone
 * (12 §4, 17 §1a). Inlining either would fork it silently on the day it is
 * edited somewhere else, and inlining a connection would additionally copy
 * credentials into a table that is not the credentials table.
 */
export const pipelineConfigValues = pgTable(
	"pipeline_config_values",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		configId: integer("config_id")
			.notNull()
			.references(() => pipelineConfigs.id, { onDelete: "cascade" }),
		/** The stable node key, not a row id — see the note above on F21. */
		nodeKey: text("node_key").notNull(),
		/** connection | sampling | template | prompts | params | settings (12 §2). */
		slot: text("slot").notNull(),
		/** The field within the slot. Empty string for a whole-slot value. */
		path: text("path").notNull().default(""),
		value: json("value").$type<any>()
		// Deliberately NO `engine` column. Which language a template is written
		// in is a fact about the TEMPLATE ROW, and it lives there — on
		// `pipeline_context_templates` / `pipeline_variable_templates`, NOT
		// NULL, and delivered to the renderer from there. A denormalized third
		// copy here was written by a dead branch and read by nothing but its own
		// copy-forward; re-adding it just gives a future reader two answers.
	},
	(t) => [
		uniqueIndex("pipeline_config_values_addr_idx").on(
			t.configId,
			t.nodeKey,
			t.slot,
			t.path
		),
		index("pipeline_config_values_config_idx").on(t.configId)
	]
)

/**
 * An authored prompt — text, and nothing else.
 *
 * A swappable entity like a connection or a sampling config, selected **per
 * provider node, per config**. A config row at `slot='prompts'` holds this
 * row's id, never a copy of its text, so renaming or rewriting a prompt reaches
 * every node pointing at it and an admin's edit is not silently forked.
 *
 * ## What it does not carry
 *
 * `prompt_configs` — the table this succeeds — is a bundle: system text,
 * post-history text, `post_history_depth`, `post_history_token_trigger`, a
 * connection and a sampling config. Six unrelated decisions travelling as one,
 * so choosing a different wording also changed which model ran and how the
 * reminder was positioned. Here a prompt is text. The numbers are params
 * (per node, per config), and the connection and sampling config are their own
 * swappable entities selected the same way this one is.
 *
 * ## Pooled by the NODE that consumes it, not by the pipeline
 *
 * A prompt follows the node. When a node is reused from one pipeline in
 * another it serves the same purpose somewhere else, so everything scoped to
 * that node travels with it: an action that reuses the reply pipeline's
 * context node inherits its twelve prompts for free, with no seed, no copy and
 * no code. A pipeline built from other nodes has a different pool key and is
 * correctly offered none of them.
 *
 * This reverses the earlier rule, which namespaced a prompt to its spec on the
 * reasoning that a reply's wording has no business in a summarizer's picker.
 * That conclusion was right and the mechanism was wrong: the separation it
 * wanted falls out of the node definition by construction — `build-template-context`
 * and `summarize-batch` are different types, so reply wording can never reach a
 * summarizer — while spec scoping *also* severed the reuse the tier exists for,
 * and forced a shipped prompt to be a per-pipeline BUNDLE whose fields belonged
 * to four different node definitions.
 *
 * The pool is `(node_definition_id, slot)`. Selection refuses across it, and
 * `created_for_spec_id` sorts the picker AND narrows what a call offers
 * (another pipeline's prompt is not offered unless in force or the call's
 * default; `promptsOffered`), and the panel's and the form's writes refuse a
 * prompt the call does not offer.
 *
 * ## Why `fields` is JSON
 *
 * A prompts slot declares its own named text fields — core's are `system` and
 * `postHistory` on one node, `systemPrompt` / `postHistoryInstructions` /
 * `narratorName` on another, and a plugin's are whatever it declares. Columns
 * would enumerate a set that is open by construction. The declaration is the
 * schema; this is the value.
 */
export const pipelinePrompts = pgTable(
	"pipeline_prompts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * The pool, and the point of this table. Unversioned — which fields the
		 * slot declares is a property of the version and belongs to the
		 * fit-check in `assertSelectable`; fragmenting on every @1 → @2 would
		 * strand every prompt a user wrote. Normalize through `poolKeyFor` on
		 * every write.
		 */
		nodeDefinitionId: text("node_definition_id").notNull(),
		/**
		 * In the key because a type may declare more than one prompts slot,
		 * each with its own field set. One pool for both would offer each the
		 * other's fields, and a prompt missing a field renders a blank — which
		 * reads as the model ignoring an instruction, not as a bad selection.
		 */
		slot: text("slot").notNull(),
		/**
		 * Where it was authored. Sorts the picker and narrows what a call offers
		 * (`promptsOffered`); a write of one the call does not offer is refused. `set null` rather
		 * than cascade: deleting a pipeline must not delete somebody's prompt.
		 */
		createdForSpecId: integer("created_for_spec_id").references(
			() => pipelineSpecs.id,
			{ onDelete: "set null" }
		),
		/**
		 * Spec slugs whose shipped config starts on this row.
		 *
		 * A list, not a boolean, and not `created_for_spec_id`: one pool now
		 * serves four summarize specs, and the scene/history drafting prompt is
		 * ONE row (their text is byte-identical) belonging to two of them. A
		 * single owning column cannot say that; "lowest id in the pool" would
		 * hand summarize-character the world summarizer's wording.
		 */
		defaultForSpecs: json("default_for_specs")
			.notNull()
			.default([])
			.$type<string[]>(),
		/** Stable identity for the prompts core ships; NULL for a user's own. */
		seedKey: text("seed_key").unique(),
		/**
		 * The owner-namespaced **template id** a spec config references:
		 * `owner:template/name@N` (R19).
		 *
		 * ⚠ A SECOND identity column beside `seedKey`, on the same terms
		 * `completion_templates.key` states above. `seedKey` is core's storage
		 * identity and stays exactly that; it is a bare, unnamespaced string
		 * with no owner in it, so a plugin's row cannot safely mint one and a
		 * third-party spec has no stable name to write. This column is that
		 * name. Core's rows get one derived from `seedKey`
		 * (`coreTemplateIdFor`, and migration 0143 backfills the same way);
		 * a plugin authors its own; a user's row has none.
		 *
		 * `@N` governs breakage: a new major of a plugin's template is a NEW
		 * row under a new id, and every spec pinned to the old one keeps
		 * resolving to the row it was written against.
		 */
		templateId: text("template_id").unique(),
		/**
		 * The plugin whose `templates` declaration projected this row. NULL for
		 * core's own and for anything a person wrote.
		 *
		 * `plugins.id` rather than the string `plugin_id`, and no foreign key,
		 * for the reason `session_presets.owner_plugin_id` gives: uninstalling
		 * a plugin must not take rows live configs point at with it.
		 */
		ownerPluginId: integer("owner_plugin_id"),
		/**
		 * When the owning plugin stopped supplying this row — disabled,
		 * uninstalled, or dropped from its declarations.
		 *
		 * **Marked, never deleted**, which is how plugin session presets are
		 * treated and for the same reason one step removed: a config value at a
		 * prompts address is this row's integer id, so deleting the row would
		 * leave every pipeline that had selected it pointing at nothing the
		 * moment somebody switched an extension off. Re-enabling clears it.
		 */
		withdrawnAt: timestamp("withdrawn_at"),
		name: text("name").notNull(),
		/** Core's shipped prompt: selectable and copyable, never edited in place. */
		isImmutable: boolean("is_immutable").notNull().default(false),
		/**
		 * 🚧 **Hidden from owners** (R54, 2026-10-21; lane F1, 0110): an
		 * administrator's switch on the prompts list. Where a pipeline offers
		 * its prompt choice to session owners (a prompts slot declared
		 * `reach: 'owner'`, or exposed per registration in the preset editor),
		 * an owner picks among this slot's prompts that are NOT hidden. An
		 * administrator still sees and picks every one; a hidden prompt already
		 * chosen keeps running. Never a delete and never a permission on the
		 * text — members never edit a prompt's text.
		 */
		hidden: boolean("hidden").notNull().default(false),
		/** field name → authored text, matching the slot's declared `fields`. */
		fields: json("fields")
			.notNull()
			.default({})
			.$type<Record<string, string>>(),
		/**
		 * Text for a field the slot does not declare, moved here by the boot
		 * sweep. Left in `fields` it is invisible: the panel renders one box per
		 * DECLARED field, so a prompt someone spent an afternoon on becomes
		 * unfindable. On the ROW so a duplicate carries it to another pipeline —
		 * "recover/archive so the user can reference/copy it later", by a person.
		 */
		archivedFields: json("archived_fields")
			.notNull()
			.default({})
			.$type<Record<string, string>>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_prompts_pool_idx").on(t.nodeDefinitionId, t.slot),
		index("pipeline_prompts_spec_idx").on(t.createdForSpecId),
		uniqueIndex("pipeline_prompts_pool_name_idx").on(
			t.nodeDefinitionId,
			t.slot,
			t.name
		)
	]
)

export const pipelinePromptsRelations = relations(
	pipelinePrompts,
	({ one }) => ({
		createdForSpec: one(pipelineSpecs, {
			fields: [pipelinePrompts.createdForSpecId],
			references: [pipelineSpecs.id]
		})
	})
)

/**
 * User-authored scripts — the fourth paradigm's rows (18 §2).
 *
 * A script is typed text: the row holds the source and the *type* holds the
 * contract, projected into `pipeline_definition_registry` with `kind: 'script'`. The
 * same entity pattern as prompts — a chain stores this row's id, never a copy
 * of its text — with one deliberate difference: **keyed by the script type,
 * not by a spec.** A slop filter is a statement about text, not about which
 * pipeline runs it, and the whole point of the tier is that one script serves
 * the reply pipeline, the summarizers, and any extension's hook that accepts
 * its type (18 §4a).
 *
 * `varsIn` / `varsOut` are the declared variable I/O (18 §6a): what the script
 * reads and what it may rewrite, as subsets of its hook's variable space.
 * In-but-not-out is read-only — enforcement is the executor's job, but the
 * declaration lives here so the editor, the import review and the receipt can
 * all say what a script touches without reading its source.
 */
export const pipelineScripts = pgTable(
	"pipeline_scripts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Pinned script type id — `core:script:text/transform@1`. */
		typeId: text("type_id").notNull(),
		/** Stable identity for anything core ships; NULL for a user's own. */
		seedKey: text("seed_key").unique(),
		name: text("name").notNull(),
		/** Core's shipped script: selectable and copyable, never edited in place. */
		isImmutable: boolean("is_immutable").notNull().default(false),
		/** A disabled script keeps its place in every chain and does nothing. */
		enabled: boolean("enabled").notNull().default(true),
		/** The function body. The sandbox contract is 18 §6. */
		source: text("source").notNull().default(""),
		varsIn: json("vars_in").notNull().default([]).$type<string[]>(),
		varsOut: json("vars_out").notNull().default([]).$type<string[]>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_scripts_type_idx").on(t.typeId),
		uniqueIndex("pipeline_scripts_type_name_idx").on(t.typeId, t.name)
	]
)

/**
 * How a context variable is *presented* — the swappable half of `{{{characters}}}`.
 *
 * Same entity pattern as `pipeline_prompts` above: the config stores a
 * reference, this row holds the content, and rewording reaches every node
 * pointing at it instead of forking at the first edit.
 *
 * ## Keyed by the variable, not by the spec
 *
 * This is the one place the prompt pattern is *not* copied, and the difference
 * is the entire feature. A prompt is namespaced to a pipeline because a session
 * reply's wording has no business in a summarizer's picker. A *rendering* is the
 * opposite: "characters as prose instead of JSON" is a statement about
 * characters, not about which pipeline asked for them. So the row names the
 * variable it renders, and any pipeline that renders `core:var/characters@1`
 * may select it — write one prose template, use it in reply and narration both.
 *
 * Selection is checked against `variable_id`, never against a spec. A
 * spec-ownership check copied from `prompts.ts` would compile, pass, and quietly
 * remove the reason this table exists.
 *
 * ## Why `engine` is NOT nullable
 *
 * NULL might read as "core's default", but the column's own argument cuts the
 * other way: a stored value keeps whatever it was authored in rather than
 * inheriting whatever core happens to render with later, which argues FOR a
 * concrete value and AGAINST NULL — NULL is precisely a row that inherits
 * later. The seed writes the id explicitly and says so.
 *
 * And here it is load-bearing rather than decorative: this table's engine
 * genuinely reaches `renderTemplate` (`variableLayouts.ts`), so a NULL was a
 * live coercion into Handlebars, not a hypothetical one. A default of core's
 * engine keeps every existing row saying exactly what it already meant.
 *
 * The engine is also part of the unique key. "Default" once per language is
 * what a person expects, and without it a Jinja layout can be selected into a
 * Handlebars slot: it stores cleanly and renders as raw `{% %}` markup.
 */
export const pipelineVariableTemplates = pgTable(
	"pipeline_variable_templates",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** The registered variable this renders, e.g. `core:var/characters@1`. */
		variableId: text("variable_id").notNull(),
		/**
		 * Registered template engine id — the language `source` is written in.
		 * Defaults to core's Handlebars; the literal rather than an import
		 * because this module is the schema and pulls in no pipeline code.
		 */
		engine: text("engine").notNull().default("core:template/handlebars@1"),
		name: text("name").notNull(),
		/** The template source, in whatever `engine` says it is written in. */
		source: text("source").notNull().default(""),
		/** Stable identity for the templates core ships; NULL for a user's own. */
		seedKey: text("seed_key").unique(),
		/** The owner-namespaced **template id** — see `pipeline_prompts` (R19). */
		templateId: text("template_id").unique(),
		/** The plugin that projected this row; NULL for core's and a user's. */
		ownerPluginId: integer("owner_plugin_id"),
		/** When its plugin stopped supplying it. Marked, never deleted. */
		withdrawnAt: timestamp("withdrawn_at"),
		/** Core's shipped rendering: selectable and copyable, never edited in place. */
		isImmutable: boolean("is_immutable").notNull().default(false),
		/**
		 * 🚧 The **layout reference** a context template names this row by —
		 * `<owner>/<slug>@<major>`, unique within its variable (PLAN
		 * variable-layouts, 2026-11-10). Fixed once set, so a template that
		 * names it keeps working. Stamped at boot on core's, automatic and
		 * plugin rows; NULL on a person's row until it is given one. ⚠ Not the
		 * **template id** — that is the row's app-wide identity.
		 */
		reference: text("reference"),
		/**
		 * 🚧 The **pub's layout** for this row's variable: what a bare
		 * `{{{key}}}` writes it out with when no preset says otherwise. At most
		 * one per variable (partial unique below); none means the package
		 * default. ⚠ Not a genre default and not a preset change.
		 */
		pubDefault: boolean("pub_default").notNull().default(false),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_variable_templates_variable_idx").on(t.variableId),
		uniqueIndex("pipeline_variable_templates_variable_reference_idx").on(
			t.variableId,
			t.reference
		),
		uniqueIndex("pipeline_variable_templates_pub_default_idx")
			.on(t.variableId)
			.where(sql`${t.pubDefault} = true`),
		// The engine is in the key: one "Default" per language, and a layout
		// written in one language cannot be selected into a slot that
		// renders another.
		uniqueIndex("pipeline_variable_templates_variable_name_idx").on(
			t.variableId,
			t.engine,
			t.name
		)
	]
)

/**
 * The story string — the layout of a whole finished prompt.
 *
 * Supersedes 0.5's `context_configs`. The 0.5.3 upgrade copies every template
 * somebody wrote into this table (`migrateContextTemplates`, reading the
 * attic), so a story string somebody spent a year on survives the upgrade; the
 * legacy table itself is dropped (`0095_schema_0_6_0`).
 *
 * ## What it owns, and what it does not
 *
 * Structure: message blocks, placement, `{{#if}}`, `{{#each}}`. It has no
 * opinion on how the data inside is *presented* — the headings, fences and JSON
 * shape live in `pipeline_variable_templates`, one row per variable. The two
 * tables are the two halves of that split, which is why they are named as a
 * pair: this renders the whole context, that renders one value inside it.
 *
 * ## Keyed by the node whose context it renders, not by the pipeline
 *
 * `node_definition_id` is the compatibility rule, and it is the same move
 * `pipeline_variable_templates` makes with `variable_id`: a row is keyed by
 * *what it renders against*, never by who happened to be rendering. Session reply
 * and the narrator both run `core:task/assemble`, so one template genuinely
 * serves both — which is how 0.5's `context_configs` behaved, and
 * namespacing to a spec would turn that into two copies to keep in sync. A
 * pipeline with no such node offers no picker at all, so a summarizer's
 * settings cannot fill up with templates written for session.
 *
 * **Unversioned on purpose.** `core:task/assemble`, not `@2`. Which variables
 * exist is a property of the version and belongs to the lint; fragmenting the
 * pool on every version bump would strand every template a user wrote.
 *
 * ## `created_for_spec_id` sorts, and never refuses
 *
 * Which pipeline's panel a row was written in. The picker groups on it — used
 * here, then shipped, then everything else that fits — because "compatible" and
 * "the one I want" stop being the same answer at about ten rows. It is not a
 * permission: a template written while editing session replies is still one
 * scroll away in the narrator, because it genuinely works there and this
 * table is not spec-scoped.
 *
 * ## The engine is half the pool key, and NOT NULL
 *
 * A node definition is not enough to say "this template fits". `core:task/assemble`
 * has a Handlebars template slot; a plugin's assembler may declare a Jinja one
 * on the same type. Keyed by node definition alone, the picker offers each the
 * other's rows — the selection stores cleanly and the model receives a prompt
 * full of raw `{% %}` markup, which reads as a bad model rather than a bad
 * pick. So the pool is `(node_definition_id, engine)` and there is deliberately NO
 * cross-engine fallback: an empty pool offers nothing, never a source in the
 * wrong language.
 *
 * NULL is gone for the reason `pipeline_variable_templates` gives above: the
 * column exists so a row keeps what it was authored in, and a NULL is exactly
 * the row that does not. It was also masking a live bug — the engine never
 * reached the renderer at all, so every template rendered as Handlebars
 * whatever it declared.
 */
export const pipelineContextTemplates = pgTable(
	"pipeline_context_templates",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * The node definition whose context this renders, unversioned — e.g.
		 * `core:task/assemble`. The hard compatibility rule.
		 */
		nodeDefinitionId: text("node_definition_id").notNull(),
		/**
		 * Where it was authored, for grouping only. NULL for core's own and for
		 * anything migrated across, neither of which belongs to one pipeline.
		 * `set null` rather than cascade: deleting a pipeline must not delete
		 * somebody's template, which would be data loss wearing a tidy-up's
		 * costume.
		 */
		createdForSpecId: integer("created_for_spec_id").references(
			() => pipelineSpecs.id,
			{ onDelete: "set null" }
		),
		/**
		 * Registered template engine id — half the pool key, and the language
		 * `source` is written in. Defaults to core's Handlebars; the literal
		 * rather than an import because this module is the schema and pulls in
		 * no pipeline code.
		 */
		engine: text("engine").notNull().default("core:template/handlebars@1"),
		name: text("name").notNull(),
		/** The template source, in whatever `engine` says it is written in. */
		source: text("source").notNull().default(""),
		/** Stable identity for the templates core ships; NULL for a user's own. */
		seedKey: text("seed_key").unique(),
		/** The owner-namespaced **template id** — see `pipeline_prompts` (R19). */
		templateId: text("template_id").unique(),
		/** The plugin that projected this row; NULL for core's and a user's. */
		ownerPluginId: integer("owner_plugin_id"),
		/** When its plugin stopped supplying it. Marked, never deleted. */
		withdrawnAt: timestamp("withdrawn_at"),
		/** Core's shipped layout: selectable and copyable, never edited in place. */
		isImmutable: boolean("is_immutable").notNull().default(false),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_context_templates_node_definition_idx").on(
			t.nodeDefinitionId
		),
		index("pipeline_context_templates_spec_idx").on(t.createdForSpecId),
		/** The pool the picker reads: node definition AND language. */
		index("pipeline_context_templates_pool_idx").on(
			t.nodeDefinitionId,
			t.engine
		),
		uniqueIndex("pipeline_context_templates_node_definition_name_idx").on(
			t.nodeDefinitionId,
			t.engine,
			t.name
		)
	]
)

/**
 * What a version change did to somebody's config, kept until they have seen it.
 *
 * A pipeline's tuneable surface is declared by its nodes, so publishing a new
 * version can *remove* an option a user had set. Silently dropping the value
 * would be the worst of the three available behaviours: the setting stops
 * applying, the panel stops showing it, and nothing anywhere says why the
 * pipeline started behaving differently. Silently keeping it is no better — it
 * is a row addressing a field the schema does not declare, which resolves to nothing
 * and reads as corruption the first time anyone looks.
 *
 * So the value is culled and the cull is recorded. The notice is the part that
 * makes the cull honest.
 *
 * Back-fills are recorded too, under their own kind. They need no warning — a
 * new parameter arriving at its author default is the correct outcome — but
 * they answer the same question a cull does ("why is this different today"),
 * and a reader who has to consult two places to reconstruct one upgrade will
 * consult neither.
 */
export const pipelineConfigNotices = pgTable(
	"pipeline_config_notices",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		configId: integer("config_id")
			.notNull()
			.references(() => pipelineConfigs.id, { onDelete: "cascade" }),
		/**
		 * `culled` — a value this version does not declare, removed;
		 * `backfilled` — a value that arrived at the shipped default; `unbound`
		 * — a placed node whose definition this build does not run, removed or
		 * provisional (plans/29 R-2), nothing deleted; `misfit` — a selected
		 * context template that names something its step does not supply
		 * (typed templates P5), nothing refused or changed, cleared once it
		 * fits again.
		 */
		kind: text("kind").notNull(),
		nodeKey: text("node_key").notNull(),
		slot: text("slot").notNull(),
		path: text("path").notNull().default(""),
		/** The label the option carried when it was culled — the panel has none now. */
		label: text("label"),
		/**
		 * What the user had set, for a cull.
		 *
		 * Kept rather than discarded: a notice that says "your value was removed"
		 * without saying what it was asks the user to remember something they
		 * configured months ago. Also makes an undo possible later without
		 * another migration.
		 */
		previousValue: json("previous_value").$type<any>(),
		/** Which version made the change, so a notice can name it. */
		specVersionId: integer("spec_version_id"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		/** NULL until the person has actually been shown it. */
		acknowledgedAt: timestamp("acknowledged_at")
	},
	(t) => [
		index("pipeline_config_notices_config_idx").on(t.configId),
		check(
			"pipeline_config_notices_kind_check",
			sql`${t.kind} IN ('culled', 'backfilled', 'unbound', 'misfit')`
		)
	]
)

export const pipelineConfigsRelations = relations(
	pipelineConfigs,
	({ one, many }) => ({
		spec: one(pipelineSpecs, {
			fields: [pipelineConfigs.specId],
			references: [pipelineSpecs.id]
		}),
		values: many(pipelineConfigValues),
		notices: many(pipelineConfigNotices)
	})
)

export const pipelineConfigNoticesRelations = relations(
	pipelineConfigNotices,
	({ one }) => ({
		config: one(pipelineConfigs, {
			fields: [pipelineConfigNotices.configId],
			references: [pipelineConfigs.id]
		})
	})
)

export const pipelineConfigValuesRelations = relations(
	pipelineConfigValues,
	({ one }) => ({
		config: one(pipelineConfigs, {
			fields: [pipelineConfigValues.configId],
			references: [pipelineConfigs.id]
		})
	})
)

/**
 * Materialized host knowledge about node definitions (02 §2).
 *
 * As rows rather than a module, every pin in every spec becomes joinable — and
 * more importantly, install-time validation can decide whether a plugin fits
 * this release **without executing it** (F6, 13 §10c).
 */
/**
 * What a run did, kept.
 *
 * Until this existed, a receipt was returned in memory and discarded — so the
 * first question anyone asks after a turn ("did that use the pipeline, and what
 * did it decide?") had no answer once the request was over. F3 says rows are the
 * system of record; that was true for specs and types and false for runs, which
 * is the one place a user actually looks.
 *
 * Deliberately **not** cascade-deleted with the spec version. A run happened; a
 * spec being retired later does not unhappen it, and a receipt whose spec was
 * deleted is still evidence about a message that is still in someone's session.
 * The reference is recorded as plain columns rather than a foreign key for the
 * same reason.
 */
export const pipelineRuns = pgTable(
	"pipeline_runs",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** The SDK's own run id — stable across the receipt and its node rows. */
		runId: text("run_id").notNull().unique(),
		specSlug: text("spec_slug").notNull(),
		specVersion: text("spec_version").notNull(),
		/** Nullable on purpose: see the note above about retired specs. */
		specVersionId: integer("spec_version_id"),
		/**
		 * **The document this run actually ran** — the canonical hash of the
		 * spec version, pinned at the moment of the run (ruling 2026-09-10).
		 *
		 * `spec_slug` and `spec_version` name an indirection: an edited document
		 * republishes under the same semver and the slug moves on, so the pair
		 * answers "which pipeline" and not "which document". The hash answers
		 * the second, which is the one an explain surface needs to say whether a
		 * receipt still describes what the slug resolves to today.
		 *
		 * ⚠ **A row written before migration 0119 carries the hash that was
		 * current when that migration ran, not the one its run used.** Such a
		 * run's document was overwritten in place rather than kept, so there is
		 * nothing else to name it by; the honest alternative was NULL, which
		 * would make every historical receipt unattributable. Rows written since
		 * are the genuine article. NULL means the backfill matched no version
		 * row for the slug and semver at all.
		 */
		specHash: text("spec_hash"),
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "set null"
		}),
		userId: integer("user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		outcome: text("outcome").notNull(), // ok | halt | err | cancelled
		haltNodeKey: text("halt_node_key"),
		haltReason: text("halt_reason"),
		triggerSource: text("trigger_source").notNull(),
		/**
		 * 🚧 Which family of registration started this run (PLAN-layering D7,
		 * LS2): `event`, `action`, `routine` — an open word, a later family
		 * (Live) adds its own. Null for a run no registration started (a
		 * replay, a test bench, a run from before registrations).
		 */
		triggerFamily: text("trigger_family"),
		/**
		 * 🚧 The registration that started it — its derived key
		 * (`message-respond→story-respond`, `every-n-turns→story-sweep`). What
		 * the routine queue, the caps and the inspector key on (§11-6).
		 */
		registrationKey: text("registration_key"),
		/**
		 * What made this run reproducible.
		 *
		 * Stored because a receipt that cannot be replayed is a story about a
		 * run rather than a record of one — the seed is what lets the same
		 * inputs produce the same prompt again.
		 */
		seed: text("seed").notNull(),
		/**
		 * A preview produced nothing.
		 *
		 * ⚠ **Derived from the artifacts, never from `receipt.preview` alone.**
		 * The rule is `Boolean(receipt.preview) && artifacts.length === 0`: a
		 * run that left something behind is not a preview, whatever the
		 * executor was asked to do. Since 09-B B4 a preview is a dry run and
		 * commits nothing, so the two halves agree by construction — the rule
		 * stays stated because this column is what three readers filter on.
		 * See `saveReceipt`.
		 */
		isPreview: boolean("is_preview").notNull().default(false),
		/**
		 * Lineage (01 §8; R-21 (5); built 2026-09-17 as U5d): the run that
		 * dispatched this one and the root of the tree, as `run_id` text,
		 * and how deep. A run nothing dispatched — every reply, every action
		 * a person fired — has neither and stands at depth 0; a
		 * `form-addressed` answer is a child of the run that wrote the form,
		 * and the action it fires is a grandchild. **No foreign key**, for the
		 * reason `spec_version_id` has none: a parent run's row may be pruned
		 * and the child still happened. The per-root caps the dispatcher
		 * enforces (`runtime/lineage.ts`) are counted in memory while the tree
		 * is in flight and written here for the receipt's reader.
		 */
		parentRunId: text("parent_run_id"),
		rootRunId: text("root_run_id"),
		depth: integer("depth").notNull().default(0),
		startedAt: timestamp("started_at").notNull(),
		endedAt: timestamp("ended_at").notNull(),
		elapsedMs: integer("elapsed_ms").notNull().default(0),
		tokensSpent: integer("tokens_spent").notNull().default(0),
		/** The receipt verbatim, for anything the columns above do not answer. */
		receipt: json("receipt").notNull().$type<Record<string, any>>(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_runs_session_idx").on(t.sessionId, t.id),
		/** The tree a root run fathered — the inspector's "what did this ask" and the descendant count. */
		index("pipeline_runs_root_idx").on(t.rootRunId),
		// The admin overview's "last day of real runs" (★P8, 2026-11-13).
		index("pipeline_runs_started_idx")
			.on(t.startedAt)
			.where(sql`NOT ${t.isPreview}`)
	]
)

/**
 * One row per node, so "why did this turn include that lore" is a query.
 *
 * Split out of the receipt JSON rather than left inside it because the trail is
 * the thing a user reads, and reading it should not mean loading and walking a
 * blob for every run in a session. The blob stays on the run row as the source of
 * truth; these are the parts worth indexing.
 */
export const pipelineRunNodes = pgTable(
	"pipeline_run_nodes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		runId: integer("run_id")
			.notNull()
			.references(() => pipelineRuns.id, { onDelete: "cascade" }),
		seq: integer("seq").notNull(),
		nodeKey: text("node_key").notNull(),
		/**
		 * As the run recorded them. ⚠ A receipt is never rewritten: rows from
		 * before the 2026-09-16 rename say `input`/`provider`/`consumer` and
		 * `core:inlet/…`; the registry's `renamed_from` resolves the old id.
		 */
		kind: text("kind").notNull(),
		definitionId: text("definition_id").notNull(),
		result: text("result").notNull(), // ok | halt | err
		reason: text("reason"),
		elapsedMs: integer("elapsed_ms").notNull().default(0),
		tokens: integer("tokens"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_run_nodes_run_idx").on(t.runId, t.seq),
		// Which definitions failed lately — the jobs view's error read
		// (★P8, 2026-11-13). Failed nodes only, so it stays small.
		index("pipeline_run_nodes_err_definition_idx")
			.on(t.definitionId)
			.where(sql`${t.result} = 'err'`)
	]
)

/**
 * What a run left behind — every row it made, not a single named row.
 *
 * `pipeline_runs.message_id` was a single nullable column, so a run could
 * record exactly one message and nothing else. That was wrong in both
 * directions and provably so: `core:outlet/seed-greetings` writes **N**
 * messages and the column recorded none of them, `generate-image` writes N
 * `files` and N `variants` with no run id stored anywhere, `create-lore-entry`
 * writes an entry the run was invisible to, and `create-message` posts media
 * parts beside its message. Ruled 2026-09-08: *"the schema is wrong if it only
 * reflects one message — messages should be relational artifacts."*
 *
 * ⚠ **`entity_id` is a plain integer with no foreign key, deliberately.** An
 * artifact row is *evidence that this run made something*; deleting the thing
 * afterwards must not delete the evidence, exactly as `pipeline_runs`'
 * `spec_version_id` is FK-free ("a run happened; a spec being retired later
 * does not unhappen it") and for the same reason `files` records its provenance
 * as plain columns. A cascade here would quietly rewrite history whenever
 * somebody tidied a session.
 *
 * The row is written by `saveReceipt` from a collector on the run scope — not
 * parsed back out of the receipt blob, whose per-node `ids` shape varies with
 * whatever each host commit happens to return.
 */
/**
 * The ranking store (PLAN-sdk-1.0 §3.9, R58, R64): what every ranker judged,
 * recorded automatically for any node publishing `core:shape/decisions@1`.
 *
 * `rankings` — one row per ranking node per run (the run's FK cascades it).
 * `ranking_decisions` — one narrow row per candidate with a subject; a
 *   candidate with none (a message band) is counted on its ranking only.
 * `ranking_subject_stats` — the rollup readers use, per (session, subject),
 *   upserted in the same write; kept when old rankings are pruned.
 *
 * Narrow on purpose: integer and short-text columns, `detail` bounded to
 * 2 KiB, and indexes only for the three reads (latest per subject, a
 * ranking's decisions, a session's rankings).
 */
export const rankings = pgTable(
	"rankings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		runId: integer("run_id")
			.notNull()
			.references(() => pipelineRuns.id, { onDelete: "cascade" }),
		nodeKey: text("node_key").notNull(),
		/** The ranker's definition id, `<id>@<version>`. */
		definitionId: text("definition_id").notNull(),
		/**
		 * A deleted session's rankings go with it. The run's own FK does not
		 * reach them: `pipeline_runs.session_id` is set null on delete, which
		 * would leave these rows under a session no reader or prune can name.
		 */
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		/** Whose turn it was, as a participant reference, when the run says. */
		speakerRef: text("speaker_ref"),
		/** The user whose action triggered the run. */
		userId: integer("user_id"),
		candidatesJudged: integer("candidates_judged").notNull().default(0),
		/** How many were stored as decisions (the rest had no subject or were over the cap). */
		decisionsStored: integer("decisions_stored").notNull().default(0),
		budgetTotal: integer("budget_total"),
		/** Small run-level facts a ranker states (the relationship lens's ceiling, a truncation note). */
		detail: jsonb("detail").$type<Record<string, unknown> | null>(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("rankings_session_idx").on(t.sessionId, t.id),
		index("rankings_run_idx").on(t.runId)
	]
)

export const rankingDecisions = pgTable(
	"ranking_decisions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		rankingId: integer("ranking_id")
			.notNull()
			.references(() => rankings.id, { onDelete: "cascade" }),
		/** `lore-entry`, or a package's `<slug>:<kind>`. */
		subjectKind: text("subject_kind").notNull(),
		subjectId: text("subject_id").notNull(),
		included: boolean("included").notNull(),
		/** A short code: core's closed set or `<slug>:<code>`. */
		reason: text("reason").notNull(),
		score: real("score"),
		rank: integer("rank"),
		tokens: integer("tokens"),
		why: text("why"),
		detail: jsonb("detail").$type<Record<string, unknown> | null>()
	},
	(t) => [
		index("ranking_decisions_ranking_idx").on(t.rankingId),
		index("ranking_decisions_subject_idx").on(
			t.subjectKind,
			t.subjectId,
			t.rankingId
		)
	]
)

export const rankingSubjectStats = pgTable(
	"ranking_subject_stats",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		subjectKind: text("subject_kind").notNull(),
		subjectId: text("subject_id").notNull(),
		timesJudged: integer("times_judged").notNull().default(0),
		timesIncluded: integer("times_included").notNull().default(0),
		/** The newest ranking that judged it — may have been pruned since. */
		lastRankingId: integer("last_ranking_id"),
		lastJudgedAt: timestamp("last_judged_at"),
		lastIncludedAt: timestamp("last_included_at"),
		/**
		 * The run that last let it in, and what it cost there — kept here
		 * because the round prune (R68) drops that run's ranking long before
		 * the run itself. No FK: evidence, like the rest of the rollup.
		 */
		lastIncludedRunId: integer("last_included_run_id"),
		lastIncludedTokens: integer("last_included_tokens"),
		/** The latest decision's facts, kept here so a reader needs no join. */
		lastIncluded: boolean("last_included"),
		lastReason: text("last_reason"),
		lastRank: integer("last_rank"),
		lastScore: real("last_score")
	},
	(t) => [
		uniqueIndex("ranking_subject_stats_unique").on(
			t.sessionId,
			t.subjectKind,
			t.subjectId
		)
	]
)

export const pipelineRunArtifacts = pgTable(
	"pipeline_run_artifacts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		runId: integer("run_id")
			.notNull()
			.references(() => pipelineRuns.id, { onDelete: "cascade" }),
		/** Order within the run — the sequence the effects actually happened in. */
		seq: integer("seq").notNull(),
		/** `message` | `file` | `variant` | `lore_entry`. */
		kind: text("kind").notNull(),
		/** The row's id in its own table. See the note above: no FK, on purpose. */
		entityId: integer("entity_id").notNull(),
		/** `created` | `updated` | `attached`. */
		action: text("action").notNull(),
		/** Which node produced it, when the producer was a node. */
		nodeKey: text("node_key"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("pipeline_run_artifacts_run_idx").on(t.runId, t.seq),
		// "Which runs produced this row" — `runsForArtifact`, and the join
		// behind `runForMessage` and `pipelines:messageExplain`.
		index("pipeline_run_artifacts_entity_idx").on(t.kind, t.entityId),
		unique("pipeline_run_artifacts_unique").on(
			t.runId,
			t.kind,
			t.entityId,
			t.action
		)
	]
)

/**
 * Installed plugins / extensions. Built and persisted on this branch behind the
 * `SP_PLUGINS_ENABLED` gate so a proper SDK preview can ship in 0.6.0 with an
 * almost-frozen shape; the whole surface is on unless that flag turns it off.
 *
 * A plugin's executable code is *only* its reviewed, `bundleHash`-pinned bundle
 * — never a file it writes at runtime. `backends` is the set the conformance
 * harness certified (it must run identically on each); `backend` is the active
 * one, the security/speed dial (quickjs = strong/slow default, ses = fast
 * fallback). `manifest` is the compiled declaration: hooks, components,
 * pipelines, and the fine-grained permissions the plugin requests.
 */
export const plugins = pgTable(
	"plugins",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Stable manifest id (namespace/name) — the address everything uses. */
		pluginId: text("plugin_id").notNull().unique(),
		name: text("name").notNull(),
		version: text("version").notNull().default("0.0.0"),
		/** The compiled, self-contained bundle (deps baked in). */
		bundleSource: text("bundle_source").notNull(),
		/** SHA-256 of the bundle bytes; permission grants bind to this exact value. */
		bundleHash: text("bundle_hash").notNull(),
		/** Backends the conformance harness certified: ['quickjs'] | ['quickjs','ses'] | ['ses']. */
		backends: json("backends")
			.notNull()
			.default(["quickjs"])
			.$type<("quickjs" | "ses")[]>(),
		/** The active backend — the dial. Must be one of `backends`. */
		backend: text("backend").notNull().default("quickjs"), // quickjs | ses
		/** Sequential-only: manifest-declared, or admin-forced. Concurrent otherwise. */
		sequential: boolean("sequential").notNull().default(false),
		enabled: boolean("enabled").notNull().default(false),
		/**
		 * 🚧 (M2b) The admin who last switched the plugin on — install-time work
		 * runs as them (`auth/actingPerson.ts`). Null: never switched on, or they
		 * are gone.
		 */
		enabledBy: integer("enabled_by").references(() => users.id, {
			onDelete: "set null"
		}),
		/** The compiled manifest — hooks, components, pipelines, declared permissions. */
		manifest: json("manifest")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		/**
		 * Permission keys an admin has denied at the plugin level. The effective
		 * grant is (manifest-declared − this); every permission the sandbox hands
		 * out derives from the effective set, never the raw manifest.
		 */
		adminDenied: json("admin_denied")
			.notNull()
			.default([])
			.$type<string[]>(),
		/**
		 * Swap contributions an admin has switched off (PLAN-turn-order R29),
		 * as `<spec>#<node>#<definition>`. The manifest declares what the plugin
		 * offers; this is the admin's decision about it, never overwritten by a
		 * reinstall — the `admin_denied` posture, one axis over.
		 */
		disabledSwaps: json("disabled_swaps")
			.notNull()
			.default([])
			.$type<string[]>(),
		/**
		 * An admin's per-plugin storage-quota override, in bytes (null = none). A
		 * deliberate, trusted admin act that supersedes the manifest-declared quota,
		 * so it may exceed the 256 MB author ceiling — clamped at grant-derivation to
		 * a sane admin band [1 KB … 2 GB]. Denying the `storage` permission still wins:
		 * an override can raise/lower a *granted* quota, never revive a denied one.
		 */
		storageQuotaOverride: bigint("storage_quota_override", {
			mode: "number"
		}),
		/**
		 * Stored values for the manifest-declared settings schema (12 §6,
		 * 13 §6). Values only — the schema lives in the manifest. A `secret`
		 * field's value is stored as `{$secret: true, value}` with `value`
		 * AES-256-GCM ciphertext under the app secret (settingsHost.ts):
		 * typed, so core mechanically masks it to the client, excludes it
		 * from export, and decrypts it only into the declaring plugin's own
		 * hook invocations. Fields the current schema does not declare are
		 * kept, never deleted — the SDK's `reconcile` reports them as
		 * orphaned diagnostics (an update must stay reversible).
		 */
		settings: json("settings")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * The version a reinstall replaced, held until the new bundle's
		 * `update` lifecycle callback has been fired (null = nothing pending).
		 * A changed bundle arrives disabled, so the callback cannot fire at
		 * install: it fires on the new bundle's first run — its first enable,
		 * or the boot after one — and this column is what carries the old
		 * version across. Two reinstalls before that run keep the OLDEST
		 * version, so the callback is told what it is actually upgrading from.
		 */
		updateFromVersion: text("update_from_version"),
		/**
		 * 🚧 (M2c) What core keeps about the things the plugin PROVIDES
		 * (`provides`): `dismissed` — the provided lorebooks an administrator
		 * deleted by hand, by slug (`{ at, by, version }`), which the sync never
		 * brings back (`plugins/providedMarks.ts` `PluginProvidedState`). Goes
		 * with the row at uninstall, so reinstalling provides them anew.
		 */
		provided: jsonb("provided").notNull().default({}).$type<{
			dismissed?: Record<
				string,
				{ at: string; by: number | null; version: string }
			>
		}>(),
		installedAt: timestamp("installed_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		check("plugins_backend_check", sql`${t.backend} IN ('quickjs', 'ses')`)
	]
)

/**
 * The hook-execution log — every invocation, for the admin observability view.
 *
 * Identity is **denormalized** (name + hash as text, no FK to `plugins`) so a
 * row stays meaningful after the plugin is uninstalled or upgraded: this is a
 * historical record, not a live reference. Pipeline logs *reference* this table
 * via `runId` (the SDK run id, matching `pipeline_runs.run_id`) rather than
 * re-storing hook timing/identity — a soft link on purpose, so pruning a run
 * never deletes the hook history.
 */
/**
 * A plugin's client-side files (20 §12) — the documents and assets its frame
 * surfaces load. Stored at install beside the server bundle, served by the
 * `/plugin-ui/<pluginId>/<path>` route under a CSP composed from the plugin's
 * grants, and mounted only ever inside `sandbox="allow-scripts"` frames:
 * opaque origin, no cookies, no DOM reach — isolation by attribute, not
 * infrastructure. Content is base64 so one column carries text and binaries
 * alike; `hash` is per-file for immutable caching.
 */
export const pluginFiles = pgTable(
	"plugin_files",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		pluginId: text("plugin_id").notNull(),
		/** Relative, slash-separated, no traversal — validated at install. */
		path: text("path").notNull(),
		mime: text("mime").notNull(),
		/** Base64 of the file bytes; 🚧 NULL when the file is stored on disk (`stored_at = 'disk'`, M0 SHAPES L2). */
		content: text("content"),
		/** The sha256 of the file bytes, hex — the immutable-cache key. */
		hash: text("hash").notNull(),
		bytes: integer("bytes").notNull(),
		/** 🚧 Where the bytes live (M0, SHAPES L2): `db` (in `content`) or `disk` (at `disk_path`). */
		storedAt: text("stored_at").notNull().default("db"),
		/** 🚧 `<dataDir>/plugins/<id>/<version>/<path>` when `stored_at = 'disk'`; NULL when `db`. */
		diskPath: text("disk_path"),
		/** 🚧 `ui` (a frame surface's document or asset under `ui/`) or `asset` (the package's `assets` dir). */
		kind: text("kind").notNull().default("ui")
	},
	(t) => [uniqueIndex("plugin_files_plugin_path_idx").on(t.pluginId, t.path)]
)

/**
 * One person's own values for a plugin's **user-scoped** settings — the
 * fields its manifest declares with `scope: 'user'` (SDK `FieldDecl.scope`).
 *
 * `plugins.settings` holds the instance's values, which an administrator
 * writes; this holds what each person chose for themselves. A hook acting for
 * a user reads that user's value, then the instance's, then the declared
 * default (`settingsHost.ts`). Only user-scoped fields are ever written here:
 * the write path refuses the rest, so an instance field cannot be overridden
 * per person by writing it into this table.
 *
 * Values only, in the same stored form as `plugins.settings` (a secret is the
 * encrypted `{$secret, value}` envelope). Both FKs cascade: uninstalling the
 * plugin or deleting the account removes the row with nothing to remember.
 */
export const pluginUserSettings = pgTable(
	"plugin_user_settings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		pluginId: text("plugin_id")
			.notNull()
			.references(() => plugins.pluginId, {
				onDelete: "cascade",
				onUpdate: "cascade"
			}),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		settings: json("settings")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("plugin_user_settings_plugin_user_unique").on(
			t.pluginId,
			t.userId
		)
	]
)

/**
 * 🚧 (M2b) The **user annex**: one person's own JSON documents, namespaced by
 * owner (a plugin id, or `core`) — rows, not a jsonb column, because per-key
 * compare-and-set on `version` is the point (a stale write is refused with the
 * fresh document). The person is always resolved by core, never named by a
 * plugin. The FK cascades a hard delete, but accounts are soft-deleted
 * (`users.is_deleted`): the user-deletion handler removes them explicitly
 * (`removeUserAnnexesOfUser`). Part of the whole-database backup.
 */
export const userAnnexes = pgTable(
	"user_annexes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** A plugin id, or `core`. */
		owner: text("owner").notNull(),
		key: text("key").notNull(),
		doc: jsonb("doc").notNull().$type<unknown>(),
		/** Bumped on every write; 1 on insert. The compare-and-set token. */
		version: integer("version").notNull().default(1),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		unique("user_annexes_user_owner_key_unique").on(
			t.userId,
			t.owner,
			t.key
		),
		index("user_annexes_user_owner_idx").on(t.userId, t.owner)
	]
)

export const pluginHookInvocations = pgTable(
	"plugin_hook_invocations",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		pluginId: text("plugin_id").notNull(),
		pluginName: text("plugin_name").notNull(),
		bundleHash: text("bundle_hash").notNull(),
		hookName: text("hook_name").notNull(),
		backend: text("backend").notNull(), // quickjs | ses
		mode: text("mode").notNull(), // concurrent | sequential | lifecycle
		/** Who triggered it (user id as text) — feeds the account-visibility view. */
		triggeredBy: text("triggered_by"),
		/** Soft link to the pipeline run that fired this hook, if any. */
		runId: text("run_id"),
		queuedAt: timestamp("queued_at").notNull(),
		startedAt: timestamp("started_at").notNull(),
		finishedAt: timestamp("finished_at").notNull(),
		durationMs: integer("duration_ms").notNull(),
		ok: boolean("ok").notNull(),
		outcome: text("outcome").notNull(), // ok | error | timeout | killed | load | missing
		reason: text("reason")
	},
	(t) => [
		index("plugin_hook_invocations_plugin_idx").on(
			t.pluginId,
			t.finishedAt
		),
		index("plugin_hook_invocations_run_idx").on(t.runId),
		// The unfiltered admin list and the retention prune both order or
		// cut by `finished_at` alone (★P5, ★P8, 2026-11-13).
		index("plugin_hook_invocations_finished_idx").on(t.finishedAt)
	]
)

/**
 * The **node definition registry** (_was_ `pipeline_type_registry`; *node type*
 * retired 2026-09-14, NOMENCLATURE §5 — the table and its `type_id` column
 * moved in the one-shot rename of 2026-09-16, plans/30 §U3). One row per
 * `definition_id@version`, carrying the declaration the slug resolves to now;
 * entry types and script kinds ride the same rows (`kind: 'entry' | 'script'`).
 */
export const pipelineDefinitionRegistry = pgTable(
	"pipeline_definition_registry",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		definitionId: text("definition_id").notNull(),
		version: integer("version").notNull().default(1),
		kind: text("kind").notNull(),
		/**
		 * **Superseded by rename.** The slug this row was known by before the
		 * one-shot rename moved it (`core:inlet/user-message` →
		 * `core:inlet/user-message`), and when. A receipt pins the old id
		 * string beside its hash; a reader resolving that string finds the row
		 * through this column, and the inspector can say *renamed 2026-09-16*
		 * rather than *changed*. NULL on every row the rename did not touch.
		 */
		renamedFrom: text("renamed_from"),
		renamedAt: timestamp("renamed_at"),
		ownerPluginId: integer("owner_plugin_id"),
		/**
		 * `live` — bound, offered. `provisional` — declared, not bound (plans/29
		 * R-2): a plan owns the handler, no listing offers it, the executor
		 * refuses it. `removed` — the code does not publish the slug now; the
		 * row is kept for the specs still pinning it. `deprecated` — an
		 * administrator's word, never written by the sync. The boot sync
		 * writes the first three from the declarations it holds.
		 */
		status: text("status").notNull().default("live"), // live | provisional | deprecated | removed
		/**
		 * When the reverse-diff first found the slug unpublished — set with
		 * `status: 'removed'`, cleared when the slug is published again. The
		 * same shape `renamed_at` has one column up and `withdrawn_at` has on a
		 * plugin preset: a status transition carries its date.
		 */
		removedAt: timestamp("removed_at"),
		transport: text("transport").notNull().default("node"), // node | process
		ports: json("ports").notNull().default({}).$type<Record<string, any>>(),
		slots: json("slots").notNull().default({}).$type<Record<string, any>>(),
		configSchema: json("config_schema").$type<Record<string, any> | null>(),
		effects: text("effects"),
		/**
		 * Whether a failure here is absorbed as an empty result — and so
		 * whether the node may be switched off at all.
		 *
		 * It was in the content hash from the start but stored nowhere, which
		 * meant the panel could not read it: the only other source is the
		 * in-process descriptor, which does not exist for a `transport:
		 * 'process'` plugin type and is the exact thing F6 forbids reaching
		 * for. A property the hash protects but no reader can see is a
		 * declaration that only the executor honours.
		 */
		optional: boolean("optional").notNull().default(false),
		/**
		 * Script types only: how a chain of this operation treats what its
		 * links return — `transform` folds into the flowing variable bag,
		 * `verdict` is consumed by the hook and reduced (18 §5).
		 *
		 * NULL on every node definition, which is not a default standing in for a
		 * value: a node definition has no chain semantics to have. Stored rather than
		 * read off the descriptor for the reason `slots` is — the panel renders
		 * from rows and never loads the plugin that owns a type (F6), and a
		 * `transport: 'process'` script type has no descriptor in this process
		 * at all.
		 */
		semantics: text("semantics"),
		/**
		 * Interior script points (18 §4e), for node definitions that declare them.
		 * Stored for the reason `slots` is — the panel offers one chain option
		 * per point and renders from rows, never from an in-process descriptor
		 * (F6). Keys are hashed contract; labels refresh like slot text.
		 */
		scriptPoints: json("script_points").$type<Array<
			Record<string, unknown>
		> | null>(),
		/**
		 * The session-shape contract (19 §1) — present only on mode-bearing input
		 * types. Stored for the reason `slots` is: the mode picker and session
		 * settings render from rows (F6). Hashed contract; display stripped.
		 */
		sessionShape: json("session_shape").$type<Record<
			string,
			unknown
		> | null>(),
		/**
		 * The entry-row contract — present only on `kind: 'entry'` types.
		 *
		 * Its own column for the reason `session_shape` has one: it is a
		 * different kind of type's contract, read from rows by things that never
		 * load the declaring code (F6), and hashed. The half of it that is a
		 * declared *schema* lives in `config_schema` instead — the column that
		 * already exists for exactly that, and the one the constraint and index
		 * projection reads generically rather than reaching into a blob for.
		 */
		entryShape: json("entry_shape").$type<Record<string, unknown> | null>(),
		causesEvent: text("causes_event"),
		/**
		 * The in-port whose literal names the event a write causes, when that
		 * is per node (`record-event`, E1). Hashed with the contract, so stored:
		 * a row read back must reproduce its own hash.
		 */
		causesEventFrom: text("causes_event_from"),
		/**
		 * Inlet only: the event payload shapes it reads (R33) — which events one
		 * `events` lock may list. Part of the contract hash since the modder
		 * pass, so it is stored: `registrySync` rebuilds a definition from its
		 * row to hash it.
		 */
		payloads: json("payloads").$type<string[] | null>(),
		isPublic: boolean("is_public").notNull().default(false),
		/**
		 * The contract flags and declarations beside `optional` (plans/31 V6):
		 * every field of the declaration the content hash digests has a
		 * column, so a row read back hashes to the `content_hash` it was
		 * written under. A flag never declared reads back `false`, which the
		 * material treats as absent. `connection_kind` is `Descriptor.shape`
		 * — the connection kind a provider's produced shape names.
		 */
		declaresRandomness: boolean("declares_randomness")
			.notNull()
			.default(false),
		earlyExit: boolean("early_exit").notNull().default(false),
		liveRow: boolean("live_row").notNull().default(false),
		/** `Descriptor.review` — the fields a reviewer's decision may carry. NULL when the definition declares none. */
		review: json("review").$type<{ fields: string[] } | null>(),
		/** `Descriptor.media` — which media kinds the node takes in and gives out. */
		media: json("media").$type<Record<string, unknown> | null>(),
		timeoutMsDefault: integer("timeout_ms_default"),
		timeoutKind: text("timeout_kind").default("wall"), // wall | idle
		connectionKind: text("connection_kind"),
		usageExtractor: text("usage_extractor"),
		/**
		 * The declaration's **policy** half (plans/31 V6): `provisional`,
		 * `reviewDefault`, `timeoutMs`, `timeoutKind`, `toggleable` — what is
		 * offered or shown, as opposed to what a pinned spec runs against.
		 * Outside the content hash, so a sync refreshes it in place and a
		 * flipped flag reaches every install without a pointer move. `status`
		 * derives its `provisional` from here. NULL on a script kind's row.
		 */
		policy: jsonb("policy").$type<Record<string, unknown> | null>(),
		i18n: json("i18n").$type<Record<string, any> | null>(),
		/** Which release seeded the row — what a drift diagnostic reports against. */
		release: text("release"),
		/**
		 * **The slug's current pointer** (ruling 2026-09-10, content-addressed
		 * definitions).
		 *
		 * One row per `definition_id@version`, and the hash on it names which
		 * declaration that slug resolves to *now*. Every declaration the slug
		 * has ever resolved to is kept in `pipeline_definition_declarations`,
		 * keyed by this hash, so moving the pointer loses nothing.
		 *
		 * Nullable only because it has always been: a row written before the
		 * column existed carries NULL, and the next boot heals it. Nothing may
		 * treat NULL as "no declaration" — it means "this install has not
		 * re-synced yet".
		 */
		contentHash: text("content_hash")
	},
	(t) => [
		uniqueIndex("pipeline_definition_registry_definition_version_idx").on(
			t.definitionId,
			t.version
		)
	]
)

/**
 * Every declaration a definition slug has ever resolved to, keyed by content hash
 * (_was_ `pipeline_type_declarations`, renamed 2026-09-16).
 *
 * ## The rule
 *
 * A slug is an **indirection** (ruling 2026-09-10): `pipeline_definition_registry`
 * holds one row per slug carrying the declaration it currently resolves to, and
 * this table holds the declaration itself under its hash. Publishing a changed
 * declaration inserts a row here if the hash is unseen and moves the pointer.
 * Nothing is rewritten and nothing is deleted, so a receipt, a notice or an
 * audit that names a hash still resolves it after the slug has moved on.
 *
 * That retention is what lets an edited declaration publish at all: without a
 * home for the declaration a slug moves off, the only safe answers are refusing
 * the boot or a migration per edit. See `docs/pipelines.md`, *Specs and node definitions
 * are content-addressed*.
 *
 * ## Why `material` rather than a copy of the registry's columns
 *
 * `material` is the exact object `definitionContentHash` digests — not a projection
 * of it, and not the columns spread out a second time. Two consequences, both
 * wanted: the table is self-verifying (re-hash `material`, you must get
 * `content_hash`), and a declaration shape that grows a field does not grow this
 * table by a column. The registry row stays the shape readers query; this stays
 * the shape the hash was taken over.
 */
export const pipelineDefinitionDeclarations = pgTable(
	"pipeline_definition_declarations",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * The slug this declaration was published under — an attribute, not the
		 * key. The rename rewrote it to the new spelling on every row (the
		 * registry row's `renamed_from` keeps the old one); `material` is NOT
		 * rewritten, so re-hashing it still yields `content_hash`.
		 */
		definitionId: text("definition_id").notNull(),
		version: integer("version").notNull().default(1),
		kind: text("kind").notNull(),
		/** The digest of `material`. The key, and what a receipt would pin. */
		contentHash: text("content_hash").notNull(),
		/** Exactly what was hashed — see the table note. */
		material: json("material").notNull().$type<Record<string, any>>(),
		/**
		 * The declaration as the registry projects it, so a reader can render a
		 * superseded declaration's form without the running build declaring it.
		 * Display text included: it is what the author wrote at the time.
		 */
		entry: json("entry").notNull().$type<Record<string, any>>(),
		/** Which release first published this hash. */
		release: text("release"),
		/**
		 * Whether the material was recorded at publish or reconstructed.
		 *
		 * `declared` — written by a boot that held the declaration.
		 * `adopted` — reconstructed at boot from a `pipeline_definition_registry` row
		 * that predates this table, whose stored columns *are* the declaration
		 * material (the registry round trip is lossless, and
		 * `registrySync.int.test.ts` pins that). An adopted row's hash is the
		 * one the registry row already carried, not one recomputed here.
		 */
		source: text("source").notNull().default("declared"),
		firstSeenAt: timestamp("first_seen_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("pipeline_definition_declarations_hash_idx").on(
			t.definitionId,
			t.version,
			t.contentHash
		),
		index("pipeline_definition_declarations_slug_idx").on(
			t.definitionId,
			t.version
		)
	]
)

/**
 * Core-defined events — a projection of the SDK's `CORE_EVENTS`, the one event
 * registry (R-4, 2026-09-16): the genre's session events and the data events
 * core's outlets cause, by id. Plugins cannot define events in 0.6 (F8, 13 §7g),
 * and the column is reserved rather than absent so reopening that is a
 * permission rather than a migration.
 *
 * `pipeline_event_subscriptions` stood beside this until 2026-09-16 and was
 * dropped: nothing read it at dispatch, and the inlet lock
 * (`pipeline_spec_versions.input_event`) is the only subscription there is.
 */
export const pipelineEventRegistry = pgTable("pipeline_event_registry", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	slug: text("slug").notNull().unique(),
	version: integer("version").notNull().default(1),
	/**
	 * DATA events describe a change and carry write-target mappings, so they
	 * participate in the cycle check. ACTION events (`session-created`,
	 * `message-respond`, `schedule-tick`) have no write targets and drop out of
	 * it by construction, rather than needing an exception (13 §7g).
	 */
	family: text("family").notNull().default("data"), // data | action
	payloadShape: json("payload_shape").$type<Record<string, any> | null>(),
	ownerPluginId: integer("owner_plugin_id"),
	/** What makes consent enforceable without hand-classifying each event (11 §4). */
	affectsUser: boolean("affects_user").notNull().default(false),
	descriptionI18n: json("description_i18n").$type<Record<
		string,
		any
	> | null>()
})

export const pipelineSpecsRelations = relations(pipelineSpecs, ({ many }) => ({
	versions: many(pipelineSpecVersions)
}))

export const pipelineSpecVersionsRelations = relations(
	pipelineSpecVersions,
	({ one, many }) => ({
		spec: one(pipelineSpecs, {
			fields: [pipelineSpecVersions.specId],
			references: [pipelineSpecs.id]
		}),
		nodes: many(pipelineNodes),
		edges: many(pipelineEdges),
		clauses: many(pipelineClauses),
		includes: many(pipelineIncludes),
		presets: many(pipelinePresets)
	})
)

export const pipelineNodesRelations = relations(pipelineNodes, ({ one }) => ({
	specVersion: one(pipelineSpecVersions, {
		fields: [pipelineNodes.specVersionId],
		references: [pipelineSpecVersions.id]
	})
}))

export const pipelineEdgesRelations = relations(pipelineEdges, ({ one }) => ({
	specVersion: one(pipelineSpecVersions, {
		fields: [pipelineEdges.specVersionId],
		references: [pipelineSpecVersions.id]
	}),
	fromNode: one(pipelineNodes, {
		fields: [pipelineEdges.fromNodeId],
		references: [pipelineNodes.id],
		relationName: "edgeFrom"
	}),
	toNode: one(pipelineNodes, {
		fields: [pipelineEdges.toNodeId],
		references: [pipelineNodes.id],
		relationName: "edgeTo"
	})
}))

export const pipelinePresetsRelations = relations(
	pipelinePresets,
	({ one, many }) => ({
		specVersion: one(pipelineSpecVersions, {
			fields: [pipelinePresets.specVersionId],
			references: [pipelineSpecVersions.id]
		}),
		values: many(pipelinePresetValues)
	})
)

export const pipelinePresetValuesRelations = relations(
	pipelinePresetValues,
	({ one }) => ({
		preset: one(pipelinePresets, {
			fields: [pipelinePresetValues.presetId],
			references: [pipelinePresets.id]
		})
	})
)

/**
 * A person's **session layout** for one session (NOMENCLATURE §9), one row per
 * (user, session). Availability is declaration (the genre's widgets + every
 * enabled plugin's `widgets`), recomputed and never stored; only the arrangement and
 * activation live here.
 *
 * The row is the WHOLE layout (the copy model, brief 3 of
 * `PLAN-layout-one-format-2026-09-28`): a first open copies a starting point
 * in (`copyLayoutIntoSession`), and nothing is layered over it at read time.
 * `layout` holds the ONE live format, stored verbatim. The retired layout
 * document (LayoutDoc v2) and its `document` column were dropped in brief 2.
 */
export const sessionPanelLayouts = pgTable(
	"session_panel_layouts",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/**
		 * The session layout, whole: its arrangement (`panels`, the SDK's
		 * `PanelLayoutV1`; ⏳ the old `zoneLayout?` / `widgetGrid?` /
		 * `arrangedGrid?` slots ride along inert until the 0.7 squash) plus
		 * this session's `active` and `tierSizeOverrides`. Never
		 * `widgetSettings` or `widgetStyles`: those live in `widget_settings`
		 * rows and `layout_settings`. Stored verbatim.
		 */
		layout: json("layout")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * **Started from** (NOMENCLATURE §9): which session layout preset this
		 * session's layout was last copied from. Provenance, never a base — read
		 * only to label, to offer "Start again from", and to notice the source
		 * changed since the copy. NULL after "Start from scratch", or once that
		 * row is deleted (`SET NULL`). The SQL column keeps its old name.
		 * Written only by a copy and by Save as new layout.
		 */
		startedFromLayoutPresetId: integer("layout_preset_id").references(
			() => sessionLayoutPresets.id,
			{ onDelete: "set null" }
		),
		/**
		 * When `layout` was last copied in from a source (see
		 * `startedFromLayoutPresetId`). Every write under the copy model stamps
		 * it; NULL is only a row written before the copy model, which the
		 * ⏳ boot pass (`db/sessionLayoutPanels.ts`) makes whole.
		 */
		layoutCopiedAt: timestamp("layout_copied_at"),
		/**
		 * This person's own per-session layout settings, stored verbatim:
		 * `widgetStyles` style pins (`{ [widget instance id]: { id, slug } }`).
		 */
		layoutSettings: json("layout_settings")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		uniqueIndex("session_panel_layouts_user_session_idx").on(
			t.userId,
			t.sessionId
		)
	]
)

/**
 * **Session layout presets** (NOMENCLATURE §9): named, copyable **session
 * layouts**, each scoped to one genre and owned by core, a plugin or a person.
 * A session never references one to draw; its own `session_panel_layouts` row
 * says which one it **started from**.
 *
 * ## `origin` is the ownership fact, and every other column follows it
 *
 *   core   → the reconciler's row: `seed_key` set, no plugin, no author.
 *   plugin → a manifest's row: `seed_key` and `plugin_id` set, no author.
 *            Disabling or uninstalling marks `withdrawn_at` rather than
 *            deleting, because a session names its preset (the
 *            `syncPluginPresets` convention).
 *   pub    → an in-app genre's row (`sessionGenres:create`, plan P4 §6.1):
 *            the genre default layout copied from the source genre's, for a
 *            genre whose owner is neither core nor a plugin. `seed_key` set,
 *            no plugin, no author; neither reconciler touches it.
 *   user   → a person's row: no `seed_key`, an author.
 *
 * The triple is a CHECK constraint, not a convention: `seed_key` is how both
 * reconcilers match, and a row that lied about its origin would be either
 * unreachable by its owner or writable by somebody else's sync.
 */
export const sessionLayoutPresets = pgTable(
	"session_layout_presets",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Seeded rows match on this (seed rule); NULL for user presets. */
		seedKey: text("seed_key").unique(),
		/** The parent session type — a genre id (e.g. `core:genre/chat`). */
		genreId: text("genre_id").notNull(),
		/** `core` · `plugin` · `pub` · `user` — who brought this row (see the header). */
		origin: text("origin").notNull().default("user"),
		/** The manifest id (`plugins.plugin_id`); set iff `origin = 'plugin'`. */
		pluginId: text("plugin_id"),
		/** Plugin rows only: disabled/uninstalled, never deleted. */
		withdrawnAt: timestamp("withdrawn_at"),
		/** NULL = shipped (core/plugin); set = the person who authored it. */
		authorUserId: integer("author_user_id").references(() => users.id, {
			onDelete: "cascade"
		}),
		/**
		 * The stable key within its owner: `default`, `cinematic`. A person's
		 * row gets one from the name. `default` is reserved to the genre's
		 * owner — core for core genres, the declaring plugin for its own.
		 */
		slug: text("slug").notNull().default(""),
		name: text("name").notNull(),
		description: text("description"),
		/** `shared` · `private`. Core and plugin rows are always shared. */
		visibility: text("visibility").notNull().default("private"),
		/**
		 * The session layout, stored verbatim: the arrangement (`panels`; ⏳ the
		 * old `zoneLayout?` / `widgetGrid?` / `arrangedGrid?` ride along inert
		 * until the 0.7 squash) plus the `widgetSettings` and
		 * `widgetStyles` slots, keyed by widget instance id — one blob, so
		 * share, clone and re-capture move all of it together. `{}` means "no
		 * overrides". The v2 `document`, `widget_settings` and `widget_styles`
		 * columns were dropped in brief 2 of `PLAN-layout-one-format-2026-09-28`.
		 */
		layout: json("layout")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * When `layout` last changed. Moves only with the layout's content —
		 * never with `updated_at`, which every boot re-force, rename and share
		 * bumps — so a session can tell its source was **Updated** since the
		 * copy (`session_panel_layouts.layout_copied_at`).
		 */
		layoutUpdatedAt: timestamp("layout_updated_at").notNull().defaultNow(),
		/** Provenance: the app/plugin version that last seeded a shipped row. */
		seededByVersion: text("seeded_by_version"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("session_layout_presets_genre_idx").on(t.genreId),
		index("session_layout_presets_author_idx").on(t.authorUserId),
		index("session_layout_presets_plugin_idx").on(t.pluginId),
		/**
		 * One slug per owner per genre. `coalesce(plugin_id, '')` so core's
		 * rows (no plugin) share one namespace and each plugin gets its own —
		 * which is what lets a plugin ship `cinematic` for a genre core also
		 * ships `cinematic` for.
		 */
		uniqueIndex("session_layout_presets_shipped_slug_idx")
			.on(t.genreId, t.origin, sql`coalesce(${t.pluginId}, '')`, t.slug)
			.where(sql`${t.origin} <> 'user'`),
		uniqueIndex("session_layout_presets_author_slug_idx")
			.on(t.authorUserId, t.genreId, t.slug)
			.where(sql`${t.origin} = 'user'`),
		check(
			"session_layout_presets_origin_check",
			sql`${t.origin} IN ('core', 'plugin', 'user', 'pub')`
		),
		check(
			"session_layout_presets_visibility_check",
			sql`${t.visibility} IN ('shared', 'private')`
		),
		check(
			"session_layout_presets_origin_triple_check",
			sql`(${t.origin} = 'core' AND ${t.seedKey} IS NOT NULL AND ${t.pluginId} IS NULL AND ${t.authorUserId} IS NULL)
				OR (${t.origin} = 'plugin' AND ${t.seedKey} IS NOT NULL AND ${t.pluginId} IS NOT NULL AND ${t.authorUserId} IS NULL)
				OR (${t.origin} = 'user' AND ${t.seedKey} IS NULL AND ${t.pluginId} IS NULL AND ${t.authorUserId} IS NOT NULL)
				OR (${t.origin} = 'pub' AND ${t.seedKey} IS NOT NULL AND ${t.pluginId} IS NULL AND ${t.authorUserId} IS NULL)`
		)
	]
)

/**
 * A person's **new-session layout** per genre (NOMENCLATURE §9): "use this one
 * for my new Adventure sessions". One row per (user, genre); absent means new
 * sessions start from the **genre default layout**. The table keeps its name,
 * translated at the seam (R5).
 *
 * `layout_preset_id` is `ON DELETE SET NULL` rather than cascade: deleting a
 * preset somebody chose falls them through to the genre default layout. A row
 * whose preset is null answers nothing and is harmless; the next set rewrites
 * it.
 */
export const userLayoutDefaults = pgTable(
	"user_layout_defaults",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** The genre this default is for (e.g. `core:genre/story`). */
		genreId: text("genre_id").notNull(),
		layoutPresetId: integer("layout_preset_id").references(
			() => sessionLayoutPresets.id,
			{ onDelete: "set null" }
		),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		uniqueIndex("user_layout_defaults_user_genre_idx").on(
			t.userId,
			t.genreId
		)
	]
)

/**
 * Widget styles (PLAN 25, ruled 2026-08-30) — the skins a session widget wears.
 * One table for both the presets a widget ships (`source: "system"`) and the
 * styles users create (`source: "user"`), told apart by `source`/`ownerUserId`.
 *
 * `slug` is the stable reference target a saved layout pins with its id+slug
 * `WidgetStyleRef`. For system rows it is the reseed-stable `systemStyleSlug`
 * (`<widgetId>:<presetSlug>`); the seed reconciler upserts and prunes system
 * rows by matching on it, NEVER on a numeric id (the codified seed rule) — and
 * every write it makes is scoped `source = 'system'`, so a user row can never be
 * overwritten or pruned by a reseed even if it shared a slug.
 *
 * Visibility governs who may SEE/USE a row (management is owner + admin):
 *   system  → everyone; managed only by the reconciler.
 *   private → the owner only.
 *   shared  → everyone on the instance; managed by owner + admin.
 */
export const widgetStyles = pgTable(
	"widget_styles",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Stable, reseed-safe reference target for a layout's style pin. */
		slug: text("slug").notNull().unique(),
		/** The widget this styles (WidgetDecl/PanelDecl id). */
		widgetSlug: text("widget_slug").notNull(),
		/** 'system' = shipped+seeded (reconciler-managed); 'user' = hand-made. */
		source: text("source").notNull().default("user"),
		/** null for system rows; the creator for user rows. */
		ownerUserId: integer("owner_user_id").references(() => users.id, {
			onDelete: "cascade"
		}),
		/** 'system' | 'private' | 'shared' — who may see/use it. */
		visibility: text("visibility").notNull().default("private"),
		title: text("title").notNull(),
		/** Scoped skin CSS injected into the widget container / frame document. */
		css: text("css").notNull().default(""),
		/** Design-token overrides (CSS custom properties). */
		vars: json("vars")
			.notNull()
			.default({})
			.$type<Record<string, string>>(),
		/** Provenance: the app/plugin version that last seeded a system row. */
		seededByVersion: text("seeded_by_version"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("widget_styles_widget_idx").on(t.widgetSlug),
		index("widget_styles_owner_idx").on(t.ownerUserId),
		check(
			"widget_styles_source_check",
			sql`${t.source} IN ('system', 'user')`
		),
		check(
			"widget_styles_visibility_check",
			sql`${t.visibility} IN ('system', 'private', 'shared')`
		)
	]
)

/**
 * Per-instance widget settings (PLAN 25; ruled 2026-09-10). One row per
 * (user, session, widget instance), holding the DEVIATIONS from the widget's
 * declared defaults — the defaults themselves live in the declaration and are
 * never copied here, so a changed default reaches every instance that has not
 * overridden it.
 *
 * `widget_instance_id` is a widget instance id (`messages`,
 * `messages#sanctum`); the widget it configures is `widgetOfInstance` of it.
 * It was `widget_slug` until migration 0100 renamed it.
 *
 * One of the three stores a placed widget's configuration lives in, all keyed
 * by widget instance id:
 *
 * | Store                                                | Holds                        |
 * | ---------------------------------------------------- | ---------------------------- |
 * | `widget_settings.values` (this table)                | this person's settings       |
 * | `session_layout_presets.layout.widgetSettings`       | the settings a layout brings |
 * | `session_panel_layouts.layout_settings.widgetStyles` | the style pin                |
 *
 * The order the first two are read in is `effectiveWidgetSettings`'s
 * (`shared/widgets/settings.ts`) and written nowhere else; a style pin is
 * never merged with them (`resolveStyle`).
 *
 * A table rather than a key in `session_panel_layouts.layout_settings`, because
 * the boot reconciler prunes values for fields a descriptor has stopped
 * declaring: keyed by instance id it touches exactly the widgets it is
 * syncing, while a shared json blob would have to be read, rewritten and raced
 * against the client's wholesale replacement of that same blob.
 *
 * `values` holding `{}` is a row with nothing to say; the write path deletes it
 * rather than storing one.
 */
export const widgetSettings = pgTable(
	"widget_settings",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** The widget instance this configures — a widget instance id. */
		widgetInstanceId: text("widget_instance_id").notNull(),
		/** Deviations from the declared defaults, keyed by field. */
		values: json("values")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		uniqueIndex("widget_settings_user_session_widget_idx").on(
			t.userId,
			t.sessionId,
			t.widgetInstanceId
		),
		index("widget_settings_widget_idx").on(t.widgetInstanceId)
	]
)

/**
 * Session presets (23 §9) — the bundle a person actually chooses to start a
 * session: which type (create spec), optionally which primary variant, which
 * pipeline configurations, which actions. Preset semantics (`enabled`,
 * `includedActions`) live here rather than squatting on `pipeline_configs`;
 * pipeline configs go back to being value-sets against one spec.
 */
export const sessionPresets = pgTable(
	"session_presets",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Never a fixed id (seed rule): seeds match on this key. */
		seedKey: text("seed_key").unique(),
		name: text("name").notNull(),
		description: text("description"),
		/** The session genre — a genre id (24 §3). */
		genreId: text("genre_id").notNull(),
		/** Variant primary's slug; null = the type's default primary. */
		primarySlug: text("primary_slug"),
		/**
		 * The event bindings (24 §1): event → {spec, config?}. The preset
		 * editor's model — required slots must be bound for the preset to be
		 * enabled; validated against the input locks at write.
		 */
		bindings: json("bindings")
			.notNull()
			.default({})
			.$type<Record<string, { spec: string; config?: number }>>(),
		/** specSlug → pipeline_configs.id, per involved pipeline. */
		configSelections: json("config_selections")
			.notNull()
			.default({})
			.$type<Record<string, number>>(),
		/** The curation formerly on pipeline_configs. Null = the companion rule. */
		includedActions: json("included_actions").$type<string[] | null>(),
		/** Optional pre-fill for creation (fields, lorebook policy…). */
		defaults: json("defaults").$type<Record<string, unknown> | null>(),
		/** 🚧 Values the preset pins — the preset layer of the settings cascade (`PresetDecl.settings`, 2026-10-19). */
		settings: json("settings").$type<Record<string, unknown> | null>(),
		/**
		 * 🚧 The **preset's variable layouts** (`PresetDecl.variableLayouts`,
		 * PLAN variable-layouts 2026-11-10): variable id → layout reference,
		 * one per variable this preset's sessions write out differently from
		 * the pub's layout. Only what the preset states; nothing inherited. A
		 * reference that resolves to no row is skipped (the pub's layout
		 * renders). ⚠ Not a layout preset, not a genre's `layouts` (session
		 * layouts) and not `settings`.
		 */
		variableLayouts: json("variable_layouts")
			.notNull()
			.default({})
			.$type<Record<string, string>>(),
		/** 🚧 Model calls one turn costs, as the card prints it (`PresetDecl.callsPerTurn`). */
		callsPerTurn: integer("calls_per_turn"),
		/** 🚧 The cast floor this preset lowers the shape's to (`PresetDecl.cast`). */
		castFloor: json("cast_floor").$type<{
			characters?: number
			personas?: number
		} | null>(),
		/** May users pick it? Disabled presets stay for admins and history. */
		enabled: boolean("enabled").notNull().default(true),
		isDefault: boolean("is_default").notNull().default(false),
		isImmutable: boolean("is_immutable").notNull().default(false),
		/**
		 * The plugin whose `preset()` declaration projected this row. NULL for
		 * core's own and for anything an admin made.
		 *
		 * `plugins.id` rather than the string `plugin_id`, matching
		 * `pipeline_definition_registry.owner_plugin_id`. No foreign key, for the
		 * reason `withdrawn_at` exists: uninstalling a plugin must not take the
		 * presets sessions are running on with it.
		 */
		ownerPluginId: integer("owner_plugin_id"),
		/**
		 * When the owning plugin stopped supplying this preset — disabled,
		 * uninstalled, or dropped from its declarations.
		 *
		 * **Marked, never deleted.** A session names its preset, so removing the
		 * row would leave the session pointing at nothing the moment somebody
		 * switched an extension off. Withdrawn presets drop out of the pickers
		 * and stay visible to admins and to history; re-enabling the plugin
		 * clears the mark.
		 *
		 * Distinct from `enabled`, and deliberately: `enabled` is the
		 * administrator's decision and has to survive a withdrawal, or turning
		 * an extension off and on again would silently un-approve its presets.
		 */
		withdrawnAt: timestamp("withdrawn_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("session_presets_genre_idx").on(t.genreId),
		index("session_presets_owner_idx").on(t.ownerPluginId)
	]
)

/**
 * A preset slot whose bound pipeline stopped answering (ruling 2026-09-10).
 *
 * The run itself never stops: dispatch falls back to the genre's default for
 * that event and stamps the substitution on its receipt. That covers the
 * person taking the turn. It does not cover the administrator, who has no
 * reason to open a receipt and whose preset screen would otherwise keep
 * showing a binding the instance cannot honour — so the boot reconcile writes
 * one row per stale slot and the preset surfaces read it.
 *
 * ⚠ **Not `pipeline_config_notices`.** That table's subject is a config, by a
 * NOT NULL foreign key, and a stale binding's subject is a preset — squeezing
 * one into the other would mean a nullable subject column and every reader
 * branching on which kind of notice it had.
 *
 * Cleared by deletion rather than by an `acknowledged_at`, and that is the
 * difference from the config notices beside it: a culled option is *news*
 * about something that already happened and stays true, so a person dismisses
 * it. This is a *condition* — the binding either resolves or it does not — and
 * a dismissable one would let an administrator hide a session running
 * something other than what the preset says. Republish the pipeline and the
 * next reconcile takes the row away.
 */
export const sessionPresetNotices = pgTable(
	"session_preset_notices",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		presetId: integer("preset_id")
			.notNull()
			.references(() => sessionPresets.id, { onDelete: "cascade" }),
		/** The genre event whose slot does not resolve. */
		event: text("event").notNull(),
		/** The slug the preset binds — kept so the notice can name it. */
		boundSpec: text("bound_spec").notNull(),
		/** Why it does not resolve, in the sentence the surfaces show. */
		reason: text("reason").notNull(),
		/** The genre's own answer that ran instead. Null = nothing serves. */
		fallbackSpec: text("fallback_spec"),
		/**
		 * When the condition was first observed.
		 *
		 * Preserved across reconciles — a boot that finds the same slot still
		 * stale updates `last_seen_at` and leaves this alone, so "since the
		 * upgrade" stays answerable rather than resetting every restart.
		 */
		firstSeenAt: timestamp("first_seen_at").notNull().defaultNow(),
		lastSeenAt: timestamp("last_seen_at").notNull().defaultNow()
	},
	(t) => [
		// One notice per slot, so a reconcile is an upsert rather than a
		// growing pile of the same fact.
		unique("session_preset_notices_slot_uq").on(t.presetId, t.event),
		index("session_preset_notices_preset_idx").on(t.presetId)
	]
)

export const sessionPresetNoticesRelations = relations(
	sessionPresetNotices,
	({ one }) => ({
		preset: one(sessionPresets, {
			fields: [sessionPresetNotices.presetId],
			references: [sessionPresets.id]
		})
	})
)

/**
 * 🚧 **Registrations** (PLAN-layering D7, R2, R24, R33, §11-1;
 * 2026-10-20) — "this trigger runs this pipeline", as rows with an origin.
 *
 * Three scopes, one shape:
 *
 *  · `genre` — **the genre's defaults** (R22): a PROJECTION of the genre's
 *    declaration (`GenreDecl.defaults.registrations`, or for a package genre
 *    that declares none, derived once from its specs' old locks), re-synced
 *    at boot like presets are. `scope_ref` is the genre id.
 *  · `preset` — **a preset's changes** on those defaults (R2): a row with a
 *    trigger REGISTERS a pipeline the defaults lack; a row without one CHANGES
 *    the registration of that key (values, mode, `when`, order, stacking,
 *    caps); `dropped` DROPS it. Shipped presets' rows are re-forced at boot;
 *    an administrator's are theirs. `scope_ref` is the preset id.
 *  · `session` — the session's own rows over its preset's (§11-1): the same
 *    three kinds, plus `state` (a cron's runtime state). `scope_ref` is the
 *    session id.
 *
 * The effective set is the SDK's pure merge (`effectiveRegistrations`) of the
 * three; the host's one resolver (`pipelines/registrations/resolve.ts`) reads
 * it. The key is DERIVED (`registrationKeyOf`, A8) — the trigger and the
 * pipeline — so changing a cadence's options or a `when` keeps the identity.
 *
 * `spec_slug` names the pipeline by its spec id with no foreign key, for the
 * reason `session_presets` has none to plugins: a pipeline that leaves (an
 * uninstall, a retirement) must not delete what a preset or a session chose
 * — the resolver falls back and says so (A11), and the row is there when the
 * pipeline returns. The integer-id `spec_id` spelling is the bindings'.
 */
export const registrations = pgTable(
	"registrations",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** `genre`, `preset` or `session` — the check below is the whole rule. */
		scopeKind: text("scope_kind").notNull(),
		/** The genre id, or the preset's / session's id as text — half of the uniqueness rule. */
		scopeRef: text("scope_ref").notNull(),
		/** Set on a preset row, so deleting the preset takes its rows. */
		presetId: integer("preset_id").references(() => sessionPresets.id, {
			onDelete: "cascade"
		}),
		/** Set on a session row, so deleting the session takes its rows. */
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		/** The derived key, `<trigger key>→<pipeline key>` (A8). */
		key: text("key").notNull(),
		/**
		 * `event`, `action` or `routine` (an open word, LS1) on a row that
		 * registers a pipeline; null on a row that changes or drops a lower
		 * layer's registration of `key`.
		 */
		triggerFamily: text("trigger_family"),
		/** The event id, the action identity (`<spec>#<key>`), or the cadence id. */
		triggerRef: text("trigger_ref"),
		/** A routine's cadence options (`CadenceRef.options`). */
		cadenceOptions: jsonb("cadence_options").$type<Record<
			string,
			unknown
		> | null>(),
		/** The pipeline's spec id — set on a registering row. */
		specSlug: text("spec_slug"),
		/** `ConditionDecl` — runs only when it holds (R31: absent = always). */
		when: jsonb("when").$type<Record<string, unknown> | null>(),
		/** `RegistrationValues` — changes to the pipeline's declared defaults (R38). */
		values: jsonb("values").$type<Record<
			string,
			Record<string, unknown>
		> | null>(),
		/** Many per trigger, run in this order, then by key (R24). */
		order: integer("order"),
		/** A routine's mode — `off`, `review`, `full` (R37). */
		mode: text("mode"),
		/** A routine's *Allow stacking* (R18). */
		allowStacking: boolean("allow_stacking"),
		/** A system-clock routine's caps (R11): `{ idleTimeoutMinutes?, maxRunsInRow? }`. */
		caps: jsonb("caps").$type<{
			idleTimeoutMinutes?: number
			maxRunsInRow?: number
		} | null>(),
		/** 🚧 The routine summary depth (pass 9 S3, ruled 2026-10-24): sources may name no line younger than this many lines. Null = the family default (`minAgeOf`). */
		minAge: integer("min_age"),
		/** This layer switched off a lower layer's registration of `key`. */
		dropped: boolean("dropped").notNull().default(false),
		/** This layer marks the registration the one that runs by default on an event where one runs (`RegistrationDecl.default`, `RegistrationChange.default`); false says nothing. */
		isDefault: boolean("is_default").notNull().default(false),
		/** The routine group this routine belongs to (`RegistrationDecl.group`, `RegistrationChange.group`); null: a routine group of its own. */
		groupKey: text("group_key"),
		/**
		 * Where the row came from (§11-1): `genre`, `preset`, `owner`, `admin`,
		 * `package:<plugin id>`, `upgrade`. A projection re-syncs only the
		 * rows of its own origin.
		 */
		origin: text("origin").notNull(),
		/** Session runtime state — a cron's last firing, a cadence's counter (lane 6). */
		state: jsonb("state").$type<Record<string, unknown> | null>(),
		/** What the settings call it, when not the pipeline's name (`I18n`). */
		label: jsonb("label").$type<unknown>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		unique("registrations_scope_key_uq").on(t.scopeKind, t.scopeRef, t.key),
		index("registrations_scope_idx").on(t.scopeKind, t.scopeRef),
		index("registrations_preset_idx").on(t.presetId),
		index("registrations_session_idx").on(t.sessionId),
		check(
			"registrations_scope_check",
			sql`${t.scopeKind} IN ('genre', 'preset', 'session')`
		),
		check(
			"registrations_mode_check",
			sql`${t.mode} IS NULL OR ${t.mode} IN ('off', 'review', 'full')`
		)
	]
)

/**
 * 🚧 **Routine groups** (RG1, RG2, RN1; 2026-11-20) — routines that share one
 * cadence, one `when`, one stacking switch and one run limit, as rows with an
 * origin.
 *
 * Three scopes like `registrations`:
 *
 *  · `genre` — the genre's declared groups; `scope_ref` is the genre id.
 *  · `preset` — a preset's groups and changes; `scope_ref` is the preset id.
 *  · `session` — the session's changes and the group's cadence state;
 *    `scope_ref` is the session id.
 *
 * The same scope and origin columns as `registrations`. The one place it does
 * not mirror them: a declaration and a change are told apart by `is_change`
 * (a change may carry a cadence, so "a cadence is set" cannot mean "a
 * declaration"). A declaration replaces the whole group; a change patches it
 * and is ignored where no group of that key stands below. There is no
 * `dropped`: a routine group cannot be dropped.
 *
 * writes: `pipelines/registrations/groupRows.ts` only.
 */
export const routineGroups = pgTable(
	"routine_groups",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** `genre`, `preset` or `session` — the check below is the whole rule. */
		scopeKind: text("scope_kind").notNull(),
		/** The genre id, or the preset's / session's id as text — half of the uniqueness rule. */
		scopeRef: text("scope_ref").notNull(),
		/** Set on a preset row, so deleting the preset takes its rows. */
		presetId: integer("preset_id").references(() => sessionPresets.id, {
			onDelete: "cascade"
		}),
		/** Set on a session row, so deleting the session takes its rows. */
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		/** The routine group's key; an administrator's genre-scope change is stored under `admin:<key>`. */
		key: text("key").notNull(),
		/** False: a `RoutineGroupDecl`; true: a `RoutineGroupChange` (every session-scope row is a change). */
		isChange: boolean("is_change").notNull().default(false),
		/**
		 * The cadence's id: a declaration's cadence; on a preset change, the
		 * cadence it replaces the group's with (only when set); on a session
		 * row, the turn ↔ round swap (the registrations' session `trigger_ref`
		 * rule).
		 */
		cadenceId: text("cadence_id"),
		/** The cadence's options (`CadenceRef.options`). */
		cadenceOptions: jsonb("cadence_options").$type<Record<
			string,
			unknown
		> | null>(),
		/** What the settings call it (`I18n`). */
		label: jsonb("label").$type<unknown>(),
		/** `ConditionDecl` over the session's published values. */
		when: jsonb("when").$type<Record<string, unknown> | null>(),
		/** The group's *Allow stacking*. */
		allowStacking: boolean("allow_stacking"),
		/** The group's run limit: `{ idleTimeoutMinutes?, maxRunsInRow? }`. */
		caps: jsonb("caps").$type<{
			idleTimeoutMinutes?: number
			maxRunsInRow?: number
		} | null>(),
		/** How its routines run: `sequential` or `parallel`. */
		run: text("run"),
		/**
		 * Where the row came from: `genre`, `preset`, `package:<plugin id>`,
		 * `pub`, `admin`, `upgrade`, `owner`, `routine-state`. A projection
		 * re-syncs only the rows of its own origin.
		 */
		origin: text("origin").notNull(),
		/** The session row's cadence state — one counter per (session, routine group). */
		state: jsonb("state").$type<Record<string, unknown> | null>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		unique("routine_groups_scope_key_uq").on(t.scopeKind, t.scopeRef, t.key),
		index("routine_groups_scope_idx").on(t.scopeKind, t.scopeRef),
		index("routine_groups_preset_idx").on(t.presetId),
		index("routine_groups_session_idx").on(t.sessionId),
		check(
			"routine_groups_scope_check",
			sql`${t.scopeKind} IN ('genre', 'preset', 'session')`
		),
		check(
			"routine_groups_run_check",
			sql`${t.run} IS NULL OR ${t.run} IN ('sequential', 'parallel')`
		),
		check(
			"routine_groups_declaration_check",
			sql`${t.isChange} OR ${t.cadenceId} IS NOT NULL`
		)
	]
)

/**
 * Per-genre administration (23 §9, renamed 24 §2): may users start sessions
 * of this genre. One row per genre id, absent row = enabled. A genre's
 * default preset is not here: it is the `session_presets` row marked
 * `is_default` (note 27, 2026-10-02).
 */
export const sessionGenreSettings = pgTable("session_genre_settings", {
	genreId: text("genre_id").primaryKey(),
	enabled: boolean("enabled").notNull().default(true),
	updatedAt: timestamp("updated_at")
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date())
})

export const sessionPanelLayoutsRelations = relations(
	sessionPanelLayouts,
	({ one }) => ({
		session: one(sessions, {
			fields: [sessionPanelLayouts.sessionId],
			references: [sessions.id]
		}),
		user: one(users, {
			fields: [sessionPanelLayouts.userId],
			references: [users.id]
		})
	})
)

// ─── Remote access (plan 26) ─────────────────────────────────────────────────

/**
 * Instance-level network identity (26 §2). Deliberately thin: a stable anchor
 * for instance-scoped, non-model-service settings — tunnels today — and NOT a
 * home for Ollama/KoboldCPP, which stay exactly where they are. Whether those
 * ever migrate here is a separate decision plan 26 explicitly does not make.
 *
 * Exactly one row exists today: the seeded `local` server. Matched on `slug`,
 * never on `id` — see db/defaults.ts for why matching on id was unsafe.
 */
export const servers = pgTable("servers", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	/** Stable seed identity; the seeded row is "local". */
	slug: text("slug").notNull().unique(),
	name: text("name").notNull(),
	/** True only for "local". App code refuses deletion of a seeded server. */
	isSeeded: boolean("is_seeded").notNull().default(false),
	createdAt: timestamp("created_at").notNull().defaultNow()
})

/**
 * How the local server becomes reachable from outside (26 §3).
 *
 * **Its own table, not a row shape under `connections`, on purpose.** A
 * connection credential gates what a model says; a tunnel credential gates
 * whether this entire instance is reachable from the public internet. Nothing
 * in the script/hook/plugin broker may ever read, write, enable, or attach to a
 * tunnel row — not as a revocable permission grant, but as a surface the broker
 * never exposes at all. That isolation is enforced at four layers: this table,
 * its own encryption keyInfo (TUNNEL_CREDENTIAL_KEY_INFO), its own socket
 * namespace (sockets/tunnels.ts), and never being wired into contrib/ dispatch.
 * If a later refactor is tempted to fold this into `connections` for
 * convenience, don't — that convenience is the mistake this table prevents.
 */
export const tunnels = pgTable(
	"tunnels",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		serverId: integer("server_id")
			.notNull()
			.references(() => servers.id, { onDelete: "cascade" }),
		/**
		 * Open text, not a pg enum (26 §7), so adding a provider later is a data
		 * change rather than a migration. See shared/constants/Tunnels.ts.
		 */
		provider: text("provider").notNull().$type<TunnelProvider>(),
		/**
		 * Redundant with `provider` while only Cloudflare is implemented, and kept
		 * separate anyway: most UI/supervisor logic branches on mode, not provider,
		 * and that split shouldn't need a schema change to introduce.
		 */
		mode: text("mode").notNull().$type<TunnelMode>(),
		/**
		 * EncryptedToken envelope (AES-256-GCM via tokenCrypto.ts, keyed with
		 * TUNNEL_CREDENTIAL_KEY_INFO). Null for ephemeral providers, which have no
		 * credential at all. Write-only: never redisplayed to the client, same
		 * convention as every other API-key field in the app.
		 */
		credential: json("credential").$type<{
			ciphertext: string
			iv: string
			authTag: string
		} | null>(),
		/** The custom domain, or the last-observed ephemeral URL's hostname. */
		hostname: text("hostname"),
		enabled: boolean("enabled").notNull().default(false),
		/**
		 * Start this tunnel on app boot (26 §4). Defaults to false, and that
		 * default is load-bearing: an instance that silently republishes itself to
		 * the internet after a restart or a `docker compose up` is exactly the
		 * surprise this feature exists to avoid. Only an explicit admin action sets
		 * it. Auto-start is not a privileged path — it re-checks every gate
		 * `tunnels:enable` checks, and runs *after* TTL reconciliation.
		 */
		autoStart: boolean("auto_start").notNull().default(false),
		/** Supervisor-written, not admin-editable. */
		status: text("status")
			.notNull()
			.default("stopped")
			.$type<TunnelStatus>(),
		lastError: text("last_error"),
		/**
		 * The admin's saved preference, which persists across enable/disable
		 * cycles. Null = no expiry. Distinct from `expiresAt` on purpose.
		 */
		ttlSeconds: integer("ttl_seconds"),
		/**
		 * The computed deadline for the *current* run — recomputed as
		 * now() + ttlSeconds on every off -> on transition (including auto-start),
		 * so re-enabling never inherits a stale deadline.
		 */
		expiresAt: timestamp("expires_at"),
		startedAt: timestamp("started_at"),
		stoppedAt: timestamp("stopped_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		/**
		 * At most one enabled tunnel per server (26 §3). A partial unique index
		 * rather than an app-level check because the failure it prevents is real
		 * and physical: two tunnel processes fighting over the same local port.
		 * Partial (WHERE enabled) so any number of disabled rows can coexist.
		 */
		uniqueIndex("tunnels_one_enabled_per_server")
			.on(t.serverId)
			.where(sql`${t.enabled}`)
	]
)

export const serversRelations = relations(servers, ({ many }) => ({
	tunnels: many(tunnels)
}))

export const tunnelsRelations = relations(tunnels, ({ one }) => ({
	server: one(servers, {
		fields: [tunnels.serverId],
		references: [servers.id]
	})
}))

// ─── Two-factor authentication (plan 26 §10) ─────────────────────────────────

/**
 * One TOTP enrolment per user.
 *
 * `enabledAt` stays NULL between generating a secret and the user proving they
 * can produce a code from it. That gap is why the column exists:
 * an enrolment that took effect before it was verified would lock a user out of
 * their own account using a secret they never successfully scanned.
 */
export const userTotp = pgTable("user_totp", {
	userId: integer("user_id")
		.primaryKey()
		.references(() => users.id, { onDelete: "cascade" }),
	/** EncryptedToken envelope, keyed with TOTP_SECRET_KEY_INFO. */
	secret: json("secret")
		.notNull()
		.$type<{ ciphertext: string; iv: string; authTag: string }>(),
	/** NULL until the first live code is confirmed. */
	enabledAt: timestamp("enabled_at"),
	/**
	 * Anti-replay. A TOTP code stays valid for its 30-second step plus the
	 * drift window either side, so an intercepted code has a ~90s life unless
	 * the step it belongs to is burned on first use.
	 */
	lastUsedStep: integer("last_used_step"),
	createdAt: timestamp("created_at").notNull().defaultNow()
})

/**
 * Single-use recovery codes.
 *
 * Hashed, never encrypted: this is a verify-by-compare secret, and nothing
 * needs to read the original back. Rows are kept after use rather than deleted
 * so "how many are left" stays answerable and a used code can never silently
 * become valid again.
 */
export const userTotpRecoveryCodes = pgTable(
	"user_totp_recovery_codes",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		codeHash: text("code_hash").notNull(),
		usedAt: timestamp("used_at"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [index("user_totp_recovery_codes_user_idx").on(t.userId)]
)

export const userTotpRelations = relations(userTotp, ({ one }) => ({
	user: one(users, {
		fields: [userTotp.userId],
		references: [users.id]
	})
}))

export const userTotpRecoveryCodesRelations = relations(
	userTotpRecoveryCodes,
	({ one }) => ({
		user: one(users, {
			fields: [userTotpRecoveryCodes.userId],
			references: [users.id]
		})
	})
)

/**
 * One-time invitations (plan 27 §3).
 *
 * Two kinds, and the difference is whether an account exists yet:
 *
 * - `register` — no account behind it. The recipient chooses their own username
 *   and password, and the account is created on redemption. This is what lets
 *   an admin add people without hand-delivering credentials, while the invite
 *   itself remains the authorisation.
 * - `account` — bound to an existing user. Redeeming replaces their password
 *   and deletes their two-factor credentials, which makes it the polished form
 *   of the tier-2 recovery in 26 §10: a link, instead of an admin reading a
 *   temporary password down the phone.
 *
 * The token is stored only as a hash. It is a bearer credential — whoever holds
 * it becomes the account — so it gets the same treatment as a recovery code,
 * plus a deliberately tight two-hour expiry.
 */
export const accountInvites = pgTable(
	"account_invites",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** SHA-256 of the token. The token itself is shown once and never stored. */
		tokenHash: text("token_hash").notNull().unique(),
		kind: text("kind").notNull().$type<"register" | "account">(),
		/** Set for `account` invites; NULL for `register`, which has no user yet. */
		userId: integer("user_id").references(() => users.id, {
			onDelete: "cascade"
		}),
		createdBy: integer("created_by").references(() => users.id, {
			onDelete: "set null"
		}),
		expiresAt: timestamp("expires_at").notNull(),
		/** Set atomically on claim, which is what makes it single-use. */
		usedAt: timestamp("used_at"),
		revokedAt: timestamp("revoked_at"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [index("account_invites_user_idx").on(t.userId)]
)

export const accountInvitesRelations = relations(accountInvites, ({ one }) => ({
	user: one(users, {
		fields: [accountInvites.userId],
		references: [users.id]
	})
}))

// ─── Lorebook entries — the one typed table ───────────────────────────────────
//
// World lore, character lore and history live in three near-identical tables
// with no discriminator column anywhere: **the subtype is the table**. These two
// tables are what that collapses into — engine-contract columns plus a declared
// `fields` half, discriminated by a real foreign key into the definition registry.
//
// ⚠ NOTHING READS THEM YET. The three legacy tables are untouched and still
// authoritative; this step creates the storage and fills it, and each reader
// (`host.ts`, assembly, the vectorizer, the sockets, the client) moves across in
// its own separately-verifiable step.
//
// **Placement.** Down here rather than beside `lorebooks`, and not by taste: the
// composite foreign key names `pipelineDefinitionRegistry`'s columns, and a
// `pgTable`'s extras callback runs the moment `pgTable` is called — so a
// definition above the registry's would read a `const` in its temporal dead
// zone and throw at import.

/**
 * One lorebook row, of a declared type.
 *
 * The tier the columns sit in is a rule rather than a taste: **tier one is what
 * the engine reads for every type without consulting a declaration.** `enabled`,
 * `constant`, `recursionDepth`, `position`, `content` and
 * the matcher set are read by the ranker for every row it sees, so they are
 * columns; `category`, `priority`, `year`/`month`/`day`, `isCompleted` and
 * `graphed` are asked for by name only by the type that declares them, so they
 * are `fields`.
 *
 * ⚠ **`fields` is never replaced wholesale; every writer merges.** `graphed` and
 * `isCompleted` are machine-written — by the graph builder and the summarizer —
 * concurrently with a user editing the same row's `content`. As columns a
 * partial `UPDATE` was safe; in jsonb a whole-object write from either side
 * clobbers the other. Nothing writes `fields` yet, which is exactly why the rule
 * is written down before the first writer exists: use `"fields" || '{...}'::jsonb`
 * (or `jsonb_set`), never `SET "fields" = …`.
 */
export const lorebookEntries = pgTable(
	"lorebook_entries",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),

		/**
		 * The declared type, and its version, as a real foreign key into
		 * `pipeline_definition_registry` — never a free string.
		 *
		 * Without the constraint the discriminator is a column anybody can
		 * misspell, and a misspelt one is a row that no reader will ever ask
		 * for and nothing will ever report. `type_version` rides along because
		 * a version is what carries a schema change: `@2` may require a field
		 * `@1` did not, so the CHECK projection is keyed on the pair and the
		 * reference has to be too.
		 *
		 * ⚠ The constraint is added `NOT VALID` by the migration and validated
		 * by the boot projection, because migrations run *before*
		 * `syncDefinitionRegistry` — at backfill time the registry rows the
		 * backfilled entries point at do not exist yet. Same discipline as the
		 * CHECK constraints, for the same reason: new writes are protected
		 * immediately, existing rows are never destroyed by an ordering.
		 */
		typeId: text("type_id").notNull(),
		typeVersion: integer("type_version").notNull(),

		/**
		 * 🚧 The **entry lock**: a person switched it on; while true no run (a
		 * pipeline, a routine, the automatic Apply) writes, deletes or archives
		 * this row; a person's hand edit, Apply and Take back still do. Not the
		 * slot lock (`config.lock`, one stat for everyone) and not the setting
		 * lock. The one reader is `entryLockedAgainstRuns`
		 * (`shared/lorebooks/runLocks.ts`).
		 */
		entryLock: boolean("entry_lock").notNull().default(false),

		/**
		 * The trigger keywords, as an array.
		 *
		 * `text[]` and not the legacy delimited string: `splitKeys()` splits on
		 * `,`, which makes a keyword containing a comma unrepresentable — there
		 * is no escape and no way to author one. The cost lands on the CCv3
		 * export mapper, which flattens back to a delimited list on the way
		 * out.
		 */
		keys: text("keys")
			.array()
			.notNull()
			.default(sql`ARRAY[]::text[]`),
		/*
		 * ⚠ **There is no per-entry retrieval strategy** (`keyword` / `rag` /
		 * `both`). An entry set to `keyword` would stay out of the vector
		 * mechanism with a model loaded and a cosine of 1 — the shape the
		 * retrieval plan's second governing rule forbids: *an unavailable
		 * mechanism subtracts a signal; it never reroutes, disables a path, or
		 * excludes a candidate*. The query node has no `retrievalMode` for the
		 * same reason.
		 *
		 * ⚠ **If per-entry mechanism preference comes back, it comes back as
		 * weights.** The want behind `keyword` was real — *this entry is a
		 * name; do not let a paraphrase drag it in* — and the axis for it
		 * exists: mechanism weights (keyword / semantic / name) in
		 * `ranking/weights.ts`, set per pipeline. The successor is that same
		 * concept at a second scope, so a lean of zero subtracts a signal's
		 * contribution and leaves the candidate in the pool for every other
		 * mechanism and for the receipt. A column that gates removes it, and
		 * nothing downstream can tell it existed. Do not re-add a gate under
		 * another name.
		 */
		/**
		 * `substring` / `word` / `regex`. NULL falls back to `useRegex`, which
		 * is why that column stays.
		 *
		 * Nullable-with-fallback is also the shape the matcher set is heading
		 * for: matching policy is stored 200 times per 200-entry lorebook
		 * today, and the ruling is that it becomes a per-type default with a
		 * per-row override. The columns are the override half.
		 */
		matchMode: text("match_mode"),
		useRegex: boolean("use_regex"),
		caseSensitive: boolean("case_sensitive"),
		/**
		 * The condition keys — what has to *also* be said, or must not be.
		 *
		 * `text[]` like `keys`, and for the same reason: a keyword containing a
		 * comma is unrepresentable in a delimited string and there is no escape
		 * to author one.
		 *
		 * Empty is the default and means there is no condition, which is what
		 * every row that has never heard of this holds. Together with a NULL
		 * `selective_logic` that is the state the matcher reads as "no opinion"
		 * and skips entirely.
		 */
		secondaryKeys: text("secondary_keys")
			.array()
			.notNull()
			.default(sql`ARRAY[]::text[]`),
		/**
		 * How the condition keys are read — `andAny` / `andAll` / `notAny` /
		 * `notAll`, or NULL for no condition.
		 *
		 * Nullable rather than defaulted, exactly like `match_mode` above and
		 * for the same reason: an entry nobody has ruled on has to stay
		 * distinguishable from one somebody deliberately set, which is what
		 * makes a future change of default safe to apply to the first group and
		 * not the second.
		 *
		 * ⚠ Stored as the name and never as SillyTavern's integer. The wire
		 * format keeps carrying `selectiveLogic: 0` because that is what a
		 * foreign file says; a column holding 0 is a number whose meaning lives
		 * in a lookup table, and ST's own enum is `AND_ANY = 0, NOT_ALL = 1,
		 * NOT_ANY = 2, AND_ALL = 3` — not the order anybody guesses.
		 * `SELECTIVE_LOGIC_BY_ST_CODE` in `ranking/signals.ts` is the one
		 * translation.
		 */
		selectiveLogic: text("selective_logic"),
		/** The deepest recursion level this entry may still be reached at.
		 *  NULL is no opinion and the query node's `maxRecursionDepth` decides. */
		recursionDepth: integer("recursion_depth"),
		content: text("content").notNull().default(""),
		constant: boolean("constant").notNull().default(false),
		enabled: boolean("enabled").notNull().default(true),
		/**
		 * Distinct from `enabled`: don't retrieve it *and* don't show it to me.
		 *
		 * `enabled: false` is a switch on a row the author still keeps in front
		 * of them; archiving is what a row gets when it should stop occupying
		 * the manager list without being destroyed.
		 */
		archived: boolean("archived").notNull().default(false),
		/**
		 * The entry's **Decay**: 0 is a fact (*Decay: Fact*); above 0, up to 1,
		 * a living entry at that rate (*Decay: Living*). The entry's own, like
		 * its date: a dated change never carries it, and writers clamp it into
		 * 0–1 (`clampDecayRate`). Stored and shown; recall does not read it.
		 * ⚠ Not `recencyDecay`, a ranking parameter of the semantic mechanism.
		 */
		decayRate: real("decay_rate").notNull().default(0),
		/**
		 * True when the entry is **not common knowledge**: only the cast
		 * members tied to it (*has been there*, *was told*, *knows*) read it.
		 * False (unmarked) is common knowledge, every entry's start. The only
		 * writer is `lorebooks/entryKnowledge.ts`, for the lorebook's owner.
		 * Not per version and not per line; the edit history does not record it.
		 */
		notCommonKnowledge: boolean("not_common_knowledge")
			.notNull()
			.default(false),
		/**
		 * Who wrote this row — `human`, `summarizer`, `graph-builder`.
		 *
		 * The same call already made for media, and it gates the same thing:
		 * whether a machine writer may overwrite. A summarizer that would
		 * happily rewrite its own earlier output must not rewrite a sentence a
		 * person typed.
		 */
		provenance: text("provenance").notNull().default("human"),
		/**
		 * Authored order, unique per **`(lorebookId, typeId)`** — not per
		 * lorebook.
		 *
		 * The three tables this replaces can each hold position 1 in the same
		 * book, so per-book uniqueness would silently reorder every existing
		 * lorebook on the way in. Order is meaningful among siblings of one
		 * type; across types it is meaningless, because the template decides
		 * where each block sits.
		 */
		position: integer("position").notNull(),

		/**
		 * Denormalized from the `title` role.
		 *
		 * A column and not a `fields` read because two callers need it without
		 * asking a declaration: the manager list renders it, and Assemble's
		 * `characterLore` names each admitted entry by it. Nullable
		 * because a history entry has no title — it is *dated*, and its heading
		 * is the date.
		 */
		title: text("title"),
		/**
		 * The hash of what the default vector space embeds for this entry —
		 * `entryEmbedText` in `vectorizationQueue.ts`, sha-256 of its UTF-8,
		 * first 16 hex characters: the digest the vector's `source_hash`
		 * records (plan A9).
		 *
		 * Stored so the queue's staleness check compares two short strings
		 * instead of hashing every entry's whole text on every pick and every
		 * reply's scoped count. GENERATED so no writer can leave it behind —
		 * a raw statement that pins `updated_at` moves it too, which is the
		 * case content hashes exist to catch.
		 *
		 * ⚠ The titled entry types are spelled out, frozen as of the
		 * migration that added this; `entryEmbedText` derives them from the
		 * declarations. `entryEmbedTextHash.int.test.ts` fails when the two
		 * part, and a new migration re-spells this expression.
		 *
		 * ⚠ `decode(replace(…, '\', '\\'), 'escape')` is the text's UTF-8
		 * bytes, as `convert_to(…, 'UTF8')` would give — which Postgres marks
		 * STABLE and so refuses in a generated column. Doubling every backslash
		 * leaves `escape` decoding nothing else, and the server encoding is
		 * UTF-8, so the bytes are the same and so is every hash already stored.
		 */
		embedTextHash: text("embed_text_hash")
			.notNull()
			.generatedAlwaysAs(
				sql`left(encode(sha256(decode(replace(CASE WHEN "type_id" IN ('core:entry/world-lore', 'core:entry/character-lore', 'core:entry/location', 'core:entry/item') AND coalesce("title", '') <> '' THEN "title" || chr(10) || "content" ELSE "content" END, '\\', '\\\\'), 'escape')), 'hex'), 16)`
			),
		/**
		 * The hash of what the annotation lane reads for this entry now —
		 * `entryAnnotationSource` in `annotations/index.ts`: the title, the
		 * keys joined by ", " and the content, one space apart, whole. sha-256
		 * of its UTF-8, first 16 hex characters: `entrySourceHash`, and what
		 * an annotation pass stamps on `entry_annotations.source_hash`
		 * (plan A23). An annotation is stale when the two differ.
		 *
		 * Not `embed_text_hash` (R1): the vector space embeds the title and
		 * the content of the titled types and never the keys; the annotation
		 * lane reads all three for every type.
		 *
		 * ⚠ `entry_keys_text` is a SQL function, created by migration
		 * `0094_entry_keys_text`: `array_to_string` is STABLE, and a generated
		 * column takes only IMMUTABLE functions. A squash must create it before
		 * this column. `annotationTextHash.int.test.ts` pins this expression
		 * equal to `entrySourceHash`.
		 */
		annotationTextHash: text("annotation_text_hash")
			.notNull()
			.generatedAlwaysAs(
				sql`left(encode(sha256(decode(replace(coalesce("title", '') || ' ' || entry_keys_text("keys") || ' ' || "content", '\\', '\\\\'), 'escape')), 'hex'), 16)`
			),
		/**
		 * The privacy anchor — character lore's `anchor` role.
		 *
		 * A real foreign key because a reference must be one:
		 * `validateBindingCrossRefs` exists precisely because dangling and
		 * cross-tenant references are a live threat here, and a pointer living
		 * inside `fields` could have neither a constraint nor an `ON DELETE`.
		 */
		anchorBindingId: integer("anchor_binding_id").references(
			() => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		/**
		 * The `parent` role — a nested entry's parent, a scene's history
		 * entry, a district's city.
		 *
		 * ⚠ This once read "an amendment's base entry". Renamed 2026-09-23
		 * (NOMENCLATURE R1, §24.3): an **amendment** is now a dated overlay in
		 * `entry_amendments`, which hangs off `entry_id` and never off this
		 * column. A row pointing here is a CHILD, not an amendment.
		 *
		 * Cascades: a child without its parent is not an entry, it is a
		 * fragment. Declared now because it is also the traversal edge for
		 * nested lore, and the alternative to a self-reference now is one
		 * later, at `@2` on all three types, to state a column that already
		 * exists.
		 */
		anchorEntryId: integer("anchor_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "cascade" }
		),
		/**
		 * The line this entry was written on. NULL = shared.
		 *
		 * ⚠ An entry is SHARED unless it was created while reading a branch.
		 * That is what makes a branch cheap: the 27 entries both lines agree
		 * about are one row, and only what diverged is duplicated. A branch
		 * that copied the book would make every later edit to a shared entry a
		 * job to do twice.
		 *
		 * Cascade: an entry that exists only on a deleted line goes with it.
		 * A shared entry has NULL here and is untouched.
		 */
		branchId: integer("branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "cascade" }
		),

		// Validity (design Part 4) is deliberately absent from this release.
		// An earlier draft printed `valid_from_entry_id` / `valid_until_entry_id`
		// / `lineage_id` here, anchored directly to a history entry row, but the
		// temporal design has since moved on to anchoring validity to a registry
		// of named temporal moments instead — so those columns would have
		// pointed at the wrong target. The whole temporal layer, registry
		// included, lands together in that later phase, which rules on
		// calendars first. Better absent than wrong.

		/**
		 * The type-specific half, validated against the declared schema in
		 * `pipeline_definition_registry.config_schema`.
		 *
		 * ⚠ Merge, never replace — see the table's own note. And note what
		 * `absent` has to keep meaning: `priority` is read for every row, and
		 * the semantic ranker excludes history from the priority boost because
		 * history has never had the column. Under one table every type has
		 * column-shaped access to everything, so **absent means no bonus**,
		 * never "absent means 1 and gets the bonus".
		 */
		fields: jsonb("fields")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		/**
		 * 🚧 Where a **derived** entry came from (PLAN-rulesets §21): the
		 * compendium, the piece and the version it was materialised at, so a
		 * compendium bump can offer a refresh diff. NULL on every entry a
		 * person or a session wrote.
		 */
		derivedFrom: jsonb("derived_from").$type<{
			compendium: string
			piece: string
			version: string
		} | null>(),
		/**
		 * 🚧 The message that wrote this entry, on a **session's own notes**
		 * (§26, §29): its anchor on the timeline, so a revision retracts it
		 * and a branch knows whether it came across. A plain int with no
		 * key, as the durable state rows stamp theirs: the entry outlives the
		 * message when the notes become a real lorebook.
		 */
		sourceMessageId: integer("source_message_id"),
		/** Foreign per-entry payload an import could not map. Not `fields`:
		 *  `fields` is declared and validated, this is whatever came in. */
		extraJson: json("extra_json")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		foreignKey({
			name: "lorebook_entries_type_fk",
			columns: [t.typeId, t.typeVersion],
			foreignColumns: [
				pipelineDefinitionRegistry.definitionId,
				pipelineDefinitionRegistry.version
			]
		}),
		/**
		 * ⚠ **Plain, and deliberately so — it is enforced at every instant,
		 * not at COMMIT.** An earlier hand-written migration made this
		 * `DEFERRABLE INITIALLY DEFERRED`, because a renumber is a permutation
		 * and a permutation written straight (`SET position = position + 1`
		 * over a run, or a 1..n rewrite) is valid at the end and duplicated
		 * partway through. Drizzle's builder cannot say `DEFERRABLE`, so
		 * `db:generate` emits the plain form and the declaration here would
		 * have permanently disagreed with the database.
		 *
		 * The need was removed rather than the divergence papered over: every
		 * renumber now **parks** its rows in a free range below everything and
		 * then **places** them at their finals (`parkingFloor` in
		 * `utils/lorebookEntries.ts`), so no intermediate row ever collides.
		 * Do not reinstate deferrability — declaration, generation and database
		 * agree exactly as written.
		 */
		unique("lorebook_entries_position_uq").on(
			t.lorebookId,
			t.typeId,
			t.position
		),
		index("lorebook_entries_book_type_idx").on(t.lorebookId, t.typeId),
		// The FK columns a delete elsewhere has to look up. Partial: each is
		// NULL on most rows (shared line, no parent, no anchor), and a NULL is
		// never what a cascade or `set null` searches for.
		// A branch delete cascades through `branch_id`.
		index("lorebook_entries_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		// An entry delete cascades to its children through `anchor_entry_id`.
		index("lorebook_entries_anchor_entry_id_idx")
			.on(t.anchorEntryId)
			.where(sql`${t.anchorEntryId} IS NOT NULL`),
		// A cast member delete sets their private lore's anchor NULL.
		index("lorebook_entries_anchor_binding_id_idx")
			.on(t.anchorBindingId)
			.where(sql`${t.anchorBindingId} IS NOT NULL`)
	]
)

// ── Amendments and branches ─────────────────────────────────────────────────
//
// Ruled 2026-09-23; design of record `~/.claude/plans/DESIGN-lore-amendments-
// branches.md`. Three tables land together even though the build order does
// amendments before branches, because an amendment carries `branch_id` from
// the first row and a nullable FK cannot point at a table that does not exist
// yet. Adding the column later would mean two migrations touching the same
// column for no gain.

/**
 * A line of the story that diverged, and where it diverged from.
 *
 * ⚠ `main` is IMPLICIT and never a row. A book with no branches has an empty
 * table, and `branch_id IS NULL` everywhere means "shared, reads the same on
 * every line". Giving main a row would mean every existing amendment, scene
 * and edge had to be backfilled to point at it, and every query that means
 * "shared" would have to say "main's id OR null".
 *
 * ⚠ Nothing merges back. A branch is a way to ask "what if", not a way to do
 * work you later integrate — see the design's "Why not versions or copies".
 */
export const lorebookBranches = pgTable(
	"lorebook_branches",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		/** Unique within the book. `main` is refused: it is the implicit line. */
		name: text("name").notNull(),
		/**
		 * The line this one left. NULL = it left main.
		 *
		 * `set null` is a backstop, never the path a delete takes:
		 * `amendments:deleteBranch` first moves each child onto this line's
		 * parent at the earlier of the two fork dates (`forkPastDeleted`) and
		 * hands children the history entries they read (`keepHistoryForForks`),
		 * so a handler delete never nulls this column.
		 */
		forkedFromBranchId: integer("forked_from_branch_id").references(
			(): any => lorebookBranches.id,
			{ onDelete: "set null" }
		),
		/**
		 * The story date it forked at, in the book's own calendar — the same
		 * three columns a history entry uses, so one comparator orders both.
		 */
		forkYear: integer("fork_year"),
		forkMonth: integer("fork_month"),
		forkDay: integer("fork_day"),
		/**
		 * The story's clock — where the story currently stands on this branch
		 * (DESIGN-story-time §3), in the book's own calendar. All NULL = no
		 * stored clock: the present is the newest history entry on the line,
		 * which is what it always was. A pin is a history entry; the clock is
		 * not a pin and is never drawn as one. ⚠ A branch never inherits
		 * main's clock (`state/storyTime.ts`).
		 */
		storyClockYear: integer("story_clock_year"),
		storyClockMonth: integer("story_clock_month"),
		storyClockDay: integer("story_clock_day"),
		/** Optional time of day on the clock, 24-hour. */
		storyClockHour: integer("story_clock_hour"),
		storyClockMinute: integer("story_clock_minute"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		uniqueIndex("lorebook_branches_book_name").on(t.lorebookId, t.name),
		// `main` is the implicit line; a row claiming it would make
		// `branch_id IS NULL` ambiguous.
		check(
			"lorebook_branches_name_check",
			sql`lower(${t.name}) <> 'main' AND ${t.name} <> ''`
		),
		// The fork date narrows left to right, and is all-or-nothing on the
		// year — the same pair `cast_presences` states for its window's end.
		check(
			"lorebook_branches_fork_check",
			sql`(${t.forkMonth} IS NOT NULL OR ${t.forkDay} IS NULL)`
		),
		check(
			"lorebook_branches_fork_year_check",
			sql`(${t.forkYear} IS NOT NULL OR (${t.forkMonth} IS NULL AND ${t.forkDay} IS NULL))`
		),
		...storyClockChecks("lorebook_branches", t)
	]
)

/**
 * What changed about an ENTRY, and when in the story it became true.
 *
 * An amendment is a dated overlay, never a version: resolution walks the base
 * row, then main's amendments up to the moment in date order, then the
 * branch's, later winning per field (`asOf`, `$lib/shared/lorebooks/asOf.ts`).
 *
 * ⚠ **An amendment IS a date — except a held amendment** 🚧, which a session
 * keeps in its own book on top of an entry of the lorebook it reads. It may be
 * undated, and reaches the lorebook only when the lorebook's owner applies it.
 * Any other undated row is refused by the CHECK below: a change with no date
 * is just an edit to the entry and belongs on the entry.
 *
 * **A held amendment is exactly a row with `base IS NOT NULL`.** That is the
 * one marker every reader uses.
 *
 * ⚠ `fields` is a PARTIAL of the entry's writable columns, and only the keys
 * present are overlaid. An amendment that sets `enabled: false` says nothing
 * about the content; that is the whole point of a partial, and it is why a
 * time RANGE is two amendments — off at one date, on at another.
 */
export const entryAmendments = pgTable(
	"entry_amendments",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * Carried beside `entry_id` so the pool can read every amendment in a
		 * book with one query rather than one per entry. Cascades with the
		 * book for the same reason every other lorebook child does. A held
		 * amendment is filed under the holder's own book, not the entry's, so a
		 * by-book read of the entry's book never sees it.
		 */
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		/**
		 * ⚠ CASCADE, and the reason these are two tables rather than one
		 * polymorphic `amendments` with a `subject_kind`: a deleted entry must
		 * not leave dated overlays behind, and a polymorphic subject column
		 * cannot cascade.
		 */
		entryId: integer("entry_id")
			.notNull()
			.references(() => lorebookEntries.id, { onDelete: "cascade" }),
		/** NULL = main, the shared line. See `lorebook_branches`. */
		branchId: integer("branch_id").references(() => lorebookBranches.id, {
			onDelete: "cascade"
		}),
		/** The book's own calendar. `year` is required unless the row is a held amendment (`base` set); the rest narrow it. */
		year: integer("year"),
		month: integer("month"),
		day: integer("day"),
		/** The turn's anchor message for a held amendment — plain, no key (as `lore_imprints.message_id`). NULL otherwise. */
		sourceMessageId: integer("source_message_id"),
		/**
		 * Each changed field's value as the session read it when it wrote:
		 * `{ v: value }`, NULL where the field was absent. Set only on a held
		 * amendment — the one marker every reader uses.
		 */
		base: jsonb("base").$type<Record<string, { v: unknown } | null>>(),
		/** A partial of the entry's writable columns. Only present keys overlay. */
		fields: json("fields")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * The history entry that made it true, where there is one. `set null`:
		 * deleting the event does not un-happen the change it recorded.
		 */
		historyEntryId: integer("history_entry_id").references(
			() => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		// The pool's read: every amendment in a book, grouped client-side.
		index("entry_amendments_book_idx").on(t.lorebookId),
		// One entry's overlays, already in date order.
		index("entry_amendments_entry_date_idx").on(
			t.entryId,
			t.year,
			t.month,
			t.day
		),
		// Branch deletes cascade through this; partial, NULL being main.
		index("entry_amendments_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		// A history entry delete sets this NULL on the overlays it recorded.
		index("entry_amendments_history_entry_id_idx")
			.on(t.historyEntryId)
			.where(sql`${t.historyEntryId} IS NOT NULL`),
		// A month cannot be named without a year, nor a day without a month:
		// the calendar narrows left to right or the comparator has no order.
		check(
			"entry_amendments_date_check",
			sql`(${t.month} IS NOT NULL OR ${t.day} IS NULL)`
		),
		// An undated row is a held amendment, and names no month.
		check(
			"entry_amendments_undated_check",
			sql`(${t.year} IS NOT NULL OR (${t.base} IS NOT NULL AND ${t.month} IS NULL))`
		)
	]
)

/**
 * The same thing for a CHARACTER CARD.
 *
 * Ruled 2026-09-23 (question 5, which the 09-11 design never asked): a cast
 * member's card — the description that actually reaches the prompt — changes
 * as the story runs, and until now only their *lore* could be dated. A card is
 * a `characters` row, not a lorebook entry, so it needs its own cascade.
 *
 * ⚠ Keyed to the CHARACTER, not to the cast binding. The same character may be
 * bound into several books; whether an amendment should be per-book is the
 * question `lorebook_id` answers — it is carried, nullable, so a card change
 * can be scoped to one book's line or left global.
 */
/**
 * Where in their own life a member is standing, and when.
 *
 * A **presence** says: this member, at this point of their life, is in the
 * world from this date until that one. One member normally has one; a book
 * that never says otherwise has none at all, which reads as "always here, at
 * no particular age".
 *
 * ⚠ **This is the minimal form of the track** in the story-time design (§4d),
 * and it is what makes two of somebody possible: two overlapping presences of
 * one member are two people in a room, which no amount of resolving a single
 * row can express.
 *
 * ⚠ `personal_position` is a plain integer the author gives — an age, a
 * chapter, whatever they count in — so it needs no calendar and works in a
 * free-form book. When the calendar core lands it can be derived from a birth
 * instead of typed, and nothing stored here changes.
 *
 * ⚠ `until` is **exclusive**, as a window is: a presence ending at Y540 is
 * already over when you read Y540.
 */
export const castPresences = pgTable(
	"cast_presences",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookBindingId: integer("lorebook_binding_id")
			.notNull()
			.references(() => lorebookBindings.id, { onDelete: "cascade" }),
		/** Denormalised so the workspace reads a book's presences in one query. */
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		branchId: integer("branch_id").references(() => lorebookBranches.id, {
			onDelete: "cascade"
		}),
		/** Their own point. Ordered numerically; the calendar has no say. */
		personalPosition: integer("personal_position").notNull(),
		fromYear: integer("from_year").notNull(),
		fromMonth: integer("from_month"),
		fromDay: integer("from_day"),
		untilYear: integer("until_year"),
		untilMonth: integer("until_month"),
		untilDay: integer("until_day"),
		/** Why this version is here — "came back to stop herself". */
		note: text("note"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("cast_presences_member_idx").on(t.lorebookBindingId),
		index("cast_presences_book_idx").on(t.lorebookId),
		// Branch deletes cascade through this; partial, NULL being main.
		index("cast_presences_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		// The calendar narrows left to right, at both ends of the window.
		check(
			"cast_presences_from_check",
			sql`(${t.fromMonth} IS NOT NULL OR ${t.fromDay} IS NULL)`
		),
		check(
			"cast_presences_until_check",
			sql`(${t.untilMonth} IS NOT NULL OR ${t.untilDay} IS NULL)`
		),
		// A day without a year is not a date; an end needs one to be an end.
		check(
			"cast_presences_until_year_check",
			sql`(${t.untilYear} IS NOT NULL OR (${t.untilMonth} IS NULL AND ${t.untilDay} IS NULL))`
		)
	]
)

export const castAmendments = pgTable(
	"cast_amendments",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/**
		 * The cast member this overlays — a `lorebook_bindings` row, not a
		 * `characters` row.
		 *
		 * ⚠ **Ruled 2026-09-23, superseding ruling 5's wording.** What shifts
		 * over a story is the CAST MEMBER: their name, aliases, state, summary
		 * — and **which card represents them**. A character card is a
		 * reusable asset that can appear in several books; the person in *this*
		 * story is the cast member. Amending the card itself would change them
		 * in every book that uses it, which is never what a dated change means.
		 *
		 * ⚠ This is what makes "a different card for a different lifecycle"
		 * fall out for free: `character_id` is one of the columns `fields` can
		 * overlay, so an amendment at Y20 can point the same cast member at the
		 * older card, and every read as of Y20 resolves through it.
		 */
		lorebookBindingId: integer("lorebook_binding_id")
			.notNull()
			.references(() => lorebookBindings.id, { onDelete: "cascade" }),
		/**
		 * Denormalised from the binding so the pool can read every overlay in
		 * a book in ONE query, exactly as `entry_amendments` does.
		 *
		 * NOT NULL, unlike the `character_amendments` it replaces: a cast
		 * member always belongs to a book, so the "true everywhere" case that
		 * table allowed does not exist here — and with it goes the CHECK that
		 * had to refuse a branch without a book.
		 */
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		branchId: integer("branch_id").references(() => lorebookBranches.id, {
			onDelete: "cascade"
		}),
		year: integer("year").notNull(),
		month: integer("month"),
		day: integer("day"),
		/**
		 * Where in their own LIFE this change begins, when it is a change to
		 * them rather than to the world around them.
		 *
		 * ⚠ Two axes on one table, deliberately (design §4d, §4i.1). A row with
		 * a personal position resolves against an APPEARANCE's position; a row
		 * without resolves against the world date in `year`/`month`/`day`, as
		 * every row does today. The author picks by answering "when she was
		 * 34" or "in Y540", and both are true things to say.
		 *
		 * ⚠ It survives time travel, which a world date cannot: "Y-300" cannot
		 * say whether she was thirty or sixty when she was there.
		 */
		personalPosition: integer("personal_position"),
		/**
		 * A partial of what a cast member says at a date — `CAST_AMENDABLE`
		 * (`sockets/amendments.ts`, plan A25): `name`, `aliases`, `summary`,
		 * `nodeState`, `nodeVisibility`, `spriteSet`, and `characterId` — the
		 * card that draws them from this date, which is then one of the
		 * member's cards (`utils/castMemberCards.ts`). Never empty: a change
		 * that sets nothing is refused.
		 */
		fields: json("fields")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		historyEntryId: integer("history_entry_id").references(
			() => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("cast_amendments_member_date_idx").on(
			t.lorebookBindingId,
			t.year,
			t.month,
			t.day
		),
		index("cast_amendments_book_idx").on(t.lorebookId),
		// Branch deletes cascade through this; partial, NULL being main.
		index("cast_amendments_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		// A history entry delete sets this NULL on the overlays it recorded.
		index("cast_amendments_history_entry_id_idx")
			.on(t.historyEntryId)
			.where(sql`${t.historyEntryId} IS NOT NULL`),
		check(
			"cast_amendments_date_check",
			sql`(${t.month} IS NOT NULL OR ${t.day} IS NULL)`
		)
	]
)

/**
 * 🚧 A **character version** — one complete 🚧 character profile at a point.
 * It belongs to a card (a **card version**, an authored release: `number` +
 * `label`) or to a cast member (a **cast version**: its evolution along a book
 * line); a reading picks one row (`versionInForce`). Plan §32 §1, §33.
 *
 * Exactly one of `card_id` / `cast_member_id` is set. A profile field named in
 * `follows` reads its parent card version's value, and its own column is
 * ignored; every other field is this version's own value, which may be empty.
 * A cast version may carry a **Memory**: *Remembers as of* (a line and a story
 * date) and *Nothing before* (a story date), both empty by default.
 */
export const characterVersions = pgTable(
	"character_versions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		cardId: integer("card_id").references(() => characters.id, {
			onDelete: "cascade"
		}),
		castMemberId: integer("cast_member_id").references(
			() => lorebookBindings.id,
			{ onDelete: "cascade" }
		),
		/** Card versions only; unique per card. The current card version is the highest. */
		number: integer("number"),
		/** The **version label**, e.g. "1.1"; takes over `characters.character_version`. */
		label: text("label"),
		/** A cast version's parent card version; null = card-less. */
		parentVersionId: integer("parent_version_id").references(
			(): AnyPgColumn => characterVersions.id,
			{ onDelete: "set null" }
		),
		/** Copied from the member. */
		lorebookId: integer("lorebook_id").references(() => lorebooks.id, {
			onDelete: "cascade"
		}),
		/** Null = main. */
		branchId: integer("branch_id").references(() => lorebookBranches.id, {
			onDelete: "cascade"
		}),
		/** Day grain; a null year is undated. */
		year: integer("year"),
		month: integer("month"),
		day: integer("day"),
		historyEntryId: integer("history_entry_id").references(
			() => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		/** The session clock at the write; only the coalescing key reads them. */
		atHour: integer("at_hour"),
		atMinute: integer("at_minute"),
		/** The life point; null = applies to every appearance. */
		personalPosition: integer("personal_position"),
		/** Plain ints, no FK (provenance). */
		sourceSessionId: integer("source_session_id"),
		sourceMessageId: integer("source_message_id"),
		/** `user:<id>` · `run:<id>` · `script:<id>` · `plugin:<id>` · `lift`. */
		writtenBy: text("written_by"),
		note: text("note"),
		/** Plain int, no FK (provenance). */
		liftedFromAmendmentId: integer("lifted_from_amendment_id"),
		/** The turn tie Back uses. */
		validFromMessageId: integer("valid_from_message_id").references(
			() => messages.id,
			{ onDelete: "set null" }
		),
		/**
		 * 🚧 The **write order**: no default — the versions writer sets it
		 * from the id on insert, and a copy inherits its source's. A branch's
		 * write-order mark cuts what its ancestors wrote after the fork. §32 §5b.
		 */
		writeOrder: bigint("write_order", { mode: "number" }).notNull(),
		/** The **retire mark** (§33.2); null = not retired. */
		retiredOrder: bigint("retired_order", { mode: "number" }),
		/** The **Remembers as of** line; null = the main line. Meaningful only with a year. The line's delete moves Memories first, so the set-null is a backstop. */
		remembersAsOfBranchId: integer("remembers_as_of_branch_id").references(
			() => lorebookBranches.id,
			{ onDelete: "set null" }
		),
		/** The **Remembers as of** date; a null year = no Memory (the character reads as the session does). */
		remembersAsOfYear: integer("remembers_as_of_year"),
		remembersAsOfMonth: integer("remembers_as_of_month"),
		remembersAsOfDay: integer("remembers_as_of_day"),
		/** The **Nothing before** date; a null year = no bar. */
		nothingBeforeYear: integer("nothing_before_year"),
		nothingBeforeMonth: integer("nothing_before_month"),
		nothingBeforeDay: integer("nothing_before_day"),
		// ── The profile. Nullable: a followed field holds no own value. ──
		name: text("name"),
		nickname: text("nickname"),
		aliases: text("aliases")
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		summary: text("summary"),
		description: text("description"),
		personality: text("personality"),
		scenario: text("scenario"),
		/** The merged opener + alternates + group-only; empty greetings kept. */
		greetings: jsonb("greetings")
			.notNull()
			.default([])
			.$type<{ text: string; groupOnly?: boolean }[]>(),
		exampleDialogues: text("example_dialogues")
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		postHistoryInstructions: text("post_history_instructions"),
		/** Named `creator_notes`, not `notes`, so it never reads as the provenance `note`. */
		creatorNotes: jsonb("creator_notes").$type<{
			text: string
			lang?: string
			variants: Record<string, string>
		} | null>(),
		strokes: jsonb("strokes").notNull().default([]).$type<Stroke[]>(),
		faceMediaId: integer("face_media_id").references(() => files.id, {
			onDelete: "set null"
		}),
		likeness: jsonb("likeness").$type<CharacterLikenessInput | null>(),
		timbre: jsonb("timbre").$type<CharacterTimbreInput | null>(),
		/** A sprite set's name; null = the default set. */
		spriteSet: text("sprite_set"),
		extensions: jsonb("extensions")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/** Cast versions only. */
		nodeState: text("node_state").$type<NodeState>(),
		/** Cast versions only. */
		nodeVisibility: text("node_visibility").$type<NodeVisibility>(),
		/** The profile fields this version reads from its parent card version. */
		follows: text("follows")
			.array()
			.notNull()
			.default(sql`'{}'::text[]`),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		uniqueIndex("character_versions_card_number_idx").on(
			t.cardId,
			t.number
		),
		// At most one base per member.
		uniqueIndex("character_versions_base_idx")
			.on(t.castMemberId)
			.where(
				sql`${t.cardId} IS NULL AND ${t.branchId} IS NULL AND ${t.year} IS NULL AND ${t.personalPosition} IS NULL AND ${t.sourceSessionId} IS NULL`
			),
		index("character_versions_member_date_idx").on(
			t.castMemberId,
			t.branchId,
			t.year,
			t.month,
			t.day
		),
		index("character_versions_book_idx").on(t.lorebookId),
		index("character_versions_valid_from_message_idx")
			.on(t.validFromMessageId)
			.where(sql`${t.validFromMessageId} IS NOT NULL`),
		index("character_versions_history_entry_idx")
			.on(t.historyEntryId)
			.where(sql`${t.historyEntryId} IS NOT NULL`),
		index("character_versions_branch_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		index("character_versions_memory_branch_idx")
			.on(t.remembersAsOfBranchId)
			.where(sql`${t.remembersAsOfBranchId} IS NOT NULL`),
		index("character_versions_parent_idx")
			.on(t.parentVersionId)
			.where(sql`${t.parentVersionId} IS NOT NULL`),
		index("character_versions_source_idx")
			.on(t.sourceSessionId, t.sourceMessageId)
			.where(sql`${t.sourceSessionId} IS NOT NULL`),
		index("character_versions_face_media_idx")
			.on(t.faceMediaId)
			.where(sql`${t.faceMediaId} IS NOT NULL`),
		check(
			"character_versions_one_owner_check",
			sql`(${t.cardId} IS NULL) <> (${t.castMemberId} IS NULL)`
		),
		// A card version has a number, follows nothing, and has no parent,
		// book, line, date, life point, anchor, source or node fields.
		check(
			"character_versions_card_version_check",
			sql`${t.cardId} IS NULL OR (${t.number} IS NOT NULL AND cardinality(${t.follows}) = 0 AND ${t.parentVersionId} IS NULL AND ${t.lorebookId} IS NULL AND ${t.branchId} IS NULL AND ${t.year} IS NULL AND ${t.historyEntryId} IS NULL AND ${t.atHour} IS NULL AND ${t.personalPosition} IS NULL AND ${t.sourceSessionId} IS NULL AND ${t.sourceMessageId} IS NULL AND ${t.validFromMessageId} IS NULL AND ${t.nodeState} IS NULL AND ${t.nodeVisibility} IS NULL)`
		),
		// A cast version has no number, has its book, and carries node state
		// and visibility.
		check(
			"character_versions_cast_version_check",
			sql`${t.castMemberId} IS NULL OR (${t.number} IS NULL AND ${t.lorebookId} IS NOT NULL AND ${t.nodeState} IS NOT NULL AND ${t.nodeVisibility} IS NOT NULL)`
		),
		// "A version with `follows` has a parent" is the writer's rule
		// (`characters/versions.ts`), not a CHECK: `parent_version_id` is SET
		// NULL on a card's hard delete (a user cascade, the attic), and a CHECK
		// would turn that backstop into a refusal. A version left with follows
		// and no parent reads those fields as empty and is logged (plan §33,
		// cv-schema scope review, 2026-11-05).
		check(
			"character_versions_anchor_source_check",
			sql`${t.validFromMessageId} IS NULL OR ${t.sourceSessionId} IS NOT NULL`
		),
		// An undated authored cast version can only be on main with no life
		// point: that makes it the base.
		check(
			"character_versions_undated_base_check",
			sql`${t.castMemberId} IS NULL OR ${t.year} IS NOT NULL OR ${t.sourceSessionId} IS NOT NULL OR (${t.branchId} IS NULL AND ${t.personalPosition} IS NULL)`
		),
		check(
			"character_versions_date_check",
			sql`(${t.month} IS NOT NULL OR ${t.day} IS NULL) AND (${t.year} IS NOT NULL OR ${t.month} IS NULL)`
		),
		// A card version carries no Memory; the line rides only with a year;
		// each Memory date obeys the date-part rule.
		check(
			"character_versions_memory_check",
			sql`(${t.cardId} IS NULL OR (${t.remembersAsOfYear} IS NULL AND ${t.remembersAsOfBranchId} IS NULL AND ${t.nothingBeforeYear} IS NULL)) AND (${t.remembersAsOfBranchId} IS NULL OR ${t.remembersAsOfYear} IS NOT NULL) AND (${t.remembersAsOfMonth} IS NOT NULL OR ${t.remembersAsOfDay} IS NULL) AND (${t.remembersAsOfYear} IS NOT NULL OR ${t.remembersAsOfMonth} IS NULL) AND (${t.nothingBeforeMonth} IS NOT NULL OR ${t.nothingBeforeDay} IS NULL) AND (${t.nothingBeforeYear} IS NOT NULL OR ${t.nothingBeforeMonth} IS NULL)`
		)
	]
)

export const characterVersionsRelations = relations(
	characterVersions,
	({ one, many }) => ({
		card: one(characters, {
			fields: [characterVersions.cardId],
			references: [characters.id]
		}),
		castMember: one(lorebookBindings, {
			fields: [characterVersions.castMemberId],
			references: [lorebookBindings.id]
		}),
		parentVersion: one(characterVersions, {
			fields: [characterVersions.parentVersionId],
			references: [characterVersions.id],
			relationName: "characterVersionParent"
		}),
		childVersions: many(characterVersions, {
			relationName: "characterVersionParent"
		}),
		lorebook: one(lorebooks, {
			fields: [characterVersions.lorebookId],
			references: [lorebooks.id]
		}),
		branch: one(lorebookBranches, {
			fields: [characterVersions.branchId],
			references: [lorebookBranches.id]
		}),
		historyEntry: one(lorebookEntries, {
			fields: [characterVersions.historyEntryId],
			references: [lorebookEntries.id]
		}),
		validFromMessage: one(messages, {
			fields: [characterVersions.validFromMessageId],
			references: [messages.id]
		}),
		faceMedia: one(files, {
			fields: [characterVersions.faceMediaId],
			references: [files.id]
		})
	})
)

/**
 * Named vectors — N independently-configured spaces per entry.
 *
 * Qdrant and Weaviate's term, and not "multi-vector", which in the IR
 * literature means ColBERT-style late interaction.
 *
 * **Why they leave the entry row**, strongest reason first: one column is one
 * vector permanently; chunking is not a column shape; a model migration needs
 * the old and new spaces to coexist; sparse population is single-table-
 * inheritance NULL sprawl in miniature; and the circular staleness bug — a
 * vector in the row means re-embedding *writes the row*, moving `updated_at`,
 * which is the signal staleness is computed from.
 */
export const lorebookEntryVectors = pgTable(
	"lorebook_entry_vectors",
	{
		entryId: integer("entry_id")
			.notNull()
			.references(() => lorebookEntries.id, { onDelete: "cascade" }),
		/** The space, e.g. `core:vec/default@1`. Versioned in the name, so a
		 *  recipe change re-embeds only that name. */
		vectorName: text("vector_name").notNull(),
		/** 0 for a whole-entry vector. Chunking is a per-type retrieval-unit
		 *  decision, and the key is what makes it not a schema change. */
		chunkIndex: integer("chunk_index").notNull().default(0),

		/**
		 * The comparison key: `(model, modelVersion, normalization, dims)`.
		 *
		 * Qdrant, Elasticsearch, Vespa and typed-column pgvector all reject a
		 * wrong-*sized* vector loudly and **none of them detect
		 * same-dimension-different-model** — two different 768-dim encoders
		 * return a plausible, meaningless cosine. Carrying model identity and
		 * refusing a query whose encoder does not match is nearly free and
		 * closes that gap.
		 *
		 * ⚠ `model` is nullable, and NULL is a real answer rather than a
		 * missing one: the legacy tables allow an `embedding` with a NULL
		 * `embedding_model`, and the honest record of such a vector is *we do
		 * not know what produced this*. It costs nothing and loses nothing —
		 * `rankBySimilarity` already drops a row whose model does not equal the
		 * loaded one, so a NULL never matched any encoder before this table
		 * existed either. The row is carried rather than dropped so nothing is
		 * destroyed, and the vectorizer replaces it on its next pass.
		 */
		model: text("model"),
		modelVersion: text("model_version"),
		normalization: text("normalization"),
		dims: integer("dims").notNull(),

		vector: real("vector").array().notNull(),
		/**
		 * What the vector was computed over, hashed.
		 *
		 * The staleness signal that replaces `updated_at`, and it is more
		 * precise than one: editing an entry's content re-embeds, editing an
		 * unrelated `fields` value does not.
		 */
		sourceHash: text("source_hash"),
		/**
		 * The recipe that produced what was embedded, when there was one.
		 *
		 * ⚠ **NULL is a real answer, not a missing one:** it says *this space's
		 * derivation reads nothing but the row*. `core:vec/default@1` embeds the
		 * entry's own title and content, so content moved is the whole of its
		 * staleness and these two columns stay empty for it.
		 *
		 * `core:vec/entity@1` is the case they exist for. It embeds an entry's
		 * **names** — the title, the aliases its body declares, and the bound
		 * character's names — so two things outside the row decide what the same
		 * unchanged text yields: the extractor that reads the appositives, and
		 * the vocabulary the cast is read from. Design §13.3 names the third
		 * identity for annotations and says plainly that it *"has no analogue in
		 * the vector case"* — which was true while the only vector space embedded
		 * content. A space whose input is derived needs it too, and it is carried
		 * here in the shape `entry_annotations` already carries it rather than as
		 * a second discipline growing beside the first.
		 *
		 * A pair of columns and not a blob inside `chunk_meta`, because a reader
		 * must be able to refuse a whole book's stale name vectors from one
		 * cheaply-known hash without re-deriving every entry's name list — which
		 * is exactly what `source_hash` alone cannot do here, since deriving it
		 * *is* the work.
		 */
		extractorVersion: text("extractor_version"),
		/** Over the vocabulary the names were read from. Names moved ⇒ re-embed. */
		gazetteerHash: text("gazetteer_hash"),
		/**
		 * Sentence-window context and chunk offsets — excluded from the
		 * embedding, swapped in at synthesis.
		 *
		 * `core:vec/entity@1` stores `{ name, kind }` here: the chunk key is an
		 * index and a reader needs the string back to say *"matched “the
		 * captain” → Captain Vell"*. That is content about the chunk, which is
		 * what this column is for; the freshness identity is not, and lives in
		 * the two columns above.
		 */
		chunkMeta: jsonb("chunk_meta")
			.notNull()
			.default({})
			.$type<Record<string, any>>(),
		/** Nullable: the legacy tables carry embeddings whose `vectorized_at`
		 *  is NULL, and stamping `now()` on those would invent a fact. */
		vectorizedAt: timestamp("vectorized_at")
	},
	(t) => [
		// The key *is* (entry, name, chunk) — no surrogate id, because there is
		// no second way to name one of these rows.
		primaryKey({
			name: "lorebook_entry_vectors_pkey",
			columns: [t.entryId, t.vectorName, t.chunkIndex]
		})
		// Deliberately no other index. Part 5's ruling is exact scan with the
		// predicate and the ordering in one statement and **no ANN index**:
		// filtered ANN recall was measured at 39.7% on two ANDed predicates,
		// and temporal validity is exactly the low-selectivity predicate that
		// breaks it worst.
	]
)

export const lorebookEntriesRelations = relations(
	lorebookEntries,
	({ one, many }) => ({
		lorebook: one(lorebooks, {
			fields: [lorebookEntries.lorebookId],
			references: [lorebooks.id]
		}),
		anchorBinding: one(lorebookBindings, {
			fields: [lorebookEntries.anchorBindingId],
			references: [lorebookBindings.id]
		}),
		/** History entries only — a scene contributes to the entry it summarises. */
		scenes: many(scenes),
		vectors: many(lorebookEntryVectors)
	})
)

export const lorebookEntryVectorsRelations = relations(
	lorebookEntryVectors,
	({ one }) => ({
		entry: one(lorebookEntries, {
			fields: [lorebookEntryVectors.entryId],
			references: [lorebookEntries.id]
		})
	})
)

// ─── Annotations ──────────────────────────────────────────────────────────────

/**
 * What a passage names — the NER subsystem's store (design §13.2).
 *
 * ## Two tables, not one keyed `(sourceKind, sourceId)`
 *
 * Plan Part 5 rules this and the Django generic-relation critique is what
 * decides it: a generic pointer has no foreign key, so no `ON DELETE`, no
 * automatic index, and no way to filter *through* the reference. Annotations are
 * high-volume machine-written derived data over two very different parents, so
 * the deliberate duplication below is the cheaper trade — each table gets a real
 * cascade from its own parent and an index that means something.
 *
 * ## The resolved reference is the point of tier one
 *
 * `character_id` / `ref_entry_id` are the exclusive arc: at most
 * one is set, and only for a **gazetteer** hit — a name the world already knows,
 * matched on a word boundary and resolved to the row it names. That is what
 * makes `Alice` and her nickname `Al` one entity rather than two. An **open**
 * hit — a capitalised run the gazetteer did not claim — carries none of them and
 * stays a string, which is plan Part 2's *"references that don't resolve yet"*:
 * resolution is enrichment, not a precondition.
 *
 * `ON DELETE SET NULL` rather than cascade, and the difference matters. Deleting
 * a character does not make the sentence stop naming them; it makes the name
 * unresolvable. Cascading would delete annotation rows *while their source hash
 * still matched*, so the parent would look freshly annotated and be quietly
 * missing an entity — the exact silent-wrongness `source_hash` exists to
 * prevent.
 *
 * ## Freshness carries two identities, not one
 *
 * `extractor_version` + `source_hash` is design §13.3's discipline, the third
 * use of the same idea (named vectors carry `(model, modelVersion, …)`, summary
 * spans carry a `sourceHash` over the range they cover). `gazetteer_hash` is the
 * third: extraction is *dictionary lookup against a known vocabulary*, so a
 * renamed character or a new entry title changes what the same text yields even
 * though the text did not move. Two columns rather than one blended hash so a
 * receipt can say which of the two went stale.
 *
 * **Staleness degrades to correct-and-verbose, never to silently-wrong.** A row
 * whose triple does not match is not evidence: entries are re-extracted in place
 * (small N, cheap, no model), messages are ignored for that turn and re-annotated
 * in the background.
 *
 * ## The empty extraction is a row
 *
 * ⚠ A passage that names nothing is recorded as a single row with
 * `entity_key = ''` and `tier = 'none'`. Without it "no rows" would mean both
 * *never extracted* and *extracted, found nothing*, and the freshness check
 * would re-extract those passages forever. The sentinel never matches a real
 * entity key — every reader filters on keys the conversation actually produced,
 * and no such key is the empty string — so it is invisible to search by
 * construction.
 *
 * ⚠ No `lorebook_id`: a row is a book's only through its entry, and every
 * cleanup reaches it by the `entry_id` cascade. A book-level operation (a
 * copy, a count, a delete that is not an entry delete) has to join through
 * `lorebook_entries` — the lorebook table registry (plan B1) records it.
 */
export const entryAnnotations = pgTable(
	"entry_annotations",
	{
		entryId: integer("entry_id")
			.notNull()
			.references(() => lorebookEntries.id, { onDelete: "cascade" }),
		/** `character:12` for a resolved hit, `open:the ashguard riders`
		 *  otherwise, `''` for the empty-extraction sentinel above. */
		entityKey: text("entity_key").notNull(),
		/** The surface form as first seen, for receipts. */
		surface: text("surface").notNull().default(""),
		/** Lowercased, whitespace-collapsed — what the matcher compares. */
		normalized: text("normalized").notNull().default(""),
		/** `model` | `gazetteer` | `open` | `none` (the sentinel). */
		tier: text("tier").notNull(),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		/** The lorebook entry this name resolves to — an entry titled after it. */
		refEntryId: integer("ref_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		/**
		 * The tier's prior, not a calibrated probability.
		 *
		 * A dictionary hit is 1 because it matched a name the world declared; an
		 * open hit is below that because a capitalised run is a guess. The
		 * heuristic extractor computes nothing finer, and **the ranker does not
		 * read this** — weighting the score by it would make the entity mechanism and
		 * the admission gate disagree about the same entity, and the gate's
		 * calibration is measured. It is here because it is the column a real
		 * NER model fills (plan phase 9), and it reaches the receipt.
		 */
		confidence: real("confidence").notNull().default(1),
		/** How many times the passage named it. */
		mentions: integer("mentions").notNull().default(0),
		/** `[{start, end}]` character offsets, for a receipt to point at. */
		spans: jsonb("spans")
			.notNull()
			.default(sql`'[]'::jsonb`)
			.$type<Array<{ start: number; end: number }>>(),
		extractorVersion: text("extractor_version").notNull(),
		/**
		 * The entry's `annotation_text_hash` when the pass read it. Differs
		 * from the entry's now ⇒ the text moved ⇒ re-extract.
		 */
		sourceHash: text("source_hash").notNull(),
		/** Over the vocabulary matched against. Names moved ⇒ re-extract. */
		gazetteerHash: text("gazetteer_hash").notNull(),
		/**
		 * The entity model whose spans this pass included — its identity, as
		 * the entity star resolves it (`resolveNerTarget().modelId`) — or
		 * NULL for a lexical pass (no model starred, resident or answering).
		 *
		 * Not part of the freshness triple: it is what a move of the entity
		 * star is judged against (`applyNerStarChange`), so re-starring the
		 * model a row was annotated with keeps the row, and a different model
		 * re-scans only what it did not write.
		 */
		entityModel: text("entity_model"),
		/**
		 * The entity model's own label for a `model`-tier row — `PER`, `LOC`,
		 * `ORG`, `MISC`, `DATE`, whatever the checkpoint's `id2label` names —
		 * carried untranslated (`Entity.label`). NULL on every other tier: a
		 * gazetteer row is answered by its resolved reference and an open row
		 * by a capitalisation rule, and neither has a label to record. NULL too
		 * on a model row written before the column existed (0097); it gains one
		 * when the row is next re-extracted.
		 *
		 * ⚠ R3: never the bare `label`, which reads as display text. Not part
		 * of the freshness triple: the label is the model's answer, not an
		 * input to it.
		 */
		entityLabel: text("entity_label"),
		annotatedAt: timestamp("annotated_at").notNull().defaultNow()
	},
	(t) => [
		primaryKey({
			name: "entry_annotations_pkey",
			columns: [t.entryId, t.entityKey]
		}),
		/** The search: given the entities of a window, which entries name them. */
		index("entry_annotations_entity_idx").on(t.entityKey)
	]
)

/**
 * The same store over the transcript — and the half that makes NER a strategy
 * rather than a signal.
 *
 * Design §13.5: the entity mechanism *searches messages*, which nothing else does. The
 * vector mechanism is unwired on the shipped spec and the keyword mechanism only scans a
 * bounded window for triggers, so this is the first real retrieval over
 * conversation history.
 *
 * The parent is `messages` — the message model (20 §1) — rather than the legacy
 * `session_messages`. The two share identity by construction (the store writes
 * the legacy row and mirrors it under the same id) and `deleteLegacy*` removes
 * both, so the cascade here is the one that survives the legacy table retiring.
 *
 * Everything else about the shape, including the empty-extraction sentinel, is
 * `entry_annotations` above; read its note.
 */
export const messageAnnotations = pgTable(
	"message_annotations",
	{
		messageId: integer("message_id")
			.notNull()
			.references(() => messages.id, { onDelete: "cascade" }),
		entityKey: text("entity_key").notNull(),
		surface: text("surface").notNull().default(""),
		normalized: text("normalized").notNull().default(""),
		tier: text("tier").notNull(),
		characterId: integer("character_id").references(() => characters.id, {
			onDelete: "set null"
		}),
		refEntryId: integer("ref_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		confidence: real("confidence").notNull().default(1),
		mentions: integer("mentions").notNull().default(0),
		spans: jsonb("spans")
			.notNull()
			.default(sql`'[]'::jsonb`)
			.$type<Array<{ start: number; end: number }>>(),
		extractorVersion: text("extractor_version").notNull(),
		/** The message's `embed_text_hash` when the pass read it — its content. */
		sourceHash: text("source_hash").notNull(),
		gazetteerHash: text("gazetteer_hash").notNull(),
		/** As on `entry_annotations`. */
		entityModel: text("entity_model"),
		/** As on `entry_annotations`. */
		entityLabel: text("entity_label"),
		annotatedAt: timestamp("annotated_at").notNull().defaultNow()
	},
	(t) => [
		primaryKey({
			name: "message_annotations_pkey",
			columns: [t.messageId, t.entityKey]
		}),
		index("message_annotations_entity_idx").on(t.entityKey)
	]
)

export const entryAnnotationsRelations = relations(
	entryAnnotations,
	({ one }) => ({
		entry: one(lorebookEntries, {
			fields: [entryAnnotations.entryId],
			references: [lorebookEntries.id]
		})
	})
)

export const messageAnnotationsRelations = relations(
	messageAnnotations,
	({ one }) => ({
		message: one(messages, {
			fields: [messageAnnotations.messageId],
			references: [messages.id]
		})
	})
)

// ─── Binding suggestions ──────────────────────────────────────────────────────

/**
 * What a human said about a name the world does not know yet.
 *
 * ## The candidate is derived; the decision is not
 *
 * The scene-cast plan's governing rule (§1) splits this table off from the
 * annotations above it. *"`emberfall` was named and resolves to nothing"* is
 * exactly `entry_annotations` ∪ `message_annotations` filtered to the `open:`
 * tier, recomputed on demand and correct the moment the vocabulary widens — so
 * it is **not** stored as a fact. *"a human looked at `emberfall` and said no"*
 * is nowhere in the text, cannot be recomputed from it, and is what these rows
 * hold. Every derived column here (`occurrences`, `first_seen_at`,
 * `last_seen_at`, `example_*`) is a **cache refreshed by each scan**, present so
 * a list renders without re-walking every annotation; `status`, `decided_at`
 * and `resolved_binding_id` are the record.
 *
 * ## Why `ignored` has to be a row and not a filter
 *
 * Plan §4 asks for two things that pull against each other: a dismissed name
 * must not come back on every scan, and a dismissal must stay visible and
 * reversible — *"a log of found+ignored, not yet added binding suggestions"*.
 * A suppression list expressed as anything other than a row (a hash set in
 * memory, a deleted row, a `NOT IN` over some other table) satisfies the first
 * and loses the second. So the row persists at every status and the *list* is
 * what filters: `pending` is the proposition, `ignored` is the log, `added` is
 * the receipt.
 *
 * ⚠ **`added` suppresses on its own strength, not the gazetteer's.** Adding a
 * background binding — no character, no persona — contributes nothing to the
 * vocabulary (`annotations/loadVocabulary` says so in as many words: there is no
 * row for it to resolve *to*), so the name keeps coming back out of the open
 * tier for as long as the transcript says it. This status is the only thing
 * standing between the user and a suggestion to add what they just added.
 *
 * ## No foreign key on the example
 *
 * `example_source_kind`/`example_source_id` are **provenance, not a reference** —
 * the same call the `media` table makes. The snippet is a frozen copy taken at
 * scan time; deleting the message it came from does not make the decision
 * un-made, and neither of the two things a real key could do is wanted here
 * (cascade would delete the log, restrict would block an ordinary delete). The
 * next scan re-fills them from whatever still exists.
 */
export const bindingSuggestions = pgTable(
	"binding_suggestions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		/**
		 * The annotation's own key — `open:<normalized>`, lowercased and
		 * whitespace-collapsed by `entities.ts`.
		 *
		 * ⚠ Stored verbatim, prefix and all, rather than as the bare name. It
		 * is what a scan matches against and what a future tier would have to
		 * disambiguate from (`character:3` and `open:3` are different things),
		 * and re-deriving the prefix at every comparison is how two spellings of
		 * one identity get made.
		 */
		entityKey: text("entity_key").notNull(),
		/** The fullest surface form seen — what a person reads. Cache. */
		surface: text("surface").notNull().default(""),
		/** `pending` | `ignored` | `added`. The decision. */
		status: text("status").notNull().default("pending"),
		/** Total mentions across every source that named it. Cache. */
		occurrences: integer("occurrences").notNull().default(0),
		/** How many distinct entries/messages named it. Cache. */
		sourceCount: integer("source_count").notNull().default(0),
		/**
		 * The earliest and latest *source* timestamp among the sources that
		 * name it — when the story said it, not when the extractor noticed.
		 * Cache; a scan may move `first_seen_at` backwards when an older source
		 * is annotated later, which is the honest answer rather than a bug.
		 */
		firstSeenAt: timestamp("first_seen_at").notNull().defaultNow(),
		lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
		/** One line of the text that named it, so the decision needs no hunting. */
		exampleContext: text("example_context").notNull().default(""),
		/** `entry` | `message` | `''`. Provenance for the line above. */
		exampleSourceKind: text("example_source_kind").notNull().default(""),
		exampleSourceId: integer("example_source_id"),
		/**
		 * What `add` created. `SET NULL` rather than cascade: deleting the
		 * binding afterwards does not un-decide the suggestion, and a log that
		 * vanished when its subject did would be no log at all.
		 */
		resolvedBindingId: integer("resolved_binding_id").references(
			() => lorebookBindings.id,
			{ onDelete: "set null" }
		),
		/** When a human moved it off `pending`. NULL while nobody has. */
		decidedAt: timestamp("decided_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		/** The identity a scan upserts on. */
		uniqueIndex("binding_suggestions_book_key_uq").on(
			t.lorebookId,
			t.entityKey
		),
		/** The list: one book's pending set, or one book's dismissal log. */
		index("binding_suggestions_book_status_idx").on(t.lorebookId, t.status)
	]
)

export const bindingSuggestionsRelations = relations(
	bindingSuggestions,
	({ one }) => ({
		lorebook: one(lorebooks, {
			fields: [bindingSuggestions.lorebookId],
			references: [lorebooks.id]
		}),
		resolvedBinding: one(lorebookBindings, {
			fields: [bindingSuggestions.resolvedBindingId],
			references: [lorebookBindings.id]
		})
	})
)

// ─── Stats and states ────────────────────────────────────────────────────────
//
// Three levels, three tables, one key. A slot is **declared** in the SDK
// registry (`@serene-pub/sdk` attributes.ts, owned by core for the types and by
// genres/plugins/admins for the definitions), **configured** here per owner,
// and **valued** here per owner. Config and value are structurally identical —
// `(owner, slot, validity, payload)` — differing only in whether the payload is
// schema-shaped or value-shaped, which is why they are two tables and not two
// systems.
//
// ## `owner_kind` + `owner_id`, and what each one points at
//
// | kind | `owner_id` | `session_id` |
// |---|---|---|
// | `card` | `characters.id` — the portable template | null |
// | `cast_member` | `lorebook_bindings.id` — this world's cast | null |
// | `lorebook` | `lorebooks.id` — the world itself | null |
// | `session` | `sessions.id` — this run's world | the same id |
// | `session_cast` | `characters.id` — this run's cast member | the session |
// | `location` 🚧 | `lorebook_entries.id` — a place in this world (phase 4) | null |
// | `session_location` 🚧 | `lorebook_entries.id` — this run's place | the session |
// | `player_seat` 🚧 | `session_personas.id` — a player seat, card or not | the session |
// | `seated_member` 🚧 | `lorebook_bindings.id` — the seated cast member (CHECK only until S4) | the session |
//
// No foreign key on `owner_id`: it points at six different tables depending on
// the row beside it, which is the one thing a foreign key cannot express.
// `session_id` **is** a key, and it is what makes the session layer disappear
// with its session instead of outliving it.
//
// ## Deviations only
//
// Every layer stores what it changes and nothing else, exactly as pipeline
// config does. Absence means **inherit**, never zero — which is the single rule
// that makes a genre raising a default reach every character nobody overrode.
// A read resolves session → lorebook → card → declaration default.

/**
 * What attaching a slot to an owner decided: "this character's Health caps at
 * 20", "moods in this world are these five".
 *
 * ⚠ Not validated by a database constraint, and it cannot be: the schema a
 * value is checked against is *derived from this row*, and it is the SDK
 * registry that knows how. Writes go through `$lib/server/state`, which
 * resolves the declaration and checks there.
 */
export const attributeConfigs = pgTable(
	"attribute_configs",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		ownerKind: text("owner_kind").notNull(),
		ownerId: integer("owner_id").notNull(),
		/** The declared slot: `core:slot/hp@1`, `acme.rp:slot/tension@1`. */
		slotId: text("slot_id").notNull(),
		/** The deviations this layer makes — `{ max: 40 }`, not the whole config. */
		config: jsonb("config")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * Required for the session-layer owner kinds, null for the template
		 * layers. Cascade is what retracts a session's whole state when the
		 * session goes.
		 */
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		/**
		 * From which message this configuration holds, on the session clock.
		 * NULL means "from the beginning", which is what every template-layer
		 * row is.
		 *
		 * ⚠ The parent is `messages`, not the legacy `session_messages` — the
		 * same call `message_annotations` makes, and for the same reason: the
		 * two share identity by construction and `deleteLegacy*` removes both,
		 * so this is the cascade that survives the legacy table retiring.
		 * Replacing a message is a different path and is not a delete; see
		 * `retractStateAnchoredTo`.
		 */
		validFromMessageId: integer("valid_from_message_id").references(
			(): AnyPgColumn => messages.id,
			{ onDelete: "cascade" }
		),
		/** `user` · `run:<id>` · `script:<id>` · `session:<id>`. Provenance, free text by design. */
		updatedBy: text("updated_by").notNull().default("user"),
		/**
		 * Which line of the world's history this row belongs to. NULL = main,
		 * the shared line (see `lorebook_branches`).
		 *
		 * Written by the durable writer (`state/durable.ts`) from the line the
		 * session plays on (`sessions.lorebook_branch_id`), and read through
		 * the shared line rule (`state/reading.ts`, `rowReadsOnLine`) like
		 * every other branched row.
		 *
		 * CASCADE, as the line's amendments, entries, scenes and links do: a
		 * branch-only fact goes with its branch. `set null` would move it onto
		 * main — onto every line — which is the leak a branch exists to stop.
		 */
		branchId: integer("branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "cascade" }
		),
		/**
		 * The story-clock anchor: which history entry this configuration holds
		 * from. `SET NULL` rather than cascade — deleting the entry loses the
		 * moment, not the fact that the cap was 40 then.
		 */
		historyEntryId: integer("history_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		/** The captured moment this row was recorded at, when one captured it. */
		sceneId: integer("scene_id").references((): AnyPgColumn => scenes.id, {
			onDelete: "set null"
		}),
		/**
		 * Where a durable row came from. **Plain ints with no key**, so the row
		 * outlives the session that produced it — the whole point of recording
		 * to the timeline is that deleting the session does not delete the
		 * history it wrote.
		 */
		sourceSessionId: integer("source_session_id"),
		sourceMessageId: integer("source_message_id"),
		/** Ledger narration / provenance, in a person's words. */
		note: text("note"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		// The whole read: "what does this owner say about this slot".
		index("attribute_configs_owner_idx").on(
			t.ownerKind,
			t.ownerId,
			t.slotId
		),
		// `stateFor(sessionId)` is one query over this.
		index("attribute_configs_session_idx").on(t.sessionId),
		// Branch deletes cascade through this; partial, NULL being main.
		index("attribute_configs_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		// The timeline read: "what did this owner carry at this moment".
		index("attribute_configs_moment_idx").on(
			t.ownerKind,
			t.ownerId,
			t.historyEntryId
		),
		// Foreign-key targets, as on `attribute_values` (plan D).
		index("attribute_configs_valid_from_message_id_idx")
			.on(t.validFromMessageId)
			.where(sql`${t.validFromMessageId} IS NOT NULL`),
		index("attribute_configs_history_entry_id_idx")
			.on(t.historyEntryId)
			.where(sql`${t.historyEntryId} IS NOT NULL`),
		index("attribute_configs_scene_id_idx")
			.on(t.sceneId)
			.where(sql`${t.sceneId} IS NOT NULL`),
		check(
			"attribute_configs_owner_kind_check",
			sql`${t.ownerKind} IN ('card', 'cast_member', 'lorebook', 'session', 'session_cast', 'location', 'session_location', 'player_seat', 'seated_member')`
		)
	]
)

/**
 * What a slot *is* right now, for one owner: "health = 12, as of message 47".
 *
 * ⚠ **A value is validated against the config valid at its own anchor**, never
 * against the current one. A cap that drops from 40 to 20 does not make a
 * recorded 35 illegitimate — it was legitimate when it was written, and a
 * declaration change governs new writes rather than destroying old rows. Same
 * rule the CHECK projection applies with `NOT VALID`.
 */
export const attributeValues = pgTable(
	"attribute_values",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		ownerKind: text("owner_kind").notNull(),
		ownerId: integer("owner_id").notNull(),
		slotId: text("slot_id").notNull(),
		/**
		 * The value, wrapped: `{ "v": 12 }`.
		 *
		 * Wrapped rather than stored bare because a slot's value is a scalar of
		 * four different types and `null` is a *meaningful* one — "cleared, read
		 * the layer below" — which a bare JSON `null` column could not tell from
		 * "no row".
		 */
		value: jsonb("value").notNull().$type<{ v: unknown }>(),
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		validFromMessageId: integer("valid_from_message_id").references(
			(): AnyPgColumn => messages.id,
			{ onDelete: "cascade" }
		),
		updatedBy: text("updated_by").notNull().default("user"),
		/**
		 * Which line of the world's history this row belongs to. NULL = main.
		 * Written and cascaded exactly as on `attribute_configs` — see there.
		 */
		branchId: integer("branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "cascade" }
		),
		/**
		 * The story-clock anchor. A character's attributes live with the
		 * versioned cast member *along the timeline*, and this is the position
		 * on it: `SET NULL` because losing the moment must not lose the value.
		 */
		historyEntryId: integer("history_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		/** The captured moment this row was recorded at, when one captured it. */
		sceneId: integer("scene_id").references((): AnyPgColumn => scenes.id, {
			onDelete: "set null"
		}),
		/**
		 * Where a durable row came from. **Plain ints with no key**, so the row
		 * outlives the session that produced it — which is the entire reason
		 * the session-delete safeguard writes one before the cascade.
		 */
		sourceSessionId: integer("source_session_id"),
		sourceMessageId: integer("source_message_id"),
		/** Ledger narration / provenance, in a person's words. */
		note: text("note"),
		/**
		 * The session's **state version** this row landed at (U5f) — what
		 * an accept compares a proposal's `base_version` against to tell an
		 * untouched slot from one that moved. Null = written before the
		 * counter existed, which reads as "never moved since".
		 */
		stateVersion: integer("state_version"),
		/**
		 * 🚧 The writing session's story clock as it stood when a session
		 * wrote this row (owner 2026-11-11: "tracking stat time relative to
		 * the session"): stamped by `setValue` from `sessionStoryNowOf`
		 * inside its transaction, never moved afterwards, and carried
		 * unchanged by every copy of the row (branch, Back and Forward,
		 * retract and restore). All NULL = no session wrote it (a starter
		 * kit, a dowry, a plugin's book, an editor write, an import), the
		 * session had no clock, or the row predates stamping. What a ruleset
		 * function's `writtenAgo.minutes` counts from.
		 */
		storyClockYear: integer("story_clock_year"),
		storyClockMonth: integer("story_clock_month"),
		storyClockDay: integer("story_clock_day"),
		storyClockHour: integer("story_clock_hour"),
		storyClockMinute: integer("story_clock_minute"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		...storyClockChecks("attribute_values", t),
		index("attribute_values_owner_idx").on(
			t.ownerKind,
			t.ownerId,
			t.slotId
		),
		index("attribute_values_session_idx").on(t.sessionId),
		// Branch deletes cascade through this; partial, NULL being main.
		index("attribute_values_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		// The timeline read: "what did this owner carry at this moment".
		index("attribute_values_moment_idx").on(
			t.ownerKind,
			t.ownerId,
			t.historyEntryId
		),
		// Foreign-key targets (plan D, missing indexes): every swipe or
		// regenerate deletes by the message, and a history entry or scene
		// delete sets these null. Partial — most rows carry none.
		index("attribute_values_valid_from_message_id_idx")
			.on(t.validFromMessageId)
			.where(sql`${t.validFromMessageId} IS NOT NULL`),
		index("attribute_values_history_entry_id_idx")
			.on(t.historyEntryId)
			.where(sql`${t.historyEntryId} IS NOT NULL`),
		index("attribute_values_scene_id_idx")
			.on(t.sceneId)
			.where(sql`${t.sceneId} IS NOT NULL`),
		check(
			"attribute_values_owner_kind_check",
			sql`${t.ownerKind} IN ('card', 'cast_member', 'lorebook', 'session', 'session_cast', 'location', 'session_location', 'player_seat', 'seated_member')`
		)
	]
)

/**
 * A change the **model** asked for, held at the review gate.
 *
 * The third writer has no authority of its own (`DESIGN-stats-and-states.md`):
 * a person's edit and a genre script's roll apply immediately, and a model's
 * lands here as a pending line with Accept and Reject. That is what supplies
 * the audit trail for "why is my HP 3", and it is the same propose-and-review
 * discipline the graph builder uses for everything play invents.
 *
 * Anchored to the message that proposed it, so a swipe takes its proposals with
 * it and the new reply proposes its own.
 */
export const stateProposals = pgTable(
	"state_proposals",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		messageId: integer("message_id").references(
			(): AnyPgColumn => messages.id,
			{ onDelete: "cascade" }
		),
		/**
		 * `value` — an attribute change. `possession` (an item moving as an
		 * edge) was retired in phase 3b and the CHECK narrowed on 2026-09-27
		 * with the edge table's drop; an item moving is a `value` list change
		 * on the owner's inventory stat.
		 *
		 * 🚧 `clock` — a **clock proposal** (live scenes §6, ★3, lane F,
		 * 2026-10-13): the state-keeper asking to move the session's story
		 * clock forward, `{ by, unit }`. Accepting it advances the session's
		 * clock (`advanceSessionStoryClock`); it names no owner and no slot,
		 * never supersedes (a step holds from wherever the clock stands), and
		 * is a time action for the boundary watcher once accepted.
		 * 🚧 `library` — a library change a core genre's outlet made or proposes
		 * (M2c path B): `LibraryChangePayload`, src/lib/server/library/writes.ts.
		 */
		kind: text("kind").notNull(),
		/**
		 * The change, in the same shape `core:task/set-state@1` takes on its
		 * `changes` port: `{ owner, slotId, value }`, or a list op `{ owner,
		 * slotId, op, items }`. One shape either side of the gate, so accepting a proposal
		 * is the same write the script writer makes. A `clock` row holds
		 * `{ kind: 'clock', by, unit }`, as `resolve-state-changes@1` hands it on.
		 */
		payload: jsonb("payload").notNull().$type<Record<string, unknown>>(),
		/**
		 * `pending` · `accepted` · `rejected` · `superseded` — the last is an
		 * accept that found the slot moved since `base_version` (U5f):
		 * decided, nothing applied, the row kept so the ledger says why.
		 *
		 * 🚧 Two more, for `clock` rows only (live scenes §15 G5/G7,
		 * 2026-10-13), because a moved clock has no value row to be read
		 * back from — the session's clock is a column, and this table is
		 * the store already anchored to the message the move rode with:
		 *
		 *  · `applied` — a clock move that never waited at the gate: the
		 *    state-keeper's under Trust the narrator, a *Time passes…*
		 *    press, a reply's fixed tick. Written by *Advance story clock*
		 *    as it moves the clock (`state/clockMoves.ts`).
		 *  · `skipped` — a clock move that was asked for and not made (a
		 *    story with no clock yet), the step skipping rather than
		 *    halting (`onRefusal: 'skip'`): nothing applied, the row kept
		 *    so the ledger says why, as `superseded` is.
		 *
		 * An `applied` or `accepted` clock row is what the ledger draws as
		 * "Time passes: 3 hours (… → …)", and what a delete, swipe,
		 * regenerate or retake of its message moves the clock back by.
		 */
		status: text("status").notNull().default("pending"),
		/** The run that asked. Free text, matching `updated_by` elsewhere. */
		proposedBy: text("proposed_by").notNull().default(""),
		/**
		 * The **state version** the change is a delta against (plans/29 R-15
		 * *Staleness and order*; U5f): the caller's `base` when it named one,
		 * else the session's version at propose time. Accept rebases against
		 * it — applied when the slot is untouched since, `superseded` when it
		 * moved. Null = proposed before the counter existed: applied as is.
		 */
		baseVersion: integer("base_version"),
		/**
		 * 🚧 Where a change to a **durable** owner (`lorebook`,
		 * `cast_member`, `location`) was proposed: the session's line (NULL
		 * main) and the history entry its write is dated at
		 * (`writeDatingAt`), both taken when it is PROPOSED (plan A22, ruled
		 * 2026-09-30). An accept applies it there, whatever the session's
		 * clock or line says by then — the same two columns the row it
		 * becomes carries on `attribute_values`, with the same keys: the line
		 * cascades (a deleted line's proposals go with it), the dating is
		 * `SET NULL` (losing the moment does not lose the change). Both NULL
		 * for a session-layer change, which has no line of its own.
		 */
		branchId: integer("branch_id").references(
			(): AnyPgColumn => lorebookBranches.id,
			{ onDelete: "cascade" }
		),
		historyEntryId: integer("history_entry_id").references(
			(): AnyPgColumn => lorebookEntries.id,
			{ onDelete: "set null" }
		),
		decidedAt: timestamp("decided_at"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		// The widget's whole query: this session's pending lines.
		index("state_proposals_session_status_idx").on(t.sessionId, t.status),
		// Branch deletes cascade through this; partial, NULL being main.
		index("state_proposals_branch_id_idx")
			.on(t.branchId)
			.where(sql`${t.branchId} IS NOT NULL`),
		index("state_proposals_message_idx").on(t.messageId),
		check(
			"state_proposals_kind_check",
			sql`${t.kind} IN ('value', 'clock', 'library')`
		),
		check(
			"state_proposals_status_check",
			sql`${t.status} IN ('pending', 'accepted', 'rejected', 'superseded', 'applied', 'skipped')`
		)
	]
)

// ─── Zones (rulesets as functions, D5, 2026-10-23) ───────────────────────────

/**
 * 🚧 What one **zone** holds — one owner's instance of one of its ruleset's
 * zone types (a hand, a deck, an inbox) — as of one moment.
 *
 * Append-only, like `attribute_values`: a change writes a new row with the
 * whole zone's entries, and the zone is its newest row. Anchored to the
 * message whose turn moved it (`valid_from_message_id`, cascading), so a
 * retake or a deleted reply takes its moves back with it and the row before
 * shows through — 🚧 and a swipe or a regenerate too (RF fix 4:
 * `retractStateAnchoredTo` takes the snapshots anchored to the replaced
 * reply, and a failed replacement puts them back). Each entry is a **held entry** — a copy stamped from its
 * lorebook entry, its `entryId` kept (a plain number, no key: the copy
 * outlives the entry), with `exposed` when its holder revealed it.
 *
 * The `carried` zone of a ruleset before sections is its repertoires' list
 * slots, read in place; this table holds every other zone, and `carried`
 * for a ruleset in sections.
 */
export const zoneContents = pgTable(
	"zone_contents",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		ownerKind: text("owner_kind").notNull(),
		ownerId: integer("owner_id").notNull(),
		/** The ruleset whose zone type this is — `jody:ruleset/hollow-hearts@1`. */
		rulesetId: text("ruleset_id").notNull(),
		/** The zone type's id within it — `hand`, `carried`. */
		zoneType: text("zone_type").notNull(),
		/** The held entries, in order: `[{ entryId, entryType, name, fields, count?, exposed? }]`. */
		entries: jsonb("entries")
			.notNull()
			.$type<Array<Record<string, unknown>>>(),
		validFromMessageId: integer("valid_from_message_id").references(
			(): AnyPgColumn => messages.id,
			{ onDelete: "cascade" }
		),
		updatedBy: text("updated_by").notNull().default("rules"),
		note: text("note"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		// The whole read: "what does this session's zones hold now".
		index("zone_contents_session_idx").on(
			t.sessionId,
			t.rulesetId,
			t.zoneType
		),
		index("zone_contents_owner_idx").on(t.ownerKind, t.ownerId),
		index("zone_contents_valid_from_message_id_idx")
			.on(t.validFromMessageId)
			.where(sql`${t.validFromMessageId} IS NOT NULL`),
		check(
			"zone_contents_owner_kind_check",
			sql`${t.ownerKind} IN ('card', 'cast_member', 'lorebook', 'session', 'session_cast', 'location', 'session_location', 'player_seat', 'seated_member')`
		)
	]
)

/**
 * 🚧 **A lore imprint** (RF fix 4, 2026-10-23: "what a message changed goes
 * with it"): one change a session's pipeline run made to a lorebook row — a
 * field it wrote (`field`, with `before` and `after`), or a row it made
 * (`field` NULL, `after` the row as made). Anchored to the message that
 * caused it (`message_id`, a plain int: a delete retracts it inside its own
 * transaction, so it never needs the cascade) and carrying the run
 * (`run_id`).
 *
 * The imprints are how a swipe, a regenerate or a delete takes back what the
 * replaced reply wrote on a lorebook (`retractImprints`, walked by
 * `retractStateAnchoredTo` and the message store's deletes):
 *
 *  · on a session's own notes, always;
 *  · on a real lorebook, only while the field (or the row) is still exactly
 *    as the run left it — this is the newest standing imprint of that field
 *    and the field holds its `after`. Otherwise it stays, and the imprint is
 *    **kept** (`status`): the entry says it was *written by a reply that was
 *    since replaced*, with **Revert** for whoever may edit the book.
 *
 * `before` / `after` are wrapped — `{ v: value }`, NULL where the field was
 * absent — so a field that held JSON null and one that held nothing are two
 * answers. The subject is polymorphic (`subject_kind`, `subject_id`: an entry,
 * a relationship row, a cast member, the notes' rule-fed overlay), so it
 * carries no key; a row deleted since is simply gone.
 *
 * `origin` is who or what made the change (only `run` and `apply` are written
 * today); `batch` is one Apply press's id (the unit a take-back undoes);
 * `cause` is who pressed and the session and message the change came from.
 *
 * ⚠ Not a **receipt** (a run's whole record), not an **amendment** (a dated
 * overlay a person writes), not the **rule-fed overlay** (what the notes lay
 * over a book) and not a **run artifact** (which rows a run touched, with no
 * values). A session's, never the book's: it goes with its session.
 */
export const loreImprints = pgTable(
	"lore_imprints",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** The message that caused it — plain, no key (see above). NULL: a session with no messages yet. */
		messageId: integer("message_id"),
		/** The run that wrote it; NULL for a person's accepted held change. */
		runId: text("run_id"),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		/** `entry` · `relationship` · `member` · `overlay` (the notes' rule-fed overlay, by the notes' id) · 🚧 `annex` (a lorebook annex write, M0 SHAPES L9; `field` = owner/key) · 🚧 `version` (an entry version, an `entry_amendments` row; `field` = its wire key). */
		subjectKind: text("subject_kind").notNull(),
		subjectId: integer("subject_id").notNull(),
		/** The column (`title`), a typed field (`fields.standing`), an overlay path; NULL = the row was made. */
		field: text("field"),
		before: jsonb("before").$type<{ v: unknown } | null>(),
		after: jsonb("after").$type<{ v: unknown } | null>(),
		/** `standing` — in force; `kept` — its reply was replaced and the book had moved on, so it stayed; 🚧 `settled` — at or before the session's settle line (pr-6 B4): `before` is gone, nothing takes it back. */
		status: text("status").notNull().default("standing"),
		/** Who or what made the change: `run` · `routine` · `press` · `person` · `apply` · `book-run` · `upgrade`. Only `run` and `apply` are written today; the others are reserved names for the lanes that follow. */
		origin: text("origin").notNull().default("run"),
		/** One Apply press's id — the unit a take-back undoes. NULL for a change no press made. */
		batch: text("batch"),
		/** Who pressed, and the session and message the change came from. */
		cause: jsonb("cause").$type<Record<string, unknown>>(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("lore_imprints_message_idx")
			.on(t.messageId)
			.where(sql`${t.messageId} IS NOT NULL`),
		index("lore_imprints_run_idx").on(t.sessionId, t.runId),
		index("lore_imprints_subject_idx").on(
			t.subjectKind,
			t.subjectId,
			t.field
		),
		index("lore_imprints_kept_idx")
			.on(t.lorebookId)
			.where(sql`${t.status} = 'kept'`),
		check(
			"lore_imprints_subject_kind_check",
			sql`${t.subjectKind} IN ('entry', 'relationship', 'member', 'overlay', 'annex', 'version')`
		),
		check(
			"lore_imprints_origin_check",
			sql`${t.origin} IN ('run', 'routine', 'press', 'person', 'apply', 'book-run', 'upgrade')`
		),
		check(
			"lore_imprints_status_check",
			sql`${t.status} IN ('standing', 'kept', 'settled')`
		)
	]
)

/**
 * 🚧 **A redline** (owner, 2026-11-13/14: "keep a change history … that's not
 * a dated change on the timeline"; "card edit history should be per
 * version"): one edit kept with what each changed key held before and after,
 * when, and who. The UI calls the list **Edit history**. Written only by
 * `recordRedline` (`server/lorebooks/redlines.ts`), on the transaction of the
 * write it records; a subject keeps its newest 50, never evicting the newest
 * a person wrote. Four subjects, exactly one key set (CHECK):
 *
 * - an **entry** (`entry_id`, cascade): its name, content, keys or typed
 *   fields, or a dated change's fields (`amendment_id`, cascade; NULL is the
 *   entry itself). The lorebook's; its owner clears it.
 * - a **card version** (`character_version_id`, cascade): its profile fields.
 *   The card owner's; the card owner clears it.
 * - a **cast version** (`character_version_id`, cascade): its profile fields.
 *   The lorebook's; the lorebook's owner clears it.
 * - a **scene** (`scene_id`, cascade): its cast — the participant and
 *   mentioned lists, by member id. The lorebook's; its owner clears it.
 *
 * ⚠ The `lore_` prefix is provisional: a card version's rows are not lore.
 * Never keyed by a lorebook: Apply and Take back move an entry between
 * books. `session_id`,
 * `message_id` and `user_id` are plain ints with no key, so deleting a
 * session or a person never erases the lorebook's history; `shown_as` is the
 * routine's or pipeline's shown name as it read when the row was written.
 *
 * `changes` is `{ [wire key]: { before, after } }`, each wrapped `{ v }`,
 * NULL where the key was absent.
 *
 * ⚠ Not a **lore imprint** (a session's per-turn undo record, which goes with
 * its session), not an **amendment** (a dated change on the timeline), not
 * the **admin logbook**. It belongs to the lorebook and never travels: not
 * copied, not exported, cleared by Share as a lorebook.
 */
export const loreRedlines = pgTable(
	"lore_redlines",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** The entry edited; NULL when the subject is a character version. */
		entryId: integer("entry_id").references(() => lorebookEntries.id, {
			onDelete: "cascade"
		}),
		/** The card version or cast version edited; NULL when the subject is an entry. */
		characterVersionId: integer("character_version_id").references(
			() => characterVersions.id,
			{ onDelete: "cascade" }
		),
		/** The scene whose cast was edited; NULL when the subject is not a scene. */
		sceneId: integer("scene_id").references(() => scenes.id, { onDelete: "cascade" }),
		/** The dated change this edit changed; NULL = the entry itself. Only with `entry_id`. */
		amendmentId: integer("amendment_id").references(() => entryAmendments.id, {
			onDelete: "cascade"
		}),
		changes: jsonb("changes")
			.$type<Record<string, { before: { v: unknown } | null; after: { v: unknown } | null }>>()
			.notNull(),
		/** `save` · `routine` · `apply` · `revert` · `take-back` · `restore` · `scene-compiler`. */
		cause: text("cause").notNull(),
		/** The person who made it — plain, no key. NULL: a run, or an Apply made by itself. */
		userId: integer("user_id"),
		/** The session a run or an Apply came from — plain, no key. */
		sessionId: integer("session_id"),
		/** The turn's message, when a turn caused it — plain, no key. */
		messageId: integer("message_id"),
		/** The run that wrote it, so taking the turn back takes this row with it. Never shown. */
		runId: text("run_id"),
		/** The routine's or pipeline's shown name as it read when written. */
		shownAs: text("shown_as"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("lore_redlines_entry_idx").on(t.entryId, t.id),
		index("lore_redlines_amendment_idx")
			.on(t.amendmentId)
			.where(sql`${t.amendmentId} IS NOT NULL`),
		index("lore_redlines_character_version_idx")
			.on(t.characterVersionId, t.id)
			.where(sql`${t.characterVersionId} IS NOT NULL`),
		index("lore_redlines_scene_idx")
			.on(t.sceneId, t.id)
			.where(sql`${t.sceneId} IS NOT NULL`),
		check(
			"lore_redlines_subject_check",
			sql`num_nonnulls(${t.entryId}, ${t.characterVersionId}, ${t.sceneId}) = 1 AND (${t.amendmentId} IS NULL OR ${t.entryId} IS NOT NULL)`
		),
		check(
			"lore_redlines_cause_check",
			sql`${t.cause} IN ('save', 'routine', 'apply', 'revert', 'take-back', 'restore', 'scene-compiler')`
		)
	]
)

/**
 * 🚧 **Lore sources** (pr-6 B3, pass 6, ruled strict 2026-10-24): which
 * stretch of a session's story one generated lore write was written from —
 * one row per subject the write made or changed, `(run_id, from, through)`.
 * `through_message_id` (max of the write's `sources`) is what moves the
 * session's settle line (R-a); `from_message_id` is the span's start.
 * Written by the host's lore outlets (`recordLoreSources`). ⚠ Not a
 * retrieval source (§7), not `lorebook_entries.source_message_id`, not
 * `core:query/summarize-source@1`.
 */
export const loreSources = pgTable(
	"lore_sources",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** The SDK run id (`pipeline_runs.run_id`); null for a person's save with no run. */
		runId: text("run_id"),
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		/** 'entry' | 'relationship' | 'scene' */
		subjectKind: text("subject_kind").notNull(),
		subjectId: integer("subject_id").notNull(),
		/** min(sources): the span's start (Chronicle marking, context swap-in). Plain int, no FK (the row outlives the message). */
		fromMessageId: integer("from_message_id").notNull(),
		/** max(sources): fixes the settle line (R-a). Plain int, no FK. */
		throughMessageId: integer("through_message_id").notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		index("lore_sources_subject_idx").on(t.subjectKind, t.subjectId),
		index("lore_sources_session_idx").on(t.sessionId, t.throughMessageId),
		check(
			"lore_sources_subject_kind_check",
			sql`${t.subjectKind} IN ('entry', 'relationship', 'scene')`
		)
	]
)

// ─── Authored vocabulary: declarations and sheets ────────────────────────────
//
// One registry, two sources (R1). The SDK's slot registry stays the only door
// validation knocks on; these tables are a **source** it is loaded from, never
// a second answer. `loadStoredDeclarations` reads every `origin = 'stored'` row
// into the registry at boot and on every write, and writes a *last-seen* row
// back for every `code`/`plugin` declaration the registry holds — so a panel
// can still say what `acme.rp:slot/tension@1` was after the plugin is gone,
// and `owner_sheets` has something to key against either way (R4).
//
// ⚠ A last-seen row is display and export only. While the live declaration
// exists it is never consulted, because two answers to "what is this slot" is
// exactly the thing R1 exists to prevent.

/**
 * A slot declaration as a row: somebody authored it, or the registry last saw
 * it declared in code.
 *
 * `origin` is three values here where the SDK's is two, and the extra one is
 * not a third kind of declaration — `code` and `plugin` are both `code` to the
 * registry. It is recorded because *who* last declared it is the question a
 * stale row has to answer ("the plugin that is not installed"), and a
 * row that only said `code` could not.
 */
export const attributeDeclarations = pgTable(
	"attribute_declarations",
	{
		/** The slot id — `acme.rp:slot/tension@1`. Frozen: a rename never touches it. */
		id: text("id").primaryKey(),
		/**
		 * The account the row belongs to. Nullable, and null is the ordinary
		 * case for a last-seen row: core declared it, and core is nobody's
		 * account. `SET NULL` so deleting a user keeps the vocabulary their
		 * values are filed under.
		 */
		userId: integer("user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		/** `stored` — somebody authored it · `code` — core · `plugin` — a package. */
		origin: text("origin").notNull().default("stored"),
		/** The SDK's `AttributeSlotProps`, verbatim. */
		props: jsonb("props")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		/**
		 * Retired: nothing new is written to it, everything already written
		 * stays (R3). `stored` only — a code declaration leaves with its
		 * package instead.
		 */
		retiredAt: timestamp("retired_at"),
		/** When this build last saw the declaration. What makes the row *last-seen*. */
		lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		// The boot read: every authored declaration, to load into the registry.
		index("attribute_declarations_origin_idx").on(t.origin),
		index("attribute_declarations_user_idx").on(t.userId),
		check(
			"attribute_declarations_origin_check",
			sql`${t.origin} IN ('stored', 'code', 'plugin')`
		)
	]
)

/** A sheet declaration as a row, on exactly the terms a slot's is. */
/**
 * 🚧 **Rulesets authored on this pub** (PLAN-ruleset-editor §4, ruled
 * 2026-10-21): one row per ruleset an administrator made in Admin › Rulesets.
 * What it is NOT: the list of every ruleset. Shipped (core) and plugin
 * rulesets are code, imported at boot, and never have a row here — a
 * ruleset's `origin` is derived at read, never stored.
 *
 * `draft` is the `RulesetDocument` (SDK) being edited; it may be invalid, and
 * `draft_findings` says why. `published` is the last document that passed and
 * is what `registerPubRulesets` boots into the registry; `published_version`
 * is its semver. A retired row stays registered (sessions and lorebooks that
 * pin it keep playing it) and leaves the pickers; a row is deleted only when
 * nothing pins it. Values filed against a ruleset that is gone are parked data.
 */
export const rulesets = pgTable(
	"rulesets",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** `<owner>:ruleset/<name>@1` — frozen; a rename never touches it. */
		rulesetId: text("ruleset_id").notNull().unique(),
		/** The owner segment of the id, the admin's slug (`acme.lab`). */
		ownerSlug: text("owner_slug").notNull(),
		/** The name people see in Admin; the document's `name` is the one players see. */
		label: text("label").notNull(),
		/** The ruleset this was copied from at creation, if any. */
		basedOn: text("based_on"),
		draft: jsonb("draft").notNull().$type<Record<string, unknown>>(),
		draftFindings: jsonb("draft_findings")
			.notNull()
			.default([])
			.$type<string[]>(),
		published: jsonb("published").$type<Record<string, unknown>>(),
		publishedVersion: text("published_version"),
		retiredAt: timestamp("retired_at"),
		createdBy: integer("created_by").references(() => users.id, {
			onDelete: "set null"
		}),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [index("rulesets_owner_idx").on(t.ownerSlug)]
)

/**
 * 🚧 **Every published version of a ruleset** (M2b, owner ruling a7, 2026-10-31):
 * one row per (`ruleset_id`, `version`), its whole `RulesetDocument`, written
 * by every publish — a package's install or upgrade (`publishPluginRulesets`)
 * and an Admin › Rulesets publish (`publishPubRuleset`) — and backfilled at
 * boot from each `rulesets.published`. The `rulesets` row keeps meaning
 * "current"; this is what a session pinned to an older version
 * (`sessions.ruleset_version`) plays until it converts: `vocabularyFor`
 * reads the pinned document, and the slots only an older version declares
 * stay registered (`registerKeptRulesetSlots`). Never deleted while a session
 * pins the ruleset: the only delete is the cascade of `deletePubRuleset`,
 * which refuses a ruleset anything plays. `published_by` is NULL for a
 * package's publish. ⚠ Not `rulesets.published` (the current document only).
 */
export const rulesetVersions = pgTable(
	"ruleset_versions",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		rulesetId: text("ruleset_id")
			.notNull()
			.references(() => rulesets.rulesetId, { onDelete: "cascade" }),
		/** The document's semver (`1.1.0`). */
		version: text("version").notNull(),
		document: jsonb("document").notNull().$type<Record<string, unknown>>(),
		publishedAt: timestamp("published_at").notNull().defaultNow(),
		publishedBy: integer("published_by").references(() => users.id, {
			onDelete: "set null"
		})
	},
	(t) => [
		uniqueIndex("ruleset_versions_ruleset_version_unique").on(
			t.rulesetId,
			t.version
		)
	]
)

export const attributeSheets = pgTable(
	"attribute_sheets",
	{
		/** The sheet id — `core:sheet/story@1`. */
		id: text("id").primaryKey(),
		userId: integer("user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		origin: text("origin").notNull().default("stored"),
		/** The SDK's `AttributeSheetProps`, verbatim. */
		props: jsonb("props")
			.notNull()
			.default({})
			.$type<Record<string, unknown>>(),
		retiredAt: timestamp("retired_at"),
		lastSeenAt: timestamp("last_seen_at").notNull().defaultNow(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at")
			.notNull()
			.defaultNow()
			.$onUpdate(() => new Date())
	},
	(t) => [
		index("attribute_sheets_origin_idx").on(t.origin),
		index("attribute_sheets_user_idx").on(t.userId),
		check(
			"attribute_sheets_origin_check",
			sql`${t.origin} IN ('stored', 'code', 'plugin')`
		)
	]
)

/**
 * Which sheets an owner **has**, in order (R6).
 *
 * ⚠ Never an *attachment* — that word is a message part (§23). An owner has
 * sheets; this table is the having, and `position` is the order they are drawn,
 * rendered and evaluated in.
 *
 * The FK to `attribute_sheets` is why a genre's code sheet is mirrored as a
 * last-seen row: an owner may hold one, and a key cannot point at a registry
 * that lives in memory. Cascade, because a sheet nothing declares any more is
 * a bundle nobody can draw — the *values* are keyed by slot id and untouched.
 */
export const ownerSheets = pgTable(
	"owner_sheets",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** The five kinds, exactly as the attribute tables spell them. */
		ownerKind: text("owner_kind").notNull(),
		ownerId: integer("owner_id").notNull(),
		sheetId: text("sheet_id")
			.notNull()
			.references((): AnyPgColumn => attributeSheets.id, {
				onDelete: "cascade"
			}),
		/**
		 * Which session this having belongs to — required for the two
		 * session-layer owner kinds, null for the template layers.
		 *
		 * ⚠ Without it, `session_cast` could not mean what it means everywhere
		 * else in this group: its `owner_id` is a `characters.id`, so "this
		 * character has the Wounds sheet" would be true in every session that
		 * character is ever in. It is the same column, for the same reason, as
		 * the one on `attribute_values` — and it is also what a branch remaps.
		 */
		sessionId: integer("session_id").references(() => sessions.id, {
			onDelete: "cascade"
		}),
		position: integer("position").notNull().default(0),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		// The vocabulary read: "which sheets does this owner have".
		index("owner_sheets_owner_idx").on(t.ownerKind, t.ownerId, t.position),
		index("owner_sheets_session_idx").on(t.sessionId),
		// ⚠ A null `session_id` does not collide with another null in Postgres,
		// so this catches a repeat on a session-layer owner and not on a
		// template-layer one. That is a safety net rather than the mechanism:
		// `setOwnerSheets` writes an owner's whole set at once — which it has to,
		// because the ORDER is content — so a duplicate cannot arise from the app.
		uniqueIndex("owner_sheets_owner_sheet_uq").on(
			t.ownerKind,
			t.ownerId,
			t.sessionId,
			t.sheetId
		),
		check(
			"owner_sheets_owner_kind_check",
			sql`${t.ownerKind} IN ('card', 'cast_member', 'lorebook', 'session', 'session_cast', 'location', 'session_location', 'player_seat', 'seated_member')`
		)
	]
)

/**
 * 🚧 A session's **attribute picks** (ruled 2026-09-25): its deviations from
 * the vocabulary its genre and its world give it, one row per slot. `enabled`
 * false drops a world attribute the session would otherwise read; `enabled`
 * true adds one of the session's own (or brings a dropped one back). No row is
 * the default. Honoured only when the session's genre allows custom
 * attributes; a genre's baseline slots are never dropped.
 *
 * The row in force is the latest, from now on: values already stored stay,
 * later writes follow the picks, and write-back records only what is picked.
 */
export const sessionAttributePicks = pgTable(
	"session_attribute_picks",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		slotId: text("slot_id").notNull(),
		enabled: boolean("enabled").notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("session_attribute_picks_session_slot_uq").on(
			t.sessionId,
			t.slotId
		)
	]
)

/**
 * 🚧 **Attribute carries** (RF fix 2, item 3, 2026-10-23): one holder's
 * switch for one attribute in one session — whether they **carry** it.
 * Beside the values (`attribute_values`), never in them: a holder who stops
 * carrying an attribute keeps what it held, and it is simply not shown, not
 * read and not written for them until they carry it again. No row is the
 * default — every holder its `carriedBy` names carries it. A ruleset
 * attribute marked `required` is carried whatever a row says.
 *
 * ⚠ Not `session_attribute_picks` (what the whole SESSION tracks) and not a
 * slot's `appliesTo` (which owner KINDS may carry it): this is one owner's
 * own choice. Session-layer owners only; set by the holder (whoever plays
 * them) or the session's owner (`state:setCarry`).
 */
export const attributeCarries = pgTable(
	"attribute_carries",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		sessionId: integer("session_id")
			.notNull()
			.references(() => sessions.id, { onDelete: "cascade" }),
		/** `session` (the world) · `session_cast` · `player_seat` · `session_location`. */
		ownerKind: text("owner_kind").notNull(),
		ownerId: integer("owner_id").notNull(),
		slotId: text("slot_id").notNull(),
		carries: boolean("carries").notNull(),
		/** `user:<id>` — who switched it, in provenance's free text. */
		updatedBy: text("updated_by").notNull().default("user"),
		createdAt: timestamp("created_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("attribute_carries_owner_slot_uq").on(
			t.sessionId,
			t.ownerKind,
			t.ownerId,
			t.slotId
		),
		check(
			"attribute_carries_owner_kind_check",
			sql`${t.ownerKind} IN ('session', 'session_cast', 'player_seat', 'session_location', 'seated_member')`
		)
	]
)

/**
 * The widget half of an **authored component** (C6): what `sessions:view`
 * offers it as. The subset of the SDK's `WidgetDecl` an admin authors — never
 * `id` (the widget id is composed from the owner and the slug), `role` (an
 * authored component is never the primary) or `component` (it IS the
 * component). `scopes` are requests, granted only once reviewed
 * (`authored_components.admin_denied`).
 */
export interface AuthoredWidgetShape {
	title: import("@serene-pub/sdk").I18n
	icon?: string
	scopes?: string[]
	reads?: string[]
	channels?: string[]
	settings?: Record<string, unknown>
	defaultActive?: boolean
}

/**
 * **Authored components** (C6): components an admin writes or clones in the
 * app — artifacts of THIS instance, owned by no plugin and never packaged.
 * Each row is its own owner, `authored.<id>` (`shared/widgets/authoredOwner`):
 * its own UI worker, its own grants, its own enable switch.
 *
 * The SOURCE is durable here (`files`); the compiled module (the artifact)
 * lives in the component cache on disk, keyed by `artifact_hash`, and is
 * rebuilt from this source on a miss (P3). A row is offered to sessions only
 * while enabled, compiled (`artifact_hash`) and clean (`last_error` null) —
 * "not offered rather than offered broken".
 *
 * `updated_at` is the optimistic-concurrency token: every write names the one
 * it read, and a stale one loses (`components/store.ts`).
 */
export const authoredComponents = pgTable(
	"authored_components",
	{
		/** The authored id — ten of `[a-z0-9]`, random, minted at creation. */
		id: text("id").primaryKey(),
		/** Unique on this instance; the widget id is `authored.<id>:<slug>`. */
		slug: text("slug").notNull(),
		/** What an admin sees it called — a string or a locale map (R-20). */
		label: jsonb("label").notNull().$type<import("@serene-pub/sdk").I18n>(),
		framework: text("framework").notNull(), // svelte | vanilla
		/** The entry file, a key of `files`. */
		entry: text("entry").notNull(),
		/** The source: relative path → text. Never served. */
		files: jsonb("files")
			.notNull()
			.default({})
			.$type<Record<string, string>>(),
		widget: jsonb("widget").notNull().$type<AuthoredWidgetShape>(),
		/** Its upstream, for a clone (`ComponentDecl.basedOn`). Null for one written from scratch. */
		basedOn: jsonb("based_on").$type<{
			component: string
			version: string
			sourceHash?: string
		} | null>(),
		/** `componentSourceHash(files)` — what a compile is FOR; a compile of older source never lands. */
		sourceHash: text("source_hash").notNull(),
		/** The toolchain fingerprint the artifact was built under; null until compiled. */
		fingerprint: text("fingerprint"),
		/** The compiled module's hash (its cache key and URL); null until compiled. */
		artifactHash: text("artifact_hash"),
		/** The last compile's failure, for the editor; a row with one is not offered. */
		lastError: text("last_error"),
		/**
		 * The **component draft**: the latest source an admin saved that did
		 * NOT compile, kept beside the saved version (the columns above —
		 * the last source that compiled, what sessions run and export ships)
		 * so a broken save never takes a working widget away. All five are
		 * null together when there is none; a save that compiles, or a
		 * revert, clears them. A component that has never compiled has no
		 * saved version to protect and no draft: its broken source is stored
		 * as the source, and it is not offered (`components/store.ts`).
		 */
		draftFiles: jsonb("draft_files").$type<Record<string, string> | null>(),
		draftEntry: text("draft_entry"),
		draftFramework: text("draft_framework"), // svelte | vanilla
		/** The draft's compile errors, located: `{ file, line, column, text }[]`. */
		draftErrors: jsonb("draft_errors").$type<
			| { file: string; line: number; column: number; text: string }[]
			| null
		>(),
		draftUpdatedAt: timestamp("draft_updated_at"),
		enabled: boolean("enabled").notNull().default(false),
		/**
		 * Scope review, in the plugin permission model's own record
		 * (`plugins/permissions.ts`): denials plus one `__reviewed:` mark per
		 * decided scope. A scope with no mark is refused — a request, not a grant.
		 */
		adminDenied: jsonb("admin_denied")
			.notNull()
			.default([])
			.$type<string[]>(),
		createdBy: integer("created_by").references(() => users.id, {
			onDelete: "set null"
		}),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("authored_components_slug_uq").on(t.slug),
		check("authored_components_id_check", sql`${t.id} ~ '^[a-z0-9]{10}$'`),
		check(
			"authored_components_framework_check",
			sql`${t.framework} IN ('svelte', 'vanilla')`
		),
		check(
			"authored_components_draft_framework_check",
			sql`${t.draftFramework} IS NULL OR ${t.draftFramework} IN ('svelte', 'vanilla')`
		)
	]
)

/**
 * The **admin logbook** — who changed what on this instance, and when
 * (Django admin's History). One **logbook record** per successful admin
 * change, written by the socket wrapper from the declarative table in
 * `server/adminLogbook/events.ts`; read by Admin → History.
 *
 * ⚠ Deliberately NO foreign keys. A record outlives its object (a deletion is
 * the record most worth keeping) and its actor (a deleted admin's changes must
 * still say who made them) — so the actor's name is SNAPSHOT into
 * `actor_name`, and `object_id` is text because objects are keyed by integer
 * ids, component ids, plugin slugs, genre ids and capability ids alike.
 *
 * `changes` is already redacted (`adminLogbook/diff.ts`): a secret field that
 * changed is a line with `redacted: true` and no values. Pruned by age and by
 * count (`adminLogbook/record.ts`), never by hand.
 *
 * Not `binding_merge_logs` (the graph absorb's undo record) and not the lore
 * history — see `shared/adminLogbook.ts`.
 */
export const adminLogbook = pgTable(
	"admin_logbook",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		actorUserId: integer("actor_user_id"),
		actorName: text("actor_name").notNull(),
		/** The socket event that made the change: `connections:update`. */
		event: text("event").notNull(),
		/** A key of `LOGBOOK_OBJECT_TYPES`. */
		objectType: text("object_type").notNull(),
		objectId: text("object_id"),
		/** The object's name when it happened. */
		objectLabel: text("object_label").notNull().default(""),
		action: text("action")
			.notNull()
			.$type<import("../../shared/adminLogbook").LogbookAction>(),
		summary: text("summary").notNull(),
		changes: jsonb("changes")
			.notNull()
			.default([])
			.$type<import("../../shared/adminLogbook").LogbookChange[]>()
	},
	(t) => [
		index("admin_logbook_created_idx").on(t.createdAt),
		index("admin_logbook_object_idx").on(t.objectType, t.objectId),
		index("admin_logbook_actor_idx").on(t.actorUserId),
		check(
			"admin_logbook_action_check",
			sql`${t.action} IN ('add', 'change', 'delete', 'other')`
		)
	]
)

/**
 * **Notifications** — one per-user list of things that happened to a person or
 * are waiting on them (plan: `PLAN-notifications-2026-09-28`; vocabulary in
 * `shared/notifications/kinds.ts`). Raised and cleared by
 * `server/notifications/store.ts` at the server's decision points, never from
 * socket events (which are interest-gated and dropped when nobody watches).
 *
 * `kind` carries NO CHECK constraint: kinds are a registry, validated
 * at raise time, and a CHECK would need a migration per kind.
 *
 * One OPEN row per (user, regarding): the partial unique index is what makes a
 * raise an upsert. Cleared rows stay for the retention window and are pruned
 * by age and count, never by hand.
 *
 * ⚠ Not the admin **Needs you** list — that one is derived and never stored.
 */
export const notifications = pgTable(
	"notifications",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		/** A notification kind id: `core:notification/your-move@1`. */
		kind: text("kind").notNull(),
		/** The per-user dedupe key: `session:42/move`. */
		regarding: text("regarding").notNull(),
		level: text("level")
			.notNull()
			.$type<
				import("../../shared/notifications/kinds").NotificationLevel
			>(),
		/** Where the call to action goes — a view address. */
		href: text("href").notNull(),
		/** Substitution values for the kind's text. */
		vars: jsonb("vars")
			.notNull()
			.default({})
			.$type<
				import("../../shared/notifications/kinds").NotificationVars
			>(),
		raisedAt: timestamp("raised_at").notNull().defaultNow(),
		lastRaisedAt: timestamp("last_raised_at").notNull().defaultNow(),
		readAt: timestamp("read_at"),
		clearedAt: timestamp("cleared_at"),
		clearedHow:
			text("cleared_how").$type<
				import("../../shared/notifications/kinds").NotificationClearedHow
			>()
	},
	(t) => [
		uniqueIndex("notifications_open_regarding_idx")
			.on(t.userId, t.regarding)
			.where(sql`"cleared_at" IS NULL`),
		index("notifications_user_idx").on(
			t.userId,
			t.clearedAt,
			t.lastRaisedAt
		),
		index("notifications_cleared_idx").on(t.clearedAt),
		check(
			"notifications_level_check",
			sql`${t.level} IN ('error', 'attention', 'info')`
		),
		check(
			"notifications_cleared_how_check",
			sql`${t.clearedHow} IS NULL OR ${t.clearedHow} IN ('viewed', 'acted', 'superseded', 'dismissed', 'lapsed')`
		)
	]
)

/**
 * 🚧 A **workflow** — a provider document one dialect consumes
 * (DESIGN-image-generation §4.10, ruling 14, fourth revision 2026-10-12).
 *
 * Today the only dialect is `comfyui`: an API-format ComfyUI graph whose
 * chosen literals have been rewritten into Handlebars holes (`{{prompt}}`,
 * `{{seed}}`, `{{model}}`) by the **fitting** walk (`imageGen/comfy/fit.ts`).
 * It is NOT a context template (it is not what every service call renders),
 * NOT a pipeline (it has no nodes of ours), and NOT a model (the checkpoint is
 * the pair's model, promoted into `{{model}}`). Server-agnostic: one row is
 * listed under every ComfyUI connection with that server's own validity.
 *
 * `dialect` is the column that lets a second graph backend fit without a
 * second table. `variables` are the declarations (name, type, default, range
 * or enum source, group — `WorkflowVariable`); `output_node` is the **output
 * mark**: the node whose pictures are the item's keyed output (§4.11).
 *
 * Seeded starters match on `seed_key` and are read-only (refreshed on boot);
 * a person duplicates one to change it. Never a fixed id.
 */
export const workflows = pgTable("workflows", {
	id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
	seedKey: text("seed_key").unique(),
	name: text("name").notNull(),
	/** What a person reads beside the name — custom nodes a starter needs, say. */
	description: text("description"),
	dialect: text("dialect").notNull().default("comfyui"),
	/**
	 * The API graph WITH ITS HOLES, as text. Text rather than `json` because a
	 * filled-in document is not JSON until it renders: numbers are holes
	 * written unquoted (`"seed": {{seed}}`), and a `{{#if}}` may choose a link.
	 */
	document: text("document").notNull().default("{}"),
	variables: json("variables")
		.notNull()
		.default([])
		.$type<import("../../shared/imageGen/types").WorkflowVariable[]>(),
	outputNode: text("output_node"),
	createdAt: timestamp("created_at").notNull().defaultNow(),
	updatedAt: timestamp("updated_at").notNull().defaultNow()
})

// ── Private messages (PLAN-private-messages-2026-10-12) ─────────────────────

/**
 * A **conversation**: one private room between people on this pub — its
 * members and what they said. `direct` is exactly two people, unnamed, one per
 * pair (`pair_key` = "<lo>:<hi>" user ids); `group` is two or more, named, with
 * a **host** (its creator) who renames it and manages members.
 *
 * ⚠ Not a session (a story), not a channel lane (a conversation inside a
 * session), not the session-side `conversation` store. Membership is the ONLY
 * authority: every read is `WHERE EXISTS (member row)`; administrators who are
 * not members get nothing through the app.
 */
export const conversations = pgTable(
	"conversations",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** direct | group */
		kind: text("kind").notNull(),
		/** Group only. */
		name: text("name"),
		/** Group only: passes to the oldest remaining member when the host leaves. */
		hostUserId: integer("host_user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		/** Direct only: the pair dedupe, "<loUserId>:<hiUserId>". */
		pairKey: text("pair_key").unique(),
		lastMessageAt: timestamp("last_message_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("conversations_last_message_idx").on(t.lastMessageAt),
		check(
			"conversations_kind_check",
			sql`${t.kind} IN ('direct', 'group')`
		),
		check(
			"conversations_shape_check",
			sql`(${t.kind} = 'direct' AND ${t.name} IS NULL AND ${t.hostUserId} IS NULL AND ${t.pairKey} IS NOT NULL) OR (${t.kind} = 'group' AND ${t.pairKey} IS NULL)`
		)
	]
)

/** Who is in a conversation, and how far they have read. */
export const conversationMembers = pgTable(
	"conversation_members",
	{
		conversationId: integer("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		joinedAt: timestamp("joined_at").notNull().defaultNow(),
		/** The canonical unread marker: the highest message id this member has seen. */
		lastReadMessageId: integer("last_read_message_id"),
		/** Set while muted: no notification rows are raised for this member. */
		mutedAt: timestamp("muted_at")
	},
	(t) => [
		uniqueIndex("conversation_members_uq").on(t.conversationId, t.userId),
		index("conversation_members_user_idx").on(t.userId)
	]
)

/**
 * One thing a person wrote in a conversation. Qualified `conversation_messages`
 * because `messages` (a session's pipeline-shaped lines, with parts) sits in
 * this same file. A body is markdown rendered under the STRICT profile; a
 * removed message keeps its row as a tombstone (`deleted_at`, body emptied) so
 * the log never loses its shape.
 */
export const conversationMessages = pgTable(
	"conversation_messages",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		conversationId: integer("conversation_id")
			.notNull()
			.references(() => conversations.id, { onDelete: "cascade" }),
		/** Null once the author's account is deleted: "Former member". */
		authorUserId: integer("author_user_id").references(() => users.id, {
			onDelete: "set null"
		}),
		body: text("body").notNull(),
		isEdited: boolean("is_edited").notNull().default(false),
		deletedAt: timestamp("deleted_at"),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		index("conversation_messages_conversation_idx").on(
			t.conversationId,
			t.id
		)
	]
)

/**
 * An **attachment** carried with a conversation message: a session, a
 * character, a lorebook or a file. `subject_id` has no FK by the media
 * provenance convention — a deleted subject renders as unavailable (its card says so) and
 * the message stands. Visibility is gated per reader at read time
 * (`server/conversations/gate.ts`), and for every member at send time.
 */
export const conversationAttachments = pgTable(
	"conversation_attachments",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		messageId: integer("message_id")
			.notNull()
			.references(() => conversationMessages.id, { onDelete: "cascade" }),
		ordinal: integer("ordinal").notNull().default(0),
		/** session | character | lorebook | file */
		kind: text("kind").notNull(),
		subjectId: integer("subject_id").notNull()
	},
	(t) => [
		uniqueIndex("conversation_attachments_uq").on(t.messageId, t.ordinal),
		check(
			"conversation_attachments_kind_check",
			sql`${t.kind} IN ('session', 'character', 'lorebook', 'file')`
		)
	]
)

/**
 * A **share**: the explicit, revocable read grant a character's owner gives
 * another person (ruled 2026-10-12 Q3: read and copy, never use-as-cast). ⚠
 * Sessions are never shared this way — guests only (`session_guests`).
 */
export const characterShares = pgTable(
	"character_shares",
	{
		characterId: integer("character_id")
			.notNull()
			.references(() => characters.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		sharedAt: timestamp("shared_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("character_shares_uq").on(t.characterId, t.userId),
		index("character_shares_user_idx").on(t.userId)
	]
)

/** A lorebook **share**: read-only workspace plus Duplicate for the recipient. */
export const lorebookShares = pgTable(
	"lorebook_shares",
	{
		lorebookId: integer("lorebook_id")
			.notNull()
			.references(() => lorebooks.id, { onDelete: "cascade" }),
		userId: integer("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		sharedAt: timestamp("shared_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("lorebook_shares_uq").on(t.lorebookId, t.userId),
		index("lorebook_shares_user_idx").on(t.userId)
	]
)

export const conversationsRelations = relations(
	conversations,
	({ one, many }) => ({
		host: one(users, {
			fields: [conversations.hostUserId],
			references: [users.id]
		}),
		members: many(conversationMembers),
		messages: many(conversationMessages)
	})
)

export const conversationMembersRelations = relations(
	conversationMembers,
	({ one }) => ({
		conversation: one(conversations, {
			fields: [conversationMembers.conversationId],
			references: [conversations.id]
		}),
		user: one(users, {
			fields: [conversationMembers.userId],
			references: [users.id]
		})
	})
)

export const conversationMessagesRelations = relations(
	conversationMessages,
	({ one, many }) => ({
		conversation: one(conversations, {
			fields: [conversationMessages.conversationId],
			references: [conversations.id]
		}),
		author: one(users, {
			fields: [conversationMessages.authorUserId],
			references: [users.id]
		}),
		attachments: many(conversationAttachments)
	})
)

export const conversationAttachmentsRelations = relations(
	conversationAttachments,
	({ one }) => ({
		message: one(conversationMessages, {
			fields: [conversationAttachments.messageId],
			references: [conversationMessages.id]
		})
	})
)

export const characterSharesRelations = relations(
	characterShares,
	({ one }) => ({
		character: one(characters, {
			fields: [characterShares.characterId],
			references: [characters.id]
		}),
		user: one(users, {
			fields: [characterShares.userId],
			references: [users.id]
		})
	})
)

export const lorebookSharesRelations = relations(lorebookShares, ({ one }) => ({
	lorebook: one(lorebooks, {
		fields: [lorebookShares.lorebookId],
		references: [lorebooks.id]
	}),
	user: one(users, {
		fields: [lorebookShares.userId],
		references: [users.id]
	})
}))

// ── Voicebank (speech build lane C, seam S4, 2026-10-28) ────────────────────

/**
 * 🚧 The **voicebank** — the pub's named voices (PLAN-speech-build S4; the
 * shapes are `shared/speech/voicebank.ts`, the rules `server/speech/`). One
 * row picks one voice id on one connection model and names it, with the
 * settings it is spoken with. A character's timbre
 * (`characters.extensions.serenepub.timbre.voice`) and a session's narrator
 * voice (`speech.narratorVoice`) name a row by slug; at most one row is the
 * pub's default.
 *
 * ⚠ Not the cast roster or the member roster. Not the service's voice list
 * (`connection_models.facts.speech.voices`): a row picks one of those.
 * Each row speaks through its own `text->audio` loadout (`loadout_id`); the
 * model is derived from that loadout's merge root, never stored.
 */
export const voicebankVoices = pgTable(
	"voicebank_voices",
	{
		id: integer("id").primaryKey().generatedByDefaultAsIdentity(),
		/** Unique per owner; what a timbre and a session setting store. */
		slug: text("slug").notNull(),
		name: text("name").notNull(),
		/** Free prose: what this voice is like and what it suits. */
		description: text("description"),
		/** `pub` (a person's) or the plugin id that declared it. */
		owner: text("owner").notNull().default("pub"),
		/** A declared entry's id; NULL on one a person made. */
		seedKey: text("seed_key").unique(),
		/**
		 * The `text->audio` loadout this voice speaks through (voice loadouts,
		 * 2026-10-29); the model is derived from its merge root. A deleted
		 * loadout leaves the row unassigned, not gone.
		 */
		loadoutId: integer("loadout_id").references(() => loadouts.id, {
			onDelete: "set null"
		}),
		/** The service's voice id on that model (`af_heart`, an ElevenLabs id). */
		voiceId: text("voice_id").notNull(),
		/** ISO 639-1; NULL = the voice's own. */
		language: text("language"),
		/** `VoicebankSettings`: speed and the ElevenLabs-style dials. */
		settings: json("settings")
			.$type<Record<string, unknown>>()
			.notNull()
			.default({}),
		/** `VoicebankLabels`: gender, accent, age, use case. */
		labels: json("labels")
			.$type<Record<string, string>>()
			.notNull()
			.default({}),
		enabled: boolean("enabled").notNull().default(true),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow()
	},
	(t) => [
		uniqueIndex("voicebank_voices_owner_slug_unique").on(t.owner, t.slug),
		index("voicebank_voices_loadout_idx").on(t.loadoutId)
	]
)

export const voicebankVoicesRelations = relations(
	voicebankVoices,
	({ one }) => ({
		loadout: one(loadouts, {
			fields: [voicebankVoices.loadoutId],
			references: [loadouts.id]
		})
	})
)

/**
 * 🚧 An admin's override of how many model requests one host takes at once —
 * its LLM lane width (perf-I, owner ruling ★P2-b, 2026-11-13). One row per
 * host, keyed by the URL origin `scheme://host[:port]` an LLM lane is keyed by
 * (`llmLaneHostOf`); no row means the derived default (1 for a local or managed
 * host, 4 for a known cloud host). Owned, with every write, by
 * `server/connections/llmLaneWidths.ts`. Governs requests in flight per host,
 * never model residency or loading order.
 */
export const llmLaneWidths = pgTable("llm_lane_widths", {
	laneKey: text("lane_key").primaryKey(),
	width: integer("width").notNull(),
	createdAt: timestamp("created_at", { withTimezone: true })
		.notNull()
		.defaultNow(),
	updatedAt: timestamp("updated_at", { withTimezone: true })
		.notNull()
		.defaultNow()
})
