#!/bin/bash
# End-to-end smoke test of the core workflow against a running API.
# Usage: BASE=http://localhost:4000/api bash scripts/smoke-test.sh
# Creates three throwaway smoke-*@example.com users and one group (the group is deleted at the end).
# Requires curl and python3.
set -u
BASE=${BASE:-http://localhost:4000/api}
DIR=$(mktemp -d)
TS=$(date +%s)
A_EMAIL="smoke-a-$TS@example.com"
B_EMAIL="smoke-b-$TS@example.com"
C_EMAIL="smoke-c-$TS@example.com"

# json '<python expression using d>'  — reads JSON on stdin
json() { python3 -c 'import json,sys; d=json.load(sys.stdin); print(eval(sys.argv[1], {"d": d}))' "$1"; }

# req METHOD PATH JAR [BODY]
req() {
  local args=(-s -X "$1" "$BASE$2" -b "$DIR/$3" -c "$DIR/$3" -H 'Content-Type: application/json')
  if [ $# -ge 4 ]; then args+=(--data-raw "$4"); fi
  curl "${args[@]}"
}
status() { # METHOD PATH JAR
  curl -s -o /dev/null -w '%{http_code}' -X "$1" "$BASE$2" -b "$DIR/$3" -c "$DIR/$3"
}
register() { # JAR NAME EMAIL
  req POST /auth/register "$1" "{\"name\":\"$2\",\"email\":\"$3\",\"password\":\"smoke-password-1\"}" |
    json 'd["data"]["user"]["_id"]'
}

echo "health:       $(curl -s "$BASE/health" | json 'd["data"]["database"]')"
A_ID=$(register a "Smoke A" "$A_EMAIL")
B_ID=$(register b "Smoke B" "$B_EMAIL")
register c "Smoke C" "$C_EMAIL" > /dev/null
echo "registered:   A=$A_ID B=$B_ID (+ outsider C)"
echo "me (A):       $(req GET /auth/me a | json 'd["data"]["user"]["email"]')"

G_ID=$(req POST /groups a '{"name":"Smoke Test Trip"}' | json 'd["data"]["group"]["_id"]')
echo "group:        $G_ID"
echo "add member:   $(req POST "/groups/$G_ID/members" a "{\"email\":\"$B_EMAIL\"}" | json 'len(d["data"]["group"]["members"])') members"

EXPENSE="{\"description\":\"Dinner\",\"amountPaise\":100001,\"paidBy\":\"$A_ID\",\"splitType\":\"equal\",\"participants\":[{\"user\":\"$A_ID\"},{\"user\":\"$B_ID\"}]}"
echo "expense:      $(req POST "/groups/$G_ID/expenses" a "$EXPENSE" | json '[s["amountPaise"] for s in d["data"]["expense"]["splits"]]') (100001 split 2 ways)"
echo "suggested:    $(req GET "/groups/$G_ID/balances" b | json '[(p["from"]["name"], p["to"]["name"], p["amountPaise"]) for p in d["data"]["suggestedPayments"]]')"

OWED=$(req GET "/groups/$G_ID/balances" b | json 'd["data"]["suggestedPayments"][0]["amountPaise"]')
SETTLEMENT="{\"from\":\"$B_ID\",\"to\":\"$A_ID\",\"amountPaise\":$OWED}"
S_ID=$(req POST "/groups/$G_ID/settlements" b "$SETTLEMENT" | json 'd["data"]["settlement"]["_id"]')
echo "settle (B):   pending, balances $(req GET "/groups/$G_ID/balances" a | json '[b["netPaise"] for b in d["data"]["balances"]]') until A confirms"
echo "confirm (A):  $(req PATCH "/groups/$G_ID/settlements/$S_ID" a '{"status":"confirmed"}' | json 'd["data"]["settlement"]["status"]')"
echo "after settle: $(req GET "/groups/$G_ID/balances" a | json '[b["netPaise"] for b in d["data"]["balances"]]')"
echo "dashboard A:  $(req GET /dashboard/summary a | json 'd["data"]["totals"]')"

echo "outsider C:   HTTP $(status GET "/groups/$G_ID" c) (expect 403)"
echo "no session:   HTTP $(status GET "/groups/$G_ID" none) (expect 401)"
echo "member del:   HTTP $(status DELETE "/groups/$G_ID" b) (expect 403, not owner)"
echo "owner del:    HTTP $(status DELETE "/groups/$G_ID" a) (expect 204, settled)"
echo "logout:       HTTP $(status POST /auth/logout a) then /me HTTP $(status GET /auth/me a)"
echo "EMAILS=$A_EMAIL,$B_EMAIL,$C_EMAIL"
rm -rf "$DIR"
