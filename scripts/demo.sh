#!/usr/bin/env bash
# Functional workflow demo. Usage: ./scripts/demo.sh [BASE_URL]
BASE=${1:-http://localhost:8080}; R=$RANDOM
tok(){ sed 's/.*"token":"\([^"]*\)".*/\1/'; }
J='Content-Type: application/json'
echo "== register admin, faculty, student"
for r in admin faculty student; do curl -s -X POST $BASE/api/auth/register -H "$J" -d "{\"email\":\"$r$R@edu.test\",\"password\":\"pass1234\",\"role\":\"$r\"}"; echo; done
A=$(curl -s -X POST $BASE/api/auth/login -H "$J" -d "{\"email\":\"admin$R@edu.test\",\"password\":\"pass1234\"}" | tok)
F=$(curl -s -X POST $BASE/api/auth/login -H "$J" -d "{\"email\":\"faculty$R@edu.test\",\"password\":\"pass1234\"}" | tok)
S=$(curl -s -X POST $BASE/api/auth/login -H "$J" -d "{\"email\":\"student$R@edu.test\",\"password\":\"pass1234\"}" | tok)
echo "== admin creates course"; curl -s -X POST $BASE/api/courses -H "$J" -H "Authorization: Bearer $A" -d "{\"code\":\"SE315-$R\",\"title\":\"Cloud Computing\",\"seats\":2}"; echo
CID=$(curl -s $BASE/api/courses -H "Authorization: Bearer $A" | grep -o "\"id\":[0-9]*,\"code\":\"SE315-$R\"" | grep -o '[0-9]*' | head -1)
echo "== student enrolls (course $CID)"; curl -s -X POST $BASE/api/courses/enroll -H "$J" -H "Authorization: Bearer $S" -d "{\"course_id\":$CID}"; echo
echo "== duplicate enroll is rejected"; curl -s -X POST $BASE/api/courses/enroll -H "$J" -H "Authorization: Bearer $S" -d "{\"course_id\":$CID}"; echo
echo "== student role cannot create course (403)"; curl -s -o /dev/null -w "%{http_code}\n" -X POST $BASE/api/courses -H "$J" -H "Authorization: Bearer $S" -d '{"code":"X","title":"X","seats":1}'
echo "== notification created by Course->Assignment service call"; curl -s $BASE/api/notifications -H "Authorization: Bearer $S"; echo
echo "== faculty creates assignment; student submits; faculty grades"
AID=$(curl -s -X POST $BASE/api/assignments -H "$J" -H "Authorization: Bearer $F" -d "{\"course_id\":$CID,\"title\":\"Project\",\"description\":\"Deliverable 3\"}" | grep -o '"id":[0-9]*' | head -1 | grep -o '[0-9]*')
SID=$(curl -s -X POST $BASE/api/assignments/$AID/submit -H "$J" -H "Authorization: Bearer $S" -d '{"content":"my answer"}' | grep -o '"id":[0-9]*' | grep -o '[0-9]*')
curl -s -X PUT $BASE/api/submissions/$SID/grade -H "$J" -H "Authorization: Bearer $F" -d '{"grade":92}'; echo
echo "== announcement + analytics"
curl -s -X POST $BASE/api/announcements -H "$J" -H "Authorization: Bearer $A" -d '{"title":"Midterm","body":"Next week"}'; echo
curl -s $BASE/api/analytics/summary -H "Authorization: Bearer $A"; echo
echo "== which pods serve requests (load balancing)"
for i in 1 2 3 4 5 6; do curl -s $BASE/api/courses/version; echo; done
