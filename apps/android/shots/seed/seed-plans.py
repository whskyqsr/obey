# Seeds plans around today: one over several days, and two one-day plans (all day and timed) for the month view.
import json, sys, urllib.request, datetime
A = "http://localhost:3000"
DOM = ("11111111-1111-4111-8111-111111111111", "Sam")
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
c(DOM, "POST", f"/relationships/{rel}/events", {"title": "Weekend away", "allDay": True, "startsAt": day(1) + "T00:00:00Z", "endsAt": day(3) + "T23:59:00Z", "startDate": day(1), "endDate": day(3)})
c(DOM, "POST", f"/relationships/{rel}/events", {"title": "Dentist", "allDay": True, "startsAt": day(8) + "T00:00:00Z", "endsAt": day(8) + "T23:59:00Z", "startDate": day(8), "endDate": day(8)})
c(DOM, "POST", f"/relationships/{rel}/events", {"title": "Dinner with Alex", "startsAt": day(9) + "T23:00:00Z", "endsAt": day(10) + "T02:00:00Z", "withPartner": True})
