import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

import { DEFAULT_SETUP, type MafiaDuty, type RoleGroup, type Setup } from "@/lib/game-logic";

export const gameStatus = pgEnum("game_status", ["lobby", "playing", "ended"]);
export const gamePhase = pgEnum("game_phase", ["lobby", "night", "day", "ended"]);
export const winnerEnum = pgEnum("winner", ["mafia", "citizens", "none"]);
export const playerStatus = pgEnum("player_status", ["active", "kicked"]);
export const localeEnum = pgEnum("locale", ["en", "ar"]);
export const teamEnum = pgEnum("team", ["mafia", "citizens"]);

const tz = (name: string) => timestamp(name, { withTimezone: true });

export const games = pgTable(
  "games",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    code: varchar("code", { length: 4 }).notNull().unique(),
    storytellerTokenHash: text("storyteller_token_hash").notNull(),
    storytellerName: text("storyteller_name").notNull(),
    /** Set when the game was created by a signed-in member; the name comes from the profile. */
    storytellerProfileId: uuid("storyteller_profile_id").references(() => profiles.id, { onDelete: "set null" }),
    status: gameStatus("status").notNull().default("lobby"),
    phase: gamePhase("phase").notNull().default("lobby"),
    currentRound: integer("current_round").notNull().default(0),
    winner: winnerEnum("winner"),
    version: integer("version").notNull().default(0),
    sniperShots: integer("sniper_shots").notNull().default(1),
    screenCode: varchar("screen_code", { length: 10 }).unique(),
    screenVersion: integer("screen_version").notNull().default(0),
    /** v0.24: TV scenes and sounds style picked by the storyteller. */
    screenStyle: varchar("screen_style", { length: 16 }).notNull().default("calm"),
    revealedRound: integer("revealed_round").notNull().default(0),
    wakeOrder: jsonb("wake_order").$type<string[][]>().notNull().default(sql`'[]'::jsonb`),
    setup: jsonb("setup").$type<Setup>().notNull().default(DEFAULT_SETUP),
    /** v0.21 player voting add-on. Off by default; every column is additive. */
    votingEnabled: boolean("voting_enabled").notNull().default(false),
    votingAbstain: boolean("voting_abstain").notNull().default(false),
    votingOpen: boolean("voting_open").notNull().default(false),
    votingSession: integer("voting_session").notNull().default(0),
    votingRound: integer("voting_round").notNull().default(0),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    lastActivityAt: tz("last_activity_at").notNull().defaultNow(),
  },
  (t) => [
    index("games_code_idx").on(t.code),
    index("games_activity_idx").on(t.lastActivityAt),
    index("games_created_idx").on(t.createdAt),
  ],
);

/** Anonymous per-phone profile. No email, phone or IP. Deleted by the player or the owner at any time. */
export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  avatar: text("avatar").notNull().default("🎭"),
  recoveryHash: text("recovery_hash").notNull(),
  /** Set by an admin to show a verified sign next to the name. Cleared when the member changes the name. */
  verified: boolean("verified").notNull().default(false),
  verifiedAt: tz("verified_at"),
  createdAt: tz("created_at").notNull().defaultNow(),
  lastSeenAt: tz("last_seen_at").notNull().defaultNow(),
});

/** One row per device holding the profile. A recovery code adds a new device. */
export const profileTokens = pgTable(
  "profile_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [index("profile_tokens_profile_idx").on(t.profileId)],
);

/**
 * Finished-round log per profile. Deliberately not tied to games/rounds so stats
 * outlive the game row, so a player's history stays even if a game is deleted by hand.
 * Holds no other players' names.
 */
export const profileLogs = pgTable(
  "profile_logs",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    profileId: uuid("profile_id").notNull().references(() => profiles.id, { onDelete: "cascade" }),
    gameKey: text("game_key").notNull(),
    gameCode: varchar("game_code", { length: 4 }).notNull(),
    roundNumber: integer("round_number").notNull(),
    roleKey: text("role_key").notNull(),
    roleNameEn: text("role_name_en").notNull(),
    roleNameAr: text("role_name_ar").notNull(),
    roleEmoji: text("role_emoji").notNull(),
    team: teamEnum("team").notNull(),
    won: boolean("won").notNull(),
    survived: boolean("survived").notNull(),
    playedAt: tz("played_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("profile_logs_round_uq").on(t.profileId, t.gameKey, t.roundNumber),
    index("profile_logs_profile_idx").on(t.profileId, t.playedAt),
  ],
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    profileId: uuid("profile_id").references(() => profiles.id, { onDelete: "set null" }),
    status: playerStatus("status").notNull().default("active"),
    alive: boolean("alive").notNull().default(true),
    locale: localeEnum("locale").notNull().default("en"),
    mafiaDuty: text("mafia_duty").$type<MafiaDuty>(),
    /** Snapshot of the profile's name and emoji at join time, so reports still show them after a profile is deleted. Nullable; older rows may be empty. */
    snapshotName: text("snapshot_name"),
    snapshotEmoji: text("snapshot_emoji"),
    joinedAt: tz("joined_at").notNull().defaultNow(),
  },
  (t) => [
    index("players_game_idx").on(t.gameId),
    index("players_profile_idx").on(t.profileId),
    uniqueIndex("players_game_name_uq").on(t.gameId, sql`lower(${t.name})`),
  ],
);

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    nameEn: text("name_en").notNull(),
    nameAr: text("name_ar").notNull(),
    descriptionEn: text("description_en").notNull(),
    descriptionAr: text("description_ar").notNull(),
    team: teamEnum("team").notNull(),
    emoji: text("emoji").notNull(),
    color: text("color").notNull(),
    count: integer("count").notNull().default(0),
    wakesAtNight: boolean("wakes_at_night").notNull().default(false),
    nightOrder: integer("night_order"),
    group: text("group").$type<RoleGroup>().notNull().default("special"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("roles_game_idx").on(t.gameId), uniqueIndex("roles_game_key_uq").on(t.gameId, t.key)],
);

export const rounds = pgTable(
  "rounds",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    startedAt: tz("started_at").notNull().defaultNow(),
    endedAt: tz("ended_at"),
    winner: winnerEnum("winner"),
  },
  (t) => [uniqueIndex("rounds_game_number_uq").on(t.gameId, t.number)],
);

export const assignments = pgTable(
  "assignments",
  {
    roundId: uuid("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
    alive: boolean("alive").notNull().default(true),
    shotsUsed: integer("shots_used").notNull().default(0),
    silenced: boolean("silenced").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.roundId, t.playerId] }), index("assignments_round_idx").on(t.roundId)],
);

/** Fixed-window per-IP counters for rate limiting (see src/lib/rate-limit.ts). */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: integer("window_start").notNull(),
    hits: integer("hits").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.key, t.windowStart] })],
);

/** One night per row. State: open -> committed -> revealed (locked). `undo` holds the pre-commit snapshot. */
export const nightRounds = pgTable(
  "night_rounds",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    roundId: uuid("round_id").notNull().references(() => rounds.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    state: text("state").$type<"open" | "committed" | "revealed">().notNull().default("open"),
    committedAt: tz("committed_at"),
    revealedAt: tz("revealed_at"),
    result: jsonb("result").$type<unknown>(),
    undo: jsonb("undo").$type<unknown>(),
  },
  (t) => [uniqueIndex("night_rounds_round_number_uq").on(t.roundId, t.number), index("night_rounds_game_idx").on(t.gameId)],
);

export const nightActions = pgTable(
  "night_actions",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    nightId: uuid("night_id").notNull().references(() => nightRounds.id, { onDelete: "cascade" }),
    actorPlayerId: uuid("actor_player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    slot: text("slot").notNull(),
    targetPlayerId: uuid("target_player_id").references(() => players.id, { onDelete: "cascade" }),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("night_actions_uq").on(t.nightId, t.actorPlayerId, t.slot)],
);

/** v0.21: one row per voter per voting session. A null target is an explicit abstain (only when the game allows it). Rollback is dropping the table and columns. */
export const votes = pgTable(
  "votes",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    session: integer("session").notNull(),
    voterPlayerId: uuid("voter_player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
    targetPlayerId: uuid("target_player_id").references(() => players.id, { onDelete: "cascade" }),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("votes_session_voter_uq").on(t.gameId, t.session, t.voterPlayerId)],
);

/** v0.14: a Storyteller removes a player for a rule violation (reason recorded for the game log and reports). */
export const removals = pgTable(
  "removals",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    playerId: uuid("player_id").references(() => players.id, { onDelete: "set null" }),
    playerName: text("player_name").notNull(),
    roundNumber: integer("round_number").notNull().default(0),
    reason: text("reason").notNull(),
    note: text("note"),
    createdAt: tz("created_at").notNull().defaultNow(),
  },
  (t) => [index("removals_game_idx").on(t.gameId, t.createdAt)],
);

/** v0.17: saved report templates. Stores the spec only, never results. Additive; rollback is dropping the table. */
export const reportTemplates = pgTable(
  "report_templates",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    /** Single admin credential today; kept for a future multi-admin model. */
    ownerAdminId: text("owner_admin_id").notNull().default("owner"),
    name: text("name").notNull(),
    spec: jsonb("spec").$type<unknown>().notNull(),
    specVersion: integer("spec_version").notNull().default(1),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("report_templates_name_uq").on(t.ownerAdminId, sql`lower(${t.name})`)],
);
