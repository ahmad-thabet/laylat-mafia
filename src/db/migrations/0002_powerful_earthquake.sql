ALTER TABLE "assignments" ADD COLUMN "shots_used" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "assignments" ADD COLUMN "silenced" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "games" ADD COLUMN "sniper_shots" integer DEFAULT 1 NOT NULL;