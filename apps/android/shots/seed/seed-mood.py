# Seeds mood check-ins: Sam turns them on for Kitten (with energy), and Kitten answers, so Today shows the mood line.
import json, sys, urllib.request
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
me = c(DOM, "GET", "/me") or {}
r = next((x for x in me.get("relationships", []) if x["id"] == rel), {})
kitten = next((m["userId"] for m in r.get("members", []) if m.get("role") == "submissive"), None)
if not kitten: sys.exit("no submissive")
c(DOM, "PUT", f"/relationships/{rel}/mood-checkins/settings/{kitten}", {"on": True, "times": ["09:00", "18:00"], "days": None, "energy": True, "timezone": "UTC"})
# Feeling words: Sam is always told about "overwhelmed"; Kitten's earlier answer has it, so it waits in Sam's Needs you.
c(DOM, "PUT", f"/relationships/{rel}/mood-checkins/alert-words", {"words": ["Overwhelmed"]})
c(SUB, "POST", f"/relationships/{rel}/mood-checkins", {"mood": 3, "energy": 3, "words": ["Overwhelmed", "Restless"], "timezone": "UTC"})
c(SUB, "POST", f"/relationships/{rel}/mood-checkins", {"mood": 4, "energy": 2, "words": ["Anxious", "Affectionate"], "note": "Slept badly, but the walk helped", "timezone": "UTC"})
