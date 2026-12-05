ALTER TABLE "players" ADD COLUMN "snapshot_name" text;--> statement-breakpoint
ALTER TABLE "players" ADD COLUMN "snapshot_emoji" text;--> statement-breakpoint
CREATE INDEX "games_created_idx" ON "games" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "players_profile_idx" ON "players" USING btree ("profile_id");--> statement-breakpoint
-- Backfill snapshots from current profiles, in batches of 500 so a large table is not locked at once.
DO $$
DECLARE n int;
BEGIN
  LOOP
    WITH batch AS (
      SELECT id FROM "players" WHERE "profile_id" IS NOT NULL AND "snapshot_name" IS NULL LIMIT 500
    )
    UPDATE "players" pl
    SET "snapshot_name" = pr."name", "snapshot_emoji" = pr."avatar"
    FROM "profiles" pr
    WHERE pl."id" IN (SELECT id FROM batch) AND pl."profile_id" = pr."id";
    GET DIAGNOSTICS n = ROW_COUNT;
    EXIT WHEN n = 0;
  END LOOP;
END $$;
