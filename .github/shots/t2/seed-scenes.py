import json, urllib.request
A="http://localhost:3000"; REL=__import__("os").environ["REL"]
DOM="11111111-1111-4111-8111-111111111111"; SUB="22222222-2222-4222-8222-222222222222"
def r(m,p,u,b=None):
    q=urllib.request.Request(A+p,method=m,data=json.dumps(b if b is not None else {}).encode() if m!="GET" else None,headers={"X-Dev-User":u,"Content-Type":"application/json"})
    try: return json.loads(urllib.request.urlopen(q).read() or b"null")
    except urllib.error.HTTPError as e: print(m,p,e.code,e.read()[:200]); return None
tz="America/Detroit"
r("PUT",f"/relationships/{REL}/aftercare",SUB,{"needs":["water","a blanket","quiet time"],"note":"then talk"})
r("PUT",f"/relationships/{REL}/aftercare",DOM,{"needs":["a hug"],"note":""})
a=r("POST",f"/relationships/{REL}/scenes",DOM,{"title":"","occurredAt":"2026-12-28T21:00:00-05:00","timezone":tz,"what":"Rope, light · spanking","safeword":"none","aftercare":["water","a blanket"]})
r("PUT",f"/scenes/{a['id']}/side",DOM,{"mood":4,"worked":"The slow start. You settled fast.","change":"","need":""})
r("PUT",f"/scenes/{a['id']}/side",SUB,{"mood":5,"worked":"Being talked through it. The blanket after.","change":"Longer warm-up next time.","need":""})
r("PUT",f"/scenes/{a['id']}/check",SUB,{"mood":4,"note":""}); r("PUT",f"/scenes/{a['id']}/check",DOM,{"mood":4,"note":""})
b=r("POST",f"/relationships/{REL}/scenes",DOM,{"title":"","occurredAt":"2026-12-19T22:00:00-05:00","timezone":tz,"what":"Kneeling, inspection","safeword":"yellow","aftercare":[]})
r("PUT",f"/scenes/{b['id']}/side",DOM,{"mood":3,"worked":"Stopping when you said yellow.","change":"","need":""})
c=r("POST",f"/relationships/{REL}/scenes",SUB,{"title":"Anniversary","occurredAt":"2026-12-11T20:00:00-05:00","timezone":tz,"what":"","safeword":"none","aftercare":["cuddles"]})
r("PUT",f"/scenes/{c['id']}/side",DOM,{"mood":5,"worked":"All of it.","change":"","need":""}); r("PUT",f"/scenes/{c['id']}/side",SUB,{"mood":5,"worked":"Everything.","change":"","need":""})
