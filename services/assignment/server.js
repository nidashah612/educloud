const express = require('express'), { Pool } = require('pg'), jwt = require('jsonwebtoken');
const app = express(); app.use(express.json());
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const SECRET = process.env.JWT_SECRET || 'dev-secret';
const wrap = f => (req, res, next) => f(req, res, next).catch(e => { console.error(JSON.stringify({ svc: 'assignment', error: e.message })); res.status(500).json({ error: 'server error' }); });
const auth = roles => (req, res, next) => {
  try { req.user = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET); }
  catch { return res.status(401).json({ error: 'unauthorized' }); }
  if (roles && !roles.includes(req.user.role)) return res.status(403).json({ error: 'forbidden' });
  next();
};
app.use((req, res, next) => { const t = Date.now(); res.on('finish', () => console.log(JSON.stringify({ svc: 'assignment', method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - t }))); next(); });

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

app.get('/health', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ status: 'ok', service: 'assignment', version: process.env.APP_VERSION }); }));
app.get('/api/assignments/version', (req, res) => res.json({ service: 'assignment', version: process.env.APP_VERSION, pod: process.env.HOSTNAME }));

app.get('/api/assignments', auth(), wrap(async (req, res) => res.json((await pool.query('SELECT * FROM assignments ORDER BY id')).rows)));
app.post('/api/assignments', auth(['faculty']), wrap(async (req, res) => {
  const { course_id, title, description, deadline } = req.body || {};
  if (!title) return res.status(400).json({ error: 'title required' });
  const r = await pool.query('INSERT INTO assignments(course_id,title,description,deadline,created_by) VALUES($1,$2,$3,$4,$5) RETURNING *', [course_id, title, description, deadline, req.user.id]);
  res.status(201).json(r.rows[0]);
}));
// Submission content is stored in PostgreSQL in this local prototype (S3/MinIO is the production design)
app.post('/api/assignments/:id/submit', auth(['student']), wrap(async (req, res) => {
  const r = await pool.query('INSERT INTO submissions(assignment_id,student_id,content) VALUES($1,$2,$3) ON CONFLICT(assignment_id,student_id) DO UPDATE SET content=EXCLUDED.content, submitted_at=now() RETURNING id,submitted_at', [req.params.id, req.user.id, (req.body || {}).content || '']);
  res.status(201).json(r.rows[0]);
}));
app.put('/api/submissions/:id/grade', auth(['faculty']), wrap(async (req, res) => {
  const r = await pool.query('UPDATE submissions SET grade=$1, published=true WHERE id=$2 RETURNING id,student_id,grade', [req.body.grade, req.params.id]);
  if (!r.rows[0]) return res.status(404).json({ error: 'not found' });
  await pool.query('INSERT INTO notifications(user_id,message) VALUES($1,$2)', [r.rows[0].student_id, 'Grade published: ' + r.rows[0].grade]);
  res.json(r.rows[0]);
}));
app.get('/api/submissions/mine', auth(['student']), wrap(async (req, res) => res.json((await pool.query('SELECT id,assignment_id,grade,published FROM submissions WHERE student_id=$1', [req.user.id])).rows)));

app.get('/api/announcements', auth(), wrap(async (req, res) => res.json((await pool.query('SELECT * FROM announcements ORDER BY id DESC LIMIT 50')).rows)));
app.post('/api/announcements', auth(['admin']), wrap(async (req, res) => {
  const r = await pool.query('INSERT INTO announcements(title,body) VALUES($1,$2) RETURNING *', [req.body.title, req.body.body]);
  console.log('EMAIL (console mock): announcement "' + req.body.title + '"');
  res.status(201).json(r.rows[0]);
}));
app.get('/api/notifications', auth(), wrap(async (req, res) => res.json((await pool.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 50', [req.user.id])).rows)));
// Internal only: NOT exposed through the ingress; called by the Course service
app.post('/api/notify', wrap(async (req, res) => {
  await pool.query('INSERT INTO notifications(user_id,message) VALUES($1,$2)', [req.body.user_id, req.body.message]);
  console.log('EMAIL (console mock): to user ' + req.body.user_id + ': ' + req.body.message);
  res.status(201).json({ sent: true });
}));
app.listen(3000, () => console.log('assignment listening on 3000'));
