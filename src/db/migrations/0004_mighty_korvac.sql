CREATE TABLE "night_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"night_id" uuid NOT NULL,
	"actor_player_id" uuid NOT NULL,
	"slot" text NOT NULL,
	"target_player_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "night_rounds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"game_id" uuid NOT NULL,
	"round_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"state" text DEFAULT 'open' NOT NULL,
	"committed_at" timestamp with time zone,
	"revealed_at" timestamp with time zone,
	"result" jsonb,
	"undo" jsonb
);
--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "wake_order" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "night_actions" ADD CONSTRAINT "night_actions_night_id_night_rounds_id_fk" FOREIGN KEY ("night_id") REFERENCES "public"."night_rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "night_actions" ADD CONSTRAINT "night_actions_actor_player_id_players_id_fk" FOREIGN KEY ("actor_player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "night_actions" ADD CONSTRAINT "night_actions_target_player_id_players_id_fk" FOREIGN KEY ("target_player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "night_rounds" ADD CONSTRAINT "night_rounds_game_id_games_id_fk" FOREIGN KEY ("game_id") REFERENCES "public"."games"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "night_rounds" ADD CONSTRAINT "night_rounds_round_id_rounds_id_fk" FOREIGN KEY ("round_id") REFERENCES "public"."rounds"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "night_actions_uq" ON "night_actions" USING btree ("night_id","actor_player_id","slot");--> statement-breakpoint
CREATE UNIQUE INDEX "night_rounds_round_number_uq" ON "night_rounds" USING btree ("round_id","number");--> statement-breakpoint
CREATE INDEX "night_rounds_game_idx" ON "night_rounds" USING btree ("game_id");