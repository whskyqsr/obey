# Branch only: two overlapping multi-day plans and finished past days, for the phone week.
import json, sys, urllib.request, datetime, subprocess
A = "http://localhost:3000"
DOM = ("11111111-1111-4111-8111-111111111111", "Sam")
SUB = ("22222222-2222-4222-8222-222222222222", "Kitten")
def c(u, method, path, body=None):
    req = urllib.request.Request(A + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={"X-Dev-User": u[0], "X-Dev-Name": u[1], "content-type": "application/json"})
    try:
        return json.load(urllib.request.urlopen(req))
    except urllib.error.HTTPError as e:
        print("!!", method, path, e.code, e.read()[:300], file=sys.stderr); return None
rel = sys.argv[1]
t = datetime.date.today()
def day(n): return (t + datetime.timedelta(days=n)).isoformat()
def plan(u, title, a, b):
    c(u, "POST", f"/relationships/{rel}/events", {"title": title, "allDay": True, "startsAt": day(a) + "T00:00:00Z", "endsAt": day(b) + "T23:59:00Z", "startDate": day(a), "endDate": day(b)})
plan(SUB, "Off Work", -9, 0)
plan(DOM, "Off work", -3, 0)
sql = """
insert into occurrences (id, series_id, original_date, due_at, original_due_at, status, completed_at, created_at)
select gen_random_uuid(), o.series_id, o.original_date - k, o.due_at - (k||' days')::interval, o.original_due_at - (k||' days')::interval,
  'completed', o.due_at - (k||' days')::interval, now()
from occurrences o, generate_series(1,6) k where o.due_at::date = current_date and o.status = 'pending' on conflict do nothing;
update occurrences set status = 'missed', completed_at = null
 where id = (select id from occurrences where due_at::date = current_date - 3 order by due_at limit 1);
"""
subprocess.run(["psql", "-h", "localhost", "-U", "obey", "obey", "-c", sql], env={"PGPASSWORD": "obey", "PATH": "/usr/bin:/bin"}, check=False)
