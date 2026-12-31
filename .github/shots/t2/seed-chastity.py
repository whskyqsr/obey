import json, urllib.request
A="http://localhost:3000"; REL=__import__("os").environ["REL"]
DOM="11111111-1111-4111-8111-111111111111"; SUB="22222222-2222-4222-8222-222222222222"
def r(m,p,u,b=None):
    q=urllib.request.Request(A+p,method=m,data=json.dumps(b if b is not None else {}).encode() if m!="GET" else None,headers={"X-Dev-User":u,"Content-Type":"application/json"})
    try: return json.loads(urllib.request.urlopen(q).read() or b"null")
    except urllib.error.HTTPError as e: print(m,p,e.code,e.read()[:200]); return None
l=r("POST",f"/relationships/{REL}/chastity",DOM,{"minutes":7*1440,"hideTime":False,"keyMode":"keyholder"})
r("POST",f"/chastity/{l['id']}/lock",SUB,{})
r("POST",f"/chastity/{l['id']}/time",DOM,{"minutes":1440,"note":"For the late reply"})
r("POST",f"/chastity/{l['id']}/asks",SUB,{"kind":"break","minutes":30,"note":"Doctor's appointment."})
