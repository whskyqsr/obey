import json, sys, urllib.request, random
A="http://localhost:3000"; REL=sys.argv[1]
U={"dom":("11111111-1111-4111-8111-111111111111","Sam"),"sub":("22222222-2222-4222-8222-222222222222","Kitten")}
def c(u,m,p,b=None):
    r=urllib.request.Request(A+p,method=m,data=json.dumps(b).encode() if b is not None else None,headers={"X-Dev-User":u[0],"X-Dev-Name":u[1],"content-type":"application/json"})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: print("!!",m,p,e.code,e.read()[:200]); return None
lst=c(U["dom"],"GET",f"/relationships/{REL}/limit-list")
items=lst["items"]; print(len(items))
random.seed(3)
R=["love","like","curious","soft","hard"]
for who in ("dom","sub"):
    for i,it in enumerate(items):
        for side in ("dom","sub"):
            r=random.choices(R,[4,4,2,1,1])[0]
            note="wrists only to start" if (who=="sub" and i==2 and side=="sub") else ""
            c(U[who],"PUT",f"/relationships/{REL}/limit-list/answers/{it['key']}",{"side":side,"rating":r,"note":note})
    c(U[who],"PUT",f"/relationships/{REL}/limit-list/finished",{})
