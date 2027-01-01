REL=${REL:?}
D="X-Dev-User: 11111111-1111-4111-8111-111111111111"; S="X-Dev-User: 22222222-2222-4222-8222-222222222222"
A=localhost:3000
SUB=$(curl -s -H "$S" $A/me | python3 -c 'import sys,json;print(json.load(sys.stdin)["user"]["id"])')
j(){ curl -s -H "$1" -H 'content-type: application/json' -X POST "$A$2" -d "$3"; }
j "$D" /relationships/$REL/ledger/adjust "{\"userId\":\"$SUB\",\"delta\":340,\"note\":\"Good week\"}" >/dev/null
for r in "Pick the movie:40" "Sleep in Saturday:120" "Get out of one consequence:200:true" "A whole lazy Sunday:500"; do IFS=: read t c l <<<"$r"
 j "$D" /relationships/$REL/rewards "{\"title\":\"$t\",\"bodyMd\":\"\",\"cost\":$c,\"needsApproval\":true,\"letsOff\":${l:-false},\"lockMinutes\":null}" >/dev/null; done
for r in "No dessert:1" "Early bedtime:2" "Write lines, 50:3" "Corner time, 20 min:3" "No phone after 9:4" "Lose a lazy Sunday:5"; do IFS=: read t c <<<"$r"
 j "$D" /relationships/$REL/consequences "{\"title\":\"$t\",\"bodyMd\":\"\",\"severity\":$c,\"lockMinutes\":null}" >/dev/null; done
C=$(curl -s -H "$D" $A/relationships/$REL/consequences | python3 -c 'import sys,json;print(json.load(sys.stdin)[0]["id"])')
j "$D" /consequences/$C/assign "{\"assigneeId\":\"$SUB\",\"date\":\"$(date +%F)\",\"dueTime\":null,\"timezone\":\"UTC\",\"reason\":\"\",\"approvalRequired\":false}" | head -c 200; echo
R=$(curl -s -H "$D" $A/relationships/$REL/rewards | python3 -c 'import sys,json;print([r["id"] for r in json.load(sys.stdin) if r["cost"]==40][0])')
j "$S" /rewards/$R/redeem '{}' | head -c 200; echo
