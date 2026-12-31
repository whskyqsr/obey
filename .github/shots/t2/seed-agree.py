import json, sys, urllib.request
A="http://localhost:3000"; REL=sys.argv[1]
U={"dom":("11111111-1111-4111-8111-111111111111","Sam"),"sub":("22222222-2222-4222-8222-222222222222","Kitten")}
def c(u,m,p,b=None):
    r=urllib.request.Request(A+p,method=m,data=json.dumps(b).encode() if b is not None else None,headers={"X-Dev-User":u[0],"X-Dev-Name":u[1],"content-type":"application/json"})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: print("!!",m,p,e.code,e.read()[:300]); return None
t=c(U["dom"],"GET",f"/relationships/{REL}/agreement/template")["sections"]
t[0]["body"]="We agree to try this for three months, then talk about what worked.\n\nSam sets tasks and rules. Kitten can ask for more time, and says so when something isn't working."
v=c(U["dom"],"POST",f"/relationships/{REL}/agreement",{"sections":t,"reviewBy":"2027-02-02","note":""})
c(U["sub"],"POST",f"/agreement-versions/{v['id']}/agree",{})
s2=[dict(x) for x in t]; s2[0]["body"]+="\n- Lights out by 11:30 on weeknights."
v2=c(U["sub"],"POST",f"/relationships/{REL}/agreement",{"sections":s2,"reviewBy":"2027-02-02","note":"Let's make the small stuff easier."})
print(v2 and v2["status"])
