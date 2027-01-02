ALTER TABLE "memberships" ADD COLUMN "mood_words" text[];--> statement-breakpoint
ALTER TABLE "memberships" ADD COLUMN "mood_alert_words" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "mood_checkins" ADD COLUMN "words" text[] DEFAULT '{}' NOT NULL;