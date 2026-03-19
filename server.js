// ===== Wrekin Turf — API + Static Server =====
// Node.js built-ins only — no npm dependencies required

const http = require('http');
const fs   = require('fs');
const path = require('path');
const crypto = require('crypto');
const url  = require('url');

const PORT    = process.env.PORT || 3000;
const ROOT    = __dirname;
// On Render: DB_PATH points to the persistent disk (/var/data/data.json)
// Locally:   falls back to ./db/data.json
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'db', 'data.json');
const SESSION_TTL = 8 * 60 * 60 * 1000; // 8 hours

const DEFAULT_PASS = 'wrekin2026';

// ── MIME Types ──────────────────────────────────────────────────────────────
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css',
  '.js':   'application/javascript',
  '.json': 'application/json',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif':  'image/gif',
  '.svg':  'image/svg+xml',
  '.ico':  'image/x-icon',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
};

// ── In-Memory Sessions ───────────────────────────────────────────────────────
const sessions = new Map(); // token → { username, createdAt }

// ── DB Helpers ───────────────────────────────────────────────────────────────
let db = null;

function readDb() {
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

function writeDb() {
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

function initDb() {
  db = readDb();
  const isNew = !db;

  if (isNew) {
    console.log(`[WREKIN] No data file found at ${DB_PATH} — creating with defaults.`);
    const dbDir = path.dirname(DB_PATH);
    if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
    db = { config: {}, reviews: [], orders: [], admin: { username: '', passwordHash: '', salt: '' } };
  }

  // Ensure all keys exist
  if (!db.config)  db.config  = {};
  if (!db.reviews) db.reviews = [];
  if (!db.orders)  db.orders  = [];
  if (!db.admin)   db.admin   = {};

  // Apply config defaults
  const cfgDefaults = {
    turfPrice: 4.50, topsoilPrice: 45, fertPrice: 18.99,
    heroTitle: 'Freshly Harvested.<br>Homegrown. <em>Delivered.</em>',
    heroSubtitle: 'Premium Grade A turf from our family farm — cut to your order and on your lawn the same day.',
    phone: '01952 123 456', email: 'info@wrekinturf.co.uk',
    address: 'Greenacres Farm, Wrekin, Shropshire TF6 5AA',
    hours: 'Mon – Sat: 7:00am – 5:00pm',
  };
  for (const [k, v] of Object.entries(cfgDefaults)) {
    if (db.config[k] === undefined) db.config[k] = v;
  }

  // Bootstrap admin credentials if missing
  if (!db.admin.passwordHash) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = hashPassword(salt, DEFAULT_PASS);
    db.admin.username     = 'admin';
    db.admin.passwordHash = hash;
    db.admin.salt         = salt;
    console.log(`\n[WREKIN] ⚠️  First run — admin credentials created.`);
    console.log(`[WREKIN]    Username: admin`);
    console.log(`[WREKIN]    Password: ${DEFAULT_PASS}`);
    console.log(`[WREKIN]    Change this password in the admin panel!\n`);
  }

  writeDb();
}

// ── Auth Helpers ─────────────────────────────────────────────────────────────
function hashPassword(salt, password) {
  return crypto.createHash('sha256').update(salt + password).digest('hex');
}

function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

function getTokenFromRequest(req) {
  // Try Authorization header first
  const auth = req.headers['authorization'];
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7);
  // Try cookie
  const cookieHeader = req.headers['cookie'] || '';
  const match = cookieHeader.match(/(?:^|;\s*)wrekin_session=([^;]+)/);
  return match ? match[1] : null;
}

function requireAuth(req) {
  const token = getTokenFromRequest(req);
  if (!token) return false;
  const session = sessions.get(token);
  if (!session) return false;
  if (Date.now() - session.createdAt > SESSION_TTL) {
    sessions.delete(token);
    return false;
  }
  return true;
}

function cleanExpiredSessions() {
  const now = Date.now();
  for (const [token, session] of sessions.entries()) {
    if (now - session.createdAt > SESSION_TTL) sessions.delete(token);
  }
}

// ── HTTP Helpers ─────────────────────────────────────────────────────────────
function sendJSON(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJSON(res, status, { error: message });
}

function parseBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString()));
      } catch {
        resolve(null);
      }
    });
    req.on('error', () => resolve(null));
  });
}

// ── Route Handlers ───────────────────────────────────────────────────────────

async function handleLogin(req, res) {
  const body = await parseBody(req);
  if (!body || !body.username || !body.password) {
    return sendError(res, 400, 'Username and password required');
  }
  const { username, password } = body;
  const isValid =
    username === db.admin.username &&
    hashPassword(db.admin.salt, password) === db.admin.passwordHash;

  if (!isValid) {
    // Artificial delay to slow brute-force
    await new Promise(r => setTimeout(r, 300));
    return sendError(res, 401, 'Invalid credentials');
  }

  const token = generateToken();
  sessions.set(token, { username, createdAt: Date.now() });

  const maxAge = SESSION_TTL / 1000;
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Set-Cookie': `wrekin_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`,
  });
  res.end(JSON.stringify({ ok: true }));
}

async function handleLogout(req, res) {
  const token = getTokenFromRequest(req);
  if (token) sessions.delete(token);
  res.writeHead(200, {
    'Content-Type': 'application/json',
    'Set-Cookie': 'wrekin_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0',
  });
  res.end(JSON.stringify({ ok: true }));
}

function handleGetConfig(req, res) {
  sendJSON(res, 200, db.config);
}

async function handlePutConfig(req, res) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const body = await parseBody(req);
  if (!body) return sendError(res, 400, 'Invalid JSON');

  const allowed = [
    'turfPrice','topsoilPrice','fertPrice',
    'heroTitle','heroSubtitle',
    'phone','email','address','hours'
  ];
  for (const key of allowed) {
    if (body[key] !== undefined) db.config[key] = body[key];
  }
  writeDb();
  sendJSON(res, 200, { ok: true, config: db.config });
}

function handleGetReviews(req, res) {
  // Public: only visible reviews; admin: all reviews
  const isAdmin = requireAuth(req);
  const reviews = isAdmin ? db.reviews : db.reviews.filter(r => r.visible);
  sendJSON(res, 200, reviews);
}

async function handlePostReview(req, res) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const body = await parseBody(req);
  if (!body || !body.name || !body.text) return sendError(res, 400, 'name and text required');

  const review = {
    id:       'rev_' + Date.now(),
    name:     body.name,
    location: body.location || '',
    text:     body.text,
    rating:   Number(body.rating) || 5,
    date:     body.date || new Date().toISOString().slice(0, 10),
    avatar:   body.avatar || body.name.slice(0, 2).toUpperCase(),
    visible:  body.visible !== false,
  };
  db.reviews.push(review);
  writeDb();
  sendJSON(res, 201, { ok: true, review });
}

async function handlePutReview(req, res, id) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const idx = db.reviews.findIndex(r => r.id === id);
  if (idx === -1) return sendError(res, 404, 'Review not found');
  const body = await parseBody(req);
  if (!body) return sendError(res, 400, 'Invalid JSON');

  const allowed = ['name','location','text','rating','date','avatar','visible'];
  for (const key of allowed) {
    if (body[key] !== undefined) db.reviews[idx][key] = body[key];
  }
  writeDb();
  sendJSON(res, 200, { ok: true, review: db.reviews[idx] });
}

function handleDeleteReview(req, res, id) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const before = db.reviews.length;
  db.reviews = db.reviews.filter(r => r.id !== id);
  if (db.reviews.length === before) return sendError(res, 404, 'Review not found');
  writeDb();
  sendJSON(res, 200, { ok: true });
}

function handleGetOrders(req, res) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const sorted = [...db.orders].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  sendJSON(res, 200, sorted);
}

async function handlePostOrder(req, res) {
  const body = await parseBody(req);
  if (!body || !Array.isArray(body.items) || !body.items.length) {
    return sendError(res, 400, 'items array required');
  }
  if (!body.total || body.total <= 0) {
    return sendError(res, 400, 'valid total required');
  }

  const order = {
    id:            'ord_' + Date.now(),
    items:         body.items,
    total:         Number(body.total),
    customerName:  body.customerName  || '',
    customerEmail: body.customerEmail || '',
    customerPhone: body.customerPhone || '',
    timestamp:     new Date().toISOString(),
    status:        'new',
  };
  db.orders.push(order);
  writeDb();
  sendJSON(res, 201, { ok: true, orderId: order.id });
}

async function handlePutOrder(req, res, id) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const idx = db.orders.findIndex(o => o.id === id);
  if (idx === -1) return sendError(res, 404, 'Order not found');
  const body = await parseBody(req);
  if (!body) return sendError(res, 400, 'Invalid JSON');

  const validStatuses = ['new','confirmed','delivered','cancelled'];
  if (body.status && validStatuses.includes(body.status)) {
    db.orders[idx].status = body.status;
  }
  writeDb();
  sendJSON(res, 200, { ok: true, order: db.orders[idx] });
}

async function handleChangePassword(req, res) {
  if (!requireAuth(req)) return sendError(res, 401, 'Unauthorised');
  const body = await parseBody(req);
  if (!body || !body.currentPassword || !body.newPassword) {
    return sendError(res, 400, 'currentPassword and newPassword required');
  }
  if (body.newPassword.length < 8) {
    return sendError(res, 400, 'New password must be at least 8 characters');
  }

  const currentHash = hashPassword(db.admin.salt, body.currentPassword);
  if (currentHash !== db.admin.passwordHash) {
    await new Promise(r => setTimeout(r, 300));
    return sendError(res, 401, 'Current password incorrect');
  }

  const newSalt = crypto.randomBytes(16).toString('hex');
  db.admin.salt         = newSalt;
  db.admin.passwordHash = hashPassword(newSalt, body.newPassword);
  writeDb();
  sendJSON(res, 200, { ok: true });
}

// ── Router ───────────────────────────────────────────────────────────────────
async function router(req, res) {
  const parsed   = url.parse(req.url);
  const pathname = parsed.pathname;
  const method   = req.method.toUpperCase();

  // CORS headers for dev
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  // Block direct DB access
  if (pathname.startsWith('/db/')) {
    res.writeHead(403); return res.end('Forbidden');
  }

  // API Routes
  if (pathname.startsWith('/api/')) {
    if (method === 'POST' && pathname === '/api/login')  return handleLogin(req, res);
    if (method === 'POST' && pathname === '/api/logout') return handleLogout(req, res);
    if (method === 'GET'  && pathname === '/api/config') return handleGetConfig(req, res);
    if (method === 'PUT'  && pathname === '/api/config') return handlePutConfig(req, res);
    if (method === 'GET'  && pathname === '/api/reviews') return handleGetReviews(req, res);
    if (method === 'POST' && pathname === '/api/reviews') return handlePostReview(req, res);
    if (method === 'GET'  && pathname === '/api/orders')  return handleGetOrders(req, res);
    if (method === 'POST' && pathname === '/api/orders')  return handlePostOrder(req, res);
    if (method === 'POST' && pathname === '/api/change-password') return handleChangePassword(req, res);

    // Parameterised routes
    if (method === 'PUT'    && pathname.startsWith('/api/reviews/')) return handlePutReview(req, res, pathname.replace('/api/reviews/', ''));
    if (method === 'DELETE' && pathname.startsWith('/api/reviews/')) return handleDeleteReview(req, res, pathname.replace('/api/reviews/', ''));
    if (method === 'PUT'    && pathname.startsWith('/api/orders/'))  return handlePutOrder(req, res, pathname.replace('/api/orders/', ''));

    return sendError(res, 404, 'API endpoint not found');
  }

  // Static File Server
  let filePath = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);

  // Security: prevent path traversal
  if (!path.resolve(filePath).startsWith(path.resolve(ROOT))) {
    res.writeHead(403); return res.end('Forbidden');
  }

  // Directory → index.html
  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, 'index.html');
  }
  // Fallback → index.html (SPA)
  if (!fs.existsSync(filePath)) {
    filePath = path.join(ROOT, 'index.html');
  }

  const ext         = path.extname(filePath).toLowerCase();
  const contentType = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

// ── Bootstrap ─────────────────────────────────────────────────────────────────
initDb();

const server = http.createServer(router);
server.listen(PORT, () => {
  console.log(`[WREKIN] Server running at http://localhost:${PORT}`);
  console.log(`[WREKIN] Admin panel: http://localhost:${PORT}/admin.html`);
});

setInterval(cleanExpiredSessions, 30 * 60 * 1000);
