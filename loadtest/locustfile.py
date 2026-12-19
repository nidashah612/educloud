"""EduCloud load test (revised).

Why this differs from the first version
- Real users log in once per session and reuse the JWT (valid for 1 hour). The old test
  registered and logged in every virtual user, and re-logged in 1 task in 10. With bcrypt on a
  0.25-CPU Auth container, that made Auth the only thing being measured and caused cascading
  failures (a failed register -> failed login -> 401 on every later request).
- A small pool of student accounts is created once in test_start; virtual users share those
  tokens. Login traffic is still present but rare (about 1% of requests).
"""
import os, random, requests
from locust import HttpUser, task, between, events

POOL_SIZE = int(os.environ.get("POOL_SIZE", "25"))
PW = "pass1234"
TOKENS = []
COURSE_IDS = []


def _token(host, email):
    r = requests.post(host + "/api/auth/login", json={"email": email, "password": PW}, timeout=120)
    if r.status_code == 200:
        return r.json()["token"]
    return None


@events.test_start.add_listener
def build_pool(environment, **kw):
    host = environment.host
    TOKENS.clear()
    for i in range(POOL_SIZE):
        email = f"pool{i}@edu.test"
        t = _token(host, email)
        if t is None:  # first run: account does not exist yet
            requests.post(host + "/api/auth/register",
                          json={"email": email, "password": PW, "role": "student"}, timeout=120)
            t = _token(host, email)
        if t:
            TOKENS.append(t)
    COURSE_IDS.clear()
    if TOKENS:
        r = requests.get(host + "/api/courses", headers={"Authorization": "Bearer " + TOKENS[0]}, timeout=60)
        if r.status_code == 200:
            COURSE_IDS.extend(c["id"] for c in r.json())
    print(f"[loadtest] courses found: {COURSE_IDS}")
    print(f"[loadtest] token pool ready: {len(TOKENS)}/{POOL_SIZE}")
    if not TOKENS:
        environment.runner.quit()


class Student(HttpUser):
    wait_time = between(0.5, 1.5)

    def on_start(self):
        self.email = f"pool{random.randrange(len(TOKENS))}@edu.test"
        self.idx = int(self.email[4:].split("@")[0])
        self.h = {"Authorization": "Bearer " + TOKENS[self.idx]}

    @task(60)
    def list_courses(self):
        self.client.get("/api/courses", headers=self.h, name="list courses")

    @task(20)
    def analytics(self):
        self.client.get("/api/analytics/summary", headers=self.h, name="analytics")

    @task(10)
    def enroll(self):
        with self.client.post("/api/courses/enroll", json={"course_id": random.choice(COURSE_IDS or [1])},
                              headers=self.h, name="enroll", catch_response=True) as r:
            if r.status_code in (201, 409):   # 409 = already enrolled: a valid business response
                r.success()

    @task(1)
    def login(self):
        with self.client.post("/api/auth/login", json={"email": self.email, "password": PW},
                              name="login", catch_response=True) as r:
            if r.status_code == 200:
                self.h = {"Authorization": "Bearer " + r.json()["token"]}
                r.success()