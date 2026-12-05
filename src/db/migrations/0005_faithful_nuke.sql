ALTER TABLE "games" ADD COLUMN "screen_code" varchar(6);--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "screen_version" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "revealed_round" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD CONSTRAINT "games_screen_code_unique" UNIQUE("screen_code");