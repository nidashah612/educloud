#!/usr/bin/env bash
# Creates 5 large courses used by the load test. Usage: ./scripts/seed.sh [BASE_URL]
BASE=${1:-http://localhost:8080}; J='Content-Type: application/json'
curl -s -X POST $BASE/api/auth/register -H "$J" -d '{"email":"loadadmin@edu.test","password":"pass1234","role":"admin"}' >/dev/null
T=$(curl -s -X POST $BASE/api/auth/login -H "$J" -d '{"email":"loadadmin@edu.test","password":"pass1234"}' | sed 's/.*"token":"\([^"]*\)".*/\1/')
for i in 1 2 3 4 5; do curl -s -X POST $BASE/api/courses -H "$J" -H "Authorization: Bearer $T" -d "{\"code\":\"LOAD$i\",\"title\":\"Load course $i\",\"seats\":100000}"; echo; done
