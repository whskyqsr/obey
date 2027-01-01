# Seeds rules, protocols, the rule log and notes on the local dev API for thread 2's screenshots.
import json, sys, urllib.request, datetime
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
me = c(DOM, "GET", "/me")
rel = me["relationships"][-1]["id"] if "relationships" in me else sys.argv[1]
subid = c(SUB, "GET", "/me")["user"]["id"]
c(DOM, "PATCH", f"/relationships/{rel}", {"features": {"chastity": True}})
rules = {}
for i, t in enumerate(["Ask before spending over $50.", "Phone down at dinner.", "Tell Sam where you are after 9 PM.", 'Use "Sir" in private.', "Lights out by midnight on weeknights."]):
    rules[i + 1] = c(DOM, "POST", f"/relationships/{rel}/rules", {"title": t, "position": i})["id"]
prots = [("Greeting at the door", 4, 'When Sam gets home, meet him at the door. Take his coat, say "Welcome home, Sir," and wait to be told to sit.\n\nIf you\'re on a call, end it or mute it first.'),
         ("Bedtime", 5, "Phone on the charger by 11:30. Skincare, water by the bed, then a goodnight message to Sam before lights out."),
         ("Speaking in public", None, "Call him Sam, never Sir. If you need to check in, touch his arm and wait."),
         ("Phone at dinner", 2, "Phone face down in the other room until the table is cleared. If you are expecting a call, ask first.")]
pid = {}
for i, (t, r, b) in enumerate(prots):
    pid[t] = c(DOM, "POST", f"/relationships/{rel}/protocols", {"title": t, "bodyMd": b, "ruleId": rules[r] if r else None, "position": i})["id"]
today = datetime.date.today()
d = lambda n: (today - datetime.timedelta(days=n)).isoformat()
c(DOM, "POST", f"/relationships/{rel}/rule-log", {"subjectId": subid, "ruleId": rules[2], "note": "Texting under the table.", "occurredOn": d(0)})
c(SUB, "POST", f"/relationships/{rel}/rule-log", {"subjectId": subid, "protocolId": pid["Greeting at the door"], "occurredOn": d(1)})
c(DOM, "POST", f"/relationships/{rel}/rule-log", {"subjectId": subid, "ruleId": rules[5], "occurredOn": d(3)})
notes = [("Things I want to try", "## Soon\n\n- Breakfast before he wakes\n- A whole day of protocol\n\n## Someday\n\n- A weekend away, no phones", "shared", ["Ideas"], SUB),
         ("Gift ideas for Sam", "- Leather journal\n- Concert tickets", "private", ["Ideas"], SUB),
         ("House rules draft", "Draft of the house rules.", "shared", [], DOM),
         ("What helps after a hard day", "Tea, quiet, then talk.", "shared", [], SUB)]
for t, b, v, tags, who in notes:
    c(who, "POST", f"/relationships/{rel}/notes", {"title": t, "bodyMd": b, "visibility": v, "tags": tags})
for n, (mood, text) in enumerate([(4, "Long day, but kneeling this morning set me right. I want to remember that the small things are the ones that hold."), (3, "I missed the stretch and felt awful about it."), (1, "Sick. Sam excused everything, which helped."), (5, "Christmas with his family went well.")]):
    c(SUB, "POST", f"/relationships/{rel}/notes", {"kind": "journal", "bodyMd": text, "mood": mood, "visibility": "shared"})
print(rel)
