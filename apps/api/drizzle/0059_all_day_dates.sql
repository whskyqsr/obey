ALTER TABLE "calendar_events" ADD COLUMN "start_date" date;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "end_date" date;--> statement-breakpoint
-- All-day plans become plain dates. They were stored from the author's local midnight to the next, so read the dates in
-- the zone that makes the start midnight (the repeat's zone, else the author's); failing that, half a day past the
-- start lands inside the author's first day for any zone from UTC-12 to UTC+12.
WITH z AS (
	SELECT e.id, e.starts_at, e.ends_at,
		(SELECT tz.name FROM pg_timezone_names tz
		 WHERE tz.name IN (e.repeat->>'timezone', u.timezone)
		   AND (e.starts_at AT TIME ZONE tz.name)::time = '00:00'
		 ORDER BY tz.name = e.repeat->>'timezone' DESC LIMIT 1) AS zone
	FROM "calendar_events" e JOIN "users" u ON u.id = e.author_id
	WHERE e.all_day
)
UPDATE "calendar_events" c SET
	"start_date" = CASE WHEN z.zone IS NOT NULL THEN (z.starts_at AT TIME ZONE z.zone)::date ELSE ((z.starts_at AT TIME ZONE 'UTC') + interval '12 hours')::date END,
	"end_date" = CASE WHEN z.zone IS NOT NULL THEN ((z.ends_at AT TIME ZONE z.zone) - interval '1 millisecond')::date ELSE ((z.ends_at AT TIME ZONE 'UTC') + interval '12 hours')::date - 1 END
FROM z WHERE c.id = z.id;
