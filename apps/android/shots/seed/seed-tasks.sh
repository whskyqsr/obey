#!/bin/bash
# Seeds a Dominant (Sam) and submissive (Kitten) dynamic on the local dev API.
A=http://localhost:3000
DOM=11111111-1111-4111-8111-111111111111
SUB=22222222-2222-4222-8222-222222222222
h() { echo -H "X-Dev-User: $1" -H "X-Dev-Name: $2" -H "content-type: application/json"; }
c() { local u=$1 n=$2; shift 2; curl -s -H "X-Dev-User: $u" -H "X-Dev-Name: $n" -H "content-type: application/json" "$@"; }
c $DOM Sam $A/me >/dev/null; c $SUB Kitten $A/me >/dev/null
REL=${REL:-}
REL=$(c $DOM Sam -X POST $A/relationships -d '{"role":"dominant"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
CODE=$(c $DOM Sam -X POST $A/relationships/$REL/invites -d '{"role":"submissive"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["code"])')
c $SUB Kitten -X POST $A/relationships/join -d "{\"code\":\"$CODE\"}" >/dev/null
T=$(date +%F)
SUBID=$(c $SUB Kitten $A/me | python3 -c 'import sys,json;print(json.load(sys.stdin)["user"]["id"])')
for t in "Morning kneel|07:00|daily" "Write three lines in the journal|21:00|daily" "Evening ritual|22:30|daily" "Lay out tomorrow's clothes|23:00|daily" "Laundry|10:00|weekly"; do
  IFS='|' read title time freq <<<"$t"
  c $DOM Sam -X POST $A/relationships/$REL/tasks -d "{\"title\":\"$title\",\"assigneeId\":\"$SUBID\",\"points\":10,\"schedule\":{\"start\":\"$T\",\"rule\":{\"freq\":\"$freq\",\"interval\":1}},\"dueTime\":\"$time\",\"timezone\":\"UTC\"}" >/dev/null
done
echo $REL
