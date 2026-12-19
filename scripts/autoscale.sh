#!/usr/bin/env bash
# Simple automatic scaling (what the Kubernetes HPA does): every 10 s check CPU.
# Average CPU > 60% of the container limit -> add 1 copy (max 6). Low (<30%) for 3 checks in a row -> remove 1 (min 1).
LIMIT=25      # each container is limited to 0.25 CPU = 25% in docker stats
declare -A N LOW
for s in auth course assignment; do N[$s]=$(docker compose ps -q $s | wc -l); LOW[$s]=0; done
echo "time  | auth course assignment copies | cpu% of limit"
while true; do
  STATS=$(docker stats --no-stream --format '{{.Name}} {{.CPUPerc}}')
  CHANGED=0; LINE=""
  for s in auth course assignment; do
    u=$(echo "$STATS" | grep "educloud-$s-" | awk -v l=$LIMIT '{gsub("%","",$2);t+=$2;c++} END{if(c)printf "%.0f",t/c*100/l; else print 0}')
    if [ "$u" -gt 60 ] && [ "${N[$s]}" -lt 6 ]; then N[$s]=$((N[$s]+1)); LOW[$s]=0; CHANGED=1; echo "  -> scale UP $s to ${N[$s]} (cpu $u%)"
    elif [ "$u" -lt 30 ] && [ "${N[$s]}" -gt 1 ]; then LOW[$s]=$((LOW[$s]+1)); if [ "${LOW[$s]}" -ge 3 ]; then N[$s]=$((N[$s]-1)); LOW[$s]=0; CHANGED=1; echo "  -> scale DOWN $s to ${N[$s]}"; fi
    else LOW[$s]=0; fi
    LINE="$LINE $s=$u%"
  done
  [ $CHANGED = 1 ] && docker compose up -d --no-recreate --scale auth=${N[auth]} --scale course=${N[course]} --scale assignment=${N[assignment]} >/dev/null 2>&1
  echo "$(date +%H:%M:%S) | ${N[auth]} ${N[course]} ${N[assignment]} |$LINE"
  sleep 5
done
