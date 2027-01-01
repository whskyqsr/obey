A=http://localhost:3000; DOM=11111111-1111-4111-8111-111111111111; SUB=22222222-2222-4222-8222-222222222222
c() { local u=$1 n=$2; shift 2; curl -s -H "X-Dev-User: $u" -H "X-Dev-Name: $n" -H "content-type: application/json" "$@"; }
REL=${REL:?}
c $DOM Sam -X PATCH $A/relationships/$REL -d '{"features":{"location":true,"stats":true,"review":true,"mood":true}}' >/dev/null
H=$(c $DOM Sam -X POST $A/relationships/$REL/places -d '{"name":"Home","address":null,"lat":42.33,"lng":-83.05,"radiusM":150}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
c $DOM Sam -X POST $A/relationships/$REL/places -d '{"name":"Gym","address":"1520 Main St","lat":42.335,"lng":-83.045,"radiusM":100}' >/dev/null
c $DOM Sam -X POST $A/relationships/$REL/places -d '{"name":"Work","address":null,"lat":42.325,"lng":-83.06,"radiusM":200}' >/dev/null
SUBID=$(c $SUB Kitten $A/me | python3 -c 'import sys,json;print(json.load(sys.stdin)["user"]["id"])')
c $DOM Sam -X PUT $A/relationships/$REL/curfew -d "{\"enabled\":true,\"assigneeId\":\"$SUBID\",\"placeId\":\"$H\",\"time\":\"23:00\",\"weekendTime\":\"00:00\",\"until\":\"06:00\",\"points\":5,\"timezone\":\"UTC\"}" | head -c 300; echo
# Mood check-ins: Sam turns them on for Kitten, who answers twice (one low).
c $DOM Sam -X PUT $A/relationships/$REL/mood-checkins/settings/$SUBID -d '{"on":true,"times":["00:00","21:00"],"energy":true,"timezone":"UTC"}' >/dev/null
c $SUB Kitten -X POST $A/relationships/$REL/mood-checkins -d '{"mood":4,"energy":2,"note":"Slept well for once.","slot":"00:00","timezone":"UTC"}' >/dev/null
c $SUB Kitten -X POST $A/relationships/$REL/mood-checkins -d '{"mood":2,"energy":1,"note":"Long day at work.","timezone":"UTC"}' | head -c 200; echo
