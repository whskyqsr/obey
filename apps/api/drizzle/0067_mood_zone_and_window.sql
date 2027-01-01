ALTER TABLE "mood_checkin_settings" ADD COLUMN "own_zone" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "mood_checkin_settings" ADD COLUMN "skip" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
-- Set up by the person themselves: the zone came from their own app.
UPDATE "mood_checkin_settings" SET "own_zone" = true WHERE "set_by" IS NULL;
