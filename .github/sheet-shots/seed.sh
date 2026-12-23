set -euo pipefail
DOM=11111111-1111-4111-8111-111111111111
SUB=22222222-2222-4222-8222-222222222222
api() { local who=$1 name=$2 method=$3 path=$4 body=${5:-}; curl -sf -X "$method" "localhost:3000$path" -H "X-Dev-User: $who" -H "X-Dev-Name: $name" -H 'content-type: application/json' ${body:+-d "$body"}; }
REL=$(api $DOM Jake POST /relationships '{"name":"Us","role":"dominant"}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["id"])')
CODE=$(api $DOM Jake POST /relationships/$REL/invites '{}' | python3 -c 'import sys,json;print(json.load(sys.stdin)["code"])')
api $SUB Kitten POST /relationships/join "{\"code\":\"$CODE\"}" >/dev/null
api $DOM Jake POST /relationships/$REL/rewards '{"title":"Sleep in on Saturday","bodyMd":"Until 10, breakfast in bed","cost":40}' >/dev/null
api $DOM Jake POST /relationships/$REL/consequences '{"title":"Write lines","severity":2}' >/dev/null
api $DOM Jake POST /relationships/$REL/rules '{"title":"Bedtime by 11"}' >/dev/null
SUBID=$(api $SUB Kitten GET /me | python3 -c 'import sys,json;print(json.load(sys.stdin)["user"]["id"])')
api $DOM Jake POST /relationships/$REL/ledger/adjust "{\"userId\":\"$SUBID\",\"delta\":64,\"note\":\"Start\"}" >/dev/null || echo "adjust failed (ok)"
echo "seeded $REL"
