# A plan tomorrow that runs into Kitten's tasks, for the clash panel's Save check.
import json, sys, urllib.request, datetime
A = "http://localhost:3000"
DOM = ("11111111-1111-4111-8111-111111111111", "Sam")
rel = sys.argv[1]
d = (datetime.datetime.utcnow() + datetime.timedelta(days=1)).date().isoformat()
body = {"title": "Concert", "startsAt": f"{d}T05:00:00Z", "endsAt": f"{d}T23:30:00Z", "withPartner": True}
req = urllib.request.Request(f"{A}/relationships/{rel}/events", method="POST", data=json.dumps(body).encode(),
    headers={"X-Dev-User": DOM[0], "X-Dev-Name": DOM[1], "content-type": "application/json"})
try:
    e = json.load(urllib.request.urlopen(req)); print("plan", e["id"], "conflicts", len(e.get("conflictIds", [])))
except urllib.error.HTTPError as x:
    print("!!", x.code, x.read()[:300])
