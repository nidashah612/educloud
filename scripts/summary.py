#!/usr/bin/env python3
"""Builds the experiment table and the economics check from results/*.csv.  Usage: python3 scripts/summary.py"""
import csv, os
RUNS = [('low', 'Low', 20, 'low'), ('normal', 'Normal', 100, 'normal'), ('peak1', 'Peak (1 copy)', 500, 'peak'), ('peak4', 'Peak (4 copies)', 500, 'peak')]
COST = {'low': 190, 'normal': 250, 'peak': 340}            # AWS monthly estimate per department (Assignment 2)
REQ = {'low': 50000, 'normal': 500000, 'peak': 1500000}    # assumed requests per month (Assignment 2)
F = {'low': 175, 'normal': 225, 'peak': 300}; V = {'low': 15, 'normal': 25, 'peak': 40}   # shared-cluster model F + vN
rows = []
for key, label, users, scen in RUNS:
    r = {'label': label, 'users': users, 'scen': scen}
    p = f'results/{key}_stats.csv'
    if os.path.exists(p):
        for d in csv.DictReader(open(p)):
            if d['Name'] == 'Aggregated':
                r.update(req=int(d['Request Count']), fail=int(d['Failure Count']), avg=float(d['Average Response Time']), p95=float(d['95%']), rps=float(d['Requests/s']))
    p = f'results/{key}.csv'
    if os.path.exists(p):
        c = list(csv.DictReader(open(p)))
        if c:
            r['cpu'] = sum(float(x['total_cpu_percent']) for x in c) / len(c); r['mem'] = max(float(x['total_mem_MiB']) for x in c)
            r['copies'] = '/'.join(str(max(int(x[k]) for x in c)) for k in ('auth_copies', 'course_copies', 'assignment_copies'))
    rows.append(r)
g = lambda r, k, f='{:.0f}': f.format(r[k]) if k in r else '-'
print('\n| Metric | ' + ' | '.join(r['label'] for r in rows) + ' |\n|---|' + '---|' * len(rows))
for name, k, f in [('Users', 'users', '{}'), ('Requests processed', 'req', '{}'), ('Failed requests', 'fail', '{}'), ('Avg CPU % (all containers)', 'cpu', '{:.0f}'), ('Max memory MiB', 'mem', '{:.0f}'),
                   ('Copies auth/course/assignment', 'copies', '{}'), ('Avg response ms', 'avg', '{:.0f}'), ('p95 response ms', 'p95', '{:.0f}'), ('Throughput req/s', 'rps', '{:.1f}')]:
    print(f'| {name} | ' + ' | '.join(g(r, k, f) for r in rows) + ' |')
print('| AWS cost estimate / month | ' + ' | '.join('$' + str(COST[r['scen']]) for r in rows) + ' |')

print('\n== Customer view (per department, N=1) ==')
for s, u in (('low', 200), ('normal', 1000), ('peak', 2000)):
    print(f'{s:7} users {u:5}: AWS cost ${COST[s]} -> ${COST[s]/u:.2f} per user, ${COST[s]/(REQ[s]/1000):.2f} per 1,000 requests')
print('Customer pays EduCloud $199/month vs owned server about $342/month -> saves $143 (42%). Students pay nothing.')

print('\n== Provider view: profit = 199*N - (F + v*N), shared cluster ==')
for s in ('low', 'normal', 'peak'):
    print(f'{s:7}', '  '.join(f'N={n}: ${199*n-(F[s]+V[s]*n):+d}' for n in (1, 2, 5)))
print('Break-even: 1 department at low demand, 2 at normal and peak demand.')

print('\n== Validation of the usage assumption with measured throughput ==')
pk = [r for r in rows if r['scen'] == 'peak' and 'rps' in r]
if pk:
    best = max(pk, key=lambda r: r['rps']); cap = best['rps'] * 30 * 86400
    print(f"Measured {best['rps']:.1f} req/s ({best['label']}) = about {cap/1e6:.1f} million requests/month if kept busy, vs assumed peak {REQ['peak']/1e6:.1f} million -> {'assumption is realistic' if cap >= REQ['peak'] else 'assumed peak load is NOT reachable: revisit the model'}.")
    one = [r for r in rows if r['label'] == 'Peak (1 copy)' and 'p95' in r]
    if one and 'p95' in best and best is not one[0]:
        print(f"Scaling effect at 500 users: p95 {one[0]['p95']:.0f} ms (1 copy) -> {best['p95']:.0f} ms ({best['label']}); extra copies cost AWS about $30/node/month only during the peak week.")
else:
    print('Run the peak tests first.')
