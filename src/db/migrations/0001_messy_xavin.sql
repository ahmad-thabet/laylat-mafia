CREATE TABLE "profile_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"game_key" text NOT NULL,
	"game_code" varchar(4) NOT NULL,
	"round_number" integer NOT NULL,
	"role_key" text NOT NULL,
	"role_name_en" text NOT NULL,
	"role_name_ar" text NOT NULL,
	"role_emoji" text NOT NULL,
	"team" "team" NOT NULL,
	"won" boolean NOT NULL,
	"survived" boolean NOT NULL,
	"played_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profile_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"profile_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"avatar" text DEFAULT '🎭' NOT NULL,
	"recovery_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "profile_id" uuid;--> statement-breakpoint
ALTER TABLE "profile_logs" ADD CONSTRAINT "profile_logs_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profile_tokens" ADD CONSTRAINT "profile_tokens_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profile_logs_round_uq" ON "profile_logs" USING btree ("profile_id","game_key","round_number");--> statement-breakpoint
CREATE INDEX "profile_logs_profile_idx" ON "profile_logs" USING btree ("profile_id","played_at");--> statement-breakpoint
CREATE INDEX "profile_tokens_profile_idx" ON "profile_tokens" USING btree ("profile_id");--> statement-breakpoint
ALTER TABLE "players" ADD CONSTRAINT "players_profile_id_profiles_id_fk" FOREIGN KEY ("profile_id") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;