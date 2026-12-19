#!/usr/bin/env bash
# Runs the whole workload experiment (about 12 minutes): low, normal, peak (1 copy), peak (4 copies).
# Needs: docker compose running, `pip install locust`. Output goes to results/.
cd "$(dirname "$0")/.." || exit 1
mkdir -p results
HOST=http://localhost:8080
./scripts/seed.sh > /dev/null 2>&1

run() {   # name copies users spawn_rate duration
  echo; echo "=== $1: $3 users, $2 copy(ies) per service, $5 ==="
  ./scripts/scale.sh $2 > /dev/null 2>&1; sleep 15
  ./scripts/collect.sh results/$1.csv > /dev/null & CP=$!
  python -m locust -f loadtest/locustfile.py --headless --host $HOST -u $3 -r $4 -t $5 --csv results/$1 2>&1 | tail -n 12
  kill $CP 2>/dev/null; wait $CP 2>/dev/null
}
run low    1 20  5  2m
run normal 2 100 10 3m
run peak1  1 500 25 3m
run peak4  4 500 25 3m
./scripts/scale.sh 1 > /dev/null 2>&1
(python scripts/summary.py || python3 scripts/summary.py) | tee results/summary.txt
echo; echo "Done. Results are in the results/ folder."
