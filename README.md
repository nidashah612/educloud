# EduCloud - Cloud-Native Academic Management Platform
SE-315 Cloud Computing, Final Project Deliverable 3 (Track B: Solutions on Cloud)
Group: Nida Shah (507819), Rida Shah (507831)

## 1. What is included
| Path | Content |
|---|---|
| `services/auth`, `services/course`, `services/assignment` | Source code and Dockerfile of the three microservices (Node.js/Express) |
| `frontend/index.html` | Web dashboard |
| `gateway.conf` | nginx gateway: serves dashboard, routes `/api/*`, load-balances copies |
| `db/init.sql` | PostgreSQL schema |
| `compose.yaml`, `prometheus.yml` | Deployment and monitoring configuration |
| `loadtest/locustfile.py` | Workload generator (Locust) |
| `scripts/` | `seed.sh`, `demo.sh`, `scale.sh`, `autoscale.sh`, `collect.sh`, `backup.sh`, `summary.py` |
| `results/`, `screenshots/` | Experimental evidence (measurements and screenshots) |

## 2. Architecture
Browser -> nginx gateway -> Auth, Course & Enrollment, Assignment (with notification module) services -> PostgreSQL (persistent volume).
Course service calls Assignment service when a student enrolls (service-to-service API). Prometheus collects metrics from every running copy of each service.

## 3. Deployment instructions
Requirements: Docker Desktop (Compose v2). Python 3 + `pip install locust` for load tests. On Windows run `.sh` scripts in Git Bash.
```bash
docker compose up -d --build
./scripts/seed.sh
```
Dashboard http://localhost:8080 | Prometheus http://localhost:9090 | Stop: `docker compose down` (`down -v` also deletes data).


## Roles
| Role | Can do |
|---|---|
| Student | Enroll and drop, submit assignments, view own grades, attendance and notifications |
| Faculty | Create assignments, grade submissions, record attendance |
| Admin | Create courses, post announcements |
All roles can view courses, assignments, announcements and the analytics summary. Any other action returns 403.

## 4. Demonstration
Dashboard: register/login as admin, faculty, student; create course; enroll (duplicate and full-section rejected); assignment, submission, grading; attendance; announcements; analytics; "which pod serves me" shows load balancing. Terminal version: `./scripts/demo.sh`. Logs: `docker compose logs -f course`.

## 5. Workload and elasticity experiment
One command (about 12 minutes; runs low, normal, peak with 1 copy, peak with 4 copies, then writes `results/summary.txt`):
```bash
./scripts/run-experiment.sh
```
Run `docker stats` in another window during the test for screenshots. Individual steps are inside the script (`scale.sh`, `collect.sh`, Locust, `summary.py`).

Scaling is manual (`scale.sh`; one service only: `scale.sh course=4`). `autoscale.sh` is an automatic option: +1 copy when CPU > 60% of the container limit (max 6), -1 after 3 calm checks.

## 6. Operational scenarios
- Update: `COURSE_VERSION=1.1 docker compose up -d --build course` (rollback with `1.0`).
- Failure recovery: `docker kill educloud-course-1`, then `docker compose up -d course` (Docker treats `docker kill` as a manual stop, so the restart policy does not apply).
- Backup and restore: `./scripts/backup.sh` and `./scripts/backup.sh restore`.
- Monitoring: `docker stats`, Prometheus queries `count(up) by (job)`, `sum(rate(http_requests_total[30s])) by (job)`.

## 7. Resources and cost
| Resource | Configuration | Local cost | AWS equivalent (Assignment 2) |
|---|---|---|---|
| 3 service containers | 0.25 CPU, 256 MB each, 1-6 copies | $0 | EC2 t3.medium ~$30 each + EKS $73 |
| PostgreSQL + volume | 1 container | $0 | RDS $15 / $30 / $60 |
| nginx gateway | 1 container | $0 | Load balancer $16-25 |
| Prometheus | 1 container | $0 | Monitoring ~$10 |
Economic validation (cost per user/request, provider profit, customer saving, measured vs assumed load): `python3 scripts/summary.py`.

## 8. Differences from the Assignment 2 design
Docker Compose + nginx on one machine instead of AWS EKS/ALB/RDS; manual (or script-based) scaling instead of the Kubernetes HPA; Prometheus without Grafana; submission text stored in PostgreSQL instead of S3; email is a console log; dashboard is a single HTML page instead of React. Cost figures for AWS are estimates from published list prices.

## Test runs
results/ holds the measurements used in the report. results_run2/ and results_run3/ hold data from other test runs, kept for reference.
