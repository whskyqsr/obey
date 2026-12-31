ALTER TABLE "relationships" ADD COLUMN "sub_tasks" text DEFAULT 'off' NOT NULL;--> statement-breakpoint
ALTER TABLE "task_series" ADD COLUMN "suggested" boolean DEFAULT false NOT NULL;