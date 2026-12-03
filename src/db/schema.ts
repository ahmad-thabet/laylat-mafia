import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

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
    status: gameStatus("status").notNull().default("lobby"),
    phase: gamePhase("phase").notNull().default("lobby"),
    currentRound: integer("current_round").notNull().default(0),
    winner: winnerEnum("winner"),
    version: integer("version").notNull().default(0),
    createdAt: tz("created_at").notNull().defaultNow(),
    updatedAt: tz("updated_at").notNull().defaultNow(),
    lastActivityAt: tz("last_activity_at").notNull().defaultNow(),
  },
  (t) => [index("games_code_idx").on(t.code), index("games_activity_idx").on(t.lastActivityAt)],
);

export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey().default(sql`gen_random_uuid()`),
    gameId: uuid("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    status: playerStatus("status").notNull().default("active"),
    alive: boolean("alive").notNull().default(true),
    locale: localeEnum("locale").notNull().default("en"),
    joinedAt: tz("joined_at").notNull().defaultNow(),
  },
  (t) => [
    index("players_game_idx").on(t.gameId),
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
