const express = require('express'), { Pool } = require('pg'), bcrypt = require('bcryptjs'), jwt = require('jsonwebtoken');
const app = express(); app.use(express.json());
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const SECRET = process.env.JWT_SECRET || 'dev-secret';
const wrap = f => (req, res, next) => f(req, res, next).catch(e => { console.error(JSON.stringify({ svc: 'auth', error: e.message })); res.status(500).json({ error: 'server error' }); });
app.use((req, res, next) => { const t = Date.now(); res.on('finish', () => console.log(JSON.stringify({ svc: 'auth', method: req.method, path: req.path, status: res.statusCode, ms: Date.now() - t }))); next(); });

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

app.get('/health', wrap(async (req, res) => { await pool.query('SELECT 1'); res.json({ status: 'ok', service: 'auth', version: process.env.APP_VERSION }); }));
app.get('/api/auth/version', (req, res) => res.json({ service: 'auth', version: process.env.APP_VERSION, pod: process.env.HOSTNAME }));

app.post('/api/auth/register', wrap(async (req, res) => {
  const { email, password, role } = req.body || {};
  if (!email || !password || !['student', 'faculty', 'admin'].includes(role)) return res.status(400).json({ error: 'email, password, role required' });
  const hash = await bcrypt.hash(password, 10);           // CPU-intensive on purpose (drives HPA)
  try {
    const r = await pool.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING id,email,role', [email, hash, role]);
    res.status(201).json(r.rows[0]);
  } catch (e) { if (e.code === '23505') return res.status(409).json({ error: 'email exists' }); throw e; }
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const r = await pool.query('SELECT * FROM users WHERE email=$1', [email]);
  if (!r.rows[0] || !(await bcrypt.compare(password || '', r.rows[0].password_hash))) return res.status(401).json({ error: 'invalid credentials' });
  const u = r.rows[0];
  res.json({ token: jwt.sign({ id: u.id, role: u.role }, SECRET, { expiresIn: '1h' }) });
}));

app.get('/api/auth/me', (req, res) => {
  try { res.json(jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET)); }
  catch { res.status(401).json({ error: 'unauthorized' }); }
});
app.listen(3000, () => console.log('auth listening on 3000'));
