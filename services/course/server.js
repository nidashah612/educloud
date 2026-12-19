const express = require('express'), { Pool } = require('pg'), jwt = require('jsonwebtoken');
const app = express(); app.use(express.json());
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const SECRET = process.env.JWT_SECRET || 'dev-secret';
const ASSIGNMENT_URL = process.env.ASSIGNMENT_URL || 'http://assignment-service';
const wrap = f => (req, res, next) => f(req, res, next).catch(e => { console.error(JSON.stringify({ svc: 'course', error: e.message })); res.status(500).json({ error: 'server error' }); });
const auth = roles => (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET); }
  catch { return res.status(401).json({ error: 'unauthorized' }); }
  if (roles && !roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' });
  next();
};
app.use((req, res, next) => { const t = Date.now(); res.on('finish', () => console.log(JSON.stringify({ svc: 'course', method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - t }))); next(); });

// ---- monitoring: Prometheus-format metrics at /metrics (not exposed by the gateway) ----
const M = { count: {}, sum: 0, n: 0, buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5].map(b => [b, 0]), start: Date.now() };
app.use((req, res, next) => { const t = process.hrtime.bigint(); res.on('finish', () => {
  if (req.path === '/metrics') return;
  const s = Number(process.hrtime.bigint() - t) / 1e9;
  M.count[res.statusCode] = (M.count[res.statusCode] || 0) + 1; M.sum += s; M.n++;
  M.buckets.forEach(b => { if (s <= b[0]) b[1]++; }); }); next(); });
app.get('/metrics', (req, res) => {
  let o = '';
  for (const k in M.count) o += `http_requests_total{code="${k}"} ${M.count[k]}\n`;
  M.buckets.forEach(b => o += `http_request_duration_seconds_bucket{le="${b[0]}"} ${b[1]}\n`);
  o += `http_request_duration_seconds_bucket{le="+Inf"} ${M.n}\nhttp_request_duration_seconds_sum ${M.sum}\nhttp_request_duration_seconds_count ${M.n}\nprocess_uptime_seconds ${(Date.now() - M.start) / 1000}\n`;
  res.type('text/plain').send(o); });

app.get('/health', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ status: 'ok', service: 'course', version: process.env.APP_VERSION }); }));
app.get('/api/courses/version', (req, res) => res.json({ service: 'course', version: process.env.APP_VERSION, pod: process.env.HOSTNAME }));

app.get('/api/courses', auth(), wrap(async (req, res) => {
  const r = await pool.query('SELECT c.id,c.code,c.title,c.seats,(SELECT count(*) FROM enrollments e WHERE e.course_id=c.id)::int AS enrolled FROM courses c ORDER BY c.id');
  res.json(r.rows);
}));
app.post('/api/courses', auth(['admin']), wrap(async (req, res) => {
  const { code, title, seats } = req.body || {};
  if (!code || !title || !seats) return res.status(400).json({ error: 'code, title, seats required' });
  const r = await pool.query('INSERT INTO courses(code,title,seats) VALUES($1,$2,$3) ON CONFLICT(code) DO UPDATE SET title=EXCLUDED.title RETURNING *', [code, title, seats]);
  res.status(201).json(r.rows[0]);
}));

// Enrollment: transactional seat check (row lock so a seat is given only once)
app.post('/api/courses/enroll', auth(['student']), wrap(async (req, res) => {
  const cid = Number(req.body && req.body.course_id), c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await c.query('SELECT seats FROM courses WHERE id=$1 FOR UPDATE', [cid]);   // 1) lock the course row
    if (!r.rows[0]) { await c.query('ROLLBACK'); return res.status(404).json({ error: 'no such course' }); }
    const n = await c.query('SELECT count(*)::int AS taken FROM enrollments WHERE course_id=$1', [cid]);   // 2) count after the lock, so the number is current
    if (n.rows[0].taken >= r.rows[0].seats) { await c.query('ROLLBACK'); return res.status(409).json({ error: 'section full' }); }
    const ins = await c.query('INSERT INTO enrollments(student_id,course_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING id', [req.user.id, cid]);
    if (!ins.rows[0]) { await c.query('ROLLBACK'); return res.status(409).json({ error: 'already enrolled' }); }
    await c.query('COMMIT');
    // service-to-service call (non-blocking): enrollment confirmation via Assignment service notification module
    fetch(ASSIGNMENT_URL + '/api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id: req.user.id, message: 'Enrolled in course ' + cid }) }).catch(e => console.error('notify failed', e.message));
    res.status(201).json({ enrolled: true, course_id: cid });
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}));
app.delete('/api/courses/enroll/:id', auth(['student']), wrap(async (req, res) => {
  const r = await pool.query('DELETE FROM enrollments WHERE course_id=$1 AND student_id=$2', [req.params.id, req.user.id]);
  res.json({ dropped: r.rowCount });
}));

app.post('/api/attendance', auth(['faculty']), wrap(async (req, res) => {
  const { course_id, student_id, present } = req.body || {};
  await pool.query('INSERT INTO attendance(course_id,student_id,present) VALUES($1,$2,$3)', [course_id, student_id, !!present]);
  res.status(201).json({ recorded: true });
}));
app.get('/api/attendance/mine', auth(['student']), wrap(async (req, res) => {
  const r = await pool.query('SELECT course_id, round(100.0*sum(present::int)/count(*),1) AS pct FROM attendance WHERE student_id=$1 GROUP BY course_id', [req.user.id]);
  res.json(r.rows);
}));

app.get('/api/analytics/summary', auth(), wrap(async (req, res) => {
  const r = await pool.query(`SELECT (SELECT count(*) FROM courses)::int AS courses,
    (SELECT count(*) FROM enrollments)::int AS enrollments,
    (SELECT coalesce(round(100.0*sum(present::int)/nullif(count(*),0),1),0) FROM attendance) AS attendance_rate`);
  res.json(r.rows[0]);
}));
app.listen(3000, () => console.log('course listening on 3000'));
