#!/usr/bin/env bash
# Manual scaling.  ./scripts/scale.sh 3            -> 3 copies of every service
#                  ./scripts/scale.sh course=4     -> scale only the course service (independent scaling)
declare -A N=([auth]=1 [course]=1 [assignment]=1)
for s in auth course assignment; do c=$(docker compose ps -q $s | wc -l); [ "$c" -gt 0 ] && N[$s]=$c; done
if [[ "$1" == *=* ]]; then for kv in "$@"; do N[${kv%%=*}]=${kv#*=}; done; else for s in auth course assignment; do N[$s]=${1:-1}; done; fi
docker compose up -d --no-recreate --scale auth=${N[auth]} --scale course=${N[course]} --scale assignment=${N[assignment]}
docker compose ps
