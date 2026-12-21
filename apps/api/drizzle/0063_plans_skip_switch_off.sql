-- Plans no longer skip all their tasks at once (Jake, 2026-12-21): each plan lists its tasks to keep, move or skip.
-- Plans made with the old switch, asked or approved, are switched over quietly. Tasks already skipped stay skipped.
UPDATE "calendar_events" SET "pause_tasks" = false, "pause_status" = NULL, "pause_decided_by" = NULL WHERE "pause_tasks" = true OR "pause_status" IS NOT NULL;
