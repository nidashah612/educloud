#!/usr/bin/env bash
# Records copies, CPU and memory every 10 s. Usage: ./scripts/collect.sh results/peak.csv   (Ctrl-C to stop)
OUT=${1:-results/run.csv}; mkdir -p "$(dirname "$OUT")"
echo "time,auth_copies,course_copies,assignment_copies,total_cpu_percent,total_mem_MiB" > "$OUT"
while true; do
  S=$(docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' | grep -E 'educloud-(auth|course|assignment)-')
  a=$(echo "$S" | grep -c 'auth-'); c=$(echo "$S" | grep -c 'course-'); s=$(echo "$S" | grep -c 'assignment-')
  T=$(echo "$S" | awk -F, '{gsub("%","",$2);split($3,m," ");gsub("MiB","",m[1]);cpu+=$2;mem+=m[1]} END{printf "%.1f,%.1f",cpu,mem}')
  echo "$(date +%H:%M:%S),$a,$c,$s,$T" | tee -a "$OUT"
  sleep 10
done
