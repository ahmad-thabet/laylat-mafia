CREATE TYPE "public"."game_phase" AS ENUM('lobby', 'night', 'day', 'ended');--> statement-breakpoint
CREATE TYPE "public"."game_status" AS ENUM('lobby', 'playing', 'ended');--> statement-breakpoint
CREATE TYPE "public"."locale" AS ENUM('en', 'ar');--> statement-breakpoint
CREATE TYPE "public"."player_status" AS ENUM('active', 'kicked');--> statement-breakpoint
CREATE TYPE "public"."team" AS ENUM('mafia', 'citizens');--> statement-breakpoint
CREATE TYPE "public"."winner" AS ENUM('mafia', 'citizens', 'none');--> statement-breakpoint
CREATE TABLE "assignments" (
	"round_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"alive" boolean DEFAULT true NOT NULL,
	CONSTRAINT "assignments_round_id_player_id_pk" PRIMARY KEY("round_id","player_id")
);
--> statement-breakpoint
CREATE TABLE "games" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" varchar(4) NOT NULL,
	"storyteller_token_hash" text NOT NULL,
	"storyteller_name" text NOT NULL,
	"status" "game_status" DEFAULT 'lobby' NOT NULL,
	"phase" "game_phase" DEFAULT 'lobby' NOT NULL,
	"current_round" integer DEFAULT 0 NOT NULL,
	"winner" "winner",
	"version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_activity_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "games_code_unique" UNIQUE("code")
);
--> statement-breakpoint
CREATE TABLE "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"status" "player_status" DEFAULT 'active' NOT NULL,
	"alive" boolean DEFAULT true NOT NULL,
	"locale" "locale" DEFAULT 'en' NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rate_limits" (
	"key" text NOT NULL,
	"window_start" integer NOT NULL,
	"hits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "rate_limits_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name_en" text NOT NULL,
	"name_ar" text NOT NULL,
	"description_en" text NOT NULL,
	"description_ar" text NOT NULL,
	"team" "team" NOT NULL,
	"emoji" text NOT NULL,
	"color" text NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"wakes_at_night" boolean DEFAULT false NOT NULL,
	"night_order" integer,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	"winner" "winner"
);
--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_role_id_roles_id_fk" FOREIGN KEY ("role_id") REFERENCES "public"."roles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rounds" ADD CONSTRAINT "rounds_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignments_round_idx" ON "assignments" USING btree ("round_id");--> statement-breakpoint
CREATE INDEX "games_code_idx" ON "games" USING btree ("code");--> statement-breakpoint
CREATE INDEX "games_activity_idx" ON "games" USING btree ("last_activity_at");--> statement-breakpoint
CREATE INDEX "players_game_idx" ON "players" USING btree ("game_id");--> statement-breakpoint
CREATE UNIQUE INDEX "players_game_name_uq" ON "players" USING btree ("game_id",lower("name"));--> statement-breakpoint
CREATE INDEX "roles_game_idx" ON "roles" USING btree ("game_id");--> statement-breakpoint
CREATE UNIQUE INDEX "roles_game_key_uq" ON "roles" USING btree ("game_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "rounds_game_number_uq" ON "rounds" USING btree ("game_id","number");